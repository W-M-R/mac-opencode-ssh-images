#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { readFile, mkdir, writeFile, lstat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateHost, quoteShell } from '../src/transport.mjs';

async function main() {
  const args = process.argv.slice(2);
  if (!args.length || args.includes('--help')) {
    console.log('Usage: node bin/install.mjs <ssh-host> [--local-only]\nConfigures the remote plugin and a local short command; never reads the clipboard.');
    return;
  }
  if (process.platform !== 'darwin') throw new Error('Run this installer on your Mac.');
  if (args.length > 2 || (args.length === 2 && args[1] !== '--local-only')) throw new Error('Invalid arguments.');
  const host = args[0];
  validateHost(host);
  const directory = join(homedir(), '.config', 'mac-opencode-ssh-images');
  const settings = join(directory, 'settings.json');
  const launcher = join(homedir(), '.local', 'bin', 'mac-opencode-ssh-images');
  const node = process.execPath;
  const upload = fileURLToPath(new URL('./upload.mjs', import.meta.url));
  const script = `#!/bin/sh\nexec ${quoteShell(node)} ${quoteShell(upload)} "$@"\n`;
  try {
    const stat = await lstat(launcher);
    if (!stat.isFile() || await readFile(launcher, 'utf8') !== script) throw new Error(`Existing command would be overwritten: ${launcher}`);
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  try {
    const stat = await lstat(settings);
    if (!stat.isFile()) throw new Error('Settings file must not be a symlink.');
    const old = JSON.parse(await readFile(settings, 'utf8'));
    if (old.host !== host) throw new Error('Default host already set to another destination; refusing to change it silently.');
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (!args.includes('--local-only')) {
    const python = await readFile(new URL('./setup-remote.py', import.meta.url), 'utf8');
    const result = spawnSync('ssh', ['-T', '-o', 'PermitLocalCommand=no', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', host, 'python3 -'],
      { input: python, stdio: ['pipe', 'inherit', 'inherit'], timeout: 120000 });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error('Remote setup failed. No local defaults changed.');
  }
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(settings, JSON.stringify({ host }) + '\n', { mode: 0o600 });
  await mkdir(join(homedir(), '.local', 'bin'), { recursive: true });
  await writeFile(launcher, script, { mode: 0o755 });
  console.log('Installed. Copy a screenshot, then run: mac-opencode-ssh-images');
  console.log('If not on PATH, run: ~/.local/bin/mac-opencode-ssh-images');
  console.log('Default host is stored only locally, never inside the repository.');
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
