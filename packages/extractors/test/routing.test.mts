import assert from 'node:assert/strict';
import { err, ok } from '@udm/contracts';
import { analyzeUrl, createMediaRouter } from '@udm/core';
import { createExtractorRegistry } from '@udm/extractors';
import { test, vi } from 'vitest';

const host = 'media.example';
const target = 'https://media.example/watch/v-1?token=secret#fragment';

function value(result) {
  assert.equal(result.ok, true, result.error?.code);
  return result.value;
}

function failure(result, code) {
  assert.equal(result.ok, false);
  assert.equal(result.error.code, code);
  assert.equal(result.error.retryable, false);
  assert.ok(Object.isFrozen(result.error));
  assert.doesNotMatch(JSON.stringify(result), /secret|example|fragment|stack|cause/);
}

function site(id = 'alpha', path = '/watch/', domains = [host]) {
  return {
    metadata: {
      id,
      name: id,
      version: '2.0.0',
      sdkVersion: { min: '1.0.0', maxExclusive: '2.0.0' },
      supportedDomains: domains,
      capabilities: {
        static: true,
        dynamic: false,
        audio: false,
        playlist: false,
        hls: false,
        dash: false,
      },
      resourcePath: path,
      resourceType: 'video',
    },
    strategies: { static: async () => assert.fail('Matching must never execute a strategy') },
  };
}

const row = (extractorId = 'alpha', priority = 1, status = 'enabled') => ({
  extractorId,
  priority,
  status,
});

const direct = 'https://files.example';
const file = `${direct}/video?sig=secret&k=1`;
const go = 'https://go.example';
const link = `${go}/a`;
const siteOrigin = 'https://media.example';
const alias = 'https://alias.example/watch/v-2';
const parsed = (url) => value(analyzeUrl(url));
const provider = () => ({
  origin: go,
  enabled: true,
  resources: [link, ...['b', 'c', 'd', 'e', 'f'].map((id) => `${go}/${id}`)],
  nextOrigins: [go],
  targets: [{ origin: siteOrigin, extractorId: 'alpha' }],
});
const policy = () => ({
  revision: 3,
  direct: [
    { origin: direct, resources: [file, `${direct}/next`] },
    { origin: siteOrigin, resources: [parsed(target).requestUrl, `${siteOrigin}/file.mp4`] },
  ],
  providers: [provider()],
});
function registry(status = 'enabled', extra = []) {
  const sites = [site('alpha', '/watch/', [host, 'alias.example']), ...extra];
  const entries = [row('alpha', 1, status), ...extra.map((s) => row(s.metadata.id))];
  return value(createExtractorRegistry(sites, { entries, revision: 2 }));
}

function setup(config = policy(), catalog = registry()) {
  const view = catalog.reader.snapshot();
  const router = value(createMediaRouter(view, config));
  const calls = [];
  const controller = new AbortController();
  const replies = [];
  const ports = {
    signal: controller.signal,
    operation: { deadlineAt: new Date(Date.now() + 30_000).toISOString() },
    clock: { now: () => new Date() },
    openShortLink() {
      calls.push('open');
      return {
        async read(url) {
          calls.push(url);
          return ok({ status: 302, location: replies.shift() });
        },
        revoke: () => calls.push('close'),
      };
    },
    async site(route) {
      calls.push('site');
      return ok(route);
    },
    async direct(route) {
      calls.push('direct');
      return ok(route);
    },
  };
  const run = (input) => router.dispatch(input, ports);
  return { ports, run, calls, controller, replies };
}

test('UDM-R1-F02-ROUTE-001 exact signed direct resource selects only direct inspection', async () => {
  const { run, calls } = setup();
  const route = value(await run(`${file}#fragment`));
  assert.equal(route.url.requestUrl, file);
  assert.equal(route.guard.purpose, 'direct-inspection');
  assert.equal(route.registryRevision, 2);
  assert.equal(route.policyRevision, 3);
  assert.ok(Object.isFrozen(route) && Object.isFrozen(route.guard));
  assert.deepEqual(calls, ['direct']);
});

test('UDM-R1-F02-ROUTE-002 unknown pages and changed signatures cause zero calls', async () => {
  const { run, calls } = setup();
  for (const url of [
    'https://unknown.example/video.mp4',
    'https://unknown.example/',
    `${direct}/video?k=1&sig=secret`,
    file.replace('https:', 'http:'),
    `${file}&`,
  ]) {
    failure(await run(url), 'UNSUPPORTED_SOURCE');
  }
  failure(await run('not a url'), 'INVALID_URL');
  failure(await run('http://host.local/'), 'POLICY_DENIED');
  assert.deepEqual(calls, []);
});

