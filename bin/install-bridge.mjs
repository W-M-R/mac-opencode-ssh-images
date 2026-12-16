#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile, access, mkdtemp, rename, rm, lstat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateHost } from '../src/transport.mjs';
import { service, removeLoginAgent } from './bridge-service.mjs';

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help')) { console.log('Usage: node bin/install-bridge.mjs [ssh-alias] [--build-only]\nBuilds and installs the local Accessibility bridge; does not read the clipboard.'); return; }
  const buildOnly = args.includes('--build-only');
  if (buildOnly) args.splice(args.indexOf('--build-only'), 1);
  if (process.platform !== 'darwin' || args.length > 1) throw new Error('Run on macOS with zero or one SSH alias.');
  const directory = join(homedir(), '.config/mac-opencode-ssh-images');
  const host = args[0] ?? JSON.parse(await readFile(join(directory, 'settings.json'), 'utf8')).host;
  validateHost(host);
  const app = join(homedir(), 'Applications/Mac OpenCode Images.app');
  let existing = false;
  try {
    if (!(await lstat(app)).isDirectory()) throw new Error('Existing app is not a directory.');
    existing = true;
    const plist = await readFile(join(app, 'Contents/Info.plist'), 'utf8');
    if (!plist.includes('io.github.w-m-r.mac-opencode-ssh-images')) throw new Error('Existing app is not this bridge; refusing to overwrite.');
  } catch (error) { if (error.code !== 'ENOENT' || existing) throw error; }
  await mkdir(join(homedir(), 'Applications'), { recursive: true });
  const staging = await mkdtemp(join(homedir(), 'Applications/.mac-images-build-'));
  const newApp = join(staging, 'Mac OpenCode Images.app');
  const contents = join(newApp, 'Contents');
  let rollback;
  let installed = false;
  try {
  await mkdir(join(contents, 'MacOS'), { recursive: true });
  const build = spawnSync('/usr/bin/swiftc', ['-swift-version', '5', '-O', fileURLToPath(new URL('../native/PasteBridge.swift', import.meta.url)), '-o', join(contents, 'MacOS/PasteBridge')], { stdio: 'inherit' });
  if (build.status !== 0) throw new Error('Swift build failed.');
  await writeFile(join(contents, 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>io.github.w-m-r.mac-opencode-ssh-images</string>
<key>CFBundleName</key><string>Mac OpenCode Images</string>
<key>CFBundleExecutable</key><string>PasteBridge</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
<key>LSUIElement</key><true/>
</dict></plist>
`);
  const identities = spawnSync('/usr/bin/security', ['find-identity', '-v', '-p', 'codesigning'], { encoding: 'utf8', timeout: 10000 });
  const identity = identities.stdout?.match(/\b([A-F0-9]{40})\s+"Apple Development:[^"]+"/)?.[1];
  let sign;
  if (identity) {
    sign = spawnSync('/usr/bin/codesign', ['--force', '--sign', identity, newApp], { encoding: 'utf8', timeout: 15000 });
    if (sign.status === 0) console.log('Signed with your Apple Development identity; Accessibility approval may be retained, but is not guaranteed.');
    else console.log('Development signing unavailable. Falling back to ad-hoc; Accessibility approval may be required again.');
  }
  if (!identity || sign.status !== 0) sign = spawnSync('/usr/bin/codesign', ['--force', '--sign', '-', newApp], { stdio: 'inherit' });
  if (sign.status !== 0) throw new Error('Local ad-hoc signing failed.');
  const verify = spawnSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', newApp], { stdio: 'inherit' });
  if (verify.status !== 0) throw new Error('Built app signature verification failed.');
  const executable = join(app, 'Contents/MacOS/PasteBridge');
  await removeLoginAgent();
  await service('stop');
  const running = spawnSync('/bin/ps', ['-axo', 'pid=,comm='], { encoding: 'utf8' });
  if (running.status !== 0) throw new Error('Could not inspect existing bridge processes.');
  for (const line of running.stdout.split('\n')) {
    const match = line.trim().match(/^(\d+)\s+(.+)$/);
    if (match?.[2] === executable) process.kill(Number(match[1]), 'SIGTERM');
  }
  for (let attempt = 0; attempt < 20; attempt++) {
    const processes = spawnSync('/bin/ps', ['-axo', 'comm='], { encoding: 'utf8' });
    if (processes.status !== 0) throw new Error('Could not confirm bridge exit.');
    if (!processes.stdout.split('\n').some(line => line.trim() === executable)) break;
    if (attempt === 19) throw new Error('Old bridge did not exit; refusing to replace it.');
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (existing) {
    rollback = join(staging, 'previous.app');
    await rename(app, rollback);
  }
  try {
    await rename(newApp, app);
    const installedVerify = spawnSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
    if (installedVerify.status !== 0) throw new Error('Installed app signature verification failed.');
    installed = true;
  } catch (error) {
    try { await access(app); await rename(app, join(staging, 'failed.app')); } catch (moveError) { if (moveError.code !== 'ENOENT') throw moveError; }
    if (rollback) { await rename(rollback, app); rollback = undefined; }
    throw error;
  }
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(join(directory, 'bridge.json'), JSON.stringify({ host, node: process.execPath, uploader: fileURLToPath(new URL('./upload.mjs', import.meta.url)), exitAfterNoSSHSeconds: 300 }) + '\n', { mode: 0o600 });
  if (!buildOnly) await service('start');
  console.log('Bridge built and installed. Approve Accessibility in System Settings if needed.');
  console.log('Only confirmed OpenCode terminal + configured SSH alias are eligible.');
  } finally {
    if (!rollback || installed) await rm(staging, { recursive: true, force: true });
    else console.error('Previous app retained for recovery: ' + rollback);
  }
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
