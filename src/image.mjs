import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const MAX_BYTES = 10 * 1024 * 1024;
export const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');
export const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const inbox = () => join(homedir(), '.cache', 'opencode-ssh-image');

export function validatePNG(bytes) {
  if (!bytes.length || bytes.length > MAX_BYTES) throw new Error('Image must be between 1 byte and 10 MiB.');
  if (!bytes.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error('Expected PNG image data.');
}

export async function readPNG(path) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > MAX_BYTES) throw new Error('Expected a regular PNG file no larger than 10 MiB.');
    const bytes = Buffer.alloc(MAX_BYTES + 1);
    let length = 0;
    while (length < bytes.length) {
      const result = await file.read(bytes, length, bytes.length - length, null);
      if (!result.bytesRead) break;
      length += result.bytesRead;
    }
    const data = bytes.subarray(0, length);
    validatePNG(data);
    return data;
  } finally {
    await file.close();
  }
}

export async function attachImages(prompt, directory = inbox()) {
  const matches = [...prompt.text.matchAll(/\[\[ssh-image:([^\]\r\n]*)\]\]/g)];
  if (!matches.length) return;
  if (matches.length > 4) throw new Error('At most four image markers are allowed per message.');
  const ids = [...new Set(matches.map((match) => match[1]))];
  if (ids.some((id) => !ID_PATTERN.test(id))) throw new Error('Invalid SSH image marker.');
  const files = await Promise.all(ids.map(async (id) => {
    const bytes = await readPNG(join(directory, `${id}.png`));
    return { uri: `data:image/png;base64,${bytes.toString('base64')}`, name: `${id}.png`, source: { type: 'inline' } };
  }));
  prompt.files = [...(prompt.files ?? []), ...files];
  // Equal-length replacement preserves offsets of existing mentions and attachments.
  prompt.text = prompt.text.replace(/\[\[ssh-image:([^\]\r\n]*)\]\]/g, (marker) => ' '.repeat(marker.length));
}
