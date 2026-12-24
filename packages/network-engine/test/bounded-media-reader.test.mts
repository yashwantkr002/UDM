import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { test } from 'vitest';
import { BOUNDED_MEDIA_BYTES, createBoundedMediaReader } from '@udm/network-engine';
import { analyzeUrl } from '@udm/core';

const url = 'https://media.example/a.mp4?token=opaque';
const config = {
  approvedUrls: [url],
  dnsAddress: '127.0.0.1',
  dnsPort: 53,
  deploymentDenyCidrs: [],
};
const context = () => ({
  operationId: randomUUID(),
  startedAt: new Date().toISOString(),
  deadlineAt: new Date(Date.now() + 10000).toISOString(),
});
const get = (result) => {
  assert.ok(result.ok);
  return result.value;
};

test('bounded reader only admits exact HTTPS resources and valid trusted resolver configuration', async () => {
  assert.equal(BOUNDED_MEDIA_BYTES, 8388608);
  assert.equal(createBoundedMediaReader({ ...config, dnsAddress: 'invalid' }).ok, false);
  assert.equal(createBoundedMediaReader({ ...config, deploymentDenyCidrs: ['invalid'] }).ok, false);
  for (const invalid of [
    'ftp://media.example/a',
    'http://media.example/a',
    `${url}#fragment`,
    'https://MEDIA.example/a',
    'https://localhost/a',
  ]) {
    assert.equal(createBoundedMediaReader({ ...config, approvedUrls: [invalid] }).ok, false);
  }
  assert.equal(
    createBoundedMediaReader({ ...config, approvedUrls: Array(65).fill(url) }).ok,
    false,
  );
  const { read, readRange } = get(createBoundedMediaReader(config));
  assert.equal(
    (await readRange(url, context(), new AbortController().signal, { start: -1, end: 1 })).ok,
    false,
  );
  assert.equal(
    (await read(`${url}&different`, context(), new AbortController().signal)).error.code,
    'POLICY_DENIED',
  );
  assert.equal((await read(url, context(), null)).error.code, 'INVALID_SCOPE');
  const stopped = new AbortController();
  stopped.abort();
  assert.equal((await read(url, context(), stopped.signal)).error.code, 'CANCELLED');
});

test('bounded reader requires live direct route guard, propagates controlled DNS error and revokes scope', async () => {
  const server = createServer((socket) => {
    socket.destroy();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const { read } = get(createBoundedMediaReader({ ...config, dnsPort: address.port }));
    const guard = { purpose: 'direct-inspection' as const, allows: () => true, onClose() {} };
    assert.equal(
      (await read(url, context(), new AbortController().signal, { ...guard, purpose: 'site-page' }))
        .ok,
      false,
    );
    assert.equal(
      (await read(url, context(), new AbortController().signal, { ...guard, allows: () => false }))
        .error.code,
      'POLICY_DENIED',
    );
    assert.equal(
      (await read(url, context(), new AbortController().signal, guard)).error.code,
      'DNS_FAILED',
    );
    assert.equal(
      (await read(url, context(), new AbortController().signal)).error.code,
      'DNS_FAILED',
    );
    const invalid = get(analyzeUrl(url));
    assert.equal(invalid.requestUrl, url);
  } finally {
    server.close();
  }
});
