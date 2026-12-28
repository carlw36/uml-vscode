'use strict';

// SVG -> PNG rasterization via @resvg/resvg-wasm (WebAssembly, no native
// modules). The wasm build reads no files and no system fonts, so the
// Liberation Sans family (metric-compatible with the Arial advances used
// for text measurement during SVG layout) is bundled with the extension
// and passed as raw buffers.

const fs = require('fs');
const path = require('path');

const FONT_STYLES = ['Regular', 'Bold', 'Italic'];

// The engine renders on a transparent canvas; on dark viewers and image
// hosts the (dark) text becomes invisible. Insert an explicit white
// background rect right after the <svg> root element.
function withWhiteBackground(svg) {
  if (/<rect[^>]*fill="white"/.test(svg)) {
    return svg;
  }
  return svg.replace(/<svg\b[^>]*>/, (root) =>
    `${root}<rect x="0" y="0" width="100%" height="100%" fill="white" stroke="none"/>`);
}

let initPromise;

function getPngConverter() {
  if (!initPromise) {
    initPromise = (async () => {
      const resvg = await import('@resvg/resvg-wasm');
      await resvg.initWasm(fs.readFileSync(
        path.join(__dirname, '..', 'node_modules', '@resvg', 'resvg-wasm', 'index_bg.wasm')
      ));
      const fontBuffers = FONT_STYLES.map((s) =>
        new Uint8Array(fs.readFileSync(path.join(__dirname, '..', 'fonts', `LiberationSans-${s}.ttf`)))
      );
      // 2x zoom for crisp text at typical screen sizes.
      return function svgToPng(svg, zoom = 2) {
        const r = new resvg.Resvg(svg, {
          font: {
            fontBuffers,
            loadSystemFonts: false,
            defaultFontFamily: 'Liberation Sans',
          },
          fitTo: { mode: 'zoom', value: zoom },
        });
        try {
          return Buffer.from(r.render().asPng());
        } finally {
          r.free();
        }
      };
    })();
    initPromise.catch(() => {
      initPromise = undefined; // allow retry after a failed init
    });
  }
  return initPromise;
}

module.exports = { getPngConverter, withWhiteBackground };
