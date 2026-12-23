import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import {
  createServer as createTlsServer,
  getCACertificates,
  setDefaultCACertificates,
} from 'node:tls';
import { test, vi } from 'vitest';
import { createAttemptAuthority, type AttemptAuthority } from '../dist/attempt-authority.js';
import { matchesPeer } from '../dist/http-exchange.js';
import { createMediaRouter } from '@udm/core';
import { createHttpTransport, createShortLinkPort } from '../dist/http-transport.js';

const host = '127.0.0.1';
const base = 'http://media.example';
const url = `${base}/file%2Fpart?key=secret&key=2`;
const limits = { maxHeaderBytes: 4096, maxBodyBytes: 32 };
const valid =
  'HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nContent-Length: 2\r\nSet-Cookie: a=b\r\n\r\nok';
const redirect = (location: string) => `HTTP/1.1 302 Found\r\nLocation: ${location}\r\n\r\n`;
const request = (requestUrl = url, method = 'GET') => ({ method, requestUrl });

// Git for Windows usually exposes git.exe but keeps its other tools off PATH.
// Resolve only inside this test fixture. Never add Git's bin directories to PATH.
function opensslCommand(cwd: string): string {
  if (process.platform !== 'win32') return 'openssl';
  try {
    const gitCore = execFileSync('git.exe', ['--exec-path'], {
      cwd,
      encoding: 'utf8',
      windowsHide: true,
    }).trim();
    if (isAbsolute(gitCore)) {
      const prefix = join(gitCore, '..', '..');
      for (const dir of [prefix, join(prefix, '..', 'usr')]) {
        const executable = join(dir, 'bin', 'openssl.exe');
        if (existsSync(executable)) {
          console.info('TLS fixture using OpenSSL bundled with Git for Windows');
          return executable;
        }
      }
    }
  } catch {
    // A standalone OpenSSL installation can also run these tests without Git.
  }
  return 'openssl';
}

