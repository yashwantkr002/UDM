import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ok, err } from '@udm/contracts';
import { once } from 'node:events';
import { mkdtemp, rm, readdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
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
    const notResumable = await call(`/jobs/${first.id}/pause`, 'POST', {
      version: inspected.version,
    });
    assert.equal(notResumable.status, 409);
    assert.equal((await call(`/jobs/${first.id}/resume`, 'POST', { version: '1' })).status, 409);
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

test('real process death resumes a fenced, committed range checkpoint without a duplicate storage charge', {
  timeout: 90000,
}, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'udm-resume-'));
  const config = {
    connectionString: process.env.UDM_DATABASE_URL,
    redisUrl: process.env.UDM_REDIS_URL,
    ownerId: randomUUID(),
    masterKey: randomBytes(32).toString('base64url'),
    directory,
  };
  const source = 'https://media.example/owned-checkpoint.mp4';
  const variant = JSON.parse(
    readFileSync(new URL('../fixtures/demo.json', import.meta.url), 'utf8'),
  )[0];
  const padding = Buffer.alloc(138412032);
  padding.writeUInt32BE(padding.length);
  padding.write('free', 4);
  const bytes = Buffer.concat([Buffer.from(variant.base64, 'base64'), padding]);
  const intervals = [];
  const media = createMediaService(
    { urls: [source] },
    {
      createReader: () =>
        ok({
          async read() {
            return err({ code: 'RESPONSE_LIMIT' });
          },
          async readRange(url, _operation, _signal, range) {
            assert.equal(url, source);
            intervals.push(range);
            const end = Math.min(range.end, bytes.length - 1);
            return ok({
              status: 206,
              contentType: 'video/mp4',
              body: bytes.subarray(range.start, end + 1),
              range: { start: range.start, end, total: bytes.length, etag: '"owned-v1"' },
            });
          },
        }),
    },
  );
  let service, db, child;
  try {
    service = await createDurableService({ ...config, media });
    const inspected = await service.inspect(source, randomUUID());
    const found = await until(async () => {
      const job = (await service.list()).find((j) => j.id === inspected.id);
      return job?.inspection ? job : null;
    });
    await service.stop();
    service = undefined;
    db = createLocalDatabase(config);
    const accepted = await db.download(found.id, found.inspection.options[0].id, randomUUID());
    await db.close();
    db = undefined;
    child = fork(fileURLToPath(new URL('./helpers/checkpoint-worker.mjs', import.meta.url)), [], {
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    });
    const exited = once(child, 'exit');
    const checkpoint = once(child, 'message', { signal: AbortSignal.timeout(30000) });
    child.send(config);
    assert.equal((await checkpoint)[0], 'checkpoint-committed');
    const files = await readdir(directory);
    assert.equal(files.length, 1);
    const artifactName = files[0];
    assert.equal((await stat(join(directory, artifactName))).size, 4194304);
    // This process must not seize the active child's worker or partial file.
    await assert.rejects(createDurableService({ ...config, media }), {
      code: 'LOCAL_WORKER_ACTIVE',
    });
    assert.equal(child.kill('SIGKILL'), true);
    await exited;
    child = undefined;
    intervals.length = 0;
    service = await createDurableService({ ...config, media });
    const completed = await until(async () => {
      const job = (await service.list()).find((j) => j.id === accepted.id);
      return ['completed', 'failed', 'expired', 'cancelled'].includes(job?.status) ? job : null;
    });
    assert.equal(completed.status, 'completed', completed.error);
    assert.deepEqual(
      intervals.map((r) => r.start),
      Array.from({ length: 33 }, (_, i) => (i + 1) * 4194304),
    );
    assert.ok(intervals.every((r) => r.etag === '"owned-v1"'));
    assert.deepEqual(await readdir(directory), [artifactName]);
    const asset = await service.asset(accepted.id);
    try {
      const checksum = createHash('sha256');
      for await (const chunk of asset.stream(0, asset.bytes - 1)) checksum.update(chunk);
      assert.equal(checksum.digest('hex'), hash(bytes));
    } finally {
      await asset.close();
    }
    await service.remove(accepted.id);
    await until(async () => (await readdir(directory)).length === 0);
  } finally {
    if (child) {
      const end = once(child, 'exit').catch(() => {});
      child.kill('SIGKILL');
      if (child.exitCode === null && child.signalCode === null) await end;
    }
    await service?.stop();
    await db?.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('durable pause survives restart, exact resume and bounded automatic retry retain one verified artifact', {
  timeout: 90000,
}, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'udm-pause-'));
  const source = 'https://media.example/owned-pause.mp4';
  const variant = JSON.parse(
    readFileSync(new URL('../fixtures/demo.json', import.meta.url), 'utf8'),
  )[0];
  const pad = Buffer.alloc((12 * 4194304) / 4);
  pad.writeUInt32BE(pad.length);
  pad.write('free', 4);
  const bytes = Buffer.concat([Buffer.from(variant.base64, 'base64'), pad]);
  let mode = 'inspect',
    failures = 0;
  const ranges = [];
  const media = createMediaService(
    { urls: [source] },
    {
      createReader: () =>
        ok({
          async read() {
            return err({ code: 'RESPONSE_LIMIT' });
          },
          async readRange(url, _operation, signal, range) {
            assert.equal(url, source);
            if (mode !== 'inspect') ranges.push(range.start);
            if (mode === 'pause' && range.start === 4194304) {
              if (!signal.aborted) await once(signal, 'abort');
              return err({ code: 'CANCELLED' });
            }
            if (mode === 'resume' && range.start === 8388608 && failures++ < 2)
              return err({ code: 'NETWORK_FAILED' });
            const end = Math.min(range.end, bytes.length - 1);
            return ok({
              status: 206,
              contentType: 'video/mp4',
              body: bytes.subarray(range.start, end + 1),
              range: { start: range.start, end, total: bytes.length, etag: '"pause-v1"' },
            });
          },
        }),
    },
  );
  const config = {
    connectionString: process.env.UDM_DATABASE_URL,
    redisUrl: process.env.UDM_REDIS_URL,
    ownerId: randomUUID(),
    masterKey: randomBytes(32).toString('base64url'),
    directory,
    media,
  };
  let service;
  try {
    service = await createDurableService(config);
    const inspection = await service.inspect(source, randomUUID());
    const ready = await until(async () =>
      (await service.list()).find((j) => j.id === inspection.id && j.inspection),
    );
    mode = 'pause';
    const accepted = await service.download(ready.id, ready.inspection.options[0].id, randomUUID());
    const active = await until(async () =>
      (await service.list()).find((j) => j.id === accepted.id && j.transfer?.canPause),
    );
    assert.equal(active.transfer.bytes, 4194304);
    // One real periodic lease renewal while transport is intentionally stalled.
    await delay(16000);
    const afterHeartbeat = (await service.list()).find((j) => j.id === accepted.id);
    assert.equal(afterHeartbeat.status, 'running');
    assert.equal(afterHeartbeat.version, active.version);
    await assert.rejects(service.transferControl(accepted.id, 'pause', '1'), {
      code: 'STALE_VERSION',
    });
    await service.transferControl(accepted.id, 'pause', active.version);
    const paused = await until(async () =>
      (await service.list()).find((j) => j.id === accepted.id && j.status === 'paused'),
    );
    assert.equal(paused.transfer.bytes, 4194304);
    const [filename] = await readdir(directory);
    assert.ok(filename);
    await service.stop();
    service = await createDurableService(config);
    const recovered = (await service.list()).find((j) => j.id === accepted.id);
    assert.equal(recovered.status, 'paused');
    assert.equal(recovered.transfer.bytes, 4194304);
    assert.deepEqual(await readdir(directory), [filename]);
    mode = 'resume';
    await service.transferControl(accepted.id, 'resume', recovered.version);
    const waiting = await until(async () =>
      (await service.list()).find((j) => j.id === accepted.id && j.status === 'retry_wait'),
    );
    assert.equal(waiting.transfer.bytes, 8388608);
    assert.equal(waiting.error, 'NETWORK_FAILED');
    const complete = await until(async () =>
      (await service.list()).find(
        (j) => j.id === accepted.id && ['completed', 'failed', 'expired'].includes(j.status),
      ),
    );
    assert.equal(complete.status, 'completed', complete.error);
    assert.deepEqual(ranges, [0, 4194304, 4194304, 8388608, 8388608, 8388608, 12582912]);
    assert.deepEqual(await readdir(directory), [filename]);
    const asset = await service.asset(accepted.id);
    try {
      const checksum = createHash('sha256');
      for await (const chunk of asset.stream(0, asset.bytes - 1)) checksum.update(chunk);
      assert.equal(checksum.digest('hex'), hash(bytes));
    } finally {
      await asset.close();
    }
    await service.remove(accepted.id);
    await until(async () => (await readdir(directory)).length === 0);
  } finally {
    await service?.stop();
    await rm(directory, { recursive: true, force: true });
  }
});
