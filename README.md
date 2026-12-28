# uml-vscode

VSCodium / VS Code extension: right-click a project folder in the Explorer,
pick **Generate UML Class Diagram**, and get `<project>.uml.puml` plus
`<project>.uml.png` — classes, visibility, inheritance, aggregation with
multiplicities, namespaces, and an embedded symbol legend.

The diagram generator is the [uml-flake](https://github.com/carlw36/uml-flake)
Nix package (hpp2plantuml + PlantUML + Graphviz, no Java or pip needed). The
extension does not bundle it; it runs it through Nix, pinned to an exact
commit.

Requirements: Nix with flakes enabled, git with GitHub access to the private
tool repository (GitHub CLI `gh auth login`, a credential store, or an SSH
key).

## Install

```bash
codium --install-extension uml-flake-vscode-0.2.0.vsix
# or: VS Code: Extensions view -> ... -> Install from VSIX
```

## Use

1. Right-click a project folder in the Explorer (or run
   `UML: Generate UML Class Diagram` from the command palette and pick a
   folder).
2. Choose where to save: sensible defaults (project parent, workspace
   folder, recently used), **Type a path…** for keyboard entry with
   validation, or **Browse…** for the native file explorer. The pick list is
   skipped if `uml.outputDirectory` is set.
3. Success notification with **Open Diagram**; the **UML Diagram** output
   channel shows the exact command and all tool output.

## How updating works

The extension pins the diagram tool to a commit SHA the first time it runs
and never moves that pin on its own: every diagram is reproducible and works
offline from the Nix store once built.

```
UML: Update Diagram Tool (verified, safe)
```

This command queries the tool repository's current head, asks for
confirmation, **builds the new revision first**, and only moves the pin when
the build succeeds. On any failure the previous pin stays active. If you set
`uml.revision` explicitly, that value always wins and auto-updates are
ignored.

## Settings

| Setting | Default | Meaning |
| --- | --- | --- |
| `uml.repoUrl` | `git+https://github.com/carlw36/uml-flake` | Flake reference of the tool |
| `uml.revision` | *(empty)* | Manual commit pin; empty = extension-managed |
| `uml.outputDirectory` | *(empty)* | Output location; empty = parent of the project |

## Development

```bash
npx @vscode/vsce package      # builds the .vsix
```
