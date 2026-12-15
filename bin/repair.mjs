#!/usr/bin/env node
import { readFile, writeFile, copyFile, mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const KITTY_MAPPING = 'map --when-focus-on title:[Oo][Pp][Ee][Nn][Cc][Oo][Dd][Ee] cmd+v send_text all \\x16';

export function repairKitty(text) {
  const lines = text.split('\n').filter(line => !/^map\s+--when-focus-on\s+title:(?:\(\?i\)opencode|\[Oo\]\[Pp\]\[Ee\]\[Nn\]\[Cc\]\[Oo\]\[Dd\]\[Ee\])\s+cmd\+v\s+send_text\s+all\s+\\x16\s*$/.test(line));
  return lines.join('\n').trimEnd() + '\n' + KITTY_MAPPING + '\n';
}

export function repairBindings(bindings) {
  if (!Array.isArray(bindings)) throw new Error('VS Code keybindings must be an array.');
  return bindings.filter(item => !(item.command === 'workbench.action.terminal.sendSequence'
    && item.args?.text === '\x16'
    && ((item.key === 'cmd+v' && item.when === 'terminalFocus && terminalAltBufferActive')
      || (item.key === 'ctrl+alt+v' && item.when === 'terminalFocus'))));
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help')) {
    console.log('Usage: node bin/repair.mjs [--check]\nRepairs local Kitty/OpenCode settings and removes this project\'s unsafe VS Code mappings.\nBackups are made beside each modified file. No remote changes, clipboard reads, or bridge startup.');
    return;
  }
  if (args.some(arg => arg !== '--check')) throw new Error('Unknown argument. Use --help.');
  if (process.platform !== 'darwin') throw new Error('Run local repairs on macOS.');
  const check = args.includes('--check');
  const home = homedir();
  let changes = 0;
  let kittyChanged = false;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-') + '-' + process.pid;
  async function update(path, transform, create = false) {
    let original;
    try { original = await readFile(path, 'utf8'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; if (!create) { console.log('Skipped absent: ' + path); return false; } }
    const updated = transform(original ?? '');
    if (updated === original) { console.log('OK: ' + path); return false; }
    changes++;
    if (check) { console.log('Repair needed: ' + path); return true; }
    await mkdir(join(path, '..'), { recursive: true });
    if (original !== undefined) {
      const backup = path + '.mac-images-backup-' + stamp;
      await copyFile(path, backup);
      console.log('Backup: ' + backup);
    }
    await writeFile(path, updated, { mode: 0o600 });
    console.log('Repaired: ' + path);
    return true;
  }
  const kittyPath = join(home, '.config/kitty/kitty.conf');
  try { kittyChanged = await update(kittyPath, repairKitty); }
  catch (error) { throw new Error('Kitty repair failed: ' + error.message); }
  await update(join(home, 'Library/Application Support/Code/User/keybindings.json'), text => {
    let old;
    try { old = JSON.parse(text); }
    catch { throw new Error('VS Code uses JSONC or invalid JSON; refusing to overwrite. Remove only the documented sendSequence mappings manually.'); }
    const bindings = repairBindings(old);
    return JSON.stringify(bindings) === JSON.stringify(old) ? text : JSON.stringify(bindings, null, 2) + '\n';
  });
  const configRoot = process.env.XDG_CONFIG_HOME ?? join(home, '.config');
  await update(join(configRoot, 'opencode/cli.json'), text => {
    const settings = text ? JSON.parse(text) : { $schema: 'https://opencode.ai/v2/cli.json' };
    const before = JSON.stringify(settings);
    settings.keybinds ??= {};
    const binding = settings.keybinds['prompt.paste'];
    if (binding === undefined || JSON.stringify(binding) === JSON.stringify(['ctrl+v', 'ctrl+alt+v', 'super+v'])) {
      settings.keybinds['prompt.paste'] = ['ctrl+v', 'super+v'];
    } else console.log('Existing custom prompt.paste binding preserved.');
    settings.prompt ??= {};
    settings.prompt.image_preview = true;
    return before === JSON.stringify(settings) ? text : JSON.stringify(settings, null, 2) + '\n';
  }, true);
  if (!check && kittyChanged) {
    const processes = spawnSync('ps', ['-axo', 'pid=,comm='], { encoding: 'utf8' });
    for (const line of (processes.stdout ?? '').split('\n')) {
      const match = line.trim().match(/^(\d+)\s+\/Applications\/kitty\.app\/Contents\/MacOS\/kitty$/);
      if (match) { process.kill(Number(match[1]), 'SIGUSR1'); console.log('Kitty hot-reloaded.'); }
    }
  }
  console.log(`${check ? 'Check' : 'Repair'} complete: ${changes} file(s) ${check ? 'need changes' : 'changed'}.`);
  console.log('This does not certify SSH image paste. Bridge remains unchanged; no model request was made.');
  console.log('Restore a file with: cp "EXACT_BACKUP_PATH" "ORIGINAL_PATH" (review current changes first).');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
