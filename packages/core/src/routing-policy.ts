import { analyzeUrl, isLocalHostname, type AnalyzedUrl } from './url-analyzer.js';

interface ResourceRule {
  readonly origin: string;
  readonly resources: readonly string[];
}

interface ProviderRule extends ResourceRule {
  readonly enabled: boolean;
  readonly nextOrigins: readonly string[];
  readonly targets: readonly { readonly origin: string; readonly extractorId: string }[];
}

export interface RoutingPolicy {
  readonly revision: number;
  readonly direct: readonly ResourceRule[];
  readonly providers: readonly ProviderRule[];
}

export interface Provider {
  readonly enabled: boolean;
  readonly resources: ReadonlySet<string>;
  readonly next: ReadonlySet<string>;
  readonly targets: ReadonlySet<string>;
}

function requireValid(value: unknown): asserts value {
  if (!value) throw new TypeError('Invalid routing policy');
}

function record<T extends object>(input: T, keys: string[]): T {
  const proto = Object.getPrototypeOf(input);
  requireValid(proto === Object.prototype || proto === null);
  requireValid(Reflect.ownKeys(input).length === keys.length);
  const copy = Object.create(null);
  for (const key of keys) {
    const field = Object.getOwnPropertyDescriptor(input, key);
    requireValid(field && Object.hasOwn(field, 'value'));
    copy[key] = field.value;
  }
  return copy;
}

function list<T>(input: readonly T[]): T[] {
  requireValid(Array.isArray(input) && Object.getPrototypeOf(input) === Array.prototype);
  const length = input.length;
  requireValid(length <= 256 && Reflect.ownKeys(input).length === length + 1);
  const result: T[] = [];
  for (let i = 0; i < length; i++) {
    const item = Object.getOwnPropertyDescriptor(input, i);
    requireValid(item && Object.hasOwn(item, 'value'));
    result.push(item.value);
  }
  return result;
}

function hostname(origin: string) {
  const parsed = analyzeUrl(origin);
  requireValid(parsed.ok && parsed.value.origin === origin);
  requireValid(!isLocalHostname(parsed.value.hostname));
  return parsed.value.hostname;
}

function resources(rule: ResourceRule) {
  const urls = new Set<string>();
  for (const input of list(rule.resources)) {
    const url = analyzeUrl(input);
    requireValid(url.ok && url.value.origin === rule.origin && url.value.requestUrl === input);
    requireValid(!urls.has(input));
    urls.add(input);
  }
  requireValid(urls.size);
  return urls;
}

// Maps stay inside the snapshot. No caller-owned arrays survive activation.
export function compilePolicy(input: RoutingPolicy, sites: readonly string[]) {
  const config = record(input, ['revision', 'direct', 'providers']);
  requireValid(Number.isSafeInteger(config.revision) && config.revision > 0);
  const direct = new Map<string, Set<string>>();
  const occupied = new Set(sites);
  const providers = new Map<string, Provider>();
  for (const entry of list(config.direct)) {
    const rule = record(entry, ['origin', 'resources']);
    occupied.add(hostname(rule.origin));
    requireValid(!direct.has(rule.origin));
    direct.set(rule.origin, resources(rule));
  }
  for (const entry of list(config.providers)) {
    const rule = record(entry, ['origin', 'resources', 'enabled', 'nextOrigins', 'targets']);
    const host = hostname(rule.origin);
    requireValid(!occupied.has(host) && typeof rule.enabled === 'boolean');
    occupied.add(host);
    const targets = new Set<string>();
    for (const raw of list(rule.targets)) {
      const target = record(raw, ['origin', 'extractorId']);
      requireValid(sites.includes(hostname(target.origin)));
      requireValid(typeof target.extractorId === 'string' && target.extractorId.length > 0);
      const key = `${target.origin} ${target.extractorId}`;
      requireValid(!targets.has(key));
      targets.add(key);
    }
    requireValid(targets.size);
    const origins = list(rule.nextOrigins);
    const next = new Set(origins);
    requireValid(next.size === origins.length);
    const urls = resources(rule);
    providers.set(rule.origin, { enabled: rule.enabled, resources: urls, next, targets });
  }
  for (const provider of providers.values()) {
    for (const origin of provider.next) requireValid(providers.has(origin));
  }
  return {
    revision: config.revision,
    direct: (url: AnalyzedUrl) => direct.get(url.origin)?.has(url.requestUrl) === true,
    provider: (url: AnalyzedUrl) => providers.get(url.origin),
  };
}