test('UDM-R1-F02-ROUTE-003 registered site wins on direct policy overlap', async () => {
  const { run, calls } = setup();
  assert.equal(value(await run(target)).selection.extractor.metadata.id, 'alpha');
  failure(await run(`${siteOrigin}/file.mp4`), 'UNSUPPORTED_SOURCE');
  assert.deepEqual(calls, ['site']);
});

test('UDM-R1-F02-ROUTE-004 blocked winners have no direct fallback', async () => {
  for (const status of ['disabled', 'maintenance']) {
    const { run, calls } = setup(policy(), registry(status));
    failure(await run(target), `EXTRACTOR_${status.toUpperCase()}`);
    assert.deepEqual(calls, []);
  }
});

test('UDM-R1-F02-ROUTE-005 ambiguity blocks both handlers', async () => {
  const { run, calls } = setup(policy(), registry('enabled', [site('beta')]));
  failure(await run(target), 'EXTRACTOR_AMBIGUOUS');
  assert.deepEqual(calls, []);
});

test('UDM-R1-F02-ROUTE-006 failed handler never falls through or leaks secrets', async () => {
  const { ports, run, calls } = setup();
  ports.site = async () => err({ code: 'secret', message: target });
  failure(await run(target), 'EXTRACTION_FAILED');
  ports.site = async () => {
    throw new Error(target);
  };
  failure(await run(target), 'NETWORK_FAILED');
  assert.deepEqual(calls, []);
});

test('UDM-R1-F02-ROUTE-007 site guard permits aliases only for the same owner', async () => {
  const beta = site('beta', '/watch/', ['other.example']);
  const { ports, run } = setup(policy(), registry('enabled', [beta]));
  ports.site = async ({ guard }) => {
    assert.equal(guard.purpose, 'site-page');
    assert.ok(guard.allows(parsed(alias)));
    for (const url of [file, 'https://other.example/watch/v', 'https://a.local/', link]) {
      assert.equal(guard.allows(parsed(url)), false);
    }
    return ok(guard);
  };
  const guard = value(await run(target));
  assert.equal(guard.allows(parsed(target)), false);
});

test('UDM-R1-F02-ROUTE-008 direct guard rejects sites and unlisted resources', async () => {
  const { ports, run } = setup();
  ports.direct = async ({ guard }) => {
    assert.ok(guard.allows(parsed(`${direct}/next`)));
    assert.equal(guard.allows(parsed(target)), false);
    assert.equal(guard.allows(parsed(`${direct}/next?`)), false);
    return ok(guard);
  };
  assert.equal(value(await run(file)).allows(parsed(file)), false);
});

test('UDM-R1-F02-ROUTE-009 activation snapshots policy and registry revisions', async () => {
  const config = policy();
  const catalog = registry();
  const { run, replies } = setup(config, catalog);
  config.providers[0].targets[0].extractorId = 'beta';
  config.direct[0].resources.length = 0;
  value(catalog.manager.replace({ revision: 3, entries: [row('alpha', 1, 'disabled')] }));
  replies.push(target);
  assert.equal(value(await run(link)).registryRevision, 2);
  assert.equal(value(await run(file)).policyRevision, 3);
});

test('UDM-R1-F02-ROUTE-010 malformed and ambiguous policy data cannot activate', async () => {
  const view = registry().reader.snapshot();
  const sparse = Array(1);
  for (const rules of [
    sparse,
    {},
    [null],
    [new Date()],
    [{ origin: direct, resources: [file], extra: true }],
    [{ origin: go, resources: [file] }],
    [{ origin: go, resources: [] }],
    [{ origin: go, resources: [link, link] }],
    [{ origin: go, resources: [`${link}#x`] }],
    [{ origin: 'https://host.local', resources: [file] }],
    [{ origin: `${go}/`, resources: [link] }],
    [policy().direct[0], policy().direct[0]],
  ]) {
    failure(createMediaRouter(view, { ...policy(), direct: rules }), 'INVALID_ROUTING_POLICY');
  }
  const bad = policy();
  Object.defineProperty(bad, 'direct', { get: () => assert.fail() });
  failure(createMediaRouter(view, bad), 'INVALID_ROUTING_POLICY');
  failure(createMediaRouter(view, { ...policy(), revision: 0 }), 'INVALID_ROUTING_POLICY');
});

