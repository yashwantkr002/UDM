import { err, ok, type Failure, type Result } from '@udm/contracts';
import type { ExtractionPorts } from './extraction-ports.js';
import { compilePolicy, type Provider, type RoutingPolicy } from './routing-policy.js';
import { analyzeUrl, isLocalHostname, resolveRedirect, type AnalyzedUrl } from './url-analyzer.js';

declare const performance: { now(): number };
declare function setTimeout(callback: () => void, ms: number): unknown;
declare function clearTimeout(timer: unknown): void;

type Outcome<T> = Result<T, Failure<string>>;
type SelectedSite = { readonly extractor: { readonly metadata: { readonly id: string } } };

interface SiteDirectory<S> {
  readonly revision: number;
  readonly registeredHosts: readonly string[];
  resolve(url: AnalyzedUrl): Outcome<S>;
}

export interface ShortLinkPort {
  read(requestUrl: string): Promise<Outcome<Readonly<{ status: number; location: string }>>>;
  revoke(): void;
}

export interface RouteGuard {
  readonly purpose: 'site-page' | 'direct-inspection';
  allows(candidate: AnalyzedUrl): boolean;
  onClose(revoke: () => void): void;
}

interface Route {
  readonly url: AnalyzedUrl;
  readonly policyRevision: number;
  readonly registryRevision: number;
  readonly guard: RouteGuard;
}

type Operation = Pick<ExtractionPorts, 'operation' | 'signal' | 'clock'>;

export interface InspectionPorts<S, T> extends Operation {
  openShortLink(): ShortLinkPort;
  site(route: Route & { readonly selection: S }): Promise<Outcome<T>>;
  direct(route: Route): Promise<Outcome<T>>;
}

function deny(code: string): Outcome<never> {
  return err(Object.freeze({ code, message: 'Media routing failed.', retryable: false }));
}

const safeCodes = new Set([
  'CANCELLED',
  'DEADLINE_EXCEEDED',
  'POLICY_DENIED',
  'NETWORK_FAILED',
  'BROWSER_UNAVAILABLE',
  'RESPONSE_LIMIT',
  'REDIRECT_FORBIDDEN',
  'DESTINATION_DENIED',
  'DNS_FAILED',
  'PEER_MISMATCH',
  'TLS_FAILED',
  'EXTRACTION_FAILED',
  'UNSUPPORTED_SOURCE',
]);

function sanitized(code: string, fallback: string) {
  return deny(safeCodes.has(code) ? code : fallback);
}

async function follow<S extends SelectedSite>(
  first: AnalyzedUrl,
  directory: SiteDirectory<S>,
  policy: ReturnType<typeof compilePolicy>,
  ports: Pick<InspectionPorts<S, unknown>, 'signal' | 'openShortLink'>,
  remaining: () => number,
): Promise<Outcome<{ url: AnalyzedUrl; selection: S }>> {
  const seen = new Set<string>();
  const chain: Provider[] = [];
  const stopAt = performance.now() + 10_000;
  const budget = () => Math.min(remaining(), stopAt - performance.now());
  const { signal } = ports;
  const port = ports.openShortLink();
  if (typeof port.revoke !== 'function') return deny('POLICY_DENIED');
  let timer: unknown;
  let abort: (() => void) | undefined;
  try {
    const stopped = new Promise<Outcome<never>>((resolve) => {
      abort = () => resolve(deny('CANCELLED'));
      signal.addEventListener('abort', abort);
      timer = setTimeout(() => resolve(deny('DEADLINE_EXCEEDED')), Math.ceil(budget()));
    });
    let current = first;
    for (;;) {
      if (signal.aborted) return deny('CANCELLED');
      if (!(budget() > 0)) return deny('DEADLINE_EXCEEDED');
      if (seen.has(current.requestUrl)) return deny('REDIRECT_LOOP');
      if (seen.size >= 5) return deny('REDIRECT_LIMIT');
      const provider = policy.provider(current);
      if (!provider?.enabled || !provider.resources.has(current.requestUrl)) {
        return deny('REDIRECT_FORBIDDEN');
      }
      seen.add(current.requestUrl);
      chain.push(provider);
      const response = await Promise.race([port.read(current.requestUrl), stopped]);
      if (signal.aborted) return deny('CANCELLED');
      if (!(budget() > 0)) return deny('DEADLINE_EXCEEDED');
      if (!response.ok) return sanitized(response.error.code, 'NETWORK_FAILED');
      const { status, location } = response.value;
      if (![301, 302, 303, 307, 308].includes(status)) return deny('REDIRECT_FORBIDDEN');
      const next = resolveRedirect(current, location);
      if (!next || isLocalHostname(next.hostname)) return deny('REDIRECT_FORBIDDEN');
      const target = directory.resolve(next);
      if (target.ok) {
        const key = `${next.origin} ${target.value.extractor.metadata.id}`;
        if (!chain.every((hop) => hop.targets.has(key))) return deny('REDIRECT_FORBIDDEN');
        if (!(budget() > 0)) return deny('DEADLINE_EXCEEDED');
        return ok({ url: next, selection: target.value });
      }
      if (target.error.code !== 'UNREGISTERED_HOST') return target;
      if (!chain.every((hop) => hop.next.has(next.origin))) return deny('REDIRECT_FORBIDDEN');
      current = next;
    }
  } finally {
    clearTimeout(timer);
    if (abort) signal.removeEventListener('abort', abort);
    port.revoke();
  }
}

