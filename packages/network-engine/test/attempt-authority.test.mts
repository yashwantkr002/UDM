import type { Result } from '@udm/contracts';
import type { NetworkPolicyErrorCode, NetworkPolicyFailure } from '@udm/network-engine';
import { expect, test, vi } from 'vitest';
import {
  createAttemptAuthority,
  type AttemptAuthority,
  type ResolverPort,
} from '../dist/attempt-authority.js';

const url = 'https://media.example/file%2Fpart?k=1&k=2';
const alternate = 'https://media.example/other';
const start = Date.parse('2026-01-01T00:00:00.000Z');
const context = {
  operationId: '12345678-1234-4abc-8abc-123456789abc',
  startedAt: new Date(start).toISOString(),
  deadlineAt: new Date(start + 10_000).toISOString(),
};

const complete = (addresses: string[] = ['8.8.8.8', '1.1.1.1']) => ({
  a: { status: 'answers', addresses },
  aaaa: { status: 'nodata' },
});

function scopeConfig() {
  return {
    routeId: 'fixture-site',
    revision: 'rev-1',
    purpose: 'site-page',
    resources: [
      { method: 'GET', requestUrl: url },
      { method: 'HEAD', requestUrl: url },
      { method: 'GET', requestUrl: alternate },
    ],
    maxAttempts: 3,
  };
}

function networkConfig() {
  return { deploymentDenyCidrs: [], acquisitionTimeoutMs: 1000 };
}

function success<T>(result: Result<T, NetworkPolicyFailure>): T {
  if (!result.ok) throw new Error('Expected fixture success');
  return result.value;
}

function denied<T>(result: Result<T, NetworkPolicyFailure>, code: NetworkPolicyErrorCode) {
  if (result.ok) throw new Error('Expected fixture denial');
  expect(result.error.code).toBe(code);
  expect(result.error.retryable).toBe(false);
  expect(Object.isFrozen(result.error)).toBe(true);
}

function fixture(
  implementation: ResolverPort['resolve'] = async () => complete(),
  scope: unknown = scopeConfig(),
  network: unknown = networkConfig(),
  operation: unknown = context,
) {
  const controller = new AbortController();
  let wall = start;
  const calls: { hostname: string; signal: AbortSignal }[] = [];
  const resolver: ResolverPort = {
    resolve(hostname, signal) {
      calls.push({ hostname, signal });
      return implementation(hostname, signal);
    },
  };
  const authority = success(
    createAttemptAuthority(
      scope,
      operation,
      controller.signal,
      { now: () => new Date(wall) },
      network,
      resolver,
    ),
  );
  return {
    authority,
    controller,
    calls,
    resolver,
    setWall: (value: number) => {
      wall = value;
    },
  };
}

const acquire = (authority: AttemptAuthority) =>
  authority.acquire(authority.handle, 'site-page', 'GET', url);
const consume = (authority: AttemptAuthority, grant: unknown) =>
  authority.consume(authority.handle, grant, 'site-page', 'GET', url);

test('UDM-R1-F02-GRANT-001 resolves the absolute canonical hostname once and selects a deterministic peer', async () => {
  const { authority, calls } = fixture();
  expect(calls.length).toBe(0);
  const grant = success(
    await authority.acquire(
      authority.handle,
      'site-page',
      'GET',
      'HTTPS://MEDIA.EXAMPLE:443/file%2Fpart?k=1&k=2',
    ),
  );
  expect(calls.length).toBe(1);
  expect(calls[0]?.hostname).toBe('media.example.');
  expect(calls[0]?.signal.aborted).toBe(false);
  expect(Object.isFrozen(grant)).toBe(true);
  expect(JSON.stringify(grant)).toBe('{}');
  const attempt = success(consume(authority, grant));
  expect(attempt).toMatchObject({
    peer: '1.1.1.1',
    family: 4,
    request: {
      operationId: context.operationId,
      routeId: 'fixture-site',
      revision: 'rev-1',
      purpose: 'site-page',
      method: 'GET',
      deadlineAt: context.deadlineAt,
      url: { requestUrl: url, hostname: 'media.example', scheme: 'https', effectivePort: 443 },
    },
  });
  expect(Object.isFrozen(attempt)).toBe(true);
  expect(Object.isFrozen(attempt.request)).toBe(true);
  expect(Object.isFrozen(attempt.request.url)).toBe(true);
  expect(calls.length).toBe(1);
  denied(consume(authority, grant), 'GRANT_DENIED');
});

