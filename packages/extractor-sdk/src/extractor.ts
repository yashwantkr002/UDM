import { ok } from '@udm/contracts';
import {
  analyzeUrl,
  extractionFailure,
  type AnalyzedUrl,
  type ExtractionContext,
  type ExtractionResult,
  type ExtractionScope,
} from '@udm/core';
import { parseMedia, type Capabilities, type ExtractedMedia } from './media.js';
import {
  compare,
  identifier,
  list,
  record,
  requireValue,
  stableVersion,
  text,
} from './validation.js';

export const SDK_VERSION = '1.0.0';

export interface ExtractorMetadata {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly sdkVersion: { readonly min: string; readonly maxExclusive: string };
  readonly supportedDomains: readonly string[];
  readonly capabilities: Capabilities;
  readonly resourcePath: string;
  readonly resourceType: 'video' | 'audio' | 'playlist';
}

export type ExtractorMatch =
  | {
      readonly matched: true;
      readonly resourceType: ExtractorMetadata['resourceType'];
      readonly resourceId: string;
    }
  | { readonly matched: false; readonly reason: 'UNSUPPORTED_SOURCE' };

export interface ExtractionRequest {
  readonly url: AnalyzedUrl;
  readonly strategy: 'static' | 'dynamic';
}

export type ExtractionStrategy = (
  request: ExtractionRequest & { readonly match: Extract<ExtractorMatch, { matched: true }> },
  context: ExtractionContext,
) => Promise<ExtractionResult<ExtractedMedia>>;

export interface SiteExtractor {
  readonly metadata: ExtractorMetadata;
  match(url: AnalyzedUrl): ExtractorMatch;
  extract(
    request: ExtractionRequest,
    scope: ExtractionScope,
  ): Promise<ExtractionResult<ExtractedMedia>>;
}

function domain(input: unknown): string {
  const host = text(input, 253);
  const parsed = analyzeUrl('https://' + host + '/');
  requireValue(parsed.ok && parsed.value.hostname === host);
  return host;
}

function flag(value: unknown): boolean {
  requireValue(typeof value === 'boolean');
  return value;
}

function metadata(input: unknown): ExtractorMetadata {
  const data = record(
    input,
    'id name version sdkVersion supportedDomains capabilities resourcePath resourceType',
  );
  const range = record(data.sdkVersion, 'min maxExclusive');
  const min = stableVersion(range.min);
  const maxExclusive = stableVersion(range.maxExclusive);
  requireValue(compare(min, maxExclusive) < 0);
  const flags = record(data.capabilities, 'static dynamic hls dash audio playlist');
  const capabilities = Object.freeze({
    static: flag(flags.static),
    dynamic: flag(flags.dynamic),
    hls: flag(flags.hls),
    dash: flag(flags.dash),
    audio: flag(flags.audio),
    playlist: flag(flags.playlist),
  });
  requireValue(capabilities.static || capabilities.dynamic);
  const supportedDomains = list(data.supportedDomains, 64, domain);
  requireValue(new Set(supportedDomains).size === supportedDomains.length);
  const resourcePath = text(data.resourcePath, 256);
  requireValue(/^\/(?:[A-Za-z0-9_-]+\/)*$/.test(resourcePath));
  const type = data.resourceType;
  requireValue(type === 'video' || ((type === 'audio' || type === 'playlist') && flags[type]));
  return Object.freeze({
    id: identifier(data.id),
    name: text(data.name, 128),
    version: stableVersion(data.version),
    sdkVersion: Object.freeze({ min, maxExclusive }),
    capabilities,
    supportedDomains,
    resourcePath,
    resourceType: type,
  });
}

const miss = Object.freeze({ matched: false, reason: 'UNSUPPORTED_SOURCE' } as const);

// Declarative matcher for the first SDK revision. A site owns one literal path
// prefix and a single identifier segment. No user callback or port runs here.
function matchUrl(meta: ExtractorMetadata, url: AnalyzedUrl): ExtractorMatch {
  const { hostname, pathname } = url;
  if (!meta.supportedDomains.includes(hostname) || !pathname.startsWith(meta.resourcePath)) {
    return miss;
  }
  const resourceId = pathname.slice(meta.resourcePath.length);
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(resourceId)) return miss;
  return Object.freeze({ matched: true, resourceType: meta.resourceType, resourceId });
}

function outcome(input: unknown, flags: Capabilities): ExtractionResult<ExtractedMedia> {
  try {
    const result = record(input, 'ok value error');
    if (result.ok === false && !Object.hasOwn(result, 'value')) {
      const { code } = record(result.error, 'code message retryable');
      if (code === 'UNSUPPORTED_SOURCE' || code === 'POLICY_DENIED' || code === 'NETWORK_FAILED') {
        return extractionFailure(code);
      }
      return extractionFailure('EXTRACTION_FAILED');
    }
    requireValue(result.ok === true && !Object.hasOwn(result, 'error'));
    return ok(parseMedia(result.value, flags));
  } catch {
    return extractionFailure('INVALID_OUTPUT');
  }
}

export function defineExtractor(
  input: ExtractorMetadata,
  strategies: Readonly<Partial<Record<'static' | 'dynamic', ExtractionStrategy>>>,
): ExtractionResult<SiteExtractor> {
  try {
    const meta = metadata(input);
    const { min, maxExclusive } = meta.sdkVersion;
    if (compare(SDK_VERSION, min) < 0 || compare(SDK_VERSION, maxExclusive) >= 0) {
      return extractionFailure('INCOMPATIBLE_SDK');
    }
    const handlers = record(strategies, 'static dynamic');
    for (const mode of ['static', 'dynamic'] as const) {
      if (meta.capabilities[mode]) requireValue(typeof handlers[mode] === 'function');
      else requireValue(!Object.hasOwn(handlers, mode));
    }
    const extract: SiteExtractor['extract'] = async (request, scope) => {
      try {
        const { strategy, url } = request;
        const requestUrl = url.requestUrl;
        return await scope.run<ExtractedMedia>(
          { extractorId: meta.id, requestUrl, strategy },
          async (context) => {
            const parsed = analyzeUrl(requestUrl);
            if (!parsed.ok || (strategy !== 'static' && strategy !== 'dynamic')) {
              return extractionFailure('POLICY_DENIED');
            }
            const match = matchUrl(meta, parsed.value);
            const handler = handlers[strategy];
            if (!match.matched || typeof handler !== 'function') {
              return extractionFailure('UNSUPPORTED_SOURCE');
            }
            const selected = Object.freeze({ url: parsed.value, match, strategy });
            return outcome(await handler(selected, context), meta.capabilities);
          },
        );
      } catch {
        return extractionFailure('EXTRACTION_FAILED');
      }
    };
    return ok(
      Object.freeze({
        metadata: meta,
        match: (url: AnalyzedUrl) => matchUrl(meta, url),
        extract,
      }),
    );
  } catch {
    return extractionFailure('INVALID_EXTRACTOR');
  }
}
