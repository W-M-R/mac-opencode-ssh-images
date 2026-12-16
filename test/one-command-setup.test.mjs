import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { launchAgent, LABEL } from '../bin/bridge-service.mjs';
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

test('LaunchAgent uses a literal app argument, private logs and login startup without restart loops', () => {
  const home = '/Users/a & b<test>"';
  const plist = launchAgent(home);
  assert.match(plist, new RegExp(LABEL));
  assert.match(plist, /<key>RunAtLoad<\/key><true\/>/);
  assert.doesNotMatch(plist, /KeepAlive/);
  const python = 'import plistlib,json,sys; print(json.dumps(plistlib.loads(sys.stdin.buffer.read())))';
  const result = spawnSync('python3', ['-c', python], { input: plist, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const data = JSON.parse(result.stdout);
  assert.deepEqual(data.ProgramArguments, [home + '/Applications/Mac OpenCode Images.app/Contents/MacOS/PasteBridge']);
  assert.equal(data.StandardErrorPath, home + '/.config/mac-opencode-ssh-images/bridge.log');
  assert.equal(data.LimitLoadToSessionType, 'Aqua');
});