test('UDM-R1-F02-ROUTE-011 reject overlapping or incomplete provider authorizations', async () => {
  const view = registry().reader.snapshot();
  for (const patch of [
    { origin: siteOrigin },
    { origin: direct },
    { enabled: 1 },
    { nextOrigins: [direct] },
    { nextOrigins: [go, go] },
    { targets: [] },
    { targets: [{ origin: direct, extractorId: 'alpha' }] },
    { targets: [{ origin: siteOrigin, extractorId: '' }] },
    { targets: [...provider().targets, ...provider().targets] },
  ]) {
    const config = { ...policy(), providers: [{ ...provider(), ...patch }] };
    failure(createMediaRouter(view, config), 'INVALID_ROUTING_POLICY');
  }
});

test('UDM-R1-F02-ROUTE-012 disabled and unapproved links never open a port', async () => {
  const config = policy();
  config.providers[0].enabled = false;
  const disabled = setup(config);
  failure(await disabled.run(link), 'POLICY_DENIED');
  assert.deepEqual(disabled.calls, []);
  const { run, calls } = setup();
  failure(await run(`${link}?next=secret`), 'POLICY_DENIED');
  assert.deepEqual(calls, []);
});

test('UDM-R1-F02-ROUTE-013 five redirects close before site dispatch', async () => {
  const { run, calls, replies } = setup();
  replies.push('/b', 'c', '//go.example/d', '/e', target);
  assert.equal(value(await run(link)).url.requestUrl, parsed(target).requestUrl);
  assert.deepEqual(calls, ['open', ...provider().resources.slice(0, 5), 'close', 'site']);
});

test('UDM-R1-F02-ROUTE-014 sixth provider request never starts', async () => {
  const { run, calls, replies } = setup();
  replies.push('/b', '/c', '/d', '/e', '/f', target);
  failure(await run(link), 'REDIRECT_LIMIT');
  assert.deepEqual(calls, ['open', ...provider().resources.slice(0, 5), 'close']);
});

test('UDM-R1-F02-ROUTE-015 normalized fragment loop stops after one GET', async () => {
  const { run, calls, replies } = setup();
  replies.push('https://GO.example:443/a#x');
  failure(await run(link), 'REDIRECT_LOOP');
  assert.deepEqual(calls, ['open', link, 'close']);
});

test('UDM-R1-F02-ROUTE-016 unsafe or missing Location never advances', async () => {
  for (const location of [
    '',
    undefined,
    3,
    '/denied',
    '/%zz',
    'http://media.example/watch/v',
    'https://user@media.example/watch/v',
    'https://a.local/x',
    file,
    'https://unknown.example/x',
  ]) {
    const { run, calls, replies } = setup();
    replies.push(location);
    failure(await run(link), 'REDIRECT_FORBIDDEN');
    assert.deepEqual(calls, ['open', link, 'close']);
  }
});

test('UDM-R1-F02-ROUTE-017 only authorized final site and extractor may receive the link', async () => {
  const config = policy();
  config.providers[0].targets[0].extractorId = 'beta';
  const { run, calls, replies } = setup(config);
  replies.push(target, alias, `${siteOrigin}/file.mp4`);
  failure(await run(link), 'REDIRECT_FORBIDDEN');
  failure(await run(link), 'REDIRECT_FORBIDDEN');
  failure(await run(link), 'UNSUPPORTED_SOURCE');
  assert.equal(calls.length, 9);
});

test('UDM-R1-F02-ROUTE-018 disabled and ambiguous final winners fail closed', async () => {
  for (const view of [registry('disabled'), registry('enabled', [site('beta')])]) {
    const { run, calls, replies } = setup(policy(), view);
    replies.push(target);
    assert.equal((await run(link)).ok, false);
    assert.deepEqual(calls, ['open', link, 'close']);
  }
});

test('UDM-R1-F02-ROUTE-019 abort interrupts stalled provider and closes once', async () => {
  const { controller, run, ports, calls } = setup();
  ports.openShortLink = () => ({
    read: () => new Promise(() => {}),
    revoke: () => calls.push('close'),
  });
  const pending = run(link);
  controller.abort();
  failure(await pending, 'CANCELLED');
  assert.deepEqual(calls, ['close']);
  failure(await run(file), 'CANCELLED');
});