test('UDM-R1-F02-GRANT-002 denies malformed unapproved and forged requests before resolver admission', async () => {
  const { authority, calls } = fixture();
  for (const input of [
    { requestUrl: url, hostname: 'media.example' },
    'https://other.example/file',
    'https://media.example:8443/file',
    'https://127.0.0.1/file',
    'https://media.example/file',
    `${url}#nav`,
  ]) {
    denied(await authority.acquire(authority.handle, 'site-page', 'GET', input), 'POLICY_DENIED');
  }
  denied(await authority.acquire({}, 'site-page', 'GET', url), 'POLICY_DENIED');
  denied(await authority.acquire(authority.handle, 'manifest', 'GET', url), 'POLICY_DENIED');
  denied(await authority.acquire(authority.handle, 'site-page', 'POST', url), 'POLICY_DENIED');
  expect(calls.length).toBe(0);
  expect((await acquire(authority)).ok).toBe(true);
  expect(calls.length).toBe(1);
});

test('UDM-R1-F02-GRANT-003 rejects every incomplete mixed invalid and unqualified answer set', async () => {
  const fixtures: [unknown, NetworkPolicyErrorCode][] = [
    [complete(['1.1.1.1', '127.0.0.1']), 'DESTINATION_DENIED'],
    [complete(['1.1.1.1', '10.0.0.1']), 'DESTINATION_DENIED'],
    [complete(['1.1.1.1', 'invalid']), 'INVALID_ADDRESS'],
    [complete([]), 'INVALID_DNS_ANSWER'],
    [{ a: complete().a }, 'INVALID_DNS_ANSWER'],
    [{ a: complete().a, aaaa: { status: 'timeout' } }, 'DNS_FAILED'],
    [{ a: { status: 'nxdomain' }, aaaa: { status: 'nodata' } }, 'DNS_FAILED'],
    [{ a: { status: 'servfail' }, aaaa: { status: 'nodata' } }, 'DNS_FAILED'],
    [{ a: { status: 'nodata' }, aaaa: { status: 'nodata' } }, 'DNS_FAILED'],
    [
      { a: complete().a, aaaa: { status: 'answers', addresses: ['2606:4700::1'] } },
      'UNSUPPORTED_ADDRESS_FAMILY',
    ],
    [{ a: complete().a, aaaa: { status: 'answers', addresses: ['::1'] } }, 'DESTINATION_DENIED'],
    [complete(Array(257).fill('8.8.8.8')), 'DNS_ANSWER_LIMIT'],
  ];
  for (const [answers, code] of fixtures) {
    const { authority, calls } = fixture(async () => answers);
    const result = await acquire(authority);
    denied(result, code);
    expect(calls.length).toBe(1);
    expect(JSON.stringify(result)).not.toContain('1.1.1.1');
  }
});

test('UDM-R1-F02-GRANT-004 deployment deny ranges can only tighten the entire answer set', async () => {
  const ranges = ['8.8.8.0/24'];
  const { authority } = fixture(async () => complete(), scopeConfig(), {
    ...networkConfig(),
    deploymentDenyCidrs: ranges,
  });
  ranges.length = 0;
  denied(await acquire(authority), 'DESTINATION_DENIED');
});

test('UDM-R1-F02-GRANT-005 forged serialized and foreign grants have no runtime authority', async () => {
  const { authority } = fixture();
  const other = fixture().authority;
  const grant = success(await acquire(authority));
  for (const candidate of [
    null,
    123,
    '{}',
    {},
    JSON.parse(JSON.stringify(grant)),
    Object.create(grant),
  ]) {
    denied(consume(authority, candidate), 'GRANT_DENIED');
  }
  denied(consume(other, grant), 'GRANT_DENIED');
  expect(consume(authority, grant).ok).toBe(true);
});

test('UDM-R1-F02-GRANT-006 wrong handle or purpose burns a real grant without resolving again', async () => {
  const { authority, calls } = fixture();
  const first = success(await acquire(authority));
  denied(authority.consume({}, first, 'site-page', 'GET', url), 'POLICY_DENIED');
  denied(consume(authority, first), 'GRANT_DENIED');
  const second = success(await acquire(authority));
  denied(authority.consume(authority.handle, second, 'manifest', 'GET', url), 'POLICY_DENIED');
  denied(consume(authority, second), 'GRANT_DENIED');
  expect(calls.length).toBe(2);
});

test('UDM-R1-F02-GRANT-007 even separately authorized resource and method cannot reuse the grant', async () => {
  const { authority, calls } = fixture();
  const first = success(await acquire(authority));
  denied(authority.consume(authority.handle, first, 'site-page', 'HEAD', url), 'GRANT_DENIED');
  denied(consume(authority, first), 'GRANT_DENIED');
  const second = success(await acquire(authority));
  denied(
    authority.consume(authority.handle, second, 'site-page', 'GET', alternate),
    'GRANT_DENIED',
  );
  denied(consume(authority, second), 'GRANT_DENIED');
  expect(calls.length).toBe(2);
});

