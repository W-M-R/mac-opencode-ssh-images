import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export function matchesSSH(command, host) {
  const words = command.trim().split(/\s+/);
  if (!/^(?:.*\/)?ssh$/.test(words.shift() ?? '')) return false;
  const values = new Set(['B', 'b', 'c', 'D', 'E', 'e', 'F', 'I', 'i', 'J', 'L', 'l', 'm', 'O', 'o', 'P', 'p', 'Q', 'R', 'S', 'W', 'w']);
  while (words.length) {
    const word = words.shift();
    if (word === '--') return words.shift() === host;
    if (!word.startsWith('-')) return word === host;
    for (let i = 1; i < word.length; i++) {
      if (values.has(word[i])) { if (i === word.length - 1) words.shift(); break; }
    }
  }
  return false;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const result = spawnSync('/bin/ps', ['-axo', 'uid=,args='], { encoding: 'utf8' });
  if (result.status !== 0) process.exitCode = 2;
  else process.exitCode = result.stdout.split('\n').some(line => {
    const match = line.trim().match(/^(\d+)\s+(.+)$/);
    return match && Number(match[1]) === process.getuid() && matchesSSH(match[2], process.argv[2]);
  }) ? 0 : 1;
}
