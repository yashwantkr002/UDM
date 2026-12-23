import { expect, test, vi } from 'vitest';
import type { NetworkPolicyErrorCode } from '@udm/network-engine';
// Engine-internal compiled module: not a public deep package export.
import { createOperationScope } from '../dist/operation-scope.js';

const url = 'https://media.example/file%2Fpart?k=1&k=2';
const startMs = Date.parse('2026-01-01T00:00:00.000Z');
const context = {
  operationId: '12345678-1234-4abc-8abc-123456789abc',
  startedAt: new Date(startMs).toISOString(),
  deadlineAt: new Date(startMs + 10_000).toISOString(),
};

function configuration() {
  return {
    routeId: 'fixture-site',
    revision: 'rev-1',
    purpose: 'site-page',
    resources: [{ method: 'GET', requestUrl: url }],
    maxAttempts: 2,
  };
}

function fixture(input: unknown = configuration()) {
  let now = startMs;
  let brokenClock = false;
  const controller = new AbortController();
  const result = createOperationScope(input, context, controller.signal, {
    now: () => {
      if (brokenClock) throw new Error('sensitive-clock-error');
      return new Date(now);
    },
  });
  if (!result.ok) throw new Error('Expected valid fixture scope');
  return {
    scope: result.value,
    controller,
    setNow: (value: number) => {
      now = value;
    },
    breakClock: () => {
      brokenClock = true;
    },
  };
}

function denied(
  result:
    | ReturnType<typeof createOperationScope>
    | ReturnType<ReturnType<typeof fixture>['scope']['authorize']>
    | ReturnType<ReturnType<typeof fixture>['scope']['remainingMs']>,
  code: NetworkPolicyErrorCode,
) {
  if (result.ok) throw new Error('Expected fixture denial');
  expect(result.error.code).toBe(code);
  expect(result.error.retryable).toBe(false);
  expect(Object.isFrozen(result.error)).toBe(true);
}

function issue(
  input: unknown,
  operation: unknown = context,
  cancellation = new AbortController().signal,
  now = startMs,
) {
  return createOperationScope(input, operation, cancellation, { now: () => new Date(now) });
}

test('UDM-R1-F02-SCOPE-001 validates normalized exact resource and binds trusted metadata', () => {
  const { scope } = fixture();
  const result = scope.authorize(
    scope.handle,
    'site-page',
    'GET',
    'HTTPS://MEDIA.EXAMPLE:443/file%2Fpart?k=1&k=2',
  );
  if (!result.ok) throw new Error('Expected scoped candidate');
  expect(result.value).toMatchObject({
    operationId: context.operationId,
    routeId: 'fixture-site',
    revision: 'rev-1',
    deadlineAt: context.deadlineAt,
    purpose: 'site-page',
    method: 'GET',
    url: { requestUrl: url, origin: 'https://media.example', effectivePort: 443 },
  });
  expect(Object.isFrozen(result.value)).toBe(true);
  expect(Object.isFrozen(result.value.url)).toBe(true);
  expect(Object.isFrozen(scope)).toBe(true);
  expect(Object.isFrozen(scope.handle)).toBe(true);
  expect(JSON.stringify(scope.handle)).toBe('{}');
});

test('UDM-R1-F02-SCOPE-002 denies unapproved host aliases, scheme, port and resource mutations', () => {
  const { scope } = fixture();
  for (const candidate of [
    url.replace('media.example', 'cdn.media.example'),
    url.replace('media.example', 'media.example.evil.example'),
    url.replace('https:', 'http:'),
    url.replace('media.example', 'media.example:8443'),
    url.replace('file%2Fpart', 'file/part'),
    url.replace('%2F', '%2f'),
    url.replace('k=1&k=2', 'k=2&k=1'),
    `${url}&k=3`,
    `${url}#fragment`,
    'https://media.example/',
    'https://media.example/file%2Fpart',
  ]) {
    denied(scope.authorize(scope.handle, 'site-page', 'GET', candidate), 'POLICY_DENIED');
  }
});

test('UDM-R1-F02-SCOPE-003 defaults to deny across method and purpose boundaries', () => {
  const { scope } = fixture();
  for (const method of ['HEAD', 'POST', 'get', null]) {
    denied(scope.authorize(scope.handle, 'site-page', method, url), 'POLICY_DENIED');
  }
  for (const purpose of ['manifest', 'direct-inspection', 'unknown', null]) {
    denied(scope.authorize(scope.handle, purpose, 'GET', url), 'POLICY_DENIED');
  }
  const head = fixture({
    ...configuration(),
    resources: [{ method: 'HEAD', requestUrl: url }],
  }).scope;
  expect(head.authorize(head.handle, 'site-page', 'HEAD', url).ok).toBe(true);
  denied(head.authorize(head.handle, 'site-page', 'GET', url), 'POLICY_DENIED');
});