test('UDM-R1-F02-GRANT-008 each attempt freshly resolves with no alternate peer fallback or cache', async () => {
  let count = 0;
  const { authority, calls } = fixture(async () =>
    complete(++count === 1 ? ['8.8.8.8'] : ['1.1.1.1']),
  );
  const first = success(await acquire(authority));
  expect(success(consume(authority, first)).peer).toBe('8.8.8.8');
  const second = success(await acquire(authority));
  expect(success(consume(authority, second)).peer).toBe('1.1.1.1');
  expect(calls.length).toBe(2);
});

test('UDM-R1-F02-GRANT-009 resolver throws and rejection are sanitized and spend attempts without retry', async () => {
  let count = 0;
  const { authority, calls } = fixture(
    () => {
      const error = new Error('private-source-token');
      if (++count === 1) throw error;
      return Promise.reject(error);
    },
    { ...scopeConfig(), maxAttempts: 2 },
  );
  for (let index = 0; index < 2; index++) {
    const result = await acquire(authority);
    denied(result, 'DNS_FAILED');
    expect(JSON.stringify(result)).not.toContain('private-source-token');
  }
  denied(await acquire(authority), 'ATTEMPT_LIMIT');
  expect(calls.length).toBe(2);
});

test('UDM-R1-F02-GRANT-010 rejects missing malformed and oversized acquisition policy and resolver dependency', () => {
  const controller = new AbortController();
  const clock = { now: () => new Date(start) };
  const resolver = { resolve: async () => complete() };
  const create = (
    network: unknown,
    port: ResolverPort = resolver,
    scope: unknown = scopeConfig(),
  ) => createAttemptAuthority(scope, context, controller.signal, clock, network, port);
  for (const input of [
    null,
    {},
    { ...networkConfig(), extra: true },
    { ...networkConfig(), acquisitionTimeoutMs: '1' },
    { ...networkConfig(), acquisitionTimeoutMs: 0 },
    { ...networkConfig(), acquisitionTimeoutMs: 1.5 },
    { ...networkConfig(), acquisitionTimeoutMs: 30_001 },
  ]) {
    denied(create(input), 'INVALID_ATTEMPT_POLICY');
  }
  denied(create(networkConfig(), null as unknown as ResolverPort), 'INVALID_ATTEMPT_POLICY');
  denied(
    create(networkConfig(), {
      get resolve() {
        throw new Error('secret');
      },
    }),
    'INVALID_ATTEMPT_POLICY',
  );
  denied(create({ ...networkConfig(), deploymentDenyCidrs: ['bad'] }), 'INVALID_ADDRESS_POLICY');
  denied(create(networkConfig(), resolver, {}), 'INVALID_SCOPE');
});

test('UDM-R1-F02-GRANT-011 timeout aborts pending resolution and ignores even a later valid answer', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  try {
    const pending = Promise.withResolvers<unknown>();
    const { authority, calls } = fixture(() => pending.promise);
    const result = acquire(authority);
    expect(calls.length).toBe(1);
    expect(calls[0]?.signal.aborted).toBe(false);
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(1000);
    denied(await result, 'DEADLINE_EXCEEDED');
    expect(calls[0]?.signal.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    pending.resolve(complete());
    await Promise.resolve();
    expect(calls.length).toBe(1);
  } finally {
    vi.useRealTimers();
  }
});

test('UDM-R1-F02-GRANT-012 cancellation during pending resolution aborts and handles late rejection', async () => {
  const pending = Promise.withResolvers<unknown>();
  const { authority, calls, controller } = fixture(() => pending.promise);
  const result = acquire(authority);
  controller.abort('secret-cancel-reason');
  const failure = await result;
  denied(failure, 'CANCELLED');
  expect(calls[0]?.signal.aborted).toBe(true);
  expect(JSON.stringify(failure)).not.toContain('secret-cancel-reason');
  pending.reject(new Error('late-raw-error'));
  await Promise.resolve();
  denied(await acquire(authority), 'CANCELLED');
  expect(calls.length).toBe(1);
});

test('UDM-R1-F02-GRANT-013 policy revocation during pending resolution invalidates it and all subsequent calls', async () => {
  const pending = Promise.withResolvers<unknown>();
  const { authority, calls } = fixture(() => pending.promise);
  const result = acquire(authority);
  authority.revoke();
  denied(await result, 'POLICY_DENIED');
  expect(calls[0]?.signal.aborted).toBe(true);
  pending.resolve(complete());
  await Promise.resolve();
  denied(await acquire(authority), 'POLICY_DENIED');
  expect(calls.length).toBe(1);
});

