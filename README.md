# opencode-open-directory

A native OpenCode V2 TUI plugin that opens the current session's project
folder in the OS file manager.

## What it is

OpenCode V2 already offers **Open folder** (`location.open`, "in system file
manager") inside its Working directory menu. That entry is mouse-only: it has
no Ctrl+P palette entry, keybind ID or slash command. This plugin adds a
native `/reveal` slash command and a Ctrl+P palette entry for the same action.
It does not add a new capability; it makes the existing one keyboard-first. It
is a TUI plugin command, not a Markdown prompt command, so it makes no model
turn.

## Install

Local discovery: OpenCode scans `.opencode/plugins/open-directory/` and loads
`tui.ts` automatically. This repository is already set up this way.

Global (local clone): add the absolute path of this repository's plugin
directory to `~/.config/opencode/cli.json`:

```json
{ "plugins": ["/absolute/path/to/OpenDirectory/.opencode/plugins/open-directory"] }
```

The plugin files import from the repository's `src/` through relative paths, so
this keeps those imports intact and the clone must stay in place.

Published: a later install will register the package in `cli.json` as
`"plugins": ["opencode-open-directory"]`. It is not published to npm yet. To
make a fully self-contained copy, use that published install.

## Usage

- `/reveal` opens the current session's project folder.
- `/reveal <path>` opens a path resolved against the project folder. A leading
  `~` expands to the home directory.
- `Ctrl+P` shows the entry "Reveal project folder in file manager".

There are no aliases. `/reveal` is the only command.

## Platform

| Platform | Opener | Behavior |
| --- | --- | --- |
| macOS | `open` | Folder passed as one argument |
| Windows | `explorer.exe` | Folder passed as one argument |
| Linux | `xdg-open` | Used when `DISPLAY` or `WAYLAND_DISPLAY` is set |
| WSL | `explorer.exe` | Path converted with `wslpath -w` |
| Headless | none | Warning toast with the path; nothing is spawned |

## Verification

- Linux: verified end-to-end in a fresh private TUI with a stubbed opener. The
  command appears and the opener receives the exact path.
- macOS and Windows: implemented and unit-tested through injected platform
  selection. They have not been run on those operating systems.
- Headless: unit-tested; nothing is spawned.
- A CI matrix (ubuntu, macos and windows on Node 22 and 24) is defined in
  `.github/workflows/test.yml` but has not run, because there is no remote
  repository yet.

## Security

The folder is passed to the opener as a single element of an argument array,
never through a shell, so spaces and shell metacharacters are not interpreted.
The opener is detached with stdio ignored and unref'd, and its exit code is
ignored. The plugin has no telemetry.

## Development

Requires Node 18 or newer. There are no dependencies.

```sh
node --test test/
```

The suite has 21 tests and is written to run on Linux, macOS and Windows.

## License

MIT. See [LICENSE](LICENSE).
