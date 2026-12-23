import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, type Socket } from 'node:net';
import { test } from 'vitest';
import { createAttemptAuthority } from '../dist/attempt-authority.js';
import { createDnsResolver } from '../dist/dns-resolver.js';
import { query, readReply } from '../dist/dns-wire.js';

const absolute = 'media.example.';
const url = 'https://media.example/file?key=secret';
const host = '127.0.0.1';
const config = { address: host, port: 53, timeoutMs: 1500 };

function words(...values: number[]) {
  const result = Buffer.alloc(values.length * 2);
  values.forEach((value, index) => {
    result.writeUInt16BE(value, 2 * index);
  });
  return result;
}

function record(kind: number, data: Buffer, owner = words(0xc00c)) {
  return Buffer.concat([owner, words(kind, 1, 0, 30, data.length), data]);
}

function reply(sent: Buffer, records: Buffer[], authority: Buffer[] = [], flags = 0x8500) {
  return Buffer.concat([
    sent.subarray(2, 4),
    words(flags, 1, records.length, authority.length, 0),
    sent.subarray(14),
    ...records,
    ...authority,
  ]);
}

const alias = Buffer.from([3, 99, 100, 110, 192, 18]);
const v4 = Buffer.from([8, 8, 8, 8]);
const soa = record(6, Buffer.concat([words(0xc00c, 0xc00c), Buffer.alloc(20)]), words(0xc012));

function answer(sent: Buffer) {
  return sent.readUInt16BE(sent.length - 4) === 1
    ? reply(sent, [record(1, v4)])
    : reply(sent, [], [soa]);
}

function frame(data: Buffer) {
  return Buffer.concat([words(data.length), data]);
}

