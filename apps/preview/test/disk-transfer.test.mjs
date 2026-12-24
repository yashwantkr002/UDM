import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { createPreviewServer } from '../src/server.mjs';
import { ok, err } from '@udm/contracts';
import { hash, downloadRangedTo } from '@udm/download-engine';
import { createSpool } from '../src/spool.mjs';

const CHUNK = 4194304;
const bytes = Buffer.alloc(CHUNK * 2 + 7, 0x6a);
const descriptor = () => ({
  id: randomUUID(),
  kind: 'direct',
  source: 'https://media.example/sample.mp4',
  bytes: bytes.length,
  digest: hash(bytes),
});
const operation = () => ({ deadlineAt: new Date(Date.now() + 30000).toISOString() });
const respond = (r, etag = '"v1"', body = bytes.subarray(r.start, r.end + 1)) =>
  ok({
    status: 206,
    contentType: 'video/mp4',
    body,
    range: { start: r.start, end: r.end, total: bytes.length, etag },
  });
const withSpool = async (fn) => {
  const dir = await mkdtemp(join(tmpdir(), 'udm-disk-transfer-'));
  try {
    await fn(await createSpool(dir), dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};
test('disk-backed intervals retry only the interrupted range, retain strong validator and stream verified bytes', async () => {
  await withSpool(async (spool, dir) => {
    const a = descriptor();
    const calls = [];
    const result = await spool.writeChunks(a, (append) =>
      downloadRangedTo(
        a,
        operation(),
        new AbortController().signal,
        async (r) => {
          calls.push(r);
          assert.equal((await stat(join(dir, `${a.id}.mp4`))).size, r.start);
          if (calls.length === 2) return err({ code: 'NETWORK_FAILED' });
          return respond(r);
        },
        append,
      ),
    );
    assert.ok(result.ok);
    assert.deepEqual(
      calls.map((r) => r.start),
      [0, CHUNK, CHUNK, CHUNK * 2],
    );
    assert.equal(calls[0].etag, undefined);
    assert.ok(calls.slice(1).every((r) => r.etag === '"v1"'));
    const asset = await spool.openVerified(a);
    try {
      await assert.rejects(spool.remove(a.id), /in use/);
      let size = 0;
      for await (const c of asset.stream(CHUNK, bytes.length - 1)) {
        assert.ok(c.length <= 262144);
        assert.equal(c[0], 0x6a);
        size += c.length;
      }
      assert.equal(size, CHUNK + 7);
      assert.throws(() => asset.stream(0, 1));
    } finally {
      await asset.close();
    }
    await spool.remove(a.id);
  });
});
test('changed validator, changed length, wrong hash, policy rejection and cancellation never publish a staged transfer', async () => {
  await withSpool(async (spool) => {
    for (const scenario of ['etag', 'length', 'hash', 'policy', 'network', 'cancel']) {
      const a = descriptor();
      const controller = new AbortController();
      let calls = 0;
      const result = await spool.writeChunks(a, (append) =>
        downloadRangedTo(
          a,
          operation(),
          controller.signal,
          async (r) => {
            calls++;
            if (r.start === CHUNK) {
              if (scenario === 'etag') return respond(r, '"v2"');
              if (scenario === 'length') return respond(r, '"v1"', Buffer.alloc(1));
              if (scenario === 'hash') return respond(r, '"v1"', Buffer.alloc(CHUNK));
              if (scenario === 'policy') return err({ code: 'POLICY_DENIED' });
              if (scenario === 'network') return err({ code: 'NETWORK_FAILED' });
              if (scenario === 'cancel') controller.abort();
            }
            return respond(r);
          },
          append,
        ),
      );
      assert.equal(result.ok, false, scenario);
      assert.equal(calls, ['hash', 'network'].includes(scenario) ? 3 : 2);
      await assert.rejects(spool.openVerified(a));
      await spool.remove(a.id);
    }
  });
});

test('spool rejects gaps, excess bytes and falsely successful incomplete writes', async () => {
  await withSpool(async (spool) => {
    for (const [start, count] of [
      [1, 1],
      [0, bytes.length + 1],
      [0, 1],
    ]) {
      const a = descriptor();
      await assert.rejects(
        spool.writeChunks(a, async (append) => {
          await append(Buffer.alloc(count), start);
          return ok(undefined);
        }),
      );
      await assert.rejects(spool.openVerified(a));
      await spool.remove(a.id);
    }
  });
});

test('durable HTTP attachment streams ranges and releases handles on HEAD, 416 and disconnect', async () => {
  await withSpool(async (spool) => {
    const a = descriptor();
    await spool.write(a, bytes);
    let outstanding = 0;
    const service = {
      storageMode: 'durable',
      async asset() {
        const asset = await spool.openVerified(a);
        outstanding++;
        return {
          ...asset,
          async close() {
            await asset.close();
            outstanding--;
          },
        };
      },
      stop() {},
    };
    const { server, pairingCode } = createPreviewServer({}, service);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const root = `http://127.0.0.1:${server.address().port}`;
    try {
      const pairing = await fetch(`${root}/preview-api/pair`, {
        method: 'POST',
        headers: { origin: root, 'content-type': 'application/json' },
        body: JSON.stringify({ code: pairingCode }),
      });
      assert.equal(pairing.status, 200);
      const cookie = pairing.headers.get('set-cookie').split(';')[0];
      const path = `${root}/preview-api/assets/${a.id}`;
      const head = await fetch(path, { method: 'HEAD', headers: { cookie, origin: root } });
      assert.equal(head.status, 200);
      assert.equal(Number(head.headers.get('content-length')), bytes.length);
      const invalid = await fetch(path, { headers: { cookie, range: 'bytes=999999999-' } });
      assert.equal(invalid.status, 416);
      const part = await fetch(path, { headers: { cookie, range: 'bytes=4194300-4194310' } });
      assert.equal(part.status, 206);
      assert.deepEqual(Buffer.from(await part.arrayBuffer()), bytes.subarray(4194300, 4194311));
      const full = await fetch(path, { headers: { cookie } });
      assert.equal(full.status, 200);
      await full.body.cancel();
      for (let i = 0; outstanding && i < 100; i++) await delay(20);
      assert.equal(outstanding, 0);
      await spool.remove(a.id);
    } finally {
      const closed = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await closed;
    }
  });
});

test('persistent checkpoint verifies prefix, discards an uncommitted tail and resumes at exact offset', async () => {
  await withSpool(async (spool, dir) => {
    const a = descriptor();
    let checkpoint;
    await assert.rejects(
      spool.writeChunks(
        a,
        async (append) => {
          await append(bytes.subarray(0, CHUNK), 0, {
            etag: '"v1"',
            prefixDigest: hash(bytes.subarray(0, CHUNK)),
          });
          // Tail got written but its DB transaction never committed.
          await append(Buffer.alloc(53, 0xaa), CHUNK);
          throw new Error('simulated interruption');
        },
        {
          saveCheckpoint: (cp) => {
            checkpoint = cp;
          },
        },
      ),
    );
    assert.equal(checkpoint.offset, CHUNK);
    assert.equal((await stat(join(dir, `${a.id}.mp4`))).size, CHUNK + 53);
    const reopened = await createSpool(dir);
    assert.equal(reopened.scopeKey, spool.scopeKey);
    const calls = [];
    const result = await reopened.writeChunks(
      a,
      (append, resume) =>
        downloadRangedTo(
          a,
          operation(),
          new AbortController().signal,
          async (range) => {
            calls.push(range);
            assert.equal((await stat(join(dir, `${a.id}.mp4`))).size, range.start);
            return respond(range);
          },
          append,
          resume,
        ),
      { checkpoint },
    );
    assert.equal(result.ok, true);
    assert.deepEqual(
      calls.map((r) => r.start),
      [CHUNK, CHUNK * 2],
    );
    assert.ok(calls.every((r) => r.etag === '"v1"'));
    assert.deepEqual(await reopened.read(a), bytes);
  });
});

test('resume rejects a corrupt checkpoint prefix, invalid validator or changed source', async () => {
  await withSpool(async (spool) => {
    for (const scenario of ['prefix', 'validator', 'source']) {
      const a = descriptor();
      let checkpoint;
      await assert.rejects(
        spool.writeChunks(
          a,
          async (append) => {
            const prefix = bytes.subarray(0, CHUNK);
            await append(scenario === 'prefix' ? Buffer.alloc(CHUNK) : prefix, 0, {
              etag: '"v1"',
              prefixDigest: hash(prefix),
            });
            throw new Error('interrupted');
          },
          {
            saveCheckpoint: (cp) => {
              checkpoint = cp;
            },
          },
        ),
      );
      if (scenario === 'validator') checkpoint.etag = 'W/"v1"';
      let calls = 0;
      const resume = () =>
        spool.writeChunks(
          a,
          (append, saved) =>
            downloadRangedTo(
              a,
              operation(),
              new AbortController().signal,
              async (range) => {
                calls++;
                return respond(range, '"v2"');
              },
              append,
              saved,
            ),
          { checkpoint },
        );
      if (scenario === 'source') {
        assert.equal((await resume()).ok, false);
        assert.equal(calls, 1);
      } else {
        await assert.rejects(resume());
        assert.equal(calls, 0);
      }
      await assert.rejects(spool.openVerified(a));
      await spool.remove(a.id);
    }
  });
});
