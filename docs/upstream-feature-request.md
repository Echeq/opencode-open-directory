[FEATURE]: Make the existing "Open folder" action available as a command (palette and keybind)

- [x] I have verified this feature hasn't been suggested before.

**Problem**

In the V2 TUI, `location.open` exists only as an option in the Working directory dialog, reached by clicking the working-directory label in the prompt footer. It is not a registered command: no palette entry, no keybind ID, no slash command. In `working_directory.rs` the ids `location.copy`, `location.open` and `session.move` are SelectOption values, and the only TuiCommand there is `workspace.directory`; registered commands elsewhere use `.palette()` and `.slash()`. The action exists, the wiring does not.

**Ask**

Register `location.open` as a regular command ID so it appears in Ctrl+P and can be bound in `cli.json`. Keep the menu entry. Optionally add a slash command such as `/reveal`. Do not alter behavior or openers.

**Why this belongs in OpenCode**

The action, openers and headless behavior already exist. This is a small wiring and discoverability fix for a keyboard-first TUI: no model turn, no new dependency.

**Scope**

Explicitly out of scope: a folder picker, changing the session working directory (`/cd`, `/move`), worktrees, and the link-handler API. #42624 is the PR that introduced the "Copy path / Open folder / Move session" menu and the `location.open` option value. #66419 asks for a folder picker or clearer wording; the "Reveal folder" rename is an unmerged compare branch. #58682 is the directory browser that switches the session location. #66774 asks to make the working-directory context menu extensible through a plugin API; this request is narrower: register the existing entry as a command, palette entry and keybind, plus optional slash command.

**Evidence**

A standalone TUI plugin prototype with 21 unit/integration tests implements the same behavior as `/reveal` plus a palette entry. I verified it end to end on Linux in a fresh private TUI: the command appears and the opener receives the exact path. macOS and Windows are unit-tested, pending CI or manual smoke. The repository can be shared on request.

I can send a small PR to packages/tui after design approval.