async function withServer(
  respond: (sent: Buffer, socket: Socket) => void,
  run: (port: number, queries: Buffer[], active: Set<Socket>) => Promise<void>,
) {
  const queries: Buffer[] = [];
  const active = new Set<Socket>();
  const server = createServer((socket) => {
    active.add(socket);
    socket.on('error', () => socket.destroy());
    socket.once('close', () => active.delete(socket));
    let sent = Buffer.alloc(0);
    socket.on('data', (chunk) => {
      sent = Buffer.concat([sent, chunk]);
      if (sent.length < 2 || sent.length < sent.readUInt16BE(0) + 2) return;
      queries.push(sent);
      respond(sent, socket);
    });
  });
  server.listen(0, host);
  await once(server, 'listening');
  try {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    await run(address.port, queries, active);
  } finally {
    for (const socket of active) socket.destroy();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

function adapter(port: number, timeoutMs = 1500) {
  const result = createDnsResolver({ ...config, port, timeoutMs });
  assert.ok(result.ok);
  return result.value;
}

function authority(port: number, controller: AbortController) {
  const start = Date.now();
  const result = createAttemptAuthority(
    {
      routeId: 'fixture-site',
      revision: 'v1',
      purpose: 'site-page',
      resources: [{ method: 'GET', requestUrl: url }],
      maxAttempts: 2,
    },
    {
      operationId: '12345678-1234-4abc-8abc-123456789abc',
      startedAt: new Date(start).toISOString(),
      deadlineAt: new Date(start + 5000).toISOString(),
    },
    controller.signal,
    { now: () => new Date() },
    { acquisitionTimeoutMs: 3000, deploymentDenyCidrs: [] },
    adapter(port),
  );
  assert.ok(result.ok);
  return result.value;
}

test('UDM-R1-F02-WIRE-001 matches the exact question and authoritative SOA negative', () => {
  const sent = query(absolute, 28);
  assert.equal(sent.readUInt16BE(0), sent.length - 2);
  assert.equal(sent.readUInt16BE(sent.length - 4), 28);
  assert.deepEqual(readReply(answer(sent), sent, 28).data, { status: 'nodata' });
  for (const name of ['bad', 'bad.', 'bad..example.', 'a/b.example.', `${'x'.repeat(254)}.`]) {
    assert.throws(() => query(name, 1));
  }
});

test('UDM-R1-F02-WIRE-002 rejects mismatched IDs, truncated replies and invalid questions', () => {
  const sent = query(absolute, 1);
  const valid = answer(sent);
  for (const offset of [0, 1, 2, 3, 5, 7, 9, 11, 13, 26, 29, 30, 33, 35, 41]) {
    const changed = Buffer.from(valid);
    changed[offset] ^= offset === 2 ? 2 : 1;
    assert.throws(() => readReply(changed, sent, 1), `offset ${offset}`);
  }
  for (let i = 0; i < valid.length; i++) {
    assert.throws(() => readReply(valid.subarray(0, i), sent, 1));
  }
  assert.throws(() => readReply(Buffer.concat([valid, words(0)]), sent, 1));
});

test('UDM-R1-F02-WIRE-003 rejects referrals, absent AA, bad SOA, wrong zone and empty responses', () => {
  const sent = query(absolute, 28);
  const unrelated = Buffer.from([3, 98, 97, 100, 0]);
  for (const packet of [
    reply(sent, []),
    reply(sent, [], [soa], 0x8180),
    reply(sent, [], [soa], 0x8503),
    reply(sent, [], [record(2, words(0xc00c))]),
    reply(sent, [], [record(6, Buffer.alloc(22))]),
    reply(sent, [], [record(6, Buffer.alloc(24), unrelated)]),
    reply(sent, [], [record(6, words(0xc00c, 0xc00c))]),
  ]) {
    assert.throws(() => readReply(packet, sent, 28));
  }
});

test('UDM-R1-F02-WIRE-004 follows bounded in-message CNAMEs and rejects cyclic or malformed names', () => {
  const sent = query(absolute, 1);
  const chained = reply(sent, [record(5, alias), record(1, v4, alias)]);
  assert.equal(readReply(chained, sent, 1).canonical, 'media.example.|cdn.example.');
  for (const records of [
    [record(5, words(0xc00c))],
    [record(5, words(0xffff))],
    [record(5, Buffer.from([64]))],
    [record(5, Buffer.from([1, 255, 0]))],
    [record(5, alias), record(1, v4)],
    [record(1, v4), record(5, alias)],
    [record(5, alias)],
    [record(1, Buffer.alloc(16))],
    [record(1, v4, words(0xc00d))],
  ]) {
    assert.throws(() => readReply(reply(sent, records), sent, 1));
  }
  const v6 = query(absolute, 28);
  const packet = reply(v6, [record(28, Buffer.alloc(16))]);
  assert.deepEqual(readReply(packet, v6, 28).data.addresses, ['0:0:0:0:0:0:0:0']);
});

test('UDM-R1-F02-WIRE-005 rejects malformed resolver settings with no system defaults', () => {
  for (const settings of [
    null,
    { ...config, address: 'localhost' },
    { ...config, address: '::1' },
    { ...config, port: undefined },
    { ...config, port: -1 },
    { ...config, port: 65536 },
    { ...config, port: 1.2 },
    { ...config, timeoutMs: null },
    { ...config, timeoutMs: 0 },
    { ...config, timeoutMs: 1.1 },
    { ...config, timeoutMs: 30001 },
    new Proxy(config, {
      ownKeys() {
        throw new Error('fixture');
      },
    }),
  ]) {
    assert.equal(createDnsResolver(settings).ok, false);
  }
});

test('UDM-R1-F02-WIRE-006 real TCP dual queries use fresh fragmented replies per grant', async () => {
  await withServer(
    (sent, socket) => {
      const data = frame(answer(sent));
      socket.write(data.subarray(0, 1));
      setImmediate(() => socket.end(data.subarray(1)));
    },
    async (port, queries) => {
      const engine = authority(port, new AbortController());
      for (let i = 1; i <= 2; i++) {
        const grant = await engine.acquire(engine.handle, 'site-page', 'GET', url);
        assert.ok(grant.ok);
        const dial = engine.consume(engine.handle, grant.value, 'site-page', 'GET', url);
        assert.ok(dial.ok);
        assert.equal(dial.value.peer, '8.8.8.8');
        assert.equal(queries.length, 2 * i);
        for (const sent of queries) {
          assert.ok(!sent.includes('secret'));
          assert.equal(sent.subarray(14, 29).toString('hex'), '056d65646961076578616d706c6500');
        }
      }
    },
  );
});

test('UDM-R1-F02-WIRE-007 actual mixed responses cannot mint a grant', async () => {
  await withServer(
    (sent, socket) => {
      const data =
        sent.readUInt16BE(sent.length - 4) === 1
          ? reply(sent, [record(1, v4), record(1, Buffer.from([127, 0, 0, 1]))])
          : answer(sent);
      socket.end(frame(data));
    },
    async (port) => {
      const engine = authority(port, new AbortController());
      const grant = await engine.acquire(engine.handle, 'site-page', 'GET', url);
      assert.ok(!grant.ok);
      assert.equal(grant.error.code, 'DESTINATION_DENIED');
    },
  );
});

test('UDM-R1-F02-WIRE-008 timeout and operation abort close both pending TCP sockets', async () => {
  for (const cancel of [true, false]) {
    const controller = new AbortController();
    const closed: Promise<unknown>[] = [];
    await withServer(
      (_, socket) => {
        closed.push(once(socket, 'close'));
        if (cancel && closed.length === 2) controller.abort();
      },
      async (port, queries, active) => {
        await assert.rejects(
          adapter(port, cancel ? 1500 : 300).resolve(absolute, controller.signal),
        );
        assert.equal(queries.length, 2);
        await Promise.all(closed);
        assert.equal(active.size, 0);
        await assert.rejects(adapter(port).resolve(absolute, AbortSignal.abort()));
        assert.equal(queries.length, 2);
      },
    );
  }
});

test('UDM-R1-F02-WIRE-009 incomplete and oversized frames fail closed without fallback', async () => {
  for (const bytes of [words(9), words(16385), words(128, 1), Buffer.alloc(17000)]) {
    await withServer(
      (_, socket) => socket.end(bytes),
      async (port) => {
        await assert.rejects(adapter(port).resolve(absolute, new AbortController().signal));
      },
    );
  }
});

test('UDM-R1-F02-WIRE-010 mismatched canonical chains cannot produce valid DNS data', async () => {
  await withServer(
    (sent, socket) => {
      const response =
        sent.readUInt16BE(sent.length - 4) === 1
          ? reply(sent, [record(5, alias), record(1, v4, alias)])
          : answer(sent);
      socket.end(frame(response));
    },
    async (port) => {
      const engine = authority(port, new AbortController());
      const grant = await engine.acquire(engine.handle, 'site-page', 'GET', url);
      assert.ok(!grant.ok);
      assert.equal(grant.error.code, 'INVALID_DNS_ANSWER');
    },
  );
});
