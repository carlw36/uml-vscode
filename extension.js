'use strict';

const vscode = require('vscode');
const cp = require('child_process');
const path = require('path');

const PIN_KEY = 'uml.p…nRev';
let channel;

function log() {
  if (!channel) {
    channel = vscode.window.createOutputChannel('UML Diagram');
  }
  return channel;
}

// Quote a string for POSIX shells.
function shq(s) {
  return "'" + String(s).replace(/'/g, "'\\''") + "'";
}

// Run a command through a login shell so nix and git are found on PATH
// even when the editor was started from a desktop entry.
function run(cmd) {
  return new Promise((resolve) => {
    log().show(true);
    log().appendLine('$ ' + cmd);
    const child = cp.spawn('bash', ['-lc', cmd], {
      env: process.env,
      shell: false,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; log().append(String(d)); });
    child.stderr.on('data', (d) => { stderr += d; log().append(String(d)); });
    child.on('close', (code) => resolve({ code, stdout, stderr }));
    child.on('error', (err) => resolve({ code: -1, stdout, stderr: stderr + String(err) }));
  });
}

function config() {
  const cfg = vscode.workspace.getConfiguration('uml');
  return {
    repoUrl: cfg.get('repoUrl'),
    revision: cfg.get('revision'),
    outputDirectory: cfg.get('outputDirectory'),
  };
}

// https clone URL derived from the git+https flake reference.
function httpsUrl(repoUrl) {
  return repoUrl.replace(/^git\+/, '');
}

// Resolve the latest commit of the default branch.
async function remoteHead(repoUrl) {
  const res = await run(`git ls-remote ${shq(httpsUrl(repoUrl))} HEAD`);
  if (res.code !== 0 || !res.stdout.trim()) {
    const msg = 'Could not reach the diagram-tool repository. ' +
      'Check your network and git credentials (gh auth login / SSH key).';
    vscode.window.showErrorMessage(msg);
    return undefined;
  }
  return res.stdout.trim().split(/\s+/)[0];
}

// The active pin: explicit setting > stored pin > resolved on first use.
async function ensureRevision(context) {
  const { repoUrl, revision } = config();
  if (revision) {
    return { rev: revision, source: 'setting uml.revision' };
  }
  let stored = context.globalState.get(PIN_KEY);
  if (stored) {
    return { rev: stored, source: 'stored pin' };
  }
  const head = await remoteHead(repoUrl);
  if (!head) {
    return undefined;
  }
  await context.globalState.update(PIN_KEY, head);
  log().appendLine(`Pinned diagram tool to ${head} on first use.`);
  return { rev: head, source: 'pin created on first use' };
}

function flakeRef(repoUrl, rev) {
  return `${repoUrl}?rev=${rev}#uml`;
}

async function generateDiagram(context, uri) {
  let dir = uri && uri.scheme === 'file' ? uri.fsPath : undefined;
  if (!dir) {
    const picked = await vscode.window.showOpenDialog({
      canSelectFolders: true,
      canSelectFiles: false,
      canSelectMany: false,
      title: 'Project directory to diagram',
    });
    if (!picked || picked.length === 0) {
      return;
    }
    dir = picked[0].fsPath;
  }

  const pinned = await ensureRevision(context);
  if (!pinned) {
    return;
  }
  const { repoUrl, outputDirectory } = config();
  const outDir = (outputDirectory && outputDirectory.trim()) || path.dirname(dir);
  const png = path.join(outDir, `${path.basename(dir)}.uml.png`);

  const cmd = `nix run ${shq(flakeRef(repoUrl, pinned.rev))} -- ${shq(dir)} ${shq(outDir)}`;
  const res = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: `Generating UML class diagram (${pinned.rev.slice(0, 7)})`,
      cancellable: false,
    },
    () => run(cmd)
  );

  if (res.code === 0) {
    const choice = await vscode.window.showInformationMessage(
      `Diagram written: ${png}`,
      'Open Diagram'
    );
    if (choice === 'Open Diagram') {
      vscode.commands.executeCommand('vscode.open', vscode.Uri.file(png));
    }
  } else {
    vscode.window
      .showErrorMessage('Diagram generation failed. See the UML Diagram output.', 'Show Output')
      .then((choice) => { if (choice === 'Show Output') { log().show(true); } });
  }
}

async function updateTool(context) {
  const { repoUrl, revision } = config();
  const current = revision || context.globalState.get(PIN_KEY);
  const latest = await remoteHead(repoUrl);
  if (!latest) {
    return;
  }
  if (current === latest) {
    vscode.window.showInformationMessage(
      `Diagram tool already up to date (${latest.slice(0, 7)}).`
    );
    return;
  }

  const from = current ? current.slice(0, 7) : 'none';
  const to = latest.slice(0, 7);
  const confirm = await vscode.window.showWarningMessage(
    `Update diagram tool ${from} -> ${to}? ` +
    'The new revision is built first; the pin only moves on a successful build.',
    { modal: true },
    'Update'
  );
  if (confirm !== 'Update') {
    return;
  }

  if (revision) {
    log().appendLine(
      'Note: setting uml.revision is set and always wins; the stored pin is updated but ignored.'
    );
  }

  const buildCmd = `nix build --no-link ${shq(flakeRef(repoUrl, latest))}`;
  const res = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: `Verifying diagram tool ${to} (build)`,
      cancellable: false,
    },
    () => run(buildCmd)
  );

  if (res.code !== 0) {
    vscode.window.showErrorMessage(
      `Revision ${to} failed to build. Keeping the previous pin (${from}).`
    );
    return;
  }
  await context.globalState.update(PIN_KEY, latest);
  vscode.window.showInformationMessage(`Diagram tool updated to ${to}.`);
}

function activate(context) {
  context.subscriptions.push(
    vscode.commands.registerCommand('uml.generateDiagram',
      (uri) => generateDiagram(context, uri)),
    vscode.commands.registerCommand('uml.updateTool',
      () => updateTool(context))
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
