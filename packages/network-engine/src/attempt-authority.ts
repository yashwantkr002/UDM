import { ok, type Result } from '@udm/contracts';
import type { Clock } from '@udm/core';
import { createAddressPolicy } from './address-policy.js';
import { deny, type NetworkPolicyFailure } from './network-failure.js';
import {
  createOperationScope,
  type OperationScope,
  type ScopedRequest,
} from './operation-scope.js';
import { exactRecord } from './records.js';

type AttemptResult<T> = Result<T, NetworkPolicyFailure>;

/**
 * Trusted composition only. A future qualified adapter must resolve both families
 * (including bounded CNAME resolution and explicit NODATA) freshly, without
 * search domains, caches or fallback. The engine validates the returned data.
 * No production resolver is implemented here.
 */
export interface ResolverPort {
  resolve(absoluteHostname: string, signal: AbortSignal): Promise<unknown>;
}

/** Private, immutable dial parameters; not a reusable connection authorization. */
export interface ConnectionAttempt {
  readonly request: ScopedRequest;
  readonly peer: string;
  readonly family: 4;
  readonly acquisitionDeadline: number;
}

/** Engine-only interface; handles and resolver never cross the package API. */
export interface AttemptAuthority {
  readonly handle: object;
  readonly signal: AbortSignal;
  remainingMs(): AttemptResult<number>;
  acquire(
    handle: unknown,
    purpose: unknown,
    method: unknown,
    requestUrl: unknown,
  ): Promise<AttemptResult<object>>;
  consume(
    handle: unknown,
    grant: unknown,
    purpose: unknown,
    method: unknown,
    requestUrl: unknown,
  ): AttemptResult<ConnectionAttempt>;
  revoke(): void;
}

const MAX_ACQUISITION_MS = 30_000;

function resolveBounded(
  scope: OperationScope,
  resolveDns: ResolverPort['resolve'],
  absoluteHostname: string,
  timeoutMs: number,
): Promise<AttemptResult<unknown>> {
  return new Promise((settle) => {
    const controller = new AbortController();
    let finished = false;
    const finish = (result: AttemptResult<unknown>, abort: boolean): void => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      scope.signal.removeEventListener('abort', onAbort);
      if (abort) controller.abort();
      settle(result);
    };
    const onAbort = (): void => {
      const status = scope.remainingMs();
      finish(status.ok ? deny('CANCELLED') : status, true);
    };
    const timer = setTimeout(() => finish(deny('DEADLINE_EXCEEDED'), true), timeoutMs);
    scope.signal.addEventListener('abort', onAbort, { once: true });
    if (scope.signal.aborted) {
      onAbort();
      return;
    }

    try {
      // Install rejection handling even when a resolver ignores cancellation.
      Promise.resolve(resolveDns(absoluteHostname, controller.signal)).then(
        (answers) => finish(ok(answers), false),
        () => finish(deny('DNS_FAILED'), false),
      );
    } catch {
      finish(deny('DNS_FAILED'), false);
    }
  });
}

/**
 * One trusted scope and immutable address policy per instance. Revocation
 * invalidates the entire scope; a newer policy must revoke affected instances
 * before creating new ones. No resolver or address-policy override per request.
 */
export function createAttemptAuthority(
  scopeConfiguration: unknown,
  context: unknown,
  cancellation: AbortSignal,
  clock: Clock,
  networkConfiguration: unknown,
  resolver: ResolverPort,
): AttemptResult<AttemptAuthority> {
  try {
    const config = exactRecord(networkConfiguration, [
      'deploymentDenyCidrs',
      'acquisitionTimeoutMs',
    ]);
    if (
      !config ||
      typeof config.acquisitionTimeoutMs !== 'number' ||
      !Number.isSafeInteger(config.acquisitionTimeoutMs) ||
      config.acquisitionTimeoutMs <= 0 ||
      config.acquisitionTimeoutMs > MAX_ACQUISITION_MS ||
      typeof resolver?.resolve !== 'function'
    ) {
      return deny('INVALID_ATTEMPT_POLICY');
    }
    const acquisitionTimeoutMs = config.acquisitionTimeoutMs;
    const resolveDns = resolver.resolve.bind(resolver);
    const address = createAddressPolicy(config.deploymentDenyCidrs);
    if (!address.ok) return address;
    const created = createOperationScope(scopeConfiguration, context, cancellation, clock);
    if (!created.ok) return created;
    const scope = created.value;
    const grants = new WeakMap<object, ConnectionAttempt>();

    const stillLive = (acquisitionDeadline: number): AttemptResult<number> => {
      const remaining = scope.remainingMs();
      if (!remaining.ok) return remaining;
      const acquisitionRemaining = acquisitionDeadline - performance.now();
      if (!(acquisitionRemaining > 0)) return deny('DEADLINE_EXCEEDED');
      return ok(Math.min(remaining.value, Math.ceil(acquisitionRemaining)));
    };

    const acquire: AttemptAuthority['acquire'] = async (handle, purpose, method, requestUrl) => {
      // Every admission spends one physical-attempt slot, even if resolution fails.
      const request = scope.reserveAttempt(handle, purpose, method, requestUrl);
      if (!request.ok) return request;
      const remaining = scope.remainingMs();
      if (!remaining.ok) return remaining;
      const acquisitionDeadline =
        performance.now() + Math.min(remaining.value, acquisitionTimeoutMs);
      const bounded = stillLive(acquisitionDeadline);
      if (!bounded.ok) return bounded;
      const resolved = await resolveBounded(
        scope,
        resolveDns,
        `${request.value.url.hostname}.`,
        bounded.value,
      );
      const liveAfterResolve = stillLive(acquisitionDeadline);
      if (!liveAfterResolve.ok) return liveAfterResolve;
      if (!resolved.ok) return resolved;
      const answers = address.value.validateDnsAnswers(resolved.value);
      if (!answers.ok) return answers;
      // Select only from the validated, sorted, complete IPv4 answer set.
      const peer = answers.value[0];
      if (peer === undefined) return deny('DNS_FAILED');
      const liveAfterValidation = stillLive(acquisitionDeadline);
      if (!liveAfterValidation.ok) return liveAfterValidation;

      const grant: object = Object.freeze(Object.create(null));
      grants.set(
        grant,
        Object.freeze({ request: request.value, peer, family: 4, acquisitionDeadline }),
      );
      return ok(grant);
    };

    const consume: AttemptAuthority['consume'] = (handle, grant, purpose, method, requestUrl) => {
      if (typeof grant !== 'object' || grant === null) return deny('GRANT_DENIED');
      const binding = grants.get(grant);
      if (!binding) return deny('GRANT_DENIED');
      // Burn on any consumption attempt, including a denied binding.
      grants.delete(grant);
      const request = scope.authorize(handle, purpose, method, requestUrl);
      if (!request.ok) return request;
      if (
        request.value.method !== binding.request.method ||
        request.value.url.requestUrl !== binding.request.url.requestUrl
      ) {
        return deny('GRANT_DENIED');
      }
      const live = stillLive(binding.acquisitionDeadline);
      if (!live.ok) return live;
      const peer = address.value.classify(binding.peer);
      if (!peer.ok) return peer;
      return ok(binding);
    };

    return ok(
      Object.freeze({
        handle: scope.handle,
        signal: scope.signal,
        remainingMs: scope.remainingMs,
        acquire,
        consume,
        revoke: scope.revoke,
      }),
    );
  } catch {
    return deny('INVALID_ATTEMPT_POLICY');
  }
}
