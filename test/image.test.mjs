import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, symlink, rm, readFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { attachImages, validatePNG, MAX_BYTES } from '../src/image.mjs';
import { RECEIVER, sshArguments, validateHost } from '../src/transport.mjs';
import { Schema } from 'effect';
import { PromptInput } from '@opencode/schema/prompt-input';

const id = '12345678-1234-4234-8234-123456789abc';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1cAAAAASUVORK5CYII=', 'base64');
const marker = `[[ssh-image:${id}]]`;

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'opencode-ssh-image-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test('attaches actual inline PNG and preserves existing files and offsets', async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, `${id}.png`), png);
  const existing = { uri: 'file:///example.txt', mention: { start: marker.length + 1, end: marker.length + 5, text: '@foo' } };
  const prompt = { text: `${marker} @foo explain`, files: [existing] };
  await attachImages(prompt, root);
  assert.equal(prompt.files.length, 2);
  assert.equal(prompt.files[0], existing);
  assert.deepEqual(prompt.files[1].source, { type: 'inline' });
  assert.deepEqual(Buffer.from(prompt.files[1].uri.split(',')[1], 'base64'), png);
  assert.equal(prompt.text, `${' '.repeat(marker.length)} @foo explain`);
  assert.equal(prompt.text.slice(existing.mention.start, existing.mention.end), '@foo');
  assert.doesNotThrow(() => Schema.decodeUnknownSync(PromptInput.Prompt)(prompt));
});

test('plain text is unchanged; duplicate image is attached once', async (t) => {
  const root = await fixture(t);
  const plain = { text: 'hello' };
  await attachImages(plain, root);
  assert.deepEqual(plain, { text: 'hello' });
  await writeFile(join(root, `${id}.png`), png);
  const prompt = { text: `${marker} ${marker}` };
  await attachImages(prompt, root);
  assert.equal(prompt.files.length, 1);
});

test('rejects traversal, too many markers, missing files, symlinks and oversized data', async (t) => {
  const root = await fixture(t);
  await assert.rejects(attachImages({ text: '[[ssh-image:../../secret]]' }, root), /Invalid/);
  await assert.rejects(attachImages({ text: marker.repeat(5) }, root), /four/);
  const prompt = { text: marker, files: [] };
  await assert.rejects(attachImages(prompt, root), /ENOENT/);
  assert.deepEqual(prompt, { text: marker, files: [] });
  await writeFile(join(root, 'source.png'), png);
  await symlink(join(root, 'source.png'), join(root, `${id}.png`));
  await assert.rejects(attachImages(prompt, root), /ELOOP/);
  assert.throws(() => validatePNG(Buffer.alloc(MAX_BYTES + 1)), /10 MiB/);
  assert.throws(() => validatePNG(Buffer.from('not an image')), /PNG/);
});

test('SSH uses arguments, batch mode and rejects option or shell injection', () => {
  for (const host of ['ubuntu', 'user@server.example', '192.0.2.1']) assert.doesNotThrow(() => validateHost(host));
  for (const host of ['-oProxyCommand=evil', 'host;touch bad', 'host\ncommand', 'user@host /tmp']) assert.throws(() => validateHost(host));
  const args = sshArguments('example', id);
  assert.equal(args.at(-2), 'example');
  assert(args.includes('BatchMode=yes'));
});

test('Python receiver writes privately and atomically; never overwrites an existing image', async (t) => {
  const root = await fixture(t);
  const receiver = RECEIVER.replace("pathlib.Path.home()", 'pathlib.Path(sys.argv[2])');
  const receive = (bytes) => spawnSync('python3', ['-c', receiver, id, root], { input: bytes });
  assert.equal(receive(png).status, 0);
  const target = join(root, '.cache', 'opencode-ssh-image', `${id}.png`);
  assert.deepEqual(await readFile(target), png);
  assert.notEqual(receive(png).status, 0);
  assert.deepEqual(await readFile(target), png);
  assert.notEqual(receive(Buffer.from('invalid')).status, 0);
});

test('Python receiver leaves a pre-existing partial upload untouched', async (t) => {
  const root = await fixture(t);
  const directory = join(root, '.cache', 'opencode-ssh-image');
  await mkdir(directory, { recursive: true });
  const partial = join(directory, `${id}.part`);
  await writeFile(partial, 'existing');
  const receiver = RECEIVER.replace("pathlib.Path.home()", 'pathlib.Path(sys.argv[2])');
  assert.notEqual(spawnSync('python3', ['-c', receiver, id, root], { input: png }).status, 0);
  assert.equal(await readFile(partial, 'utf8'), 'existing');
});

test('CLI uploads through a mocked SSH transport and only prints markers on success', async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, 'input.png'), png);
  await writeFile(join(root, 'ssh'), '#!/bin/sh\ncat > "$CAPTURE"\nexit "${SSH_EXIT:-0}"\n', { mode: 0o755 });
  const env = { ...process.env, PATH: `${root}:${process.env.PATH}`, CAPTURE: join(root, 'received.png') };
  const cli = new URL('../bin/upload.mjs', import.meta.url);
  const args = [cli.pathname, 'example', '--file', join(root, 'input.png'), '--no-copy'];
  const success = spawnSync(process.execPath, args, { env, encoding: 'utf8' });
  assert.equal(success.status, 0, success.stderr);
  assert.match(success.stdout, /^\[\[ssh-image:[0-9a-f-]{36}\]\]\n$/);
  assert.deepEqual(await readFile(env.CAPTURE), png);
  const failure = spawnSync(process.execPath, args, { env: { ...env, SSH_EXIT: '1' }, encoding: 'utf8' });
  assert.equal(failure.status, 1);
  assert.equal(failure.stdout, '');
});

test('path mode requires a verified remote file path and never prints an invalid response', async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, 'input.png'), png);
  await writeFile(join(root, 'ssh'), '#!/bin/sh\ncat >/dev/null\nprintf "invalid response\\n"\n', { mode: 0o755 });
  const env = { ...process.env, PATH: `${root}:${process.env.PATH}` };
  const result = spawnSync(process.execPath, [new URL('../bin/upload.mjs', import.meta.url).pathname,
    'example', '--file', join(root, 'input.png'), '--path', '--no-copy'], { env, encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /invalid path/);
});
