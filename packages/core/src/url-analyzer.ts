import { err, ok, type Failure, type Result } from '@udm/contracts';

// The supported host provides the WHATWG URL constructor. This module-local
// subset does not introduce Node or DOM ambient types into portable core.
declare const URL: new (
  input: string,
  base?: string,
) => {
  readonly href: string;
  readonly hostname: string;
  readonly origin: string;
  readonly port: string;
};

export interface UrlInputPolicy {
  readonly maxInputLength: number;
}

export const DEFAULT_URL_INPUT_POLICY: UrlInputPolicy = Object.freeze({ maxInputLength: 8192 });

/** Internal syntax data only. Neither this value nor its type authorizes I/O. */
export interface AnalyzedUrl {
  readonly requestUrl: string;
  readonly scheme: 'http' | 'https';
  readonly hostname: string;
  readonly effectivePort: 80 | 443;
  readonly origin: string;
  readonly pathname: string;
  readonly querySuffix: string;
  /** Original fragment suffix, including # when present; never use for network requests. */
  readonly fragment?: string;
}

const messages = {
  INVALID_INPUT: 'Invalid URL input or input policy.',
  INVALID_URL: 'Invalid or ambiguous URL.',
  UNSUPPORTED_SCHEME: 'Only HTTP and HTTPS URLs are supported.',
  CREDENTIALS_FORBIDDEN: 'Embedded URL credentials are prohibited.',
  HOST_FORBIDDEN: 'The URL hostname is not supported.',
  PORT_FORBIDDEN: 'Only scheme-default ports are supported.',
} as const;

export type UrlErrorCode = keyof typeof messages;
export type UrlFailure = Failure<UrlErrorCode>;

function failure(code: UrlErrorCode): Result<never, UrlFailure> {
  return err(Object.freeze({ code, message: messages[code], retryable: false }));
}

function inputLimit(policy: unknown): number | undefined {
  if (typeof policy !== 'object' || policy === null) return undefined;
  try {
    const prototype: unknown = Object.getPrototypeOf(policy);
    if (prototype !== Object.prototype && prototype !== null) return undefined;
    const keys = Reflect.ownKeys(policy);
    if (keys.length !== 1 || keys[0] !== 'maxInputLength') return undefined;
    const descriptor = Object.getOwnPropertyDescriptor(policy, 'maxInputLength');
    if (!descriptor || !Object.hasOwn(descriptor, 'value')) return undefined;
    const limit: unknown = descriptor.value;
    if (
      typeof limit !== 'number' ||
      !Number.isSafeInteger(limit) ||
      limit <= 0 ||
      limit > DEFAULT_URL_INPUT_POLICY.maxInputLength
    ) {
      return undefined;
    }
    return limit;
  } catch {
    return undefined;
  }
}

function hasForbiddenCharacters(input: string): boolean {
  for (let index = 0; index < input.length; index++) {
    const code = input.charCodeAt(index);
    if (code <= 32 || code === 127 || code === 92) return true;
  }
  return /%(?![0-9a-fA-F]{2})/.test(input);
}

function isDnsHostname(hostname: string): boolean {
  // WHATWG normalizes valid alternative IPv4 spellings to dotted decimal.
  if (/^\d+\.\d+\.\d+\.\d+$/.test(hostname) || hostname.includes(':')) return false;
  const labels = hostname.split('.');
  return (
    hostname.length <= 253 &&
    labels.length >= 2 &&
    labels.every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
  );
}

/** Pure, bounded, strict absolute URL syntax analysis; no DNS, transport or route lookup. */
export function analyzeUrl(
  input: unknown,
  policy: UrlInputPolicy = DEFAULT_URL_INPUT_POLICY,
): Result<AnalyzedUrl, UrlFailure> {
  const limit = inputLimit(policy);
  if (
    limit === undefined ||
    typeof input !== 'string' ||
    input.length === 0 ||
    input.length > limit
  ) {
    return failure('INVALID_INPUT');
  }
  if (hasForbiddenCharacters(input)) return failure('INVALID_URL');

  const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(input)?.[1]?.toLowerCase();
  if (scheme === undefined) return failure('INVALID_URL');
  if (scheme !== 'http' && scheme !== 'https') return failure('UNSUPPORTED_SCHEME');
  const authorityStart = scheme.length + 3;
  if (input.slice(scheme.length, authorityStart) !== '://') return failure('INVALID_URL');

  const remainder = input.slice(authorityStart);
  const authorityEnd = remainder.search(/[/?#]/);
  const authority = authorityEnd === -1 ? remainder : remainder.slice(0, authorityEnd);
  if (authority.length === 0 || authority.endsWith(':')) return failure('INVALID_URL');
  if (authority.includes('@')) return failure('CREDENTIALS_FORBIDDEN');
  if (authority.includes('%')) return failure('HOST_FORBIDDEN');

  let parsed: InstanceType<typeof URL>;
  try {
    parsed = new URL(input);
  } catch {
    // A raw parser exception may contain the complete untrusted source URL.
    return failure('INVALID_URL');
  }
  if (!isDnsHostname(parsed.hostname)) return failure('HOST_FORBIDDEN');
  if (parsed.port !== '') return failure('PORT_FORBIDDEN');

  const resource = remainder.slice(authority.length);
  const hashIndex = resource.indexOf('#');
  const pathAndQuery = hashIndex === -1 ? resource : resource.slice(0, hashIndex);
  const queryIndex = pathAndQuery.indexOf('?');
  const pathname = (queryIndex === -1 ? pathAndQuery : pathAndQuery.slice(0, queryIndex)) || '/';
  const querySuffix = queryIndex === -1 ? '' : pathAndQuery.slice(queryIndex);
  const requestUrl = parsed.origin + pathname + querySuffix;

  // Do not use URLSearchParams or URL.search (which loses an empty ? delimiter).
  // Reject normalization beyond approved host/scheme/default-port/absent-path changes.
  const serializedRequest = parsed.href.split('#', 1)[0];
  if (serializedRequest !== requestUrl) {
    return failure('INVALID_URL');
  }

  const analyzed: AnalyzedUrl = {
    requestUrl,
    scheme,
    hostname: parsed.hostname,
    effectivePort: scheme === 'http' ? 80 : 443,
    origin: parsed.origin,
    pathname,
    querySuffix,
    ...(hashIndex === -1 ? {} : { fragment: resource.slice(hashIndex) }),
  };
  return ok(Object.freeze(analyzed));
}

// Special local-use namespaces cannot be admitted even by an exact resource rule.
const localNames = ['localhost', 'local', 'internal', 'home.arpa', 'onion'];

export function isLocalHostname(hostname: string): boolean {
  return localNames.some((name) => hostname === name || hostname.endsWith(`.${name}`));
}

export function resolveRedirect(base: AnalyzedUrl, location: string): AnalyzedUrl | undefined {
  if (typeof location !== 'string' || !location) return undefined;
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
