#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateHost } from '../src/transport.mjs';

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help')) { console.log('Usage: node bin/install-bridge.mjs [ssh-alias]\nBuilds and opens a local Accessibility paste bridge; does not read the clipboard.'); return; }
  if (process.platform !== 'darwin' || args.length > 1) throw new Error('Run on macOS with zero or one SSH alias.');
  const directory = join(homedir(), '.config/mac-opencode-ssh-images');
  const host = args[0] ?? JSON.parse(await readFile(join(directory, 'settings.json'), 'utf8')).host;
  validateHost(host);
  const app = join(homedir(), 'Applications/Mac OpenCode Images.app');
  const contents = join(app, 'Contents');
  try {
    await access(app);
    const plist = await readFile(join(contents, 'Info.plist'), 'utf8');
    if (!plist.includes('io.github.w-m-r.mac-opencode-ssh-images')) throw new Error('Existing app is not this bridge; refusing to overwrite.');
    const running = spawnSync('pgrep', ['-f', join(contents, 'MacOS/PasteBridge')]);
    if (running.status === 0) throw new Error('Bridge is already running. Quit it before rebuilding.');
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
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
  const sign = spawnSync('/usr/bin/codesign', ['--force', '--sign', '-', app], { stdio: 'inherit' });
  if (sign.status !== 0) throw new Error('Local ad-hoc signing failed.');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(join(directory, 'bridge.json'), JSON.stringify({ host, node: process.execPath, uploader: fileURLToPath(new URL('./upload.mjs', import.meta.url)) }) + '\n', { mode: 0o600 });
  const result = spawnSync('/usr/bin/open', [app], { stdio: 'inherit' });
  if (result.status !== 0) throw new Error('Could not open bridge app.');
  console.log('Bridge built and opened. Approve Accessibility in System Settings if prompted, then reopen the app.');
  console.log('No login item installed. Only confirmed OpenCode terminal + configured SSH alias are eligible.');
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