export function createMediaRouter<S extends SelectedSite>(
  directory: SiteDirectory<S>,
  input: RoutingPolicy,
) {
  try {
    const policy = compilePolicy(input, directory.registeredHosts);
    async function dispatch<T>(input: unknown, ports: InspectionPorts<S, T>): Promise<Outcome<T>> {
      let active = true;
      const revocations = new Set<() => void>();
      let timer: unknown;
      let abort: (() => void) | undefined;
      try {
        const parsed = analyzeUrl(input);
        if (!parsed.ok) return parsed;
        let url = parsed.value;
        if (isLocalHostname(url.hostname)) return deny('POLICY_DENIED');
        const { signal, clock, operation } = ports;
        const end = Date.parse(operation.deadlineAt);
        const stopAt = performance.now() + (end - clock.now().getTime());
        const remaining = () => Math.min(end - clock.now().getTime(), stopAt - performance.now());
        if (signal.aborted) return deny('CANCELLED');
        if (!(remaining() > 0)) return deny('DEADLINE_EXCEEDED');

        const match = directory.resolve(url);
        const provider = policy.provider(url);
        let selection: S | undefined;
        if (match.ok) selection = match.value;
        else if (match.error.code !== 'UNREGISTERED_HOST') return match;
        else if (provider) {
          if (!provider.enabled || !provider.resources.has(url.requestUrl)) {
            return deny('POLICY_DENIED');
          }
          const result = await follow(url, directory, policy, ports, remaining);
          if (!result.ok) return result;
          ({ url, selection } = result.value);
        } else if (!policy.direct(url)) return deny('UNSUPPORTED_SOURCE');

        const owner = selection?.extractor.metadata.id;
        const guard: RouteGuard = Object.freeze({
          purpose: selection ? 'site-page' : 'direct-inspection',
          onClose(revoke: () => void) {
            if (active) revocations.add(revoke);
            else revoke();
          },
          allows(candidate: AnalyzedUrl) {
            if (!active || signal.aborted || !(remaining() > 0)) return false;
            if (isLocalHostname(candidate.hostname)) return false;
            const resolved = directory.resolve(candidate);
            if (resolved.ok) return resolved.value.extractor.metadata.id === owner;
            if (owner || resolved.error.code !== 'UNREGISTERED_HOST') return false;
            return policy.direct(candidate);
          },
        });
        const route = {
          url,
          guard,
          registryRevision: directory.revision,
          policyRevision: policy.revision,
        };
        if (signal.aborted) return deny('CANCELLED');
        const ms = Math.ceil(remaining());
        if (!(ms > 0) || ms > 2_147_483_647) return deny('DEADLINE_EXCEEDED');
        const stopped = new Promise<Outcome<never>>((resolve) => {
          abort = () => resolve(deny('CANCELLED'));
          signal.addEventListener('abort', abort);
          timer = setTimeout(() => resolve(deny('DEADLINE_EXCEEDED')), ms);
        });
        const inspection = selection
          ? ports.site(Object.freeze({ ...route, selection }))
          : ports.direct(Object.freeze(route));
        const result = await Promise.race([stopped, inspection]);
        if (signal.aborted) return deny('CANCELLED');
        if (!(remaining() > 0)) return deny('DEADLINE_EXCEEDED');
        return result.ok ? result : sanitized(result.error.code, 'EXTRACTION_FAILED');
      } catch {
        return deny('NETWORK_FAILED');
      } finally {
        active = false;
        clearTimeout(timer);
        if (abort) ports.signal.removeEventListener('abort', abort);
        // One broken cleanup hook must not leave other engine scopes live.
        for (const revoke of revocations) {
          try {
            revoke();
          } catch {
            // The route guard is already closed.
          }
        }
        revocations.clear();
      }
    }
    return ok(Object.freeze({ dispatch }));
  } catch {
    return deny('INVALID_ROUTING_POLICY');
  }
}
