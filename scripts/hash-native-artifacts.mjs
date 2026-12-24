import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readdir, writeFile } from 'node:fs/promises';

const directory = new URL('../apps/desktop/runtime/release/', import.meta.url);
const entries = await readdir(directory, { withFileTypes: true });
const files = [];
for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
  if (!entry.isFile() || !/\.(exe|dmg|AppImage)$/.test(entry.name)) continue;
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const chunk of createReadStream(new URL(encodeURIComponent(entry.name), directory))) {
    hash.update(chunk);
    bytes += chunk.byteLength;
  }
  files.push({ filename: entry.name, bytes, sha256: hash.digest('hex') });
}
if (!files.length) throw new Error('No installer candidates produced');
await writeFile(
  new URL('SHA256SUMS.json', directory),
  JSON.stringify({ unsigned: true, files }, null, 2) + '\n',
);
