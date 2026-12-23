import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ok, err } from '@udm/contracts';
import { analyzeUrl, createMediaRouter, ExtractionScope, extractionFailure } from '@udm/core';
import { createExtractorRegistry } from '@udm/extractors';
import { BOUNDED_MEDIA_BYTES, createBoundedMediaReader } from '@udm/network-engine';

export const DEMO_URL = 'https://demo.udm.example/watch/sample';
const demoOrigin = 'https://demo.udm.example';
const variants = JSON.parse(
  readFileSync(new URL('../fixtures/demo.json', import.meta.url), 'utf8'),
);
export const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const failure = (code) => err({ code, message: 'Media operation was rejected.', retryable: false });

export function inspectMp4(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length > BOUNDED_MEDIA_BYTES) return false;
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const types = new Set();
  let offset = 0;
  while (offset + 8 <= data.length) {
    const size = data.readUInt32BE(offset);
    const kind = data.toString('ascii', offset + 4, offset + 8);
    if (size < 8 || offset + size > data.length) return false;
    if (offset === 0 && (kind !== 'ftyp' || size < 16)) return false;
    if (['moov', 'mdat'].includes(kind) && size <= 8) return false;
    types.add(kind);
    offset += size;
  }
  return offset === data.length && ['ftyp', 'moov', 'mdat'].every((kind) => types.has(kind));
}

const demo = new Map(
  variants.map((variant) => {
    const buffer = Buffer.from(variant.base64, 'base64');
    if (!inspectMp4(buffer) || buffer.length !== variant.bytes || hash(buffer) !== variant.sha256) {
      throw new Error('Invalid bundled media fixture.');
    }
    return [`${demoOrigin}/media/${variant.id}.mp4`, { ...variant, buffer }];
  }),
);

const registration = {
  metadata: {
    id: 'udm-demo',
    name: 'UDM original sample',
    version: '1.0.0',
    sdkVersion: { min: '1.0.0', maxExclusive: '2.0.0' },
    supportedDomains: ['demo.udm.example'],
    capabilities: {
      static: true,
      dynamic: false,
      hls: false,
      dash: false,
      audio: false,
      playlist: false,
    },
    resourcePath: '/watch/',
    resourceType: 'video',
  },
  strategies: {
    static: async (request) => {
      if (request.url.requestUrl !== DEMO_URL) return extractionFailure('UNSUPPORTED_SOURCE');
      return ok({
        id: 'sample',
        title: 'UDM sample clip',
        formats: Array.from(demo, ([url, v]) => ({
          id: v.id,
          role: 'video',
          source: { type: 'direct', url },
          width: v.width,
          height: v.height,
          codecs: v.codec,
          container: 'mp4',
          fps: 6,
        })),
      });
    },
  },
};

const value = (result) => {
  if (!result.ok) throw new Error('Invalid preview configuration.');
  return result.value;
};

export function createMediaService({ urls = [], dnsAddress, dnsPort = 53, denyCidrs = [] } = {}) {
  const byOrigin = new Map();
  for (const url of urls) {
    const parsed = value(analyzeUrl(url));
    if (
      parsed.origin === demoOrigin ||
      parsed.scheme !== 'https' ||
      parsed.requestUrl !== url ||
      parsed.fragment
    ) {
      throw new Error(
        'Direct-media configuration requires exact HTTPS resources outside the demo site.',
      );
    }
    const list = byOrigin.get(parsed.origin) ?? [];
    list.push(url);
    byOrigin.set(parsed.origin, list);
  }
  const reader = urls.length
    ? value(
        createBoundedMediaReader({
          approvedUrls: urls,
          dnsAddress,
          dnsPort,
          deploymentDenyCidrs: denyCidrs,
        }),
      )
    : undefined;
  const registry = value(
    createExtractorRegistry([registration], {
      revision: 1,
      entries: [{ extractorId: 'udm-demo', status: 'enabled', priority: 1 }],
    }),
  );
  const router = value(
    createMediaRouter(registry.reader.snapshot(), {
      revision: 1,
      providers: [],
      direct: Array.from(byOrigin, ([origin, resources]) => ({ origin, resources })),
    }),
  );

  const read = async (url, context, signal, guard) => {
    if (!reader) return failure('UNSUPPORTED_SOURCE');
    const result = await reader.read(url, context, signal, guard);
    if (!result.ok) return result;
    const { status, body, contentType } = result.value;
    if (
      status !== 200 ||
      contentType?.split(';')[0]?.trim().toLowerCase() !== 'video/mp4' ||
      !inspectMp4(body)
    ) {
      return failure('UNSUPPORTED_SOURCE');
    }
    return ok(Buffer.from(body));
  };

  return Object.freeze({
    async inspect(input, operation, signal) {
      return router.dispatch(input, {
        operation,
        signal,
        clock: { now: () => new Date() },
        openShortLink() {
          throw new Error('Short links disabled in preview.');
        },
        async site({ url, guard, selection }) {
          if (!guard.allows(url)) return failure('POLICY_DENIED');
          const scope = new ExtractionScope(
            {
              extractorId: selection.extractor.metadata.id,
              requestUrl: url.requestUrl,
              strategy: 'static',
            },
            {
              operation,
              signal,
              clock: { now: () => new Date() },
              logger: { event() {} },
              network: {
                async request() {
                  return extractionFailure('POLICY_DENIED');
                },
              },
              revoke() {},
            },
          );
          const media = await selection.extractor.extract({ url, strategy: 'static' }, scope);
          if (!media.ok) return media;
          return ok({
            title: media.value.title,
            route: 'demo',
            formats: media.value.formats.map((f) => {
              const fixture = demo.get(f.source.url);
              return {
                source: f.source.url,
                kind: 'demo',
                label: `${f.height}p`,
                width: f.width,
                height: f.height,
                bytes: fixture.bytes,
                digest: fixture.sha256,
              };
            }),
          });
        },
        async direct({ url, guard }) {
          const result = await read(url.requestUrl, operation, signal, guard);
          if (!result.ok) return result;
          return ok({
            title: 'Direct MP4',
            route: 'direct',
            formats: [
              {
                source: url.requestUrl,
                kind: 'direct',
                label: 'Original',
                width: null,
                height: null,
                bytes: result.value.length,
                digest: hash(result.value),
              },
            ],
          });
        },
      });
    },
    async download(selection, operation, signal) {
      if (signal.aborted) return failure('CANCELLED');
      const result =
        selection.kind === 'demo'
          ? ok(demo.get(selection.source)?.buffer)
          : await read(selection.source, operation, signal);
      if (!result.ok) return result;
      const bytes = result.value;
      if (
        !inspectMp4(bytes) ||
        bytes.length !== selection.bytes ||
        hash(bytes) !== selection.digest
      ) {
        return failure('SOURCE_CHANGED');
      }
      return ok(Buffer.from(bytes));
    },
  });
}
