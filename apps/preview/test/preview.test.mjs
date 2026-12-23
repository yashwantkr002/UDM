import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request as httpRequest } from 'node:http';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { ok } from '@udm/contracts';
import { createMediaService, DEMO_URL, hash, inspectMp4 } from '../src/media.mjs';
import { createPreviewServer } from '../src/server.mjs';
import { createJobService } from '../src/jobs.mjs';

const uuid = () => randomUUID();
async function fixture(work, media = createMediaService()) {
  const { server, pairingCode } = createPreviewServer(media);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const root = `http://127.0.0.1:${server.address().port}`;
  let cookie;
  const call = async (path, method = 'GET', body, opts = {}) => {
    const headers = {
      ...(method !== 'GET'
        ? { origin: root, 'content-type': 'application/json', 'idempotency-key': uuid() }
        : {}),
      ...(cookie && !opts.unauth ? { cookie } : {}),
      ...opts.headers,
    };
    return fetch(root + path, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  };
  try {
    const pair = async () => {
      const response = await call('/preview-api/pair', 'POST', { code: pairingCode });
      assert.equal(response.status, 200);
      cookie = response.headers.get('set-cookie').split(';')[0];
    };
    const finish = async (id) => {
      for (let index = 0; index < 100; index++) {
        const { jobs } = await (await call('/preview-api/jobs')).json();
        const job = jobs.find((item) => item.id === id);
        if (['completed', 'failed', 'cancelled', 'expired'].includes(job.status)) return job;
        await delay(15);
      }
      assert.fail('Job did not reach terminal state.');
    };
    const wrongHost = () =>
      new Promise((resolve, reject) => {
        const req = httpRequest(
          `${root}/preview-api/jobs`,
          { headers: { Host: 'evil.example' } },
          (res) => {
            res.resume();
            resolve(res.statusCode);
          },
        );
        req.on('error', reject);
        req.end();
      });
    await work({ call, pair, finish, wrongHost });
  } finally {
    const closed = once(server, 'close');
    server.close();
    server.closeAllConnections();
    await closed;
  }
}

test('loopback HTTP UI and one-time session; host, origin and credentials checked', async () => {
  await fixture(async ({ call, pair, wrongHost }) => {
    const page = await call('/');
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Download media/);
    const adapter = await call('/platform.js');
    assert.equal(adapter.status, 200);
    assert.match(await adapter.text(), /createBrowserSaveAdapter/);
    assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    assert.equal((await call('/preview-api/jobs')).status, 401);
    assert.equal((await call('/preview-api/pair', 'POST', { code: 'wrong' })).status, 401);
    await pair();
    assert.equal((await call('/preview-api/jobs')).status, 200);
    const job = '12345678-1234-4abc-8abc-123456789abc';
    assert.equal(
      (await call(`/preview-api/jobs/${job}/pause`, 'POST', { version: '1' })).status,
      409,
    );
    assert.equal(
      (
        await call(
          `/preview-api/jobs/${job}/resume`,
          'POST',
          { version: '1' },
          { headers: { origin: 'https://evil.example' } },
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await call(
          '/preview-api/inspections',
          'POST',
          { url: DEMO_URL },
          { headers: { origin: 'https://evil.example' } },
        )
      ).status,
      403,
    );
    assert.equal((await call('/preview-api/pair', 'POST', { code: 'other' })).status, 403);
    assert.equal(await wrongHost(), 403);
  });
});

test('real SDK sample inspection, 480/720/1080 options, selected binary and SHA, save and removal', async () => {
  await fixture(async ({ call, pair, finish }) => {
    await pair();
    const accepted = await call('/preview-api/inspections', 'POST', { url: DEMO_URL });
    assert.equal(accepted.status, 202);
    const job = await accepted.json();
    assert.equal(job.inspection, null);
    const complete = await finish(job.id);
    assert.equal(complete.status, 'completed');
    assert.deepEqual(
      complete.inspection.options.map((f) => f.height),
      [480, 720, 1080],
    );
    assert.doesNotMatch(JSON.stringify(complete), /https:\/\/|sha256|base64|source/);
    for (const option of complete.inspection.options) {
      const download = await call('/preview-api/downloads', 'POST', {
        inspectionId: job.id,
        optionId: option.id,
      });
      assert.equal(download.status, 202);
      const result = await finish((await download.json()).id);
      assert.equal(result.status, 'completed');
      const asset = await call(`/preview-api/assets/${result.id}`);
      assert.equal(asset.status, 200);
      assert.equal(asset.headers.get('content-type'), 'application/octet-stream');
      const bytes = Buffer.from(await asset.arrayBuffer());
      assert.equal(bytes.length, option.bytes);
      assert.equal(hash(bytes), result.asset.sha256);
      assert.equal(inspectMp4(bytes), true);
      const path = `/preview-api/assets/${result.id}`;
      const etag = asset.headers.get('etag');
      assert.ok(etag);
      const range = await call(path, 'GET', undefined, {
        headers: { Range: 'bytes=2-7', 'If-Range': etag },
      });
      assert.equal(range.status, 206);
      assert.equal(range.headers.get('content-range'), `bytes 2-7/${bytes.length}`);
      assert.deepEqual(Buffer.from(await range.arrayBuffer()), bytes.subarray(2, 8));
      const suffix = await call(path, 'GET', undefined, { headers: { Range: 'bytes=-7' } });
      assert.equal(suffix.status, 206);
      assert.deepEqual(Buffer.from(await suffix.arrayBuffer()), bytes.subarray(-7));
      const head = await call(path, 'HEAD');
      assert.equal(head.status, 200);
      assert.equal(Number(head.headers.get('content-length')), bytes.length);
      assert.equal((await head.arrayBuffer()).byteLength, 0);
      const invalid = await call(path, 'GET', undefined, { headers: { Range: 'bytes=0-1,3-4' } });
      assert.equal(invalid.status, 416);
      const mismatch = await call(path, 'GET', undefined, {
        headers: { Range: 'bytes=2-7', 'If-Range': '"mismatch"' },
      });
      assert.equal(mismatch.status, 200);
      assert.deepEqual(Buffer.from(await mismatch.arrayBuffer()), bytes);

      assert.equal(
        (await call(`/preview-api/assets/${result.id}`, 'GET', undefined, { unauth: true })).status,
        401,
      );
      assert.equal((await call(`/preview-api/assets/${result.id}`, 'DELETE', {})).status, 200);
      assert.equal((await call(`/preview-api/assets/${result.id}`)).status, 404);
    }
  });
});

test('unknown resources, private site and unsupported demo paths cannot fall back', async () => {
  await fixture(async ({ call, pair, finish }) => {
    await pair();
    for (const url of [
      'https://unknown.example/video.mp4?token=secret',
      'https://demo.udm.example/media/480p.mp4',
      'http://localhost/video.mp4',
    ]) {
      const response = await call('/preview-api/inspections', 'POST', { url });
      const result = await finish((await response.json()).id);
      assert.equal(result.status, 'failed');
      assert.equal(result.inspection, null);
      assert.doesNotMatch(JSON.stringify(result), /secret|https?:\/\//);
    }
  });
});

test('request replay has one job, different input conflicts and malformed selections fail', async () => {
  await fixture(async ({ call, pair, finish }) => {
    await pair();
    const key = uuid();
    const opts = { headers: { 'idempotency-key': key } };
    const first = await (
      await call('/preview-api/inspections', 'POST', { url: DEMO_URL }, opts)
    ).json();
    const replay = await (
      await call('/preview-api/inspections', 'POST', { url: DEMO_URL }, opts)
    ).json();
    assert.equal(first.id, replay.id);
    assert.equal(
      (await call('/preview-api/inspections', 'POST', { url: 'https://example.org/' }, opts))
        .status,
      409,
    );
    await finish(first.id);
    assert.equal(
      (await call('/preview-api/downloads', 'POST', { inspectionId: first.id, optionId: uuid() }))
        .status,
      409,
    );
    assert.equal(
      (await call('/preview-api/inspections', 'POST', { url: DEMO_URL, extra: 1 })).status,
      400,
    );
  });
});

test('running cancellation rejects late result; queued cancellation and admission cap', async () => {
  let unblock;
  const service = createJobService({
    inspect: () =>
      new Promise((resolve) => {
        unblock = resolve;
      }),
  });
  try {
    const a = service.inspect(DEMO_URL, uuid());
    await delay(20);
    assert.equal(service.list()[0].status, 'running');
    const b = service.inspect(DEMO_URL, uuid());
    assert.equal(service.cancel(b.id).status, 'cancelled');
    for (let i = 0; i < 19; i++) service.inspect(DEMO_URL, uuid());
    assert.throws(() => service.inspect(DEMO_URL, uuid()), /ADMISSION_LIMIT/);
    assert.equal(service.cancel(a.id).status, 'cancel_requested');
    unblock(ok({ title: 'late', route: 'demo', formats: [] }));
    await delay(20);
    const result = service.list().find((j) => j.id === a.id);
    assert.equal(result.status, 'cancelled');
    assert.equal(result.inspection, null);
  } finally {
    service.stop();
    unblock?.(ok({ title: 'stop', route: 'demo', formats: [] }));
  }
});

test('MP4 boundary rejects malformed boxes, oversized data and invalid config', () => {
  assert.equal(inspectMp4(Buffer.from('<html>not media</html>')), false);
  assert.equal(inspectMp4(Buffer.alloc(8388609)), false);
  assert.equal(inspectMp4(Buffer.from([0, 0, 0, 200, 102, 116, 121, 112])), false);
  assert.throws(() => createMediaService({ urls: [DEMO_URL] }), /exact HTTPS/);
  assert.throws(
    () => createMediaService({ urls: ['https://media.example/a.mp4'] }),
    /Invalid preview configuration/,
  );
});
