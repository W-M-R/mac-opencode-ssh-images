import test from 'node:test';
import assert from 'node:assert/strict';
import { KITTY_MAPPING, repairKitty, repairBindings } from '../bin/repair.mjs';

test('Kitty repair removes invalid match, preserves unrelated maps and is idempotent', () => {
  const original = '# user settings\nfont_size 14\nmap cmd+c copy_to_clipboard\nmap --when-focus-on title:(?i)opencode cmd+v send_text all \\x16\n';
  const fixed = repairKitty(original);
  assert(fixed.includes('map cmd+c copy_to_clipboard'));
  assert(!fixed.includes('(?i)'));
  assert(fixed.includes(KITTY_MAPPING));
  assert.equal(repairKitty(fixed), fixed);
});

test('VS Code repair removes only exact project mappings, preserving user shortcuts', () => {
  const normal = { key: 'cmd+v', command: 'workbench.action.terminal.paste', when: 'terminalFocus' };
  const custom = { key: 'cmd+v', command: 'workbench.action.terminal.sendSequence', args: { text: '\x16' }, when: 'myCustomContext' };
  const invalid = { ...custom, when: 'terminalFocus && terminalAltBufferActive' };
  assert.deepEqual(repairBindings([normal, custom, invalid]), [normal, custom]);
  assert.throws(() => repairBindings({}), /array/);
});
