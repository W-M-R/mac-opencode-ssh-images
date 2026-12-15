#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { readPNG, validatePNG, MAX_BYTES } from '../src/image.mjs';
import { sshArguments, validateHost } from '../src/transport.mjs';

function run(command, args, input, capture = false) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['pipe', capture ? 'pipe' : 'ignore', 'inherit'] });
    const chunks = [];
    let length = 0;
    let tooLarge = false;
    if (capture) child.stdout.on('data', (chunk) => {
      length += chunk.length;
      if (length > MAX_BYTES) { tooLarge = true; child.kill(); }
      else chunks.push(chunk);
    });
    const timeout = setTimeout(() => { child.kill(); reject(new Error(`${command} timed out.`)); }, 60000);
    child.on('error', (error) => { clearTimeout(timeout); reject(error); });
    child.on('close', (code) => {
      clearTimeout(timeout);
      if (tooLarge) reject(new Error('Image exceeds 10 MiB.'));
      else if (code !== 0) reject(new Error(`${command} failed (${code}).`));
      else resolve(Buffer.concat(chunks));
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help')) {
    console.log('Usage: mac-opencode-ssh-images [ssh-host] [--file image.png] [--no-copy] [--path]\nRun on your Mac. --path prints the uploaded remote PNG path for native OpenCode attachment paste.');
    return;
  }
  const copy = !args.includes('--no-copy');
  if (!copy) args.splice(args.indexOf('--no-copy'), 1);
  const pathOutput = args.includes('--path');
  if (pathOutput) args.splice(args.indexOf('--path'), 1);
  if (!args.length || args[0] === '--file') {
    let settings;
    try { settings = JSON.parse(await readFile(join(homedir(), '.config', 'mac-opencode-ssh-images', 'settings.json'), 'utf8')); }
    catch { throw new Error('No default SSH host. Run node bin/install.mjs <ssh-host> or supply a host.'); }
    args.unshift(settings.host);
  }
  if (args.length !== 1 && !(args.length === 3 && args[1] === '--file')) throw new Error('Invalid arguments. Use --help.');
  const host = args[0];
  validateHost(host);
  let bytes;
  if (args.length === 3) bytes = await readPNG(args[2]);
  else {
    if (process.platform !== 'darwin') throw new Error('Clipboard capture requires macOS. Use --file on other systems.');
    bytes = await run('/usr/bin/swift', [fileURLToPath(new URL('./clipboard.swift', import.meta.url))], undefined, true);
  }
  validatePNG(bytes);
  const id = randomUUID();
  const response = await run('ssh', sshArguments(host, id), bytes, true);
  const remotePath = response.toString('utf8').trim();
  if (pathOutput && (!remotePath.startsWith('/') || /[\r\n\x00]/.test(remotePath) || !remotePath.endsWith(`/${id}.png`))) {
    throw new Error('Remote upload returned an invalid path. Nothing will be pasted.');
  }
  const marker = pathOutput ? remotePath : `[[ssh-image:${id}]]`;
  console.log(marker);
  if (copy && process.platform === 'darwin') {
    try {
      await run('/usr/bin/pbcopy', [], Buffer.from(marker));
      console.error('Image uploaded. Marker copied; paste it into OpenCode and send when ready.');
    } catch {
      console.error('Image uploaded, but clipboard copy failed. Copy the printed marker manually.');
    }
  }
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
