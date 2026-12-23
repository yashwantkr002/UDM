import { err, ok, type Failure, type Result } from '@udm/contracts';
import { analyzeUrl, type AnalyzedUrl } from '@udm/core';
import {
  defineExtractor,
  type ExtractorMatch,
  type ExtractorMetadata,
  type ExtractionStrategy,
  type SiteExtractor,
} from '@udm/extractor-sdk';

export interface ExtractorRegistration {
  readonly metadata: ExtractorMetadata;
  readonly strategies: Readonly<Partial<Record<'static' | 'dynamic', ExtractionStrategy>>>;
}

export interface RegistryRow {
  readonly extractorId: string;
  readonly status: 'enabled' | 'disabled' | 'maintenance';
  readonly priority: number;
}

export interface RegistryConfig {
  readonly revision: number;
  readonly entries: readonly RegistryRow[];
}

const messages = {
  INVALID_CATALOG: 'Invalid extractor registration.',
  DUPLICATE_EXTRACTOR: 'Duplicate extractor registration.',
  INCOMPATIBLE_SDK: 'Incompatible extractor SDK version.',
  INVALID_CONFIG: 'Invalid registry configuration.',
  STALE_REVISION: 'Registry revision is stale.',
  INVALID_URL: 'Invalid analyzed URL.',
  UNREGISTERED_HOST: 'The host is not registered.',
  UNSUPPORTED_SOURCE: 'Unsupported resource on a registered host.',
  EXTRACTOR_AMBIGUOUS: 'Several extractors share the highest matching priority.',
  EXTRACTOR_DISABLED: 'The selected extractor is disabled.',
  EXTRACTOR_MAINTENANCE: 'The selected extractor is under maintenance.',
} as const;

export type RegistryError = Failure<keyof typeof messages>;
type Outcome<T> = Result<T, RegistryError>;

export interface SiteSelection {
  readonly revision: number;
  readonly extractor: SiteExtractor;
  readonly match: Extract<ExtractorMatch, { matched: true }>;
}

export interface RegistrySnapshot {
  readonly revision: number;
  readonly registeredHosts: readonly string[];
  resolve(url: AnalyzedUrl): Outcome<SiteSelection>;
}

export interface RegistryReader {
  snapshot(): RegistrySnapshot;
}

export interface RegistryManager {
  replace(config: RegistryConfig): Outcome<number>;
}

export interface ExtractorRegistry {
  readonly reader: RegistryReader;
  readonly manager: RegistryManager;
}

function reject(code: RegistryError['code']): Outcome<never> {
  return err(Object.freeze({ code, message: messages[code], retryable: false }));
}

function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('Invalid registry input.');
}

// Snapshot plain own fields without executing getters. Errors are contained at each boundary.
function data<T extends object>(input: T, keys: readonly (keyof T & string)[]): T {
  const proto = Object.getPrototypeOf(input);
  check(proto === Object.prototype || proto === null);
  check(Reflect.ownKeys(input).length === keys.length);
  const result: T = Object.create(null);
  for (const key of keys) {
    const field = Object.getOwnPropertyDescriptor(input, key);
    check(field && Object.hasOwn(field, 'value'));
    result[key] = field.value;
  }
  return result;
}

function rows<T>(input: readonly T[]): T[] {
  check(Array.isArray(input));
  const length: unknown = Object.getOwnPropertyDescriptor(input, 'length')?.value;
  check(typeof length === 'number' && Number.isInteger(length) && length >= 0 && length <= 1024);
  check(Reflect.ownKeys(input).length === length + 1);
  const output: T[] = [];
  for (let index = 0; index < length; index++) {
    const entry = Object.getOwnPropertyDescriptor(input, String(index));
    check(entry && Object.hasOwn(entry, 'value'));
    output.push(entry.value);
  }
  return output;
}

type Catalog = ReadonlyMap<string, SiteExtractor>;

function compile(input: readonly ExtractorRegistration[]): Outcome<Catalog> {
  try {
    const catalog = new Map<string, SiteExtractor>();
    for (const item of rows(input)) {
      const { metadata, strategies } = data(item, ['metadata', 'strategies']);
      const result = defineExtractor(metadata, strategies);
      if (!result.ok) {
        return reject(
          result.error.code === 'INCOMPATIBLE_SDK' ? 'INCOMPATIBLE_SDK' : 'INVALID_CATALOG',
        );
      }
      const id = result.value.metadata.id;
      if (catalog.has(id)) return reject('DUPLICATE_EXTRACTOR');
      catalog.set(id, result.value);
    }
    return ok(catalog);
  } catch {
    return reject('INVALID_CATALOG');
  }
}

