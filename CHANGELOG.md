# Changelog

## 1.1.2

- Fix: SVG and PNG rendered on a transparent canvas (invisible on
  dark viewers). Both files now carry an explicit white background.
  Asserted by `npm test` and verified by visual inspection.

## 1.1.1

- Fix: `Assignment to constant variable` error after writing the files
  (reassignment of a `const`; files were written, the success path was not).
- Added `npm test`: runs the real extension command against a stubbed
  vscode API (the test that should have shipped with 1.1.0).

## 1.1.0

- Also output `<project>.uml.png` (2x raster; `@resvg/resvg-wasm`, bundled
  Liberation Sans fonts, no native modules).
- Layout now uses the real Graphviz engine (`viz-global.js`, shipped with
  `@plantuml/core`) instead of the Smetana fallback, fixing clipped text
  and undersized class boxes.

## 1.0.2

- Fix: rendering failed under extension hosts whose Node defines
  `navigator` as a getter-only property (VSCodium 1.10x).

## 1.0.1

- Republish: version 1.0.0 was registered on Open VSX before the publisher
  agreement was signed and left inactive. Content unchanged.

## 1.0.0

- Parse C++ sources and render UML class diagrams fully offline (bundled
  parser and `@plantuml/core` engine; no Nix, Java, or network).
- Right-click a folder in the Explorer, or run
  `UML: Generate UML Class Diagram` from the command palette.
- Save-location picker with defaults, recently used directories, keyboard
  path entry, and native file browser.
- Outputs `<project>.uml.puml` (PlantUML source) and `<project>.uml.svg`.
