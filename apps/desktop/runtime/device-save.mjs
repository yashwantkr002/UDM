import { randomUUID } from 'node:crypto';
import { link, open, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';

// Trusted OS dialog result only; callers cannot pass renderer-selected paths.
export async function openDeviceSink(destination) {
  const temporary = join(dirname(destination), `.udm-${randomUUID()}.part`);
  const file = await open(temporary, 'wx', 0o600);
  let closed = false;
  const close = async () => {
    if (!closed) {
      await file.close();
      closed = true;
    }
  };
  return {
    write: (chunk) => file.writeFile(chunk),
    async commit() {
      await file.sync();
      await close();
      // Exclusive same-filesystem publication never replaces an existing destination.
      await link(temporary, destination);
      await unlink(temporary);
    },
    async abort() {
      try {
        await close();
      } finally {
        await unlink(temporary).catch(() => {});
      }
    },
  };
}
