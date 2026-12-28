'use strict';

// Minimal HTML canvas 2D shim for Node: PlantUML's TeaVM engine uses the
// canvas context only for font metrics (measureText). Widths follow Arial /
// Helvetica advances (per-mille of font size), so layout matches the browser
// rendering within a few percent.

const A = { // char width in em/1000
  ' ': 278, '!': 278, '"': 355, '#': 556, '$': 556, '%': 889, '&': 667,
  "'": 191, '(': 333, ')': 333, '*': 389, '+': 584, ',': 278, '-': 333,
  '.': 278, '/': 278, '0': 556, '1': 556, '2': 556, '3': 556, '4': 556,
  '5': 556, '6': 556, '7': 556, '8': 556, '9': 556, ':': 278, ';': 278,
  '<': 584, '=': 584, '>': 584, '?': 556, '@': 1015, 'A': 667, 'B': 667,
  'C': 722, 'D': 722, 'E': 667, 'F': 611, 'G': 778, 'H': 722, 'I': 278,
  'J': 500, 'K': 667, 'L': 556, 'M': 833, 'N': 722, 'O': 778, 'P': 667,
  'Q': 778, 'R': 722, 'S': 667, 'T': 611, 'U': 722, 'V': 667, 'W': 944,
  'X': 667, 'Y': 667, 'Z': 611, '[': 278, '\\': 278, ']': 278, '^': 469,
  '_': 556, '`': 333, 'a': 556, 'b': 556, 'c': 500, 'd': 556, 'e': 556,
  'f': 278, 'g': 556, 'h': 556, 'i': 222, 'j': 222, 'k': 500, 'l': 222,
  'm': 833, 'n': 556, 'o': 556, 'p': 556, 'q': 556, 'r': 333, 's': 500,
  't': 278, 'u': 556, 'v': 500, 'w': 722, 'x': 500, 'y': 500, 'z': 500,
  '{': 334, '|': 260, '}': 334, '~': 584,
};

function textWidth(text, sizePx) {
  let w = 0;
  for (const ch of text) {
    w += (A[ch] !== undefined ? A[ch] : (ch.charCodeAt(0) > 127 ? 889 : 556));
  }
  return (w * sizePx) / 1000;
}

function installCanvas(win) {
  if (!win.HTMLCanvasElement) {
    return;
  }
  win.HTMLCanvasElement.prototype.getContext = function (kind) {
    if (kind !== '2d' && kind !== 'webgl' && kind !== 'experimental-webgl') {
      return null;
    }
    if (kind !== '2d') {
      return null;
    }
    let font = '10px sans-serif';
    const ctx = {
      canvas: this,
      fillStyle: '#000', strokeStyle: '#000', lineWidth: 1,
      globalAlpha: 1, globalCompositeOperation: 'source-over',
      textAlign: 'start', textBaseline: 'alphabetic',
      shadowBlur: 0, shadowColor: 'rgba(0,0,0,0)', shadowOffsetX: 0, shadowOffsetY: 0,
      imageSmoothingEnabled: true, imageSmoothingQuality: 'low',
      filter: 'none', lineCap: 'butt', lineJoin: 'miter', miterLimit: 10,
      lineDashOffset: 0, font: '', letterSpacing: '0px', wordSpacing: '0px',
    };
    Object.defineProperty(ctx, 'font', {
      get: () => font,
      set: (v) => { font = v; },
    });
    ctx.measureText = (text) => {
      const m = /(\d+(?:\.\d+)?)px/.exec(font);
      const size = m ? parseFloat(m[1]) : 10;
      const width = textWidth(String(text || ''), size);
      return {
        width,
        actualBoundingBoxAscent: size * 0.8,
        actualBoundingBoxDescent: size * 0.2,
        fontBoundingBoxAscent: size * 0.9,
        fontBoundingBoxDescent: size * 0.2,
      };
    };
    for (const no of ['fillText', 'strokeText', 'drawImage', 'save', 'restore',
      'beginPath', 'closePath', 'moveTo', 'lineTo', 'stroke', 'fill', 'arc',
      'arcTo', 'rect', 'roundRect', 'clearRect', 'fillRect', 'strokeRect',
      'clip', 'translate', 'rotate', 'scale', 'transform', 'setTransform',
      'resetTransform', 'putImageData', 'quadraticCurveTo', 'bezierCurveTo',
      'ellipse', 'setLineDash']) {
      ctx[no] = () => {};
    }
    ctx.getImageData = (x, y, w, h) => ({
      width: w, height: h, colorSpace: 'srgb',
      data: new Uint8ClampedArray(Math.max(4, w * h * 4)),
    });
    ctx.createImageData = (w, h) => ctx.getImageData(0, 0, w, h);
    const gradient = { addColorStop: () => {} };
    ctx.createLinearGradient = () => gradient;
    ctx.createRadialGradient = () => gradient;
    ctx.createPattern = () => null;
    return ctx;
  };
}

function fontSizeOf(el, win) {
  let node = el;
  while (node && node.nodeType === 1) {
    const style = node.getAttribute && node.getAttribute('style');
    if (style) {
      const m = /font-size\s*:\s*([\d.]+)px/.exec(style);
      if (m) {
        return parseFloat(m[1]);
      }
    }
    const attr = node.getAttribute && node.getAttribute('font-size');
    if (attr) {
      return parseFloat(attr);
    }
    node = node.parentElement;
  }
  return 12;
}

function installSvg(win) {
  const SVGElement = win.SVGElement;
  const SVGTextContentElement = win.SVGTextContentElement || SVGElement;
  const bbox = function () {
    const text = this.textContent || '';
    const size = fontSizeOf(this, win);
    const width = textWidth(text, size);
    const ascent = size * 0.8;
    return { x: 0, y: -ascent, width, height: size * 1.2,
      toJSON: () => this.getBBox() };
  };
  SVGElement.prototype.getBBox = bbox;
  if (SVGTextContentElement) {
    SVGTextContentElement.prototype.getBBox = bbox;
    SVGTextContentElement.prototype.getComputedTextLength = function () {
      return textWidth(this.textContent || '', fontSizeOf(this, win));
    };
    SVGTextContentElement.prototype.getSubStringLength = function (start, len) {
      return textWidth((this.textContent || '').slice(start, start + len), fontSizeOf(this, win));
    };
    SVGTextContentElement.prototype.getStartPositionOfChar = function () {
      return { x: 0, y: 0 };
    };
  }
  win.Element.prototype.getBoundingClientRect = function () {
    const b = this.getBBox ? this.getBBox() : { x: 0, y: 0, width: 0, height: 0 };
    return { x: b.x, y: b.y, width: b.width, height: b.height,
      left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height,
      toJSON: () => b };
  };
  if (win.CSS && win.CSS.supportStyle === undefined) {
    win.CSS.supports = () => false;
  }
}

module.exports = { installCanvas, installSvg, textWidth };
