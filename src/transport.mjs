export function validateHost(host) {
  if (!/^(?:[a-zA-Z0-9_.-]+@)?[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(host)) {
    throw new Error('Use an SSH config alias, hostname, or user@hostname (no options or shell characters).');
  }
}

export const RECEIVER = `import os, pathlib, sys, uuid
name = sys.argv[1]
assert str(uuid.UUID(name, version=4)) == name
data = sys.stdin.buffer.read(10 * 1024 * 1024 + 1)
if not data.startswith(bytes.fromhex('89504e470d0a1a0a')) or len(data) > 10 * 1024 * 1024:
    raise SystemExit('Invalid PNG or image exceeds 10 MiB')
os.umask(0o077)
root = pathlib.Path.home() / '.cache' / 'opencode-ssh-image'
root.mkdir(parents=True, exist_ok=True, mode=0o700)
if root.is_symlink():
    raise SystemExit('Inbox must not be a symlink')
temporary = root / (name + '.part')
target = root / (name + '.png')
created = False
try:
    with temporary.open('xb') as f:
        created = True
        f.write(data)
    os.link(temporary, target)
    print(str(target))
finally:
    if created:
        temporary.unlink(missing_ok=True)
`;

export function quoteShell(value) {
  return "'" + value.replaceAll("'", "'\\''") + "'";
}

export function sshArguments(host, id) {
  validateHost(host);
  return ['-T', '-o', 'PermitLocalCommand=no', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', host,
    `python3 -c ${quoteShell(RECEIVER)} ${quoteShell(id)}`];
}
