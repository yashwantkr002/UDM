import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSpool } from '../src/spool.mjs';

test('spool validates identity, exclusive writes, bytes and digest before delivery', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'udm-spool-'));
  try {
    const spool = await createSpool(dir);
    const bytes = Buffer.from('media fixture');
    const artifact = {
      id: randomUUID(),
      bytes: bytes.length,
      digest: createHash('sha256').update(bytes).digest('hex'),
    };
    await assert.rejects(spool.write({ ...artifact, id: '../escape' }, bytes));
    await assert.rejects(spool.write({ ...artifact, bytes: 1 }, bytes));
    await spool.write(artifact, bytes);
    assert.deepEqual(await spool.read(artifact), bytes);
    await assert.rejects(spool.write(artifact, bytes));
    await writeFile(join(dir, `${artifact.id}.mp4`), Buffer.alloc(bytes.length));
    await assert.rejects(spool.read(artifact));
    await spool.remove(artifact.id);
    await spool.remove(artifact.id);
    await assert.rejects(spool.read(artifact));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