interface Candidate {
  readonly extractor: SiteExtractor;
  readonly status: RegistryRow['status'];
  readonly priority: number;
}

function select(
  index: ReadonlyMap<string, readonly Candidate[]>,
  revision: number,
  input: AnalyzedUrl,
): Outcome<SiteSelection> {
  try {
    // A contradictory host must never turn a registered rejection into an unowned host.
    const keys: (keyof AnalyzedUrl)[] = [
      'requestUrl',
      'scheme',
      'hostname',
      'effectivePort',
      'origin',
      'pathname',
      'querySuffix',
    ];
    if (Object.hasOwn(input, 'fragment')) keys.push('fragment');
    const facts = data(input, keys);
    const parsed = analyzeUrl(facts.requestUrl);
    if (!parsed.ok || parsed.value.fragment !== undefined) return reject('INVALID_URL');
    const url = parsed.value;
    for (const key of keys) {
      if (key !== 'fragment' && url[key] !== facts[key]) return reject('INVALID_URL');
    }
    const candidates = index.get(url.hostname);
    if (!candidates) return reject('UNREGISTERED_HOST');

    // Rank every matching definition, including administratively blocked ones.
    let leader: Candidate | undefined;
    let match: SiteSelection['match'] | undefined;
    let tied = false;
    for (const candidate of candidates) {
      const result = candidate.extractor.match(url);
      if (!result.matched) continue;
      if (!leader || candidate.priority > leader.priority) {
        leader = candidate;
        match = result;
        tied = false;
      } else if (candidate.priority === leader.priority) {
        tied = true;
      }
    }
    if (!leader || !match) return reject('UNSUPPORTED_SOURCE');
    if (tied) return reject('EXTRACTOR_AMBIGUOUS');
    if (leader.status === 'disabled') return reject('EXTRACTOR_DISABLED');
    if (leader.status === 'maintenance') return reject('EXTRACTOR_MAINTENANCE');
    return ok(Object.freeze({ revision, extractor: leader.extractor, match }));
  } catch {
    return reject('INVALID_URL');
  }
}

function build(catalog: Catalog, config: RegistryConfig): Outcome<RegistrySnapshot> {
  try {
    const { revision, entries } = data(config, ['revision', 'entries']);
    check(Number.isSafeInteger(revision) && revision > 0);
    const index = new Map<string, Candidate[]>();
    const seen = new Set<string>();
    for (const entry of rows(entries)) {
      const { extractorId, priority, status } = data(entry, ['extractorId', 'priority', 'status']);
      const extractor = catalog.get(extractorId);
      check(extractor && !seen.has(extractorId));
      check(Number.isSafeInteger(priority));
      check(status === 'enabled' || status === 'disabled' || status === 'maintenance');
      seen.add(extractorId);
      const candidate = Object.freeze({ extractor, priority, status });
      for (const host of extractor.metadata.supportedDomains) {
        const group = index.get(host);
        if (group) group.push(candidate);
        else index.set(host, [candidate]);
      }
    }
    check(seen.size === catalog.size);
    return ok(
      Object.freeze({
        revision,
        registeredHosts: Object.freeze([...index.keys()].sort()),
        resolve: (url: AnalyzedUrl) => select(index, revision, url),
      }),
    );
  } catch {
    return reject('INVALID_CONFIG');
  }
}

export function createExtractorRegistry(
  registrations: readonly ExtractorRegistration[],
  config: RegistryConfig,
): Outcome<ExtractorRegistry> {
  const catalog = compile(registrations);
  if (!catalog.ok) return catalog;
  const initial = build(catalog.value, config);
  if (!initial.ok) return initial;
  let current = initial.value;

  const replace = (next: RegistryConfig): Outcome<number> => {
    const candidate = build(catalog.value, next);
    if (!candidate.ok) return candidate;
    // Recheck against the current revision after reading all external data.
    if (candidate.value.revision <= current.revision) return reject('STALE_REVISION');
    current = candidate.value;
    return ok(current.revision);
  };

  return ok(
    Object.freeze({
      reader: Object.freeze({ snapshot: () => current }),
      manager: Object.freeze({ replace }),
    }),
  );
}
