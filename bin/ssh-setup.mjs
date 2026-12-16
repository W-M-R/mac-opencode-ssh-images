import { readFile, writeFile, mkdir, lstat, copyFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateHost, quoteShell } from '../src/transport.mjs';

const BEGIN = '# mac-opencode-ssh-images: begin';
const END = '# mac-opencode-ssh-images: end';

export function sshBlock(host, node, launcher) {
  validateHost(host);
  if (host.includes('@')) throw new Error('Automatic SSH startup requires a Host alias, not user@host. Define an alias in ~/.ssh/config.');
  const command = `${quoteShell(node)} ${quoteShell(launcher)} start >/dev/null 2>&1 &`;
  if (/[\r\n]/.test(command)) throw new Error('SSH startup paths must not contain newlines.');
  const escaped = command.replaceAll('%', '%%');
  return `${BEGIN}\nHost ${host}\n    PermitLocalCommand yes\n    LocalCommand ${escaped}\nHost *\n${END}\n`;
}

export function mergeSSHConfig(original, block) {
  const begin = original.indexOf(BEGIN);
  const end = original.indexOf(END);
  if ((begin === -1) !== (end === -1) || (begin !== -1 && (end < begin || original.indexOf(BEGIN, begin + BEGIN.length) !== -1 || original.indexOf(END, end + END.length) !== -1))) {
    throw new Error('Ambiguous managed SSH block; refusing to modify configuration.');
  }
  const clean = begin === -1 ? original : original.slice(0, begin) + original.slice(end + END.length).replace(/^\r?\n/, '');
  return clean.replace(/\s*$/, '') + (clean.trim() ? '\n\n' : '') + block;
}

export async function installSSHStartup(host) {
  const block = sshBlock(host, process.execPath, fileURLToPath(new URL('./bridge-service.mjs', import.meta.url)));
  const directory = join(homedir(), '.ssh');
  const path = join(directory, 'config');
  let original = '';
  try {
    if (!(await lstat(path)).isFile()) throw new Error('SSH config must be a regular file; refusing to modify it.');
    original = await readFile(path, 'utf8');
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const updated = mergeSSHConfig(original, block);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const temporary = join(directory, `.mac-images-config-${process.pid}`);
  await writeFile(temporary, updated, { mode: 0o600, flag: 'wx' });
  try {
    const result = spawnSync('ssh', ['-G', '-F', temporary, host], { encoding: 'utf8' });
    if (result.status !== 0) throw new Error('SSH configuration validation failed: ' + result.stderr.trim());
    const expected = spawnSync('ssh', ['-G', '-F', '/dev/stdin', host], { input: block, encoding: 'utf8' });
    const local = text => text.match(/^localcommand (.+)$/m)?.[1];
    if (expected.status !== 0 || local(result.stdout) !== local(expected.stdout) || !/^permitlocalcommand yes$/m.test(result.stdout)) {
      throw new Error('Existing SSH settings override automatic startup. Resolve PermitLocalCommand/LocalCommand conflicts; original config unchanged.');
    }
    if (updated !== original) {
      if (original) { const backup = path + '.mac-images-backup-' + Date.now(); await copyFile(path, backup); console.log('SSH config backup: ' + backup); }
      await writeFile(path, updated, { mode: 0o600 });
    }
  } finally {
    const { unlink } = await import('node:fs/promises');
    await unlink(temporary);
  }
  console.log(`SSH automatic startup configured for ${host}. No login item installed.`);
}