test('UDM-R1-F02-SCOPE-004 reparses raw input, never trusts a structural analyzed URL', () => {
  const { scope } = fixture();
  for (const candidate of [
    { requestUrl: url, hostname: 'media.example' },
    'https://user@media.example/file',
    'https://127.0.0.1/file',
    'file:///secret',
    'https://media.example/../file',
    `${url}%zz`,
    null,
  ]) {
    const result = scope.authorize(scope.handle, 'site-page', 'GET', candidate);
    denied(result, 'POLICY_DENIED');
    expect(JSON.stringify(result)).not.toContain('media.example');
  }
});

test('UDM-R1-F02-SCOPE-005 forbids forged, cloned and cross-route handles', () => {
  const { scope } = fixture();
  const other = fixture({ ...configuration(), routeId: 'other-site' }).scope;
  for (const handle of [{}, JSON.parse(JSON.stringify(scope.handle)), other.handle, null]) {
    denied(scope.authorize(handle, 'site-page', 'GET', url), 'POLICY_DENIED');
  }
  denied(other.authorize(scope.handle, 'site-page', 'GET', url), 'POLICY_DENIED');
});

test('UDM-R1-F02-SCOPE-006 snapshots rules and operation identity instead of retaining mutable config', () => {
  const config = configuration();
  const { scope } = fixture(config);
  config.routeId = 'different-site';
  config.revision = 'rev-2';
  config.purpose = 'manifest';
  const next = 'https://other.example/file';
  config.resources[0].requestUrl = next;
  config.resources.push({ method: 'GET', requestUrl: next });
  config.maxAttempts = 100;
  const result = scope.reserveAttempt(scope.handle, 'site-page', 'GET', url);
  if (!result.ok) throw new Error('Expected original resource');
  expect(result.value.revision).toBe('rev-1');
  expect(result.value.routeId).toBe('fixture-site');
  denied(scope.authorize(scope.handle, 'site-page', 'GET', next), 'POLICY_DENIED');
  expect(scope.reserveAttempt(scope.handle, 'site-page', 'GET', url).ok).toBe(true);
  denied(scope.reserveAttempt(scope.handle, 'site-page', 'GET', url), 'ATTEMPT_LIMIT');
});

test('UDM-R1-F02-SCOPE-007 rejects missing, invalid and accessor-backed policy fields', () => {
  const valid = configuration();
  const getter = vi.fn(() => valid.resources);
  const accessor = {
    ...valid,
    get resources() {
      return getter();
    },
  };
  for (const config of [
    null,
    {},
    { ...valid, unexpected: true },
    { ...valid, routeId: '' },
    { ...valid, revision: 1 },
    { ...valid, purpose: 'unknown' },
    { ...valid, maxAttempts: '2' },
    { ...valid, maxAttempts: Number.NaN },
    { ...valid, maxAttempts: 0 },
    { ...valid, maxAttempts: 1.5 },
    accessor,
    new Proxy(valid, {
      ownKeys() {
        throw new Error('sensitive-proxy-error');
      },
    }),
  ]) {
    denied(issue(config), 'INVALID_SCOPE');
  }
  expect(getter).not.toHaveBeenCalled();
});

test('UDM-R1-F02-SCOPE-008 rejects invalid, empty, excessive, sparse or duplicate resource rules', () => {
  for (const resources of [
    undefined,
    [],
    Array(257).fill({ method: 'GET', requestUrl: url }),
    Array(1),
    [null],
    [{ method: 'POST', requestUrl: url }],
    [{ method: 'GET', requestUrl: 'not-a-url' }],
    [{ method: 'GET', requestUrl: `${url}#nav` }],
    [{ method: 'GET', requestUrl: url.replace('https', 'HTTPS') }],
    [{ method: 'GET', requestUrl: url, extra: true }],
    [
      { method: 'GET', requestUrl: url },
      { method: 'GET', requestUrl: url },
    ],
  ]) {
    denied(issue({ ...configuration(), resources }), 'INVALID_SCOPE');
  }
});

test('UDM-R1-F02-SCOPE-009 rejects special local-use namespaces in trusted resource rules', () => {
  for (const hostname of [
    'localhost.local',
    'server.localhost',
    'service.internal',
    'home.arpa',
    'node.home.arpa',
    'service.onion',
  ]) {
    denied(
      issue({
        ...configuration(),
        resources: [{ method: 'GET', requestUrl: `https://${hostname}/file` }],
      }),
      'INVALID_SCOPE',
    );
  }
  const allowed = 'https://localhost.example/file';
  const { scope } = fixture({
    ...configuration(),
    resources: [{ method: 'GET', requestUrl: allowed }],
  });
  expect(scope.authorize(scope.handle, 'site-page', 'GET', allowed).ok).toBe(true);
});

