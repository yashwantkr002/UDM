import { ok, type Result } from '@udm/contracts';
import { analyzeUrl, type AnalyzedUrl } from '@udm/core';
import type { AttemptAuthority } from './attempt-authority.js';
import { exchange, type Exchange } from './http-exchange.js';
import { deny, type NetworkPolicyFailure } from './network-failure.js';
import { exactRecord } from './records.js';

function limit(value: unknown, maximum: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= maximum;
}

function redirect(base: AnalyzedUrl, location: string): AnalyzedUrl | undefined {
  if (location.length > 8192 || /[^!-~]|\\|%(?![0-9a-fA-F]{2})/.test(location)) return undefined;
  try {
    let candidate = location;
    if (location.startsWith('//')) candidate = `${base.scheme}:${location}`;
    else if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(location)) {
      const resource = location.split('#', 1)[0] ?? '';
      candidate = new URL(location, base.requestUrl).href;
      const query = resource.indexOf('?');
      if (query >= 0 && !candidate.split('#', 1)[0]?.endsWith(resource.slice(query))) {
        return undefined;
      }
      if (/[<>"`{}]/.test(resource)) return undefined;
    }
    const parsed = analyzeUrl(candidate);
    if (!parsed.ok || (base.scheme === 'https' && parsed.value.scheme !== 'https'))
      return undefined;
    return parsed.value;
  } catch {
    return undefined;
  }
}

/**
 * Trusted composition binds one operation and purpose. Only exact destinations
 * in its immutable scope are eligible. Short links require the registry to
 * decide where to stop before requesting any target, so are not admitted here.
 */
export function createHttpTransport(authority: AttemptAuthority, purpose: string, input: unknown) {
  try {
    const config = exactRecord(input, ['maxHeaderBytes', 'maxBodyBytes']);
    const headers = config?.maxHeaderBytes;
    const body = config?.maxBodyBytes;
    if (purpose === 'short-link' || !limit(headers, 65536) || !limit(body, 8_388_608)) {
      return deny('POLICY_DENIED');
    }

    const request = async (candidate: unknown): Promise<Result<Exchange, NetworkPolicyFailure>> => {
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
          seen.add(current.requestUrl);
          const args = [purpose, method, current.requestUrl] as const;
          const grant = await authority.acquire(authority.handle, ...args);
          if (timedOut()) return deny('DEADLINE_EXCEEDED');
          if (!grant.ok) return grant;
          const attempt = authority.consume(authority.handle, grant.value, ...args);
          if (!attempt.ok) return attempt;
          const result = await exchange(authority, attempt.value, budget);
          if (timedOut()) return deny('DEADLINE_EXCEEDED');
          if (!result.ok || result.value.location === undefined) return result;
          const next = redirect(current, result.value.location);
          if (!next) return deny('REDIRECT_FORBIDDEN');
          current = next;
        }
      } catch {
        return deny('NETWORK_FAILED');
      } finally {
        clearTimeout(timer);
      }
    };
    return ok(Object.freeze({ request }));
  } catch {
    return deny('POLICY_DENIED');
  }
}
