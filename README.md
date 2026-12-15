# mac-opencode-ssh-images

A minimal **macOS clipboard → SSH → OpenCode image attachment** bridge.

**Status:** the explicit marker workflow is implemented; seamless SSH Cmd+V is experimental and
not end-to-end validated. See [CHANGELOG.md](CHANGELOG.md) for what was actually tested.

## One-command local repair

```sh
node bin/repair.mjs --check
node bin/repair.mjs
```

Repairs this project's invalid Kitty mapping, removes only its known unsafe VS Code Ctrl+V
forwarding rules, and enables local OpenCode image preview/default paste bindings. Existing
custom shortcuts and unrelated settings are preserved. Modified files are backed up beside
the originals; rerunning is safe. Kitty is hot-reloaded when changed. Missing Kitty/VS Code
files are skipped. VS Code JSONC is conservatively refused, not rewritten.

**It does not start the bridge, access the clipboard, change a remote host or certify SSH paste.**
Restore using the exact backup path printed by the tool, after reviewing intervening edits:
`cp "EXACT_BACKUP_PATH" "ORIGINAL_PATH"`. Kitty local image paste uses Cmd+V forwarding to
OpenCode's native Ctrl+V only in matching OpenCode windows; normal shell paste is unchanged.
Remote OpenCode may still reject clipboard reads. Do not add the removed VS Code forwarding
mapping back as an SSH fix.

Works independently of Orca, VS Code and Kitty: no editor extension, background daemon,
public listener, or OpenCode core patch. This is a third-party project, not an official OpenCode plugin.

## How it works

1. Run the uploader **on your Mac**, not inside the remote SSH shell.
2. It reads the clipboard image, converts it to PNG and uploads it over SSH.
3. It prints a unique `[[ssh-image:...]]` marker.
4. Paste the marker and your question into remote OpenCode and send normally.
5. The server plugin replaces the marker with an **inline PNG attachment** before message admission.

The plugin does not modify the TUI draft or automatically send a message. An image chip is not
shown before submission: this deliberately uses OpenCode's public prompt hook rather than private UI internals.

## Requirements

- Mac uploader: Node.js 22+, Swift (Xcode Command Line Tools), and OpenSSH.
- Remote: OpenCode **V2 with `@opencode/plugin` prompt hooks** (SDK typechecked against 2.4.1), Python 3.8+.
- Working SSH key/agent authentication and a verified host key. Password prompts are intentionally disabled.
- An OpenCode model that accepts images.

OpenCode V1 is not supported. Later V2 releases may require compatibility updates.

## Install

### Direct Cmd+V bridge (experimental)

The macOS bridge aims to make **copy image → Cmd+V in a remote OpenCode terminal** automatic:
it uploads the image, then pastes the actual remote PNG path. OpenCode 2.4.1's native
file-path paste handler reads that file into a draft image attachment; no marker hook is needed.

After SSH and the local default host are configured:

```sh
node bin/install-bridge.mjs
```

This builds an ad-hoc signed `~/Applications/Mac OpenCode Images.app`, stores private settings
outside the repository, and opens the app. **You must grant Accessibility permission yourself**
in macOS System Settings, then reopen the app. No login item is installed.

The bridge only intercepts image Cmd+V when Accessibility labels identify all of:
a terminal, OpenCode, and the configured SSH alias. It fails closed otherwise, so terminal
accessibility differences may prevent activation. VS Code, Kitty and Orca are intended targets,
not yet end-to-end verified supported clients. It checks window and focus during upload and
cancels insertion if either changes. Ordinary text paste passes through. Clipboard content is
temporarily replaced with the uploaded path and restored after one second unless changed.

Limitations: one configured SSH alias, Cmd+V only, no right-click paste, and UI permissions
required. The bridge sees key events to recognize Cmd+V but does not record keys; it does not
poll image contents or clipboard changes in the background. It does not auto-submit prompts.
An uploaded file can remain cached even when insertion is cancelled. In-app tab changes not
reflected in Accessibility cannot be fully detected. Do not use it for multiple remote hosts
or terminals whose identity cannot be confirmed. Native attachment insertion and clipboard
restoration timing require manual validation after permission is granted.

This mode is experimental, not a claim that seamless paste is already validated in all clients.

### Automatic setup (recommended)

On your Mac, after cloning this repository:

```sh
node bin/install.mjs YOUR_SSH_ALIAS
```

This checks remote OpenCode V2, clones the plugin if absent, merges the plugin into remote
JSON/JSONC configuration with a backup, and creates a local short command and default SSH host.
It keeps existing checkouts without pulling or overwriting them. It never reads the clipboard.
Run it again safely with the same host. Conflicting local launchers/hosts or ambiguous remote
configuration cause an error rather than being silently overwritten. Review this repository's
code before running: the installer explicitly executes its setup script on your remote host.

Then copy a screenshot with **Ctrl+Shift+Cmd+4**, run:

