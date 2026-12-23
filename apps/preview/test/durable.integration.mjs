import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ok, err } from '@udm/contracts';
import { once } from 'node:events';
import { mkdtemp, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createLocalDatabase } from '@udm/database';
import { createDurableService } from '../src/durable-service.mjs';
import { createPreviewServer } from '../src/server.mjs';
import { createMediaService, DEMO_URL, hash, inspectMp4 } from '../src/media.mjs';

async function until(check) {
  for (let i = 0; i < 120; i++) {
    const found = await check();
    if (found) return found;
    await delay(250);
  }
  assert.fail('Expected durable transition did not occur');
}

test('real PostgreSQL + BullMQ: durable replay, guarded handoff, download, process restart and removal', {
  timeout: 120000,
}, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'udm-durable-'));
  const site = 'https://images.nasa.gov/details/sample';
  const siteAsset = 'https://images-assets.nasa.gov/video/sample/sample~orig.mp4';
  const variants = JSON.parse(
    readFileSync(new URL('../fixtures/demo.json', import.meta.url), 'utf8'),
  );
  const free = Buffer.alloc(8_388_608);
  free.writeUInt32BE(free.length);
  free.write('free', 4);
  const siteBytes = Buffer.concat([Buffer.from(variants[0].base64, 'base64'), free]);
  let interrupt = false;
  const intervals = [];
  const config = {
    connectionString: process.env.UDM_DATABASE_URL,
    redisUrl: process.env.UDM_REDIS_URL,
    ownerId: randomUUID(),
    masterKey: randomBytes(32).toString('base64url'),
    directory,
    media: createMediaService(
      { sites: [{ url: site, mediaUrls: [siteAsset] }] },
      {
        createReader: () =>
          ok({
            async read(url) {
              if (url === siteAsset) return err({ code: 'RESPONSE_LIMIT' });
              return ok({
                status: 200,
                contentType: 'application/json',
                body: Buffer.from(JSON.stringify({ collection: { items: [{ href: siteAsset }] } })),
              });
            },
            async readRange(url, _operation, _signal, range) {
              assert.equal(url, siteAsset);
              intervals.push(range.start);
              if (interrupt && range.start === 4194304) {
                interrupt = false;
                return err({ code: 'NETWORK_FAILED' });
              }
              const end = Math.min(range.end, siteBytes.length - 1);
              return ok({
                status: 206,
                contentType: 'video/mp4',
                body: siteBytes.subarray(range.start, end + 1),
                range: { start: range.start, end, total: siteBytes.length, etag: '"owned-v1"' },
              });
            },
          }),
      },
    ),
  };
  let db, other, service, server;
  async function start() {
    service = await createDurableService(config);
    const preview = createPreviewServer(config.media, service);
    server = preview.server;
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const root = `http://127.0.0.1:${server.address().port}`;
    let cookie;
    const call = (path, method = 'GET', body, key = randomUUID(), headers = {}) =>
      fetch(`${root}/preview-api${path}`, {
        method,
        headers: {
          ...(cookie ? { cookie } : {}),
          ...headers,
          ...(method === 'GET'
            ? {}
            : { origin: root, 'content-type': 'application/json', 'idempotency-key': key }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    assert.equal((await call('/jobs')).status, 401);
    const paired = await call('/pair', 'POST', { code: preview.pairingCode });
    assert.equal(paired.status, 200);
    assert.equal((await paired.json()).storageMode, 'durable');
    cookie = paired.headers.get('set-cookie').split(';')[0];
    return call;
  }
  async function stop() {
    if (server) {
      const closed = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await closed;
      server = undefined;
    }
    if (service) {
      await service.stop();
      service = undefined;
    }
  }
  try {
    db = createLocalDatabase(config);
    await db.initialize();
    const key = randomUUID();
    const [first, replay] = await Promise.all([
      db.inspect(DEMO_URL, key),
      db.inspect(DEMO_URL, key),
    ]);
    assert.deepEqual(first, replay);
    await assert.rejects(db.inspect('https://example.org/video.mp4', key), {
      code: 'IDEMPOTENCY_CONFLICT',
    });
    const messages = await db.takeDispatches();
    assert.equal(messages.length, 1);
    assert.equal(messages[0].jobId, first.id);
    const claims = await Promise.all([db.claim(messages[0]), db.claim(messages[0])]);
    const claim = claims.find(Boolean);
    assert.equal(claims.filter(Boolean).length, 1);
    const candidate = await config.media.inspect(
      DEMO_URL,
      {
        operationId: randomUUID(),
        startedAt: new Date().toISOString(),
        deadlineAt: new Date(Date.now() + 5000).toISOString(),
      },
      new AbortController().signal,
    );
    assert.equal(candidate.ok, true);
    assert.equal(await db.finish(claim, { ok: true, candidate: candidate.value }), true);
    assert.equal(await db.finish(claim, { ok: true, candidate: candidate.value }), false);
    const queued = await db.inspect(DEMO_URL, randomUUID());
    await db.close();
    db = undefined;
    other = createLocalDatabase({ ...config, masterKey: randomBytes(32).toString('base64url') });
    await assert.rejects(other.initialize(), { code: 'OWNER_NOT_AUTHORIZED' });
    await other.close();
    other = undefined;
    other = createLocalDatabase({ ...config, ownerId: randomUUID() });
    await other.initialize();
    assert.deepEqual(await other.list(), []);
    await assert.rejects(other.asset(first.id), { code: 'NOT_FOUND' });
    await other.close();
    other = undefined;

    let call = await start();
    const get = async (id) => {
      const response = await call('/jobs');
      assert.equal(response.status, 200);
      const found = (await response.json()).jobs.find((j) => j.id === id);
      if (found && ['completed', 'failed', 'cancelled', 'expired'].includes(found.status))
        return found;
    };
    const inspected = await until(() => get(first.id));
    assert.equal(inspected.status, 'completed');
    assert.equal((await until(() => get(queued.id))).status, 'completed');
    assert.deepEqual(
      inspected.inspection.options.map((o) => o.height).sort((a, b) => a - b),
      [480, 720, 1080],
    );
    assert.doesNotMatch(JSON.stringify(inspected), /https:\/\/|token=|sourceUrl/);
    const downloadIds = [];
    for (const option of inspected.inspection.options) {
      const response = await call('/downloads', 'POST', {
        inspectionId: first.id,
        optionId: option.id,
      });
      assert.equal(response.status, 202);
      const accepted = await response.json();
      const completed = await until(() => get(accepted.id));
      assert.equal(completed.status, 'completed');
      const asset = await call(`/assets/${completed.id}`);
      assert.equal(asset.status, 200);
      const bytes = Buffer.from(await asset.arrayBuffer());
      assert.equal(bytes.length, option.bytes);
      assert.equal(hash(bytes), completed.asset.sha256);
      assert.equal(inspectMp4(bytes), true);
      downloadIds.push(completed.id);
    }
    const siteAccepted = await call('/inspections', 'POST', { url: site });
    assert.equal(siteAccepted.status, 202);
    const siteAcceptedJob = await siteAccepted.json();
    const siteInspection = await until(() => get(siteAcceptedJob.id));
    assert.equal(siteInspection.status, 'completed');
    assert.equal(siteInspection.inspection.route, 'site');
    assert.ok(siteInspection.inspection.options[0].bytes > 8388608);
    intervals.length = 0;
    interrupt = true;
    const siteDownload = await call('/downloads', 'POST', {
      inspectionId: siteInspection.id,
      optionId: siteInspection.inspection.options[0].id,
    });
    assert.equal(siteDownload.status, 202);
    const siteJob = await siteDownload.json();
    assert.equal((await until(() => get(siteJob.id))).status, 'completed');
    assert.deepEqual(intervals, [0, 4194304, 4194304, 8388608]);
    downloadIds.push(siteJob.id);
    await stop();
    call = await start();
    for (const id of downloadIds) {
      assert.equal((await get(id)).status, 'completed');
      const response = await call(`/assets/${id}`);
      assert.equal(response.status, 200);
      const saved = Buffer.from(await response.arrayBuffer());
      if (id === siteJob.id) {
        assert.deepEqual(saved, siteBytes);
        const half = await call(`/assets/${id}`, 'GET', undefined, randomUUID(), {
          Range: 'bytes=8388608-',
          'If-Range': response.headers.get('etag'),
        });
        assert.equal(half.status, 206);
        assert.deepEqual(Buffer.from(await half.arrayBuffer()), siteBytes.subarray(8388608));
      }
      assert.equal((await call(`/assets/${id}`, 'DELETE', {})).status, 200);
      assert.equal((await call(`/assets/${id}`)).status, 404);
    }
    await until(async () => (await readdir(directory)).length === 0);
  } finally {
    await stop();
    await db?.close();
    await other?.close();
    await rm(directory, { recursive: true, force: true });
  }
});
