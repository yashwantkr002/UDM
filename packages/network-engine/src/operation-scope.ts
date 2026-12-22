import { ok, type Result } from '@udm/contracts';
import { analyzeUrl, type AnalyzedUrl, type Clock } from '@udm/core';
import { deny, type NetworkPolicyFailure } from './network-failure.js';
import { denseArray, exactRecord } from './records.js';

const purposes = [
  'site-page',
  'site-data',
  'short-link',
  'direct-inspection',
  'thumbnail',
  'manifest',
  'segment',
  'source-refresh',
  'download',
] as const;

export type ScopePurpose = (typeof purposes)[number];
export type RequestMethod = 'GET' | 'HEAD';

type ScopeResult<T> = Result<T, NetworkPolicyFailure>;

interface ScopeIdentity {
  readonly operationId: string;
  readonly routeId: string;
  readonly revision: string;
  readonly purpose: ScopePurpose;
  readonly deadlineAt: string;
}

/** Syntax and policy match only: never a connection grant. */
export interface ScopedRequest extends ScopeIdentity {
  readonly method: RequestMethod;
  readonly url: AnalyzedUrl;
}

/** Engine-private control surface, never given to an extractor. */
export interface OperationScope {
  readonly handle: object;
  readonly signal: AbortSignal;
  remainingMs(): ScopeResult<number>;
  authorize(
    handle: unknown,
    purpose: unknown,
    method: unknown,
    requestUrl: unknown,
  ): ScopeResult<ScopedRequest>;
  reserveAttempt(
    handle: unknown,
    purpose: unknown,
    method: unknown,
    requestUrl: unknown,
  ): ScopeResult<ScopedRequest>;
  revoke(): void;
}

const MAX_RULES = 256;
const MAX_TIMER_MS = 2_147_483_647;
const idPattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;
const operationIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function isPurpose(value: unknown): value is ScopePurpose {
  return purposes.some((purpose) => purpose === value);
}

function isMethod(value: unknown): value is RequestMethod {
  return value === 'GET' || value === 'HEAD';
}

function isIdentifier(value: unknown): value is string {
  return typeof value === 'string' && idPattern.test(value);
}

function parseInstant(value: unknown): number {
  if (typeof value !== 'string' || (value.length !== 24 && value.length !== 27)) return Number.NaN;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value
    ? timestamp
    : Number.NaN;
}

// Special local-use namespaces cannot be admitted even by an exact resource rule.
const localNames = ['localhost', 'local', 'internal', 'home.arpa', 'onion'];

function isLocalName(hostname: string): boolean {
  return localNames.some((name) => hostname === name || hostname.endsWith(`.${name}`));
}

function resourceKey(method: RequestMethod, requestUrl: string): string {
  return `${method} ${requestUrl}`;
}

function readClock(clock: Clock): number {
  return Date.prototype.getTime.call(clock.now());
}

/**
 * Trusted composition creates one scope for one operation, selected route,
 * purpose and immutable revision. Exact resource entries only; no inferred
 * permission from a hostname or a candidate URL. No I/O in this module.
 */
