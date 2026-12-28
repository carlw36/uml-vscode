'use strict';

// End-to-end test for extension.js itself: stubs the vscode API and runs
// the registered command for real. Module-level tests of src/ do not
// cover the code in extension.js; this does.

const path = require('path');
const fs = require('fs');
const assert = require('assert');
const Module = require('module');

const PROJ = process.argv[2] || '/home/ca/Documents/Courses/HT26/CPROG/Projekt/ny_projekt';
const OUT = process.argv[3] || '/tmp/opencode/ext-test-out';
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const messages = { info: [], error: [] };
const outputLines = [];

const vscode = {
  window: {
    createOutputChannel: () => ({
      append: (s) => { outputLines.push(String(s)); },
      appendLine: (s) => { outputLines.push(String(s)); },
      show: () => {},
      dispose: () => {},
    }),
    showInformationMessage: (...a) => { messages.info.push(a[0]); return Promise.resolve(undefined); },
    showErrorMessage: (...a) => { messages.error.push(a[0]); return Promise.resolve(undefined); },
    showQuickPick: async () => undefined,
    showInputBox: async () => undefined,
    showOpenDialog: async () => undefined,
    withProgress: (opts, task) => task({ report: () => {} }, {}),
  },
  workspace: {
    workspaceFolders: undefined,
    getConfiguration: () => ({ get: (k) => (k === 'outputDirectory' ? OUT : '') }),
  },
  commands: {
    _cmds: {},
    registerCommand: (id, fn) => { vscode.commands._cmds[id] = fn; return { dispose: () => {} }; },
    executeCommand: async () => {},
  },
  Uri: { file: (p) => ({ scheme: 'file', fsPath: p }) },
  ProgressLocation: { Notification: 15 },
};

const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'vscode') {
    return vscode;
  }
  return origLoad.call(this, request, ...rest);
};

const ext = require(path.join(__dirname, '..', 'extension.js'));
const context = { subscriptions: [], globalState: { get: () => undefined, update: async () => {} } };
ext.activate(context);

(async () => {
  await vscode.commands._cmds['uml.generateDiagram']({ scheme: 'file', fsPath: PROJ });
  Module._load = origLoad;
  const base = path.basename(PROJ);
  for (const suffix of ['.uml.puml', '.uml.svg', '.uml.png']) {
    const p = path.join(OUT, base + suffix);
    assert(fs.existsSync(p), `missing ${p}`);
    assert(fs.statSync(p).size > 0, `empty ${p}`);
  }
  assert.deepStrictEqual(messages.error, [], `error notifications: ${messages.error.join(' | ')}`);
  assert(
    messages.info.some((m) => String(m).startsWith('Diagram written:')),
    `no success notification; info=${messages.info.join(' | ')}`
  );
  const writtenSvg = fs.readFileSync(path.join(OUT, base + '.uml.svg'), 'utf8');
  assert(/<rect[^>]*fill="white"/.test(writtenSvg), 'written SVG has no white background rect');
  console.log('extension command end-to-end: PASS');
  console.log('notification:', messages.info.join(' | '));
})().catch((e) => {
  console.error('FAIL:', e && e.message);
  console.log('--- output channel ---');
  console.log(outputLines.join('\n'));
  process.exit(1);
});
