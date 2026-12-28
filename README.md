# UML Class Diagram for C++

Right-click any project folder in the Explorer and get a UML class diagram
generated from the actual C++ sources. No Nix, no Java, no external servers:
the C++ parser and the PlantUML rendering engine (`@plantuml/core`, the
official engine compiled to JavaScript) are bundled in the extension.

## What it produces

For a folder `myproj` it writes:

- `myproj.uml.puml` — the PlantUML source (editable, diffable, re-renderable)
- `myproj.uml.svg` — the rendered diagram, vector
- `myproj.uml.png` — the same diagram rasterized at 2x

The diagram includes:

- classes and structs with members and visibility (`+`, `-`, `#`)
- abstract classes (pure virtual methods) shown as `abstract`
- `{static}`, `{query}` (const) and return types on methods
- inheritance arrows, resolved across namespaces
- aggregation arrows with multiplicity (`Engine "3" o-- Sprite`) when a class
  holds members of another class (direct, by pointer, or through `unique_ptr`
  / `shared_ptr` / `typedef` aliases)
- namespace boxes
- an embedded legend

Scanned files: `.h`, `.hpp`, `.hh`, `.cpp`, `.cc`, `.cxx`, anywhere in the
folder tree; `build`, `_build`, `.git`, `node_modules`, `examples`,
`third_party` and `vendor` directories are skipped.

## Use

1. Right-click a project folder in the Explorer (or run
   `UML: Generate UML Class Diagram` from the command palette and pick a
   folder).
2. Choose where to save: sensible defaults (project parent, workspace
   folder, recently used), **Type a path…** for keyboard entry with
   validation, or **Browse…** for the native file explorer. The pick list is
   skipped if `uml.outputDirectory` is set.
3. Success notification with **Open Diagram**; the **UML Diagram** output
   channel lists every file that was parsed and both files written.

The first generation loads the rendering engine (a few seconds); later runs
are fast.

## Install

From the VSIX:

```sh
codium --install-extension uml-cpp-class-diagram-1.0.0.vsix   # VSCodium
code --install-extension uml-cpp-class-diagram-1.0.0.vsix     # VS Code
```

Or Extensions view → `...` → **Install from VSIX…**

## Build from source

```sh
npm install
node scripts/test-local.js /path/to/a/cpp/project   # parse + render smoke test
npx @vscode/vsce package                              # produces the .vsix
```

## Limitations

- Parses C++ with a purpose-built parser (no compiler frontend), so heavily
  macro-generated code can confuse it. The `.uml.puml` source is always
  written, so wrong output is easy to diagnose.
- PNG text is set in the bundled Liberation Sans (metric-compatible with
  Arial); the SVG inherits the system font of whatever views it.
