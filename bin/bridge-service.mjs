#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, readFile, lstat, unlink } from 'node:fs/promises';
import { openSync, closeSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const LABEL = 'io.github.w-m-r.mac-opencode-ssh-images';

export function bridgePIDs(home = homedir()) {
  const executable = join(home, 'Applications/Mac OpenCode Images.app/Contents/MacOS/PasteBridge');
  const result = spawnSync('/bin/ps', ['-axo', 'uid=,pid=,comm='], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error('Could not inspect bridge processes.');
  return result.stdout.split('\n').flatMap(line => {
    const match = line.trim().match(/^(\d+)\s+(\d+)\s+(.+)$/);
    return match && Number(match[1]) === process.getuid() && match[3] === executable ? [Number(match[2])] : [];
  });
}

export async function removeLoginAgent() {
  const target = `gui/${process.getuid()}/${LABEL}`;
  const plist = join(homedir(), 'Library/LaunchAgents', LABEL + '.plist');
  try {
    if (!(await lstat(plist)).isFile()) throw new Error('Old LaunchAgent is not a regular file.');
    const original = await readFile(plist, 'utf8');
    if (!original.includes(`<key>Label</key><string>${LABEL}</string>`)) throw new Error('Existing LaunchAgent is not owned by this tool.');
    const loaded = spawnSync('/bin/launchctl', ['print', target], { encoding: 'utf8' });
    if (loaded.status === 0) {
      const stop = spawnSync('/bin/launchctl', ['bootout', target], { encoding: 'utf8' });
      if (stop.status !== 0) throw new Error('Could not unload old login agent: ' + stop.stderr.trim());
    }
    await unlink(plist);
    console.log('Removed this tool’s previous login startup.');
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
}

export async function service(action) {
  if (process.platform !== 'darwin') throw new Error('The bridge requires macOS.');
  if (!['start', 'stop', 'status'].includes(action)) throw new Error('Usage: node bin/bridge-service.mjs start|stop|status');
  const pids = bridgePIDs();
  if (action === 'status') {
    console.log(pids.length ? `Bridge: running (PID ${pids.join(', ')})` : 'Bridge: not running');
    console.log('Log: ' + join(homedir(), '.config/mac-opencode-ssh-images/bridge.log'));
    console.log('Starts on configured SSH connections, not on system login.');
    return;
  }
  if (action === 'stop') {
    for (const pid of pids) {
      try { process.kill(pid, 'SIGTERM'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
    }
    return;
  }
  if (pids.length) { console.log('Bridge already running.'); return; }
  const directory = join(homedir(), '.config/mac-opencode-ssh-images');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const fd = openSync(join(directory, 'bridge.log'), 'a', 0o600);
  try {
    const child = spawn(join(homedir(), 'Applications/Mac OpenCode Images.app/Contents/MacOS/PasteBridge'), [], {
      detached: true, stdio: ['ignore', fd, fd],
    });
    await new Promise((resolve, reject) => { child.once('spawn', resolve); child.once('error', reject); });
    child.unref();
    console.log('Bridge launch requested. Accessibility approval may still be required.');
  } finally { closeSync(fd); }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  service(process.argv[2]).catch(error => { console.error(error.message); process.exitCode = 1; });
}