test('UDM-R1-F02-SCOPE-010 rejects malformed operation context and impossible deadlines', () => {
  for (const operation of [
    null,
    { ...context, operationId: 123 },
    { ...context, operationId: 'forged' },
    { ...context, startedAt: null },
    { ...context, startedAt: '2026-01-01' },
    { ...context, startedAt: '2026-99-99T00:00:00.000Z' },
    { ...context, startedAt: '2026-02-30T00:00:00.000Z' },
    { ...context, deadlineAt: null },
    { ...context, deadlineAt: context.startedAt },
    { ...context, deadlineAt: new Date(startMs + 2_147_483_648).toISOString() },
  ]) {
    denied(issue(configuration(), operation), 'INVALID_SCOPE');
  }
  denied(
    issue(configuration(), context, new AbortController().signal, startMs - 1),
    'INVALID_SCOPE',
  );
  denied(
    issue(configuration(), context, new AbortController().signal, Number.NaN),
    'INVALID_SCOPE',
  );
  denied(issue(configuration(), context, {} as AbortSignal), 'INVALID_SCOPE');
});

test('UDM-R1-F02-SCOPE-011 refuses expired and already cancelled operation creation', () => {
  denied(
    issue(configuration(), context, new AbortController().signal, startMs + 10_000),
    'DEADLINE_EXCEEDED',
  );
  denied(issue(configuration(), context, AbortSignal.abort('sensitive-reason')), 'CANCELLED');
});

test('UDM-R1-F02-SCOPE-012 checks remaining absolute deadline and never revives an expired scope', () => {
  const { scope, setNow } = fixture();
  expect(scope.remainingMs().ok).toBe(true);
  setNow(startMs + 9_999);
  expect(scope.remainingMs()).toStrictEqual({ ok: true, value: 1 });
  setNow(startMs + 10_000);
  denied(scope.authorize(scope.handle, 'site-page', 'GET', url), 'DEADLINE_EXCEEDED');
  setNow(startMs + 1);
  denied(scope.remainingMs(), 'DEADLINE_EXCEEDED');
});

test('UDM-R1-F02-SCOPE-013 fails closed permanently on clock rollback, invalid reading or exception', () => {
  const rolled = fixture();
  rolled.setNow(startMs + 500);
  expect(rolled.scope.remainingMs().ok).toBe(true);
  rolled.setNow(startMs + 499);
  denied(rolled.scope.remainingMs(), 'DEADLINE_EXCEEDED');
  const invalid = fixture();
  invalid.setNow(Number.NaN);
  denied(invalid.scope.remainingMs(), 'DEADLINE_EXCEEDED');
  const broken = fixture();
  broken.breakClock();
  const failure = broken.scope.remainingMs();
  denied(failure, 'DEADLINE_EXCEEDED');
  expect(JSON.stringify(failure)).not.toContain('sensitive-clock-error');
});

test('UDM-R1-F02-SCOPE-014 monotonic elapsed time caps the budget even if the wall clock stalls', () => {
  vi.useFakeTimers({ toFake: ['performance'] });
  try {
    const { scope } = fixture();
    vi.advanceTimersByTime(10_001);
    denied(scope.remainingMs(), 'DEADLINE_EXCEEDED');
  } finally {
    vi.useRealTimers();
  }
});

test('UDM-R1-F02-SCOPE-015 cancellation propagates and blocks subsequent authorization/reservation', () => {
  const { scope, controller } = fixture();
  controller.abort('sensitive-reason');
  expect(scope.signal.aborted).toBe(true);
  const result = scope.reserveAttempt(scope.handle, 'site-page', 'GET', url);
  denied(result, 'CANCELLED');
  expect(JSON.stringify(result)).not.toContain('sensitive-reason');
});

test('UDM-R1-F02-SCOPE-016 revocation permanently tightens only the selected scope', () => {
  const { scope } = fixture();
  const other = fixture().scope;
  scope.revoke();
  scope.revoke();
  expect(scope.signal.aborted).toBe(true);
  denied(scope.authorize(scope.handle, 'site-page', 'GET', url), 'POLICY_DENIED');
  denied(scope.reserveAttempt(scope.handle, 'site-page', 'GET', url), 'POLICY_DENIED');
  expect(other.authorize(other.handle, 'site-page', 'GET', url).ok).toBe(true);
});

test('UDM-R1-F02-SCOPE-017 denied checks spend no attempt; reserve consumes one finite slot', () => {
  const { scope } = fixture();
  denied(scope.reserveAttempt(scope.handle, 'manifest', 'GET', url), 'POLICY_DENIED');
  expect(scope.authorize(scope.handle, 'site-page', 'GET', url).ok).toBe(true);
  expect(scope.reserveAttempt(scope.handle, 'site-page', 'GET', url).ok).toBe(true);
  expect(scope.reserveAttempt(scope.handle, 'site-page', 'GET', url).ok).toBe(true);
  denied(scope.reserveAttempt(scope.handle, 'site-page', 'GET', url), 'ATTEMPT_LIMIT');
  // A recheck before consumption of an already reserved attempt is not a new attempt.
  expect(scope.authorize(scope.handle, 'site-page', 'GET', url).ok).toBe(true);
});
