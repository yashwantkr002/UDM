import { mkdir, realpath, lstat, open, unlink } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const MAX = 33554432;
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

export async function createSpool(directory) {
  const root = resolve(directory);
  await mkdir(root, { recursive: true, mode: 0o700 });
  if ((await lstat(root)).isSymbolicLink()) throw new Error('Unsafe spool directory');
  const canonical = await realpath(root);
  const path = (id) => {
    if (!UUID.test(id)) throw new Error('Invalid artifact ID');
    return join(canonical, `${id}.mp4`);
  };
  const read = async (a) => {
    if (!Number.isSafeInteger(a.bytes) || a.bytes < 1 || a.bytes > MAX)
      throw new Error('Invalid artifact size');
    const filename = path(a.id);
    const before = await lstat(filename);
    if (
      !before.isFile() ||
      before.isSymbolicLink() ||
      before.nlink !== 1 ||
      before.size !== a.bytes
    )
      throw new Error('Artifact not verified');
    const file = await open(filename, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      const info = await file.stat();
      if (
        !info.isFile() ||
        info.ino !== before.ino ||
        info.dev !== before.dev ||
        info.size !== a.bytes ||
        info.nlink !== 1
      )
        throw new Error('Artifact changed');
      const buffer = Buffer.alloc(a.bytes);
      let offset = 0;
      while (offset < buffer.length) {
        const { bytesRead } = await file.read(buffer, offset, buffer.length - offset, offset);
        if (!bytesRead) throw new Error('Incomplete artifact');
        offset += bytesRead;
      }
      if ((await file.stat()).size !== a.bytes || hash(buffer) !== a.digest)
        throw new Error('Artifact hash mismatch');
      return buffer;
    } finally {
      await file.close();
    }
  };
  return Object.freeze({
    async write(a, bytes) {
      if (bytes.length !== a.bytes || a.bytes > MAX || hash(bytes) !== a.digest)
        throw new Error('Artifact verification failed');
      const file = await open(path(a.id), 'wx', 0o600);
      try {
        await file.writeFile(bytes);
        await file.sync();
      } finally {
        await file.close();
      }
      await read(a);
    },
    read,
    async remove(id) {
      try {
        const file = path(id);
        const info = await lstat(file);
        if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1)
          throw new Error('Refuse unsafe artifact cleanup');
        await unlink(file);
      } catch (e) {
        if (e.code !== 'ENOENT') throw e;
      }
    },
  });
}
