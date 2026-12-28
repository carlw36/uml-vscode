'use strict';

// Prepare a browser-like environment in Node for @plantuml/core
// (jsdom base + canvas/SVG metric shims). Returns the render function.

const { JSDOM } = require('jsdom');
const { installCanvas, installSvg } = require('./canvas-shim');

function createDomEnv() {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    pretendToBeVisual: true,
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
