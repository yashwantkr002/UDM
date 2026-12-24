import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdtemp, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDeviceSink } from '../../desktop/runtime/device-save.mjs';
import { createNativeClient } from '../native-client/client.mjs';
import { createPreviewServer } from '../src/server.mjs';
import { createMediaService, DEMO_URL, inspectMp4 } from '../src/media.mjs';

async function fixture(native, work) {
  const { server, pairingCode } = createPreviewServer(createMediaService(), undefined, { native });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  try {
    await work(port, pairingCode);
  } finally {
    const closed = once(server, 'close');
    server.close();
    server.closeAllConnections();
    await closed;
  }
}
const hasher = () => {
  const h = createHash('sha256');
  return { update: (bytes) => h.update(bytes), hex: () => h.digest('hex') };
};
const client = (port, fetchImpl = fetch) =>
  createNativeClient({ port, fetchImpl, uuid: randomUUID });
async function finished(adapter, id) {
  for (let i = 0; i < 140; i++) {
    const row = (await adapter.list()).find((item) => item.id === id);
    if (row?.status === 'completed') return row;
    if (row && ['failed', 'cancelled', 'expired'].includes(row.status)) assert.fail(row.status);
    await delay(15);
  }
  assert.fail('JOB_TIMEOUT');
}
test('native routes disabled by default and local browser cannot opt in', async () => {
  await fixture(false, async (port, code) => {
    await assert.rejects(client(port).pair(code), /REQUEST_404/);
  });
  await fixture(true, async (port, code) => {
    const root = `http://127.0.0.1:${port}`;
    const pair = (headers) =>
      fetch(`${root}/native-preview/v1/pair`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ code }),
      });
    for (const headers of [
      { Origin: root },
      { Cookie: 'udm_local=x' },
      { 'Sec-Fetch-Site': 'same-origin' },
    ]) {
      assert.equal((await pair(headers)).status, 403);
    }
    assert.equal((await fetch(`${root}/native-preview/v1/jobs`)).status, 401);
    await assert.rejects(client(port).pair('a'.repeat(24)), /REQUEST_401/);
    const adapter = client(port);
    const paired = await adapter.pair(code);
    assert.deepEqual(Object.keys(paired).sort(), ['expiresAt', 'storageMode']);
    await assert.rejects(client(port).pair(code), /REQUEST_403/);
    assert.equal((await fetch(`${root}/preview-api/jobs`)).status, 401);
    assert.deepEqual(await adapter.list(), []);
    await adapter.logout();
    await assert.rejects(adapter.list(), /PAIR_REQUIRED/);
  });
});
test('native adapter inspects 3 real fixture qualities and transfers a verified MP4 to device sink', async () => {
  await fixture(true, async (port, code) => {
    const adapter = client(port);
    await adapter.pair(code);
    const inspection = await finished(adapter, (await adapter.inspect(DEMO_URL)).id);
    assert.deepEqual(
      inspection.inspection.options.map((o) => o.height),
      [480, 720, 1080],
    );
    const job = await finished(
      adapter,
      (await adapter.download(inspection.id, inspection.inspection.options[1].id)).id,
    );
    const directory = await mkdtemp(join(tmpdir(), 'udm-device-'));
    try {
      const output = join(directory, 'video.mp4');
      const result = await adapter.deliver(job.id, {
        hash: hasher(),
        openSink: () => openDeviceSink(output),
      });
      const bytes = await readFile(output);
      assert.equal(bytes.length, result.bytes);
      assert.equal(createHash('sha256').update(bytes).digest('hex'), result.sha256);
      assert.ok(inspectMp4(bytes));
      let aborted = false;
      await assert.rejects(
        adapter.deliver(job.id, {
          hash: { update() {}, hex: () => '0'.repeat(64) },
          async openSink() {
            return {
              write() {},
              commit() {
                assert.fail('corrupt transfer published');
              },
              abort() {
                aborted = true;
              },
            };
          },
        }),
        /ASSET_INTEGRITY/,
      );
      assert.ok(aborted);
      await assert.rejects(
        adapter.deliver(job.id, { maxBytes: 1, hash: hasher() }),
        /ASSET_UNAVAILABLE/,
      );
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
test('native client rejects redirected replies, invalid input and unpaired requests', async () => {
  const adapter = client(4173, async () => ({ redirected: true, body: null }));
  await assert.rejects(adapter.pair('a'.repeat(24)), /REDIRECT_DENIED/);
  await assert.rejects(adapter.list(), /PAIR_REQUIRED/);
  assert.throws(() => adapter.inspect('file:///etc/passwd'), /INVALID_URL/);
  assert.throws(() => adapter.download('../path', 'option'), /INVALID_JOB/);
  assert.throws(() => adapter.control(randomUUID(), 'arbitrary', '1'), /INVALID_ACTION/);
});

test('desktop exclusive sink never overwrites and removes failed staging files', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'udm-save-'));
  try {
    const output = join(directory, 'video.mp4');
    await writeFile(output, 'existing');
    const sink = await openDeviceSink(output);
    await sink.write(Buffer.from('replacement'));
    await assert.rejects(sink.commit(), { code: 'EEXIST' });
    await sink.abort();
    assert.equal(await readFile(output, 'utf8'), 'existing');
    assert.deepEqual(await readdir(directory), ['video.mp4']);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
