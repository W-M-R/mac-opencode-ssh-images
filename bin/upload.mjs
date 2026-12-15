#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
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
  if (!args.length || args.includes('--help')) {
    console.log('Usage: mac-opencode-ssh-images <ssh-host> [--file image.png]\nRun on your Mac. Prints an image marker only after a successful upload.');
    return;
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
  await run('ssh', sshArguments(host, id), bytes);
  console.log(`[[ssh-image:${id}]]`);
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
