#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile, lstat, copyFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const LABEL = 'io.github.w-m-r.mac-opencode-ssh-images';

export function escapeXML(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
}

export function launchAgent(home) {
  const executable = join(home, 'Applications/Mac OpenCode Images.app/Contents/MacOS/PasteBridge');
  const log = join(home, '.config/mac-opencode-ssh-images/bridge.log');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>${LABEL}</string>
<key>ProgramArguments</key><array><string>${escapeXML(executable)}</string></array>
<key>RunAtLoad</key><true/>
<key>LimitLoadToSessionType</key><string>Aqua</string>
<key>StandardOutPath</key><string>${escapeXML(log)}</string>
<key>StandardErrorPath</key><string>${escapeXML(log)}</string>
</dict></plist>
`;
}

function run(args) {
  const result = spawnSync('/bin/launchctl', args, { encoding: 'utf8', timeout: 10000 });
  if (result.error) throw result.error;
  return result;
}

export async function service(action) {
  if (process.platform !== 'darwin') throw new Error('The bridge service requires macOS.');
  const home = homedir();
  const target = `gui/${process.getuid()}/${LABEL}`;
  const plist = join(home, 'Library/LaunchAgents', LABEL + '.plist');
  if (action === 'status') {
    const result = run(['print', target]);
    if (result.status !== 0) { console.log('Bridge service is not loaded. Run bash setup.sh.'); return; }
    const state = result.stdout.match(/\bstate = ([^\n]+)/)?.[1];
    const pid = result.stdout.match(/\bpid = (\d+)/)?.[1];
    console.log(`Bridge service: ${state ?? 'loaded'}${pid ? ` (PID ${pid})` : ''}`);
    console.log('Log: ' + join(home, '.config/mac-opencode-ssh-images/bridge.log'));
    if (!pid) console.log('Check Accessibility authorization, then run: bash setup.sh --start');
    return;
  }
  if (action === 'stop') {
    if (run(['print', target]).status === 0) {
      const result = run(['bootout', target]);
      if (result.status !== 0) throw new Error('Could not stop bridge service: ' + result.stderr.trim());
    }
    return;
  }
  if (action !== 'start') throw new Error('Usage: node bin/bridge-service.mjs start|stop|status');
  const contents = launchAgent(home);
  try {
    const stat = await lstat(plist);
    if (!stat.isFile()) throw new Error('LaunchAgent must be a regular file; refusing to overwrite.');
    const original = await readFile(plist, 'utf8');
    if (!original.includes(`<key>Label</key><string>${LABEL}</string>`)) throw new Error('Existing LaunchAgent is not owned by this tool.');
    if (original !== contents) await copyFile(plist, plist + '.backup-' + Date.now());
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  await mkdir(join(home, 'Library/LaunchAgents'), { recursive: true });
  await mkdir(join(home, '.config/mac-opencode-ssh-images'), { recursive: true, mode: 0o700 });
  await writeFile(plist, contents, { mode: 0o600 });
  if (run(['print', target]).status !== 0) {
    const result = run(['bootstrap', `gui/${process.getuid()}`, plist]);
    if (result.status !== 0) throw new Error('Could not load bridge service: ' + result.stderr.trim());
  } else {
    const result = run(['kickstart', '-k', target]);
    if (result.status !== 0) throw new Error('Could not start bridge service: ' + result.stderr.trim());
  }
  console.log('Bridge service launch requested; login startup enabled. Check bash setup.sh --status after Accessibility approval.');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  service(process.argv[2]).catch(error => { console.error(error.message); process.exitCode = 1; });
}
