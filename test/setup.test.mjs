import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('remote setup preserves JSONC comments, keys and plugins and is idempotent', () => {
  const source = new URL('../bin/setup-remote.py', import.meta.url).pathname;
  const cases = ['{}', '{"model":"example"}', '{// comment\n"plugins":[],"model":"x",}', '{"plugins":["other",],/* keep */"x":{"plugins":[]}}', '{"plugins" : [ /*keep*/ ], "value":"quote \\" and // text"}'];
  const python = `import importlib.util,json,sys
spec=importlib.util.spec_from_file_location('setup', ${JSON.stringify(source)})
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
cases=json.load(sys.stdin)
for s in cases:
 old=m.parse(s)
 new=m.add_plugin(s,'/home/example/plugin')
 assert m.parse(new)==dict(old,plugins=['/home/example/plugin']+old.get('plugins',[]))
 assert m.add_plugin(new,'/home/example/plugin')==new
 if '// comment' in s: assert '// comment' in new
 if '/* keep */' in s: assert '/* keep */' in new
for s in ['[]','{"plugins":false}','not JSON']:
 try: m.add_plugin(s,'/example')
 except (ValueError,TypeError): pass
 else: raise AssertionError('invalid input accepted')
`;
  const result = spawnSync('python3', ['-B', '-c', python], { encoding: 'utf8', input: JSON.stringify(cases) });
  assert.equal(result.status, 0, result.stderr);
});

test('local installer writes defaults outside repository, reruns safely, rejects different host', { skip: process.platform !== 'darwin' }, async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'mac-images-install-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const installer = new URL('../bin/install.mjs', import.meta.url).pathname;
  const env = { ...process.env, HOME: home };
  const run = (host) => spawnSync(process.execPath, [installer, host, '--local-only'], { env, encoding: 'utf8' });
  assert.equal(run('example').status, 0);
  assert.equal(run('example').status, 0);
  assert.equal(run('different').status, 1);
  const settings = JSON.parse(await readFile(join(home, '.config/mac-opencode-ssh-images/settings.json'), 'utf8'));
  assert.deepEqual(settings, { host: 'example' });
  const launcher = await readFile(join(home, '.local/bin/mac-opencode-ssh-images'), 'utf8');
  assert(launcher.includes('upload.mjs'));
});
