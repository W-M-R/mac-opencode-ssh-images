#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { validateHost } from '../src/transport.mjs';
import { service, removeLoginAgent } from './bridge-service.mjs';
import { installSSHStartup } from './ssh-setup.mjs';

export function validateSetupArgs(args) {
  if (args.length > 1) throw new Error('Usage: bash setup.sh [SSH_ALIAS]');
  if (args.length) validateHost(args[0]);
}

function script(name, args = []) {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL(name, import.meta.url)), ...args], { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${name} failed. Setup stopped; review the error above and retry.`);
}

async function main() {
  const args = process.argv.slice(2);
  validateSetupArgs(args);
  if (process.platform !== 'darwin' || process.env.SSH_CONNECTION) throw new Error('Run setup on your local Mac, not over SSH.');
  if (Number(process.versions.node.split('.')[0]) < 22) throw new Error('Node.js 22+ is required.');
  let host = args[0];
  if (!host) {
    try { host = JSON.parse(await readFile(join(homedir(), '.config/mac-opencode-ssh-images/settings.json'), 'utf8')).host; }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  if (!host && process.stdin.isTTY) {
    const input = createInterface({ input: process.stdin, output: process.stdout });
    try { host = (await input.question('SSH alias (for example ubuntu): ')).trim(); }
    finally { input.close(); }
  }
  if (!host) throw new Error('Specify your SSH alias: bash setup.sh ubuntu');
  validateHost(host);
  if (host.includes('@')) throw new Error('Use an SSH Host alias for automatic startup, not user@host.');
  console.log(`[1/3] Installing remote plugin and local upload command for ${host}…`);
  script('./install.mjs', [host]);
  console.log('[2/3] Building and installing the Mac paste bridge…');
  script('./install-bridge.mjs', [host, '--build-only']);
  console.log('[3/3] Configuring SSH-triggered startup (no login startup)…');
  await installSSHStartup(host);
  await removeLoginAgent();
  await service('start');
  spawnSync('/usr/bin/open', ['x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility']);
  console.log(`\nInstallation complete; image paste is not yet verified. Two manual steps remain:
1. In System Settings → Privacy & Security → Accessibility, add/enable:
   ${join(homedir(), 'Applications/Mac OpenCode Images.app')}
   If an old entry remains but permission is ineffective, remove it and add the installed app again.
   After granting permission, run: bash setup.sh --start
2. Connect VS Code to ${host}, run OpenCode, and rename its terminal tab to OpenCode if needed.

Copy a screenshot with Ctrl+Shift+Cmd+4, focus the OpenCode input, then Cmd+V.
No messages are sent automatically. Ordinary text paste is unchanged.
Status: bash setup.sh --status
Stop now: bash setup.sh --stop
Future SSH connections start the bridge automatically; it exits after 5 minutes without matching SSH connections.
Existing VS Code SSH connections must reconnect to trigger startup. No system login item is installed.
Fallback: ~/.local/bin/mac-opencode-ssh-images
No end-to-end paste test or model request was performed by setup.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