```sh
~/.local/bin/mac-opencode-ssh-images
```

The upload marker is copied automatically. Paste into OpenCode, add a question and send.
If `~/.local/bin` is already on PATH, just run `mac-opencode-ssh-images`.
No shell configuration is edited. Local defaults are stored outside the repository at
`~/.config/mac-opencode-ssh-images/settings.json`; they contain the SSH alias, not credentials.
Do not commit that private settings file. Use `--no-copy` to leave the clipboard unchanged.

If the remote plugin was already configured manually, `node bin/install.mjs YOUR_SSH_ALIAS --local-only`
sets up only the local launcher and default host.

### Manual setup

On your Mac:

```sh
git clone https://github.com/W-M-R/mac-opencode-ssh-images.git
cd mac-opencode-ssh-images
node bin/upload.mjs --help
```

On the remote machine, clone the same repository into a persistent directory:

```sh
git clone https://github.com/W-M-R/mac-opencode-ssh-images.git ~/mac-opencode-ssh-images
```

Add the local plugin directory to the remote `~/.config/opencode/opencode.json` (or existing JSONC
configuration). **Merge this entry; do not replace unrelated settings.** Use the actual absolute path:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["/home/YOUR_USER/mac-opencode-ssh-images"]
}
```

OpenCode resolves `@opencode/plugin` at runtime. No `npm install` is required for normal use.
V2 watches configuration; use `/reload` if needed. The uploader does not edit configuration; the optional installer above does.

## Use

Copy a screenshot with **Ctrl+Shift+Cmd+4**, then run this in a **local Mac terminal**:

```sh
node /path/to/mac-opencode-ssh-images/bin/upload.mjs YOUR_SSH_ALIAS
```

Copy the printed marker, then in remote OpenCode type:

```text
[[ssh-image:THE-PRINTED-UUID]] Explain this screenshot.
```

Press Enter when ready. Use the marker exactly as printed. Multiple images can be uploaded separately
and referenced together (at most four markers per message).

To copy the marker directly to the Mac clipboard after a successful upload:

```sh
node /path/to/mac-opencode-ssh-images/bin/upload.mjs YOUR_SSH_ALIAS | pbcopy
```

The uploader now copies the marker automatically on macOS, so the `pbcopy` pipe is optional.
This intentionally replaces the clipboard image with the marker text. Use `--no-copy` to leave it unchanged.

Or upload a saved PNG (also works from Linux with Node.js):

```sh
node bin/upload.mjs YOUR_SSH_ALIAS --file /path/to/image.png
```

Use an SSH config alias for custom ports, ProxyJump, IPv6 or identity files.

## Privacy and limits

- Clipboard is read only when you explicitly run the uploader; no monitoring or telemetry.
- PNG files only, at most 10 MiB each. Clipboard images are converted to PNG.
- SSH uses normal user configuration, `BatchMode=yes`, and host-key verification. No credentials are stored.
- Remote files live in `~/.cache/opencode-ssh-image/`, with private permissions on newly created files/directories.
- The cache directory and `[[ssh-image:...]]` markers retain their original names for compatibility.
- Uploaded images are retained so retries and repeated markers work. Remove individual images after use;
  deleting them prevents future submission of those markers. Already admitted inline attachments remain in OpenCode history.
- Files are attached only to messages containing an explicit UUID marker; the plugin never selects a "latest image"
  or guesses a session. Use the intended SSH host and paste into the intended session.
- Missing/invalid images fail submission instead of silently sending a filename. Symlink files and path traversal
  markers are rejected. PNG magic is checked; full decoding and model compatibility are handled by OpenCode/provider.
- As with any image input, the image is sent to the selected model provider when you submit.

## Development and validation

```sh
npm ci --ignore-scripts
npm test
npm run typecheck
swiftc -typecheck bin/clipboard.swift
```

Tests cover inline attachment bytes, existing attachment/mention preservation, duplicate markers,
invalid IDs, symlinks, size limits, receiver collision handling, and uploader success/failure through a mocked SSH executable.
No real remote host or model is accessed by tests. Three-terminal visual validation and a real provider request
are manual checks, not claims made by these tests.

The pinned OpenCode SDK is a development-only dependency with a large transitive tree; inspect
`npm audit` before development. Runtime bridge code uses only Node built-ins, macOS AppKit and Python's standard library.

## Troubleshooting

- **No image in clipboard:** use the screenshot shortcut above, or `--file` with a PNG.
- **SSH failed:** verify the alias works in a normal local terminal with key/agent authentication.
- **Swift unavailable:** install Xcode Command Line Tools or use `--file`.
- **Marker stays as plain text:** verify V2 and plugin configuration on the server running the session.
- **Image not found:** ensure uploader and OpenCode refer to the same host and remote user.
- **Model rejects image:** select a vision-capable model; this bridge cannot add vision support to a text-only model.

## License

MIT.
