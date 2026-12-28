'use strict';

const vscode = require('vscode');
const path = require('path');
const os = require('os');
const fs = require('fs');
const fsp = require('fs/promises');

const RECENT_OUT_DIRS_KEY = 'uml.recentOutDirs';
let channel;
let rendererPromise; // lazily-created singleton around the embedded PlantUML engine

function log() {
  if (!channel) {
    channel = vscode.window.createOutputChannel('UML Diagram');
  }
  return channel;
}

function getRenderer() {
  if (!rendererPromise) {
    rendererPromise = (async () => {
      log().show(true);
      log().appendLine('Loading embedded PlantUML engine (first run only)...');
      const t0 = Date.now();
      const { createRenderer } = require('./src/dom-env');
      const render = await createRenderer();
      log().appendLine(`PlantUML engine ready in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      return render;
    })();
    rendererPromise.catch(() => {
      rendererPromise = undefined; // allow retry after a failed load
    });
  }
  return rendererPromise;
}

function expandHome(p) {
  if (p === '~') {
    return os.homedir();
  }
  if (p.startsWith('~/')) {
    return path.join(os.homedir(), p.slice(2));
  }
  return p;
}

// Keyboard path entry: absolute path, created if missing.
async function typeOutputPath(initial) {
  const val = await vscode.window.showInputBox({
    title: 'Diagram output directory',
    value: initial,
    prompt: 'Absolute path — the directory is created if it does not exist',
    validateInput: (v) => {
      const t = v.trim();
      if (!t) {
        return 'Enter a path';
      }
      if (!expandHome(t).startsWith('/')) {
        return 'Path must be absolute (start with / or ~)';
      }
      return undefined;
    },
  });
  return val ? expandHome(val.trim()) : undefined;
}

// Native OS folder browser.
async function browseOutputDir(initial) {
  const picked = await vscode.window.showOpenDialog({
    title: 'Choose diagram output folder',
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
    defaultUri: vscode.Uri.file(initial),
  });
  return picked && picked.length ? picked[0].fsPath : undefined;
}

// Save-location menu: sensible defaults, keyboard entry, native browser.
async function pickOutputDir(context, defaultDir) {
  const ws = vscode.workspace.workspaceFolders;
  const wsPath = ws && ws.length ? ws[0].uri.fsPath : undefined;
  const recents = context.globalState.get(RECENT_OUT_DIRS_KEY) || [];

  const items = [];
  items.push({ label: `$(folder)  ${defaultDir}`, description: 'project parent (default)', dir: defaultDir });
  if (wsPath && wsPath !== defaultDir) {
    items.push({ label: `$(rootfolder)  ${wsPath}`, description: 'workspace folder', dir: wsPath });
  }
  for (const r of recents) {
    if (r !== defaultDir && r !== wsPath) {
      items.push({ label: `$(history)  ${r}`, description: 'recently used', dir: r });
    }
  }
  items.push({ label: '$(keyboard)  Type a path…', description: 'keyboard input', dir: undefined, action: 'type' });
  items.push({ label: '$(search)  Browse…', description: 'open file explorer', dir: undefined, action: 'browse' });

  const sel = await vscode.window.showQuickPick(items, {
    title: 'Where should the diagram be saved?',
    placeHolder: defaultDir,
  });
  if (!sel) {
    return undefined; // cancelled
  }
  if (sel.action === 'type') {
    return typeOutputPath(defaultDir);
  }
  if (sel.action === 'browse') {
    return browseOutputDir(defaultDir);
  }
  return sel.dir;
}

async function rememberOutDir(context, dir) {
  let recents = context.globalState.get(RECENT_OUT_DIRS_KEY) || [];
  recents = [dir, ...recents.filter((r) => r !== dir)].slice(0, 5);
  await context.globalState.update(RECENT_OUT_DIRS_KEY, recents);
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

  const cfg = vscode.workspace.getConfiguration('uml');
  const outputDirectory = cfg.get('outputDirectory');
  const defaultDir = path.dirname(dir);
  let outDir;
  if (outputDirectory && outputDirectory.trim()) {
    outDir = expandHome(outputDirectory.trim());
  } else {
    outDir = await pickOutputDir(context, defaultDir);
    if (!outDir) {
      return; // cancelled
    }
  }

  const base = path.basename(dir);
  const pumlPath = path.join(outDir, `${base}.uml.puml`);
  const svgPath = path.join(outDir, `${base}.uml.svg`);
  const pngPath = path.join(outDir, `${base}.uml.png`);
  const result = {};

  try {
    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: 'Generating UML class diagram',
        cancellable: false,
      },
      async (progress) => {
        progress.report({ message: 'parsing C++ sources' });
        const { generateForProject } = require('./src/generator');
        const { puml, files } = generateForProject(fs, dir);
        log().show(true);
        log().appendLine(`--- ${new Date().toISOString()} : ${dir}`);
        for (const f of files) {
          log().appendLine(`  parsed ${f}`);
        }
        if (!/class "/.test(puml)) {
          throw new Error(`No C++ classes found in ${dir} (.h/.hpp/.hh/.cpp/.cc/.cxx, excluding build/ and similar directories).`);
        }
        await fsp.mkdir(outDir, { recursive: true });
        await fsp.writeFile(pumlPath, `${puml}\n`);

        progress.report({ message: 'rendering diagram' });
        const render = await getRenderer();
        const rawSvg = await render(puml.split('\n'));
        if (/Syntax Error/.test(rawSvg)) {
          throw new Error('PlantUML reported a syntax error; see the .uml.puml source file.');
        }
        const { withWhiteBackground } = require('./src/png');
        const svg = withWhiteBackground(rawSvg);
        await fsp.writeFile(svgPath, svg);
        log().appendLine(`  wrote ${svgPath}`);

        progress.report({ message: 'writing PNG' });
        let pngOk = false;
        try {
          const { getPngConverter } = require('./src/png');
          const svgToPng = await getPngConverter();
          await fsp.writeFile(pngPath, svgToPng(svg));
          pngOk = true;
          log().appendLine(`  wrote ${pngPath}`);
        } catch (e) {
          log().appendLine(`  PNG skipped: ${e && e.message ? e.message : e}`);
        }
        result.openPath = pngOk ? pngPath : svgPath;
      }
    );
  } catch (e) {
    log().appendLine(`  ERROR: ${e && e.message ? e.message : String(e)}`);
    vscode.window
      .showErrorMessage(`Diagram generation failed: ${e && e.message ? e.message : e}`, 'Show Output')
      .then((choice) => { if (choice === 'Show Output') { log().show(true); } });
    return;
  }

  rememberOutDir(context, outDir);
  const openPath = result.openPath || svgPath;
  const choice = await vscode.window.showInformationMessage(
    `Diagram written: ${openPath}`,
    'Open Diagram'
  );
  if (choice === 'Open Diagram') {
    const fileUri = vscode.Uri.file(openPath);
    try {
      await vscode.commands.executeCommand('vscode.openWith', fileUri, 'imagePreview.previewEditor');
    } catch {
      await vscode.commands.executeCommand('vscode.open', fileUri);
    }
  }
}

function activate(context) {
  context.subscriptions.push(
    vscode.commands.registerCommand('uml.generateDiagram',
      (uri) => generateDiagram(context, uri))
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
