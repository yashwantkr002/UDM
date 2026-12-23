import { mkdir, realpath, lstat, open, unlink } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const MAX = 33554432;
const IO_CHUNK = 262144;
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const validate = (a) => {
  if (
    !Number.isSafeInteger(a.bytes) ||
    a.bytes < 1 ||
    a.bytes > MAX ||
    typeof a.digest !== 'string' ||
    !/^[a-f0-9]{64}$/.test(a.digest)
  )
    throw new Error('Invalid artifact descriptor');
};
const same = (a, b) =>
  b.isFile() &&
  b.nlink === 1 &&
  a.ino === b.ino &&
  a.dev === b.dev &&
  a.size === b.size &&
  a.mtimeMs === b.mtimeMs &&
  a.ctimeMs === b.ctimeMs;

export async function createSpool(directory) {
  const root = resolve(directory);
  await mkdir(root, { recursive: true, mode: 0o700 });
  if ((await lstat(root)).isSymbolicLink()) throw new Error('Unsafe spool directory');
  const canonical = await realpath(root);
  const readers = new Map();
  const deleting = new Set();
  const path = (id) => {
    if (typeof id !== 'string' || !UUID.test(id)) throw new Error('Invalid artifact ID');
    return join(canonical, `${id}.mp4`);
  };
  const openVerified = async (a) => {
    validate(a);
    const filename = path(a.id);
    if (deleting.has(a.id)) throw new Error('Artifact deletion in progress');
    readers.set(a.id, (readers.get(a.id) ?? 0) + 1);
    let file;
    const release = () => {
      const count = readers.get(a.id);
      if (count === 1) readers.delete(a.id);
      else readers.set(a.id, count - 1);
    };
    try {
      const before = await lstat(filename);
      if (
        !before.isFile() ||
        before.isSymbolicLink() ||
        before.nlink !== 1 ||
        before.size !== a.bytes
      )
        throw new Error('Artifact not verified');
      file = await open(filename, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      const info = await file.stat();
      if (!same(before, info)) throw new Error('Artifact changed');
      const checksum = createHash('sha256');
      const chunk = Buffer.alloc(Math.min(IO_CHUNK, a.bytes));
      for (let offset = 0; offset < a.bytes; ) {
        const { bytesRead } = await file.read(
          chunk,
          0,
          Math.min(chunk.length, a.bytes - offset),
          offset,
        );
        if (!bytesRead) throw new Error('Incomplete artifact');
        checksum.update(chunk.subarray(0, bytesRead));
        offset += bytesRead;
      }
      if (!same(info, await file.stat()) || checksum.digest('hex') !== a.digest)
        throw new Error('Artifact hash mismatch');
      let streamed = false;
      let closing;
      return Object.freeze({
        bytes: a.bytes,
        digest: a.digest,
        stream(start, end) {
          if (
            streamed ||
            !Number.isSafeInteger(start) ||
            !Number.isSafeInteger(end) ||
            start < 0 ||
            end < start ||
            end >= a.bytes
          )
            throw new Error('Invalid artifact stream');
          streamed = true;
          return file.createReadStream({ start, end, highWaterMark: IO_CHUNK, autoClose: false });
        },
        close() {
          closing ??= file.close().then(release);
          return closing;
        },
      });
    } catch (e) {
      if (file) await file.close();
      release();
      throw e;
    }
  };
  const verify = async (a) => {
    const asset = await openVerified(a);
    await asset.close();
  };
  const read = async (a) => {
    const asset = await openVerified(a);
    try {
      const chunks = [];
      for await (const chunk of asset.stream(0, a.bytes - 1)) chunks.push(chunk);
      const buffer = Buffer.concat(chunks);
      if (buffer.length !== a.bytes || hash(buffer) !== a.digest)
        throw new Error('Artifact hash mismatch');
      return buffer;
    } finally {
      await asset.close();
    }
  };
  const writeChunks = async (a, producer) => {
    validate(a);
    const file = await open(path(a.id), 'wx', 0o600);
    let offset = 0;
    let result;
    try {
      result = await producer(async (bytes, start) => {
        if (
          !(bytes instanceof Uint8Array) ||
          !bytes.length ||
          start !== offset ||
          offset + bytes.length > a.bytes
        )
          throw new Error('Invalid artifact chunk');
        // A single writer is owned by the active attempt. Never append out of order.
        let written = 0;
        while (written < bytes.length) {
          const { bytesWritten } = await file.write(
            bytes,
            written,
            bytes.length - written,
            offset + written,
          );
          if (!bytesWritten) throw new Error('Incomplete artifact write');
          written += bytesWritten;
        }
        await file.sync();
        offset += written;
      });
      if (result.ok && offset !== a.bytes) throw new Error('Incomplete artifact');
    } finally {
      await file.close();
    }
    // Failed staged files are never published. The fenced DB cleanup owns reclamation.
    if (result.ok) await verify(a);
    return result;
  };
  return Object.freeze({
    async write(a, bytes) {
      if (bytes.length !== a.bytes || hash(bytes) !== a.digest)
        throw new Error('Artifact verification failed');
      await writeChunks(a, async (append) => {
        await append(bytes, 0);
        return { ok: true };
      });
    },
    writeChunks,
    openVerified,
    verify,
    read,
    async remove(id) {
      if (readers.has(id) || deleting.has(id)) throw new Error('Artifact is in use');
      deleting.add(id);
      try {
        const file = path(id);
        const info = await lstat(file);
        if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1)
          throw new Error('Refuse unsafe artifact cleanup');
        await unlink(file);
      } catch (e) {
        if (e.code !== 'ENOENT') throw e;
      } finally {
        deleting.delete(id);
      }
    },
  });
}
