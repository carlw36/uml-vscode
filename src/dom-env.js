'use strict';

// Prepare a browser-like environment in Node for @plantuml/core
// (jsdom base + canvas/SVG metric shims). Returns the render function.

const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { installCanvas, installSvg } = require('./canvas-shim');

function createDomEnv() {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    pretendToBeVisual: true,
    // viz-global.js resolves its own URL against document.baseURI;
    // about:blank (the jsdom default) throws in new URL().
    url: 'http://localhost/',
  });
  const win = dom.window;
  installCanvas(win);
  installSvg(win);
  // Some runtimes (newer Node, used by the VS Code extension host) define
  // globals like `navigator` as getter-only; plain assignment throws there.
  const expose = (name, value) => {
    Object.defineProperty(globalThis, name, {
      value,
      writable: true,
      configurable: true,
    });
  };
  expose('window', win);
  expose('document', win.document);
  expose('navigator', win.navigator);
  expose('self', win);
  expose('location', win.location);
  expose('XMLSerializer', win.XMLSerializer);
  if (win.DOMParser && !globalThis.DOMParser) {
    globalThis.DOMParser = win.DOMParser;
  }
  // Load the bundled Graphviz (viz-global.js, UMD) and expose it under the
  // global PlantUML checks for the layout engine. Must happen after the
  // window/document globals exist (browser branch), and reading the source
  // while forcing the CommonJS branch works identically under node -e,
  // plain node, and the extension host, unlike require() of the ESM package.
  const vizSrc = fs.readFileSync(
    path.join(__dirname, '..', 'node_modules', '@plantuml', 'core', 'viz-global.js'),
    'utf8'
  );
  const vizExports = {};
  new Function('exports', 'module', 'define', vizSrc)(vizExports, { exports: vizExports }, undefined);
  globalThis.PLANTUML_VIZ = vizExports;
  return { dom, win };
}

async function createRenderer() {
  createDomEnv();
  const plantuml = await import('@plantuml/core');
  return function renderPuml(lines, options = {}) {
    return new Promise((resolve, reject) => {
      plantuml.renderToString(
        lines,
        (svg) => resolve(svg),
        (err) => reject(new Error(String(err))),
        { maxSvgSize: 0, ...options }
      );
    });
  };
}

module.exports = { createRenderer };
