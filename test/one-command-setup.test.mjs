import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mergeSSHConfig, sshBlock } from '../bin/ssh-setup.mjs';
import { matchesSSH } from '../bin/ssh-state.mjs';
import { validateSetupArgs } from '../bin/setup.mjs';

test('setup help is safe and invalid destinations fail before installation', () => {
  const script = new URL('../setup.sh', import.meta.url).pathname;
  const help = spawnSync('bash', [script, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /Accessibility/);
  validateSetupArgs([]);
  validateSetupArgs(['ubuntu']);
  assert.throws(() => validateSetupArgs(['--bad']));
  assert.throws(() => validateSetupArgs(['ubuntu', 'other']));
  assert.throws(() => validateSetupArgs(['ubuntu; echo unsafe']));
});

test('SSH startup preserves original settings, escapes paths and is idempotent', () => {
  const block = sshBlock('ubuntu', '/Users/a & b/node', '/Users/quote"/bridge.mjs');
  const original = 'Host ubuntu\n  HostName example.com\nHost other\n  User user\n';
  const updated = mergeSSHConfig(original, block);
  assert(updated.startsWith(original));
  assert.equal(mergeSSHConfig(updated, block), updated);
  assert.throws(() => mergeSSHConfig('# mac-opencode-ssh-images: begin', block));
  assert.throws(() => sshBlock('user@host', '/node', '/bridge'));
  const parsed = spawnSync('ssh', ['-G', '-F', '/dev/stdin', 'ubuntu'], { input: updated, encoding: 'utf8' });
  assert.equal(parsed.status, 0, parsed.stderr);
  assert.match(parsed.stdout, /^permitlocalcommand yes$/m);
  assert.match(parsed.stdout, /^hostname example.com$/m);
  assert.match(parsed.stdout, /^localcommand .+bridge.mjs/m);
});

test('SSH lifetime matches destination, not remote commands or option values', () => {
  assert(matchesSSH('/usr/bin/ssh -v -T -D 55886 ubuntu', 'ubuntu'));
  assert(matchesSSH('ssh -i key -p22 ubuntu opencode', 'ubuntu'));
  assert(matchesSSH('ssh -- ubuntu', 'ubuntu'));
  assert(!matchesSSH('ssh other echo ubuntu', 'ubuntu'));
  assert(!matchesSSH('ssh -i ubuntu other', 'ubuntu'));
  assert(!matchesSSH('ssh-agent ubuntu', 'ubuntu'));
  assert(!matchesSSH('node /bridge ubuntu', 'ubuntu'));
});

test('parsed LocalCommand runs as a command rather than a quoted filename', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'ssh command '));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const output = join(directory, 'output');
  const launcher = join(directory, 'launcher.mjs');
  await writeFile(launcher, `import {writeFileSync} from 'node:fs'; writeFileSync(${JSON.stringify(output)}, process.argv[2]);`);
  const parsed = spawnSync('ssh', ['-G', '-F', '/dev/stdin', 'ubuntu'], { input: sshBlock('ubuntu', process.execPath, launcher), encoding: 'utf8' });
  assert.equal(parsed.status, 0, parsed.stderr);
  const command = parsed.stdout.match(/^localcommand (.+)$/m)[1];
  const result = spawnSync('/bin/sh', ['-c', command + '\nwait'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(await readFile(output, 'utf8'), 'start');
});
