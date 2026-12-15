import datetime
import json
import os
from pathlib import Path
import re
import shutil
import subprocess


def tokens(text):
    return [(m.group(), m.start(), m.end()) for m in re.finditer(
        r'"(?:\\.|[^"\\])*"|//[^\n]*|/\*[\s\S]*?\*/|[^\s]', text
    ) if not m.group().startswith(('//', '/*'))]


def parse(text):
    items = tokens(text)
    return json.loads(''.join(value for i, (value, _, _) in enumerate(items)
                             if not (value == ',' and i + 1 < len(items)
                                     and items[i + 1][0] in (']', '}'))))


def add_plugin(text, plugin):
    original = parse(text)
    if not isinstance(original, dict):
        raise ValueError('OpenCode configuration must be an object')
    items = tokens(text)
    existing = original.get('plugins', [])
    if not isinstance(existing, list):
        raise ValueError('plugins must be an array; refusing to overwrite')
    if plugin in existing:
        return text
    depth = 0
    opening = None
    for i, (value, start, end) in enumerate(items):
        if depth == 1 and value == '"plugins"' and items[i + 1][0] == ':':
            if items[i + 2][0] != '[':
                raise ValueError('plugins must be an array')
            opening = items[i + 2][2]
            break
        if value in ('{', '['):
            depth += 1
        elif value in ('}', ']'):
            depth -= 1
    if opening is not None:
        updated = text[:opening] + json.dumps(plugin) + (',' if existing else '') + text[opening:]
    else:
        opening = items[0][2]
        updated = text[:opening] + '\n  "plugins": [' + json.dumps(plugin) + ']' + (',' if original else '') + text[opening:]
    expected = dict(original, plugins=[plugin] + existing)
    if parse(updated) != expected:
        raise ValueError('Configuration verification failed; no files changed')
    return updated


def main():
    executable = shutil.which('opencode')
    if not executable:
        candidate = Path.home() / '.opencode/bin/opencode'
        if candidate.is_file():
            executable = str(candidate)
    if not executable or not re.search(r'\bv?2\.', subprocess.check_output([executable, '--version'], text=True)):
        raise SystemExit('OpenCode V2 required. Install it first; installer does not change OpenCode.')
    target = Path.home() / 'mac-opencode-ssh-images'
    if target.exists():
        if not (target / 'src/index.ts').is_file():
            raise SystemExit('Target directory exists but is not a plugin; refusing to overwrite')
        print('Existing plugin kept (no automatic git pull)')
    else:
        subprocess.run(['git', 'clone', 'https://github.com/W-M-R/mac-opencode-ssh-images.git', str(target)], check=True)
    directory = Path(os.environ.get('XDG_CONFIG_HOME', str(Path.home() / '.config'))) / 'opencode'
    candidates = [directory / 'opencode.jsonc', directory / 'opencode.json']
    present = [p for p in candidates if p.exists()]
    if len(present) > 1:
        raise SystemExit('Both JSON and JSONC configurations exist; refusing to guess which to edit')
    config = present[0] if present else candidates[1]
    text = config.read_text() if config.exists() else '{\n  "$schema": "https://opencode.ai/config.json"\n}\n'
    updated = add_plugin(text, str(target))
    if text != updated:
        directory.mkdir(parents=True, exist_ok=True)
        if config.exists():
            backup = config.with_name(config.name + '.backup-' + datetime.datetime.now().strftime('%Y%m%d%H%M%S%f'))
            shutil.copy2(config, backup)
            print('Backup: ' + str(backup))
        temporary = config.with_name(config.name + '.mac-images-' + str(os.getpid()))
        with temporary.open('x') as f:
            os.chmod(temporary, config.stat().st_mode & 0o777 if config.exists() else 0o600)
            f.write(updated)
        temporary.replace(config)
    print('Plugin configured; existing settings preserved. Use /reload if needed.')


if __name__ == '__main__':
    main()
