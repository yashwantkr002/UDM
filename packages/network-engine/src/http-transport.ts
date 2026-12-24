import { ok, type Result } from '@udm/contracts';
import { analyzeUrl, resolveRedirect, type RouteGuard, type ShortLinkPort } from '@udm/core';
import type { AttemptAuthority } from './attempt-authority.js';
import { exchange, type ByteRange, type Exchange } from './http-exchange.js';
import { deny, type NetworkPolicyFailure } from './network-failure.js';
import { exactRecord } from './records.js';

function limit(value: unknown, maximum: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= maximum;
}

/**
 * Trusted composition binds one operation and purpose. Only exact destinations
 * in its immutable scope are eligible. Short links require the registry to
 * decide where to stop before requesting any target, so are not admitted here.
 */
export function createHttpTransport(
  authority: AttemptAuthority,
  purpose: string,
  input: unknown,
  guard?: RouteGuard,
) {
  try {
    const guarded = purpose === 'site-page' || purpose === 'direct-inspection';
    const permits = guard?.allows;
    if (guarded && (guard?.purpose !== purpose || typeof permits !== 'function')) {
      return deny('POLICY_DENIED');
    }
    const config = exactRecord(input, ['maxHeaderBytes', 'maxBodyBytes']);
    const headers = config?.maxHeaderBytes;
    const body = config?.maxBodyBytes;
    if (purpose === 'short-link' || !limit(headers, 65536) || !limit(body, 8_388_608)) {
      return deny('POLICY_DENIED');
    }

    if (guarded) guard?.onClose(authority.revoke);

    const request = async (
      candidate: unknown,
      range?: ByteRange,
    ): Promise<Result<Exchange, NetworkPolicyFailure>> => {
      let options: Record<string, unknown> | undefined;
      try {
        options = exactRecord(candidate, ['method', 'requestUrl']);
      } catch {
        return deny('POLICY_DENIED');
      }
      const method = options?.method;
      const initial = analyzeUrl(options?.requestUrl);
      if (
        (method !== 'GET' && method !== 'HEAD') ||
        !initial.ok ||
        initial.value.fragment !== undefined
      ) {
        return deny('POLICY_DENIED');
      }

      if (
        range &&
        (method !== 'GET' ||
          !Number.isSafeInteger(range.start) ||
          !Number.isSafeInteger(range.end) ||
          range.start < 0 ||
          range.end < range.start ||
          range.end >= 2_147_483_648 ||
          range.end - range.start + 1 > body ||
          (range.etag !== undefined && !/^"[\x21\x23-\x7e]{1,128}"$/.test(range.etag)))
      )
        return deny('POLICY_DENIED');
      const budget = { headers, body };
      const seen = new Set<string>();
      let current = initial.value;
      const deadline = performance.now() + 10_000;
      let expired = false;
      const timer = setTimeout(() => {
        expired = true;
        authority.revoke();
      }, 10_000);
      const timedOut = () => expired || performance.now() >= deadline;
      try {
        for (;;) {
          if (timedOut()) return deny('DEADLINE_EXCEEDED');
          if (seen.has(current.requestUrl)) return deny('REDIRECT_LOOP');
          if (seen.size > 5) return deny('REDIRECT_LIMIT');
          if (budget.headers <= 0) return deny('RESPONSE_LIMIT');
          if (guarded && !permits?.(current)) return deny('POLICY_DENIED');
          seen.add(current.requestUrl);
          const args = [purpose, method, current.requestUrl] as const;
          const grant = await authority.acquire(authority.handle, ...args);
          if (timedOut()) return deny('DEADLINE_EXCEEDED');
          if (!grant.ok) return grant;
          const attempt = authority.consume(authority.handle, grant.value, ...args);
          if (!attempt.ok) return attempt;
          const result = await exchange(authority, attempt.value, budget, range);
          if (timedOut()) return deny('DEADLINE_EXCEEDED');
          if (!result.ok || result.value.location === undefined) return result;
          const next = resolveRedirect(current, result.value.location);
          if (!next) return deny('REDIRECT_FORBIDDEN');
          current = next;
        }
      } catch {
        return deny('NETWORK_FAILED');
      } finally {
        clearTimeout(timer);
      }
    };
    return ok(
      Object.freeze({
        request: (candidate: unknown) => request(candidate),
        requestRange: (candidate: unknown, range: ByteRange) => request(candidate, range),
      }),
    );
  } catch {
    return deny('POLICY_DENIED');
  }
}

// A single operation owns this adapter. Only the router may advance to the next hop.
export function createShortLinkPort(
  authority: AttemptAuthority,
  maxHeaderBytes: number,
): Result<ShortLinkPort, NetworkPolicyFailure> {
  if (!limit(maxHeaderBytes, 65536)) return deny('POLICY_DENIED');
  const budget = { headers: maxHeaderBytes, body: 0 };
  const port: ShortLinkPort = {
    revoke: () => authority.revoke(),
    async read(requestUrl) {
      if (budget.headers <= 0) return deny('RESPONSE_LIMIT');
      const args = ['short-link', 'GET', requestUrl] as const;
      const grant = await authority.acquire(authority.handle, ...args);
      if (!grant.ok) return grant;
      const attempt = authority.consume(authority.handle, grant.value, ...args);
      if (!attempt.ok) return attempt;
      const result = await exchange(authority, attempt.value, budget);
      if (!result.ok) return result;
      const { status, location } = result.value;
      return location ? ok({ status, location }) : deny('REDIRECT_FORBIDDEN');
    },
  };
  return ok(Object.freeze(port));
}