export function createOperationScope(
  configuration: unknown,
  context: unknown,
  cancellation: AbortSignal,
  clock: Clock,
): ScopeResult<OperationScope> {
  try {
    const config = exactRecord(configuration, [
      'routeId',
      'revision',
      'purpose',
      'resources',
      'maxAttempts',
    ]);
    const operation = exactRecord(context, ['operationId', 'startedAt', 'deadlineAt']);
    if (
      !config ||
      !operation ||
      !isIdentifier(config.routeId) ||
      !isIdentifier(config.revision) ||
      !isPurpose(config.purpose) ||
      typeof config.maxAttempts !== 'number' ||
      !Number.isSafeInteger(config.maxAttempts) ||
      config.maxAttempts <= 0 ||
      typeof operation.operationId !== 'string' ||
      !operationIdPattern.test(operation.operationId) ||
      !(cancellation instanceof AbortSignal)
    ) {
      return deny('INVALID_SCOPE');
    }

    const startedAt = parseInstant(operation.startedAt);
    const deadline = parseInstant(operation.deadlineAt);
    if (
      !Number.isFinite(startedAt) ||
      !Number.isFinite(deadline) ||
      deadline <= startedAt ||
      deadline - startedAt > MAX_TIMER_MS
    ) {
      return deny('INVALID_SCOPE');
    }

    const resources = denseArray(config.resources, MAX_RULES);
    if (!resources || resources.length === 0) return deny('INVALID_SCOPE');
    const allowed = new Set<string>();
    for (const entry of resources) {
      const rule = exactRecord(entry, ['method', 'requestUrl']);
      if (!rule || !isMethod(rule.method)) return deny('INVALID_SCOPE');
      const analyzed = analyzeUrl(rule.requestUrl);
      // Trusted rules must be canonical fragment-free resource identities.
      if (
        !analyzed.ok ||
        analyzed.value.fragment !== undefined ||
        analyzed.value.requestUrl !== rule.requestUrl ||
        isLocalName(analyzed.value.hostname)
      ) {
        return deny('INVALID_SCOPE');
      }
      const key = resourceKey(rule.method, analyzed.value.requestUrl);
      if (allowed.has(key)) return deny('INVALID_SCOPE');
      allowed.add(key);
    }

    const initialWall = readClock(clock);
    const initialMonotonic = performance.now();
    if (!Number.isFinite(initialWall) || initialWall < startedAt) return deny('INVALID_SCOPE');
    if (cancellation.aborted) return deny('CANCELLED');
    if (initialWall >= deadline) return deny('DEADLINE_EXCEEDED');

    const identity: ScopeIdentity = Object.freeze({
      operationId: operation.operationId,
      routeId: config.routeId,
      revision: config.revision,
      purpose: config.purpose,
      deadlineAt: new Date(deadline).toISOString(),
    });
    const handle: object = Object.freeze(Object.create(null));
    const revocation = new AbortController();
    const signal = AbortSignal.any([cancellation, revocation.signal]);
    let lastWall = initialWall;
    let expired = false;
    let attemptsLeft = config.maxAttempts;

    const remainingMs = (): ScopeResult<number> => {
      if (revocation.signal.aborted) return deny('POLICY_DENIED');
      if (cancellation.aborted) return deny('CANCELLED');
      if (expired) return deny('DEADLINE_EXCEEDED');
      try {
        const now = readClock(clock);
        const remaining = Math.min(
          deadline - now,
          deadline - initialWall - (performance.now() - initialMonotonic),
        );
        if (Number.isFinite(now) && now >= lastWall && remaining > 0) {
          lastWall = now;
          return ok(Math.ceil(remaining));
        }
      } catch {
        // A failed trusted clock cannot extend authority.
      }
      expired = true;
      return deny('DEADLINE_EXCEEDED');
    };

    const authorize: OperationScope['authorize'] = (
      candidateHandle,
      purpose,
      method,
      requestUrl,
    ) => {
      if (candidateHandle !== handle || purpose !== identity.purpose || !isMethod(method)) {
        return deny('POLICY_DENIED');
      }
      const live = remainingMs();
      if (!live.ok) return live;
      const analyzed = analyzeUrl(requestUrl);
      if (
        !analyzed.ok ||
        analyzed.value.fragment !== undefined ||
        !allowed.has(resourceKey(method, analyzed.value.requestUrl))
      ) {
        return deny('POLICY_DENIED');
      }
      return ok(Object.freeze({ ...identity, method, url: analyzed.value }));
    };

    const reserveAttempt: OperationScope['reserveAttempt'] = (
      candidateHandle,
      purpose,
      method,
      requestUrl,
    ) => {
      const authorized = authorize(candidateHandle, purpose, method, requestUrl);
      if (!authorized.ok) return authorized;
      if (attemptsLeft === 0) return deny('ATTEMPT_LIMIT');
      attemptsLeft--;
      return authorized;
    };

    return ok(
      Object.freeze({
        handle,
        signal,
        remainingMs,
        authorize,
        reserveAttempt,
        revoke: () => revocation.abort(),
      }),
    );
  } catch {
    return deny('INVALID_SCOPE');
  }
}