test('UDM-R1-F02-GRANT-014 cancellation and revocation after acquisition prevent consumption', async () => {
  const cancelled = fixture();
  const first = success(await acquire(cancelled.authority));
  cancelled.controller.abort('unused-reason');
  denied(consume(cancelled.authority, first), 'CANCELLED');
  denied(consume(cancelled.authority, first), 'GRANT_DENIED');
  const revoked = fixture();
  const second = success(await acquire(revoked.authority));
  revoked.authority.revoke();
  denied(consume(revoked.authority, second), 'POLICY_DENIED');
  denied(consume(revoked.authority, second), 'GRANT_DENIED');
});

test('UDM-R1-F02-GRANT-015 an unused grant expires at its original acquisition deadline', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  try {
    const { authority, calls } = fixture();
    const grant = success(await acquire(authority));
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(1000);
    denied(consume(authority, grant), 'DEADLINE_EXCEEDED');
    denied(consume(authority, grant), 'GRANT_DENIED');
    expect(calls.length).toBe(1);
    expect((await acquire(authority)).ok).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

test('UDM-R1-F02-GRANT-016 shorter operation deadline caps the acquisition timer', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  try {
    const pending = Promise.withResolvers<unknown>();
    const { authority, calls } = fixture(() => pending.promise, scopeConfig(), networkConfig(), {
      ...context,
      deadlineAt: new Date(start + 50).toISOString(),
    });
    const result = acquire(authority);
    await vi.advanceTimersByTimeAsync(50);
    denied(await result, 'DEADLINE_EXCEEDED');
    expect(calls[0]?.signal.aborted).toBe(true);
    denied(await acquire(authority), 'DEADLINE_EXCEEDED');
    expect(vi.getTimerCount()).toBe(0);
    pending.resolve(complete());
  } finally {
    vi.useRealTimers();
  }
});

test('UDM-R1-F02-GRANT-017 rechecks absolute clock deadline after resolver completion before granting', async () => {
  const pending = Promise.withResolvers<unknown>();
  const { authority, setWall } = fixture(() => pending.promise);
  const result = acquire(authority);
  setWall(start + 10_000);
  pending.resolve(complete());
  denied(await result, 'DEADLINE_EXCEEDED');
});

test('UDM-R1-F02-GRANT-018 policy rechecked after validating a potentially hostile answer object', async () => {
  const pending = Promise.withResolvers<unknown>();
  const { authority } = fixture(() => pending.promise);
  const result = acquire(authority);
  pending.resolve(
    new Proxy(complete(), {
      ownKeys(target) {
        authority.revoke();
        return Reflect.ownKeys(target);
      },
    }),
  );
  denied(await result, 'POLICY_DENIED');
});

test('UDM-R1-F02-GRANT-019 successful and rejected resolution both clear the timer and listener path', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  try {
    const first = fixture();
    const grant = success(await acquire(first.authority));
    expect(vi.getTimerCount()).toBe(0);
    first.controller.abort();
    expect(first.calls[0]?.signal.aborted).toBe(false);
    denied(consume(first.authority, grant), 'CANCELLED');
    const second = fixture(async () => {
      throw new Error('fixture-error');
    });
    denied(await acquire(second.authority), 'DNS_FAILED');
    expect(vi.getTimerCount()).toBe(0);
    second.controller.abort();
    expect(second.calls[0]?.signal.aborted).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

test('UDM-R1-F02-GRANT-020 trusted resolver callable is bound once and cannot be swapped per request', async () => {
  const { resolver, authority, calls } = fixture();
  resolver.resolve = async () => complete(['127.0.0.1']);
  const grant = success(await acquire(authority));
  expect(success(consume(authority, grant)).peer).toBe('1.1.1.1');
  expect(calls.length).toBe(1);
});

test('UDM-R1-F02-GRANT-021 concurrent acquisitions reserve separate finite slots and consume separate grants', async () => {
  const { authority, calls } = fixture(async () => complete(), {
    ...scopeConfig(),
    maxAttempts: 2,
  });
  const [first, second, third] = await Promise.all([
    acquire(authority),
    acquire(authority),
    acquire(authority),
  ]);
  denied(third, 'ATTEMPT_LIMIT');
  const a = success(first);
  const b = success(second);
  expect(a === b).toBe(false);
  expect(consume(authority, a).ok).toBe(true);
  expect(consume(authority, b).ok).toBe(true);
  denied(consume(authority, a), 'GRANT_DENIED');
  expect(calls.length).toBe(2);
});