function certificate() {
  const cwd = mkdtempSync(join(tmpdir(), 'udm-tls-'));
  try {
    const args = [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=media.example',
      '-addext',
      'subjectAltName=DNS:media.example',
      '-keyout',
      'key.pem',
      '-out',
      'cert.pem',
    ];
    const command = opensslCommand(cwd);
    try {
      execFileSync(command, args, { cwd, stdio: 'ignore', windowsHide: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      throw new Error(
        'TLS tests require OpenSSL. Use Git for Windows with bundled OpenSSL or put openssl on PATH.',
        { cause: error },
      );
    }
    return { key: readFileSync(join(cwd, 'key.pem')), cert: readFileSync(join(cwd, 'cert.pem')) };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

async function serve(
  reply: (data: string, socket: Socket, index: number) => void,
  run: (port: number, requests: string[], accepted: Socket[]) => Promise<void>,
  credentials?: ReturnType<typeof certificate>,
  onAccept?: (socket: Socket) => void,
) {
  const requests: string[] = [];
  const accepted: Socket[] = [];
  const receive = (socket: Socket) => {
    socket.on('error', () => socket.destroy());
    let data = '';
    socket.on('data', (chunk) => {
      data += chunk.toString('latin1');
      if (!data.includes('\r\n\r\n')) return;
      requests.push(data);
      reply(data, socket, requests.length);
    });
  };
  const server = credentials ? createTlsServer(credentials, receive) : createServer(receive);
  server.on('connection', (socket: Socket) => {
    accepted.push(socket);
    onAccept?.(socket);
    socket.on('error', () => socket.destroy());
  });
  server.listen(0, host);
  await once(server, 'listening');
  try {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    await run(address.port, requests, accepted);
  } finally {
    for (const socket of accepted) socket.destroy();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

// Keep production DNS, grant and deny rules intact. Substitute only the final
// verified dial parameters inside this fixture for its ephemeral loopback peer.
function fixtureTransport(authority: AttemptAuthority, purpose: string, policy: unknown) {
  return createHttpTransport(authority, purpose, policy, {
    purpose: 'site-page',
    allows: () => true,
    onClose() {},
  });
}

function fixture(
  port: number,
  resources = [request()],
  timeout = 3500,
  policy = limits,
  purpose = 'site-page',
) {
  const controller = new AbortController();
  const start = Date.now();
  const calls: string[] = [];
  const instance = createAttemptAuthority(
    { routeId: 'fixture', revision: 'r1', purpose, resources, maxAttempts: 12 },
    {
      operationId: '12345678-1234-4abc-8abc-123456789abc',
      startedAt: new Date(start).toISOString(),
      deadlineAt: new Date(start + timeout).toISOString(),
    },
    controller.signal,
    { now: () => new Date() },
    { deploymentDenyCidrs: [], acquisitionTimeoutMs: 2500 },
    {
      async resolve(name) {
        calls.push(name);
        return { a: { status: 'answers', addresses: ['8.8.8.8'] }, aaaa: { status: 'nodata' } };
      },
    },
  );
  assert.ok(instance.ok);
  const real = instance.value;
  const authority: AttemptAuthority = {
    ...real,
    consume(...args) {
      const result = real.consume(...args);
      if (!result.ok) return result;
      const original = result.value.request;
      const local = { ...original.url, effectivePort: port as 80 };
      return {
        ok: true,
        value: { ...result.value, peer: host, request: { ...original, url: local } },
      };
    },
  };
  const transport = fixtureTransport(authority, 'site-page', policy);
  assert.ok(transport.ok);
  return {
    send: transport.value.request,
    range: transport.value.requestRange,
    calls,
    controller,
    authority,
  };
}

function failure(result: { ok: boolean; error?: { code: string } }, code: string) {
  assert.equal(result.ok, false);
  assert.equal(result.error?.code, code);
  assert.doesNotMatch(JSON.stringify(result), /secret|media\.example|127\.0\.0\.1|8\.8\.8\.8/);
}

test('UDM-R1-F02-HTTP-001 GET preserves signed resource and Host and exposes only bounded output', async () => {
  await serve(
    (_, socket) => socket.end(valid),
    async (port, requests, accepted) => {
      const { send, calls } = fixture(port);
      const result = await send(request());
      assert.ok(result.ok);
      assert.equal(result.value.status, 200);
      assert.equal(result.value.contentType, 'text/plain');
      assert.equal(Buffer.from(result.value.body).toString(), 'ok');
      assert.deepEqual(Object.keys(result.value).sort(), ['body', 'contentType', 'status']);
      assert.deepEqual(calls, ['media.example.']);
      assert.equal(accepted.length, 1);
      const data = requests[0] ?? '';
      assert.ok(data.startsWith('GET /file%2Fpart?key=secret&key=2 HTTP/1.1\r\n'));
      assert.match(data, /Host: media\.example\r\n/i);
      assert.match(data, /Connection: close/i);
      assert.match(data, /Accept-Encoding: identity/i);
      assert.doesNotMatch(data, /cookie|authorization|proxy/i);
    },
  );
});

test('UDM-R1-F02-HTTP-002 HEAD permits representation length without reading a body', async () => {
  await serve(
    (_, socket) => socket.end('HTTP/1.1 200 OK\r\nContent-Length: 9999\r\n\r\n'),
    async (port) => {
      const head = request(url, 'HEAD');
      const result = await fixture(port, [head]).send(head);
      assert.ok(result.ok);
      assert.equal(result.value.body.length, 0);
    },
  );
});

test('UDM-R1-F02-HTTP-003 rejects missing limits, request overrides and malformed URLs before DNS', async () => {
  const { authority, calls, send } = fixture(80);
  const throwing = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error('secret');
      },
    },
  );
  for (const policy of [
    null,
    {},
    throwing,
    { ...limits, maxHeaderBytes: 0 },
    { ...limits, maxBodyBytes: 8388609 },
    { ...limits, proxy: true },
  ]) {
    failure(fixtureTransport(authority, 'site-page', policy), 'POLICY_DENIED');
  }
  failure(fixtureTransport(authority, 'short-link', limits), 'POLICY_DENIED');
  for (const input of [
    throwing,
    null,
    {},
    request('bad'),
    request(url, 'POST'),
    request(`${url}#nav`),
    request('https://user@media.example/'),
    { ...request(), headers: {} },
    { ...request(), proxy: host },
    { ...request(), body: 'secret' },
  ]) {
    failure(await send(input), 'POLICY_DENIED');
  }
  assert.equal(calls.length, 0);
});

test('UDM-R1-F02-HTTP-004 peer verification compares normalized IPv4, mapped address and exact port', () => {
  const attempt = { peer: '8.8.8.8', request: { url: { effectivePort: 443 } } };
  const verify = (remoteAddress: string, remotePort = 443) =>
    matchesPeer(
      { remoteAddress, remotePort } as Socket,
      attempt as Parameters<typeof matchesPeer>[1],
    );
  assert.ok(verify('8.8.8.8'));
  assert.ok(verify('::ffff:8.8.8.8'));
  assert.ok(!verify('::8.8.8.8'));
  assert.ok(!verify('8.8.8.8', 80));
  assert.ok(!verify('127.0.0.1'));
  assert.ok(!verify('bad'));
});

test('UDM-R1-F02-HTTP-005 actual peer mismatch destroys the stream before a single request byte', async () => {
  let bytes = 0;
  await serve(
    () => assert.fail('Unexpected request'),
    async (port, requests, accepted) => {
      const original = Socket.prototype.connect;
      const closed = Promise.withResolvers<void>();
      Socket.prototype.connect = function (options, ...rest) {
        if (options?.port === port) {
          Object.defineProperty(this, 'remotePort', { value: port + 1 });
        }
        return original.call(this, options, ...rest);
      };
      try {
        const result = await fixture(port).send(request());
        failure(result, 'PEER_MISMATCH');
        const peer = accepted[0];
        assert.ok(peer);
        bytes += peer.bytesRead;
        if (!peer.destroyed) {
          peer.on('data', (chunk) => {
            bytes += chunk.length;
          });
          peer.once('close', () => closed.resolve());
          await closed.promise;
        }
        assert.equal(bytes, 0);
        assert.equal(requests.length, 0);
      } finally {
        Socket.prototype.connect = original;
      }
    },
  );
});

test('UDM-R1-F02-HTTP-006 TLS verifies original hostname and SNI under a test-only trust root', async () => {
  const creds = certificate();
  const saved = getCACertificates();
  const secureUrl = url.replace('http:', 'https:');
  const wrong = secureUrl.replace('media.example', 'wrong.example');
  try {
    await serve(
      (_, socket) => {
        assert.equal(socket.servername, 'media.example');
        socket.end(valid);
      },
      async (port, requests) => {
        const untrusted = fixture(port, [request(secureUrl)]);
        failure(await untrusted.send(request(secureUrl)), 'TLS_FAILED');
        setDefaultCACertificates([creds.cert]);
        const badName = fixture(port, [request(wrong)]);
        failure(await badName.send(request(wrong)), 'TLS_FAILED');
        assert.equal(requests.length, 0);
        const trusted = fixture(port, [request(secureUrl)]);
        const result = await trusted.send(request(secureUrl));
        assert.ok(result.ok);
        assert.equal(requests.length, 1);
        assert.match(requests[0] ?? '', /Host: media\.example/i);
      },
      creds,
    );
  } finally {
    setDefaultCACertificates(saved);
  }
});

test('UDM-R1-F02-HTTP-007 per-hop reauthorization and resolution preserve exact relative query', async () => {
  const target = `${base}/next?k=2&k=1`;
  await serve(
    (_, socket, index) => socket.end(index === 1 ? redirect('./next?k=2&k=1#nav') : valid),
    async (port, requests, accepted) => {
      const { send, calls } = fixture(port, [request(), request(target)]);
      assert.ok((await send(request())).ok);
      assert.deepEqual(calls, ['media.example.', 'media.example.']);
      assert.equal(accepted.length, 2);
      assert.match(requests[1] ?? '', /^GET \/next\?k=2&k=1 HTTP/);
    },
  );
});

test('UDM-R1-F02-HTTP-008 denied next origin, loop, malformed or duplicate Location stop on first hop', async () => {
  const cases = [
    [redirect('//other.example/file'), 'POLICY_DENIED'],
    [redirect(`${url}#nav`), 'REDIRECT_LOOP'],
    [redirect('https://user@other.example/'), 'REDIRECT_FORBIDDEN'],
    [redirect('https://media.example/a/../b'), 'REDIRECT_FORBIDDEN'],
    [redirect('/bad%zz'), 'REDIRECT_FORBIDDEN'],
    [redirect("/next?q='"), 'REDIRECT_FORBIDDEN'],
    [redirect('/next{'), 'REDIRECT_FORBIDDEN'],
    [redirect('/bad path'), 'REDIRECT_FORBIDDEN'],
    [redirect('/bad\\path'), 'REDIRECT_FORBIDDEN'],
    [redirect('/one\r\nLocation: /two'), 'REDIRECT_FORBIDDEN'],
    ['HTTP/1.1 302 Found\r\n\r\n', 'REDIRECT_FORBIDDEN'],
    ['HTTP/1.1 305 Proxy\r\nLocation: /file\r\n\r\n', 'REDIRECT_FORBIDDEN'],
  ];
  for (const [response, code] of cases) {
    await serve(
      (_, socket) => socket.end(response),
      async (port, requests) => {
        const { send, calls } = fixture(port);
        failure(await send(request()), code);
        assert.equal(calls.length, 1);
        assert.equal(requests.length, 1);
      },
    );
  }
});

test('UDM-R1-F02-HTTP-009 five redirects allowed and sixth rejected without dialing target', async () => {
  for (const count of [5, 6]) {
    const resources = Array.from({ length: 7 }, (_, i) => request(`${base}/${i}`));
    await serve(
      (_, socket, i) => socket.end(i <= count ? redirect(`/${i}`) : valid),
      async (port, requests) => {
        const { send, calls } = fixture(port, resources);
        const result = await send(resources[0]);
        if (count === 5) assert.ok(result.ok);
        else failure(result, 'REDIRECT_LIMIT');
        assert.equal(calls.length, 6);
        assert.equal(requests.length, 6);
      },
    );
  }
});

test('UDM-R1-F02-HTTP-010 HTTPS downgrade fails before another lookup even with target in scope', async () => {
  const creds = certificate();
  const saved = getCACertificates();
  const secureUrl = url.replace('http:', 'https:');
  try {
    setDefaultCACertificates([creds.cert]);
    await serve(
      (_, socket) => socket.end(redirect(url)),
      async (port, requests) => {
        const { send, calls } = fixture(port, [request(secureUrl), request()]);
        failure(await send(request(secureUrl)), 'REDIRECT_FORBIDDEN');
        assert.equal(calls.length, 1);
        assert.equal(requests.length, 1);
      },
      creds,
    );
  } finally {
    setDefaultCACertificates(saved);
  }
});

test('UDM-R1-F02-HTTP-011 excessive and truncated body, unsupported encoding and headers fail closed', async () => {
  const cases = [
    ['Content-Length: 9999\r\n\r\n', 'RESPONSE_LIMIT'],
    [`Transfer-Encoding: chunked\r\n\r\n21\r\n${'x'.repeat(33)}\r\n0\r\n\r\n`, 'RESPONSE_LIMIT'],
    ['Content-Encoding: gzip\r\n\r\n', 'UNSUPPORTED_CODING'],
    ['Transfer-Encoding: gzip, chunked\r\n\r\n', 'UNSUPPORTED_CODING'],
    ['Trailer: extra\r\n\r\n', 'UNSUPPORTED_CODING'],
    ['Content-Length: 20\r\n\r\npartial', 'NETWORK_FAILED'],
    [`X-Size: ${'x'.repeat(5000)}\r\n\r\n`, 'RESPONSE_LIMIT'],
    ['bad header\r\n\r\n', 'NETWORK_FAILED'],
  ];
  for (const [response, code] of cases) {
    await serve(
      (_, socket) => socket.end(`HTTP/1.1 200 OK\r\n${response}`),
      async (port) => failure(await fixture(port).send(request()), code),
    );
  }
});

test('UDM-R1-F02-HTTP-012 cancellation during connect, TLS, headers or body closes the socket', async () => {
  await serve(
    () => assert.fail('Unexpected request'),
    async (port) => {
      const { controller, send } = fixture(port);
      const original = Socket.prototype.connect;
      let pending: Socket | undefined;
      Socket.prototype.connect = function (options, ...rest) {
        const result = original.call(this, options, ...rest);
        if (options?.port === port && this.connecting) {
          pending = this;
          controller.abort();
        }
        return result;
      };
      try {
        failure(await send(request()), 'CANCELLED');
        assert.ok(pending?.destroyed);
        assert.equal(pending.bytesWritten, 0);
      } finally {
        Socket.prototype.connect = original;
      }
    },
  );

  // Cancel only after the server receives the TLS ClientHello.
  const hello = Promise.withResolvers<void>();
  const disconnected = Promise.withResolvers<void>();
  await serve(
    () => {},
    async (port) => {
      const target = request(url.replace('http:', 'https:'));
      const { controller, send } = fixture(port, [target]);
      const result = send(target);
      await hello.promise;
      controller.abort();
      failure(await result, 'CANCELLED');
      await disconnected.promise;
    },
    undefined,
    (socket) => {
      socket.once('data', () => hello.resolve());
      socket.once('close', () => disconnected.resolve());
    },
  );

  for (const body of [false, true]) {
    const ready = Promise.withResolvers<void>();
    const closed = Promise.withResolvers<void>();
    await serve(
      (_, socket) => {
        socket.once('close', () => closed.resolve());
        if (body) socket.write('HTTP/1.1 200 OK\r\nContent-Length: 20\r\n\r\na');
        setImmediate(() => ready.resolve());
      },
      async (port) => {
        const { controller, send } = fixture(port);
        const result = send(request());
        await ready.promise;
        controller.abort('secret');
        failure(await result, 'CANCELLED');
        await closed.promise;
      },
    );
  }
});

test('UDM-R1-F02-HTTP-013 deadline closes a stalled TLS handshake or HTTP response', async () => {
  for (const target of [url, url.replace('http:', 'https:')]) {
    await serve(
      () => {},
      async (port, _, accepted) => {
        const { send } = fixture(port, [request(target)], 300);
        failure(await send(request(target)), 'DEADLINE_EXCEEDED');
        assert.equal(accepted.length, 1);
      },
    );
  }
});

test('UDM-R1-F02-HTTP-014 upgrade, interim replies, and cumulative header overflow are denied', async () => {
  for (const response of [
    'HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n',
    'HTTP/1.1 103 Early Hints\r\n\r\n',
  ]) {
    await serve(
      (_, socket) => socket.end(response),
      async (port) => failure(await fixture(port).send(request()), 'NETWORK_FAILED'),
    );
  }
  await serve(
    (_, socket, index) => socket.end(index === 1 ? redirect('/next') : valid),
    async (port) => {
      const { send } = fixture(port, [request(), request(`${base}/next`)], 3500, {
        ...limits,
        maxHeaderBytes: 90,
      });
      failure(await send(request()), 'RESPONSE_LIMIT');
    },
  );
});

test('UDM-R1-F02-HTTP-015 exact byte budget counts whitespace and accepts a body at the limit', async () => {
  const payload = 'HTTP/1.1 200 OK\r\nX-Test:     x\r\nContent-Length: 2\r\n\r\n';
  for (const delta of [0, -1]) {
    await serve(
      (_, socket) => {
        socket.write(payload.slice(0, -1));
        setImmediate(() => socket.end(`${payload.slice(-1)}ok`));
      },
      async (port) => {
        const { send } = fixture(port, [request()], 3500, {
          maxHeaderBytes: payload.length + delta,
          maxBodyBytes: 2,
        });
        const result = await send(request());
        if (delta === 0) assert.ok(result.ok);
        else failure(result, 'RESPONSE_LIMIT');
      },
    );
  }
});

test('UDM-R1-F02-HTTP-016 acquisition and consume errors never reach a socket', async () => {
  const { authority, controller } = fixture(80);
  const failed = {
    ...authority,
    consume: () => {
      throw new Error('secret');
    },
  };
  const transport = fixtureTransport(failed, 'site-page', limits);
  assert.ok(transport.ok);
  failure(await transport.value.request(request()), 'NETWORK_FAILED');
  const rejecting = fixtureTransport(
    {
      ...authority,
      consume: () => authority.consume({}, null, 'site-page', 'GET', url),
    },
    'site-page',
    limits,
  );
  assert.ok(rejecting.ok);
  failure(await rejecting.value.request(request()), 'GRANT_DENIED');
  controller.abort();
  failure(await transport.value.request(request()), 'CANCELLED');
});

test('UDM-R1-F02-HTTP-017 shared ten second timer revokes a stalled acquisition', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  try {
    const { authority } = fixture(80, [request()], 20_000);
    const transport = fixtureTransport(
      {
        ...authority,
        async acquire(...args) {
          await once(authority.signal, 'abort');
          return authority.acquire(...args);
        },
      },
      'site-page',
      limits,
    );
    assert.ok(transport.ok);
    const pending = transport.value.request(request());
    await vi.advanceTimersByTimeAsync(10_000);
    failure(await pending, 'DEADLINE_EXCEEDED');
    assert.ok(authority.signal.aborted);
    assert.equal(vi.getTimerCount(), 0);
  } finally {
    vi.useRealTimers();
  }
});

test('UDM-R1-F02-HTTP-018 expired dial and invalid port fail before writing', async () => {
  const { authority } = fixture(-1);
  const badPort = fixtureTransport(authority, 'site-page', limits);
  assert.ok(badPort.ok);
  failure(await badPort.value.request(request()), 'NETWORK_FAILED');
  const expired = fixtureTransport(
    {
      ...authority,
      consume(...args) {
        const result = authority.consume(...args);
        assert.ok(result.ok);
        return { ok: true, value: { ...result.value, acquisitionDeadline: -1 } };
      },
    },
    'site-page',
    limits,
  );
  assert.ok(expired.ok);
  failure(await expired.value.request(request()), 'DEADLINE_EXCEEDED');

  // A grant consumed just before revocation must never start a dial.
  const revoked = fixtureTransport(
    {
      ...authority,
      consume(...args) {
        const result = authority.consume(...args);
        assert.ok(result.ok);
        authority.revoke();
        return result;
      },
    },
    'site-page',
    limits,
  );
  assert.ok(revoked.ok);
  failure(await revoked.value.request(request()), 'POLICY_DENIED');
});

function routeFixture(port, purpose, extra = [], headerLimit = 4096) {
  const target = 'http://site.example/watch/v';
  const resources = [url, target, ...extra].map((path) => request(path));
  const { authority, calls, controller } = fixture(port, resources, 3500, limits, purpose);
  const direct = purpose === 'direct-inspection';
  const registry = {
    revision: 1,
    registeredHosts: ['site.example'],
    resolve(candidate) {
      if (candidate.requestUrl === target) {
        return { ok: true, value: { extractor: { metadata: { id: 'alpha' } } } };
      }
      return { ok: false, error: { code: 'UNREGISTERED_HOST' } };
    },
  };
  const provider = {
    origin: base,
    enabled: true,
    resources: [url, ...extra],
    nextOrigins: [base],
    targets: [{ origin: 'http://site.example', extractorId: 'alpha' }],
  };
  const router = createMediaRouter(registry, {
    revision: 1,
    direct: direct ? [{ origin: base, resources: [url, ...extra] }] : [],
    providers: purpose === 'short-link' ? [provider] : [],
  });
  assert.ok(router.ok);
  const inspect = async ({ guard, url }) => {
    const transport = createHttpTransport(authority, purpose, limits, guard);
    assert.ok(transport.ok);
    return transport.value.request(request(url.requestUrl));
  };
  const ports = {
    signal: controller.signal,
    operation: { deadlineAt: new Date(Date.now() + 3500).toISOString() },
    clock: { now: () => new Date() },
    openShortLink() {
      const adapter = createShortLinkPort(authority, headerLimit);
      assert.ok(adapter.ok);
      return adapter.value;
    },
    direct: inspect,
    site: purpose === 'site-page' ? inspect : async (route) => ({ ok: true, value: route.url }),
  };
  const run = () => router.value.dispatch(purpose === 'site-page' ? target : url, ports);
  return { run, target, authority, calls };
}

test('UDM-R1-F02-ROUTE-027 missing or wrong guard blocks transport creation', async () => {
  const { authority, calls } = fixture(80);
  failure(createHttpTransport(authority, 'site-page', limits), 'POLICY_DENIED');
  failure(fixtureTransport(authority, 'direct-inspection', limits), 'POLICY_DENIED');
  failure(createShortLinkPort(authority, 0), 'POLICY_DENIED');
  assert.deepEqual(calls, []);
});

test('UDM-R1-F02-ROUTE-028 direct cannot redirect to an in-scope site', async () => {
  await serve(
    (_, socket) => socket.end(redirect('http://site.example/watch/v')),
    async (port, requests) => {
      const { run, calls } = routeFixture(port, 'direct-inspection');
      failure(await run(), 'POLICY_DENIED');
      assert.deepEqual(calls, ['media.example.']);
      assert.equal(requests.length, 1);
    },
  );
});

test('UDM-R1-F02-ROUTE-029 site cannot redirect to an in-scope file', async () => {
  await serve(
    (_, socket) => socket.end(redirect(url)),
    async (port, requests) => {
      const { run, calls } = routeFixture(port, 'site-page');
      failure(await run(), 'POLICY_DENIED');
      assert.deepEqual(calls, ['site.example.']);
      assert.equal(requests.length, 1);
    },
  );
});

test('UDM-R1-F02-ROUTE-030 direct redirect needs both grants and fresh DNS', async () => {
  await serve(
    (_, socket, index) => socket.end(index === 1 ? redirect('/next') : valid),
    async (port, requests) => {
      const { run, calls } = routeFixture(port, 'direct-inspection', [`${base}/next`]);
      const result = await run();
      assert.ok(result.ok);
      assert.equal(result.value.status, 200);
      assert.deepEqual(calls, ['media.example.', 'media.example.']);
      assert.match(requests[1], /^GET \/next HTTP/);
    },
  );
});

test('UDM-R1-F02-ROUTE-031 provider GET stops before site and revokes', async () => {
  await serve(
    (_, socket) => socket.write(redirect('http://site.example/watch/v')),
    async (port, requests) => {
      const { run, calls, target, authority } = routeFixture(port, 'short-link');
      const result = await run();
      assert.ok(result.ok);
      assert.equal(result.value.requestUrl, target);
      assert.deepEqual(calls, ['media.example.']);
      assert.equal(requests.length, 1);
      assert.match(requests[0], /^GET \/file%2Fpart\?key=secret&key=2 HTTP/);
      assert.ok(authority.signal.aborted);
    },
  );
});

test('UDM-R1-F02-ROUTE-032 terminal and cumulative headers fail closed', async () => {
  for (const reply of [valid, redirect('/next')]) {
    await serve(
      (_, socket) => socket.write(reply),
      async (port, requests) => {
        const limit = reply === valid ? 4096 : reply.length;
        const { run, authority, calls } = routeFixture(port, 'short-link', [`${base}/next`], limit);
        failure(await run(), reply === valid ? 'REDIRECT_FORBIDDEN' : 'RESPONSE_LIMIT');
        assert.equal(requests.length, 1);
        assert.equal(calls.length, 1);
        assert.ok(authority.signal.aborted);
      },
    );
  }
});

test('qualified byte ranges require strong validator, exact interval, fixed length and no redirect', async () => {
  const reply = (
    range = 'bytes 0-1/4',
    etag = '"v1"',
    length = '2',
    status = '206 Partial Content',
    extra = '',
  ) =>
    `HTTP/1.1 ${status}\r\nContent-Type: video/mp4\r\nContent-Range: ${range}\r\nETag: ${etag}\r\nContent-Length: ${length}\r\n${extra}\r\nok`;
  await serve(
    (_, socket) => socket.end(reply()),
    async (port, requests) => {
      const result = await fixture(port).range(request(), { start: 0, end: 1, etag: '"v1"' });
      assert.ok(result.ok);
      assert.deepEqual(result.value.range, { start: 0, end: 1, total: 4, etag: '"v1"' });
      assert.match(requests[0] ?? '', /Range: bytes=0-1/i);
      assert.match(requests[0] ?? '', /If-Range: "v1"/i);
    },
  );
  await serve(
    (_, socket) => socket.end(reply('bytes 2-3/4')),
    async (port) => {
      const result = await fixture(port).range(request(), { start: 2, end: 10 });
      assert.ok(result.ok);
      assert.equal(result.value.range?.end, 3);
    },
  );
  await serve(
    (_, socket) => socket.end(reply('bytes 2147483646-2147483647/2147483648')),
    async (port) => {
      const result = await fixture(port).range(request(), { start: 2147483646, end: 2147483647 });
      assert.ok(result.ok);
      assert.equal(result.value.range?.total, 2147483648);
    },
  );
  for (const response of [
    reply('bytes 0-1/4', '"v1"', '2', '200 OK'),
    reply('bytes 0-1/4', 'W/"v1"'),
    reply('bytes 0-1/4', '"changed"'),
    reply('bytes 1-2/4'),
    reply('bytes 0-0/4'),
    reply('bytes 0-1/0'),
    reply('bytes 0-1/2147483649'),
    reply('bytes garbage'),
    reply('bytes 0-1/4', '"v1"', '3'),
    reply('bytes 0-1/4', '"v1"', '2', '206 Partial Content', 'ETag: "second"\r\n'),
    reply('bytes 0-1/4', '"v1"', '2', '206 Partial Content', 'Content-Range: bytes 0-1/4\r\n'),
    'HTTP/1.1 206 Partial Content\r\nContent-Length: 2\r\n\r\nok',
    redirect(url),
  ])
    await serve(
      (_, socket) => socket.end(response),
      async (port) => {
        failure(
          await fixture(port).range(request(), { start: 0, end: 1, etag: '"v1"' }),
          'POLICY_DENIED',
        );
      },
    );
  const { range, calls } = fixture(80);
  for (const candidate of [
    { start: -1, end: 1 },
    { start: 0.5, end: 1 },
    { start: 2, end: 1 },
    { start: 0, end: 1.5 },
    { start: 2147483648, end: 2147483649 },
    { start: 0, end: 32 },
    { start: 0, end: 1, etag: 'W/"v1"' },
  ])
    failure(await range(request(), candidate), 'POLICY_DENIED');
  failure(await range(request(url, 'HEAD'), { start: 0, end: 1 }), 'POLICY_DENIED');
  assert.deepEqual(calls, []);
});
