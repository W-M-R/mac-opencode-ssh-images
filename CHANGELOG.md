# Changes and validation record

## Unreleased — SSH-triggered lifecycle

- Replaced login startup with an idempotent, backed-up SSH LocalCommand block, validated through `ssh -G`; conflicting existing settings are refused.
- Manual SSH and VS Code Remote SSH connections to the configured alias request a detached bridge. Internal upload/setup SSH disables LocalCommand to prevent recursive activation.
- The native bridge uses a private flock for single-instance operation and checks matching SSH destinations every 30 seconds; it exits after five minutes without connections. It follows SSH lifetime, not remote OpenCode lifetime.
- Setup removes only this tool's owned old LaunchAgent. Manual start/stop/status now operate on the actual bridge process without creating login items.
- Development signing is attempted when a local identity exists, with bounded fallback to ad-hoc; Accessibility approval is never bypassed or guaranteed to persist.
- Verified on the developer Mac: setup removes the old login plist, Apple Development signing succeeds, the bridge reports ready, and a new real SSH connection restarts a stopped bridge. Five-minute automatic exit and post-update VS Code screenshot paste remain to be manually verified.

## Unreleased — One-command setup

- Added root `setup.sh`: local Mac dependency checks, saved/interactive SSH alias, remote plugin installation, local bridge installation and user LaunchAgent login startup.
- Added bridge service start/stop/status commands and private local logs. Authorization remains manual; no permission bypass or automatic message submission.
- Bridge builds into a staging bundle and verifies signatures before stopping the old process and replacing the installed app; installation failures restore the previous bundle.
- VS Code Remote SSH user confirmed direct screenshot paste works after starting the bridge and identifying the OpenCode terminal. This is not a claim that Orca/Kitty or model vision were verified.
- LaunchAgent has no KeepAlive restart loop: after granting Accessibility, run the start command once.
- Actual `bash setup.sh ubuntu` installed successfully on the developer Mac and exited the old detached bridge. LaunchAgent loaded, but the new app required Accessibility approval; service log reported this explicitly. Login-after-reboot and post-authorization paste are not yet retested.

## 0.2.0 — Automatic setup, repair and experimental direct paste

### Saved implementation

- Mac clipboard-to-SSH uploader with `--file`, `--no-copy`, default host and `--path` modes.
- Python receiver with size limits, private new files and collision protection.
- OpenCode V2 server prompt hook for the legacy explicit image marker workflow.
- Remote installer preserving JSONC comments and existing settings with backups.
- Local short-command installer and experimental ad-hoc signed Accessibility bridge.
- Direct paste bridge uploads PNG and pastes its remote path rather than requesting a remote clipboard read.
- VS Code Accessibility ancestry limit increased from 15 to 64; actual inspected window was 37 levels deep.
- One-command local repair with `--check`, backups and repeat-safe edits.

### Diagnosed failures

1. **Clipboard read is not supported on this system**: forwarding Cmd+V to OpenCode's Ctrl+V is not a valid SSH
   solution. The remote process cannot necessarily read the Mac clipboard. Removed the VS Code full-screen
   `sendSequence` override and preserved terminal text paste.
2. **Kitty Invalid key mapping**: `title:(?i)opencode` fails Kitty's search-expression parser. Replaced with
   `title:[Oo][Pp][Ee][Nn][Cc][Oo][Dd][Ee]`; verified both match expression and map parsing.
3. **Bridge not intercepting VS Code**: a 15-level ancestry scan never reached the SSH window at depth 37.
   Extended scanning and read the containing window directly. Identity diagnosis succeeded.
4. **Bridge stopped after tool timeout**: interactive tool lifetime is unsuitable for a persistent process.
   Local detached launch was used during development. No automatic login item has been installed.
5. The reported "page jump" screenshot showed Kitty's invalid-map error page, not proof of an OpenCode
   session redirect. Do not infer a session-switch cause from this screenshot.

### Actually verified

- Standalone local OpenCode 2.4.1, a generated test PNG in the Mac clipboard, and Ctrl+V produced `[Image 1]`
  in the prompt. No Enter, model call or private screenshot was used; clipboard restored if unchanged.
- Node automated tests, TypeScript checks and Swift bridge type checking.
- Remote OpenCode V2 plugin listing showed the server plugin active during setup.
- Kitty corrected expression matches `OpenCode` and `opencode`, not `zsh`.
- VS Code focused terminal/window labels matched OpenCode and the configured host after ancestry correction.

### Not verified / experimental

- Seamless Cmd+V → SSH upload → native draft attachment across all three terminal applications.
- Actual provider vision input and draft preservation under concurrent window/tab changes.
- Synthetic Cmd+V and one-second clipboard restoration are timing-sensitive.
- Kitty forwarding Ctrl+V fixes local OpenCode only; SSH still requires an image transport mechanism.
- The experimental bridge was stopped while investigating unexpected behavior. Local repairs never start it.

The GitHub project must not describe these unverified paths as fully supported.

## 0.1.0

- Initial explicit UUID image-marker bridge and seven automated tests.
- Renamed project/repository to `mac-opencode-ssh-images`; retained marker and cache names for compatibility.