test('UDM-R1-F02-ROUTE-020 shorter operation deadline bounds stalled read', async () => {
  const { ports, run, calls } = setup();
  const now = Date.now();
  ports.clock = { now: () => new Date(now) };
  ports.operation.deadlineAt = new Date(now + 50).toISOString();
  ports.openShortLink = () => ({
    read: () => new Promise(() => {}),
    revoke: () => calls.push('close'),
  });
  failure(await run(link), 'DEADLINE_EXCEEDED');
  assert.deepEqual(calls, ['close']);
});

test('UDM-R1-F02-ROUTE-021 ten seconds shared across provider hops', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  try {
    const { ports, run, calls } = setup();
    ports.openShortLink = () => ({
      read: (url) =>
        new Promise((resolve) => {
          calls.push(url);
          setTimeout(() => resolve(ok({ status: 301, location: '/b' })), 6000);
        }),
      revoke: () => calls.push('close'),
    });
    const pending = run(link);
    await vi.advanceTimersByTimeAsync(10_000);
    failure(await pending, 'DEADLINE_EXCEEDED');
    assert.deepEqual(calls, [link, `${go}/b`, 'close']);
    await vi.advanceTimersByTimeAsync(2000);
    assert.equal(vi.getTimerCount(), 0);
  } finally {
    vi.useRealTimers();
  }
});

test('UDM-R1-F02-ROUTE-022 bad and failing ports return sanitized errors', async () => {
  const { ports, run } = setup();
  ports.openShortLink = () => ({});
  failure(await run(link), 'POLICY_DENIED');
  for (const result of [ok({ status: 200, location: target }), err({ code: 'secret' })]) {
    ports.openShortLink = () => ({ read: async () => result, revoke() {} });
    failure(await run(link), result.ok ? 'REDIRECT_FORBIDDEN' : 'NETWORK_FAILED');
  }
  ports.openShortLink = () => ({
    async read() {
      throw new Error(target);
    },
    revoke() {},
  });
  failure(await run(link), 'NETWORK_FAILED');
});

test('UDM-R1-F02-ROUTE-023 each provider must approve final owner', async () => {
  const second = 'https://other.example';
  const config = policy();
  config.providers[0].nextOrigins.push(second);
  const other = { ...provider(), origin: second, resources: [`${second}/a`] };
  config.providers.push(other);
  const { run, replies } = setup(config);
  replies.push(`${second}/a`, target);
  assert.equal(value(await run(link)).selection.extractor.metadata.id, 'alpha');
  config.providers[0].targets[0].extractorId = 'beta';
  const blocked = setup(config);
  blocked.replies.push(`${second}/a`, target);
  failure(await blocked.run(link), 'REDIRECT_FORBIDDEN');
  other.enabled = false;
  const disabled = setup(config);
  disabled.replies.push(`${second}/a`);
  failure(await disabled.run(link), 'REDIRECT_FORBIDDEN');
  assert.deepEqual(disabled.calls, ['open', link, 'close']);
});

test('UDM-R1-F02-ROUTE-024 expired and invalid clock denies dispatch', async () => {
  const { run, ports, calls } = setup();
  ports.clock = { now: () => new Date(Number.NaN) };
  failure(await run(file), 'DEADLINE_EXCEEDED');
  ports.clock = { now: () => new Date(Date.now() + 60_000) };
  failure(await run(target), 'DEADLINE_EXCEEDED');
  assert.deepEqual(calls, []);
});

test('UDM-R1-F02-ROUTE-025 cancellation or expiry during inspection rejects late results', async () => {
  const { run, ports, controller } = setup();
  ports.site = async () => {
    controller.abort();
    return ok('late');
  };
  failure(await run(target), 'CANCELLED');
  const directRoute = setup();
  directRoute.ports.direct = async () => {
    directRoute.ports.clock.now = () => new Date(Date.now() + 60_000);
    return ok('late');
  };
  failure(await directRoute.run(file), 'DEADLINE_EXCEEDED');
});

test('UDM-R1-F02-ROUTE-026 revocation precedes handoff and may stop it', async () => {
  for (const cancel of [true, false]) {
    const { run, ports, controller, calls } = setup();
    ports.openShortLink = () => ({
      read: async () => ok({ status: 307, location: target }),
      revoke() {
        if (cancel) controller.abort();
        else ports.clock.now = () => new Date(Date.now() + 60_000);
      },
    });
    failure(await run(link), cancel ? 'CANCELLED' : 'DEADLINE_EXCEEDED');
    assert.deepEqual(calls, []);
  }
});
