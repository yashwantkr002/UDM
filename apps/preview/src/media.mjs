import { readFileSync } from 'node:fs';
import { ok, err } from '@udm/contracts';
import { analyzeUrl, createMediaRouter, ExtractionScope, extractionFailure } from '@udm/core';
import { createExtractorRegistry, nasaRegistration, archiveRegistration } from '@udm/extractors';
import { createOwnedBrowser, DYNAMIC_DEMO_URL } from '@udm/browser-engine';
import {
  probeMp4,
  normalizeFormats,
  parseHlsVod,
  parseDashVod,
  isMpegTs,
  isDashPart,
  MAX_MEDIA_BYTES,
} from '@udm/media-engine';
import { remuxTs } from '@udm/media-processor';
import {
  hash,
  describeMedia,
  downloadVerified,
  readRangedMedia,
  downloadRangedTo,
} from '@udm/download-engine';
import { createBoundedMediaReader, BOUNDED_MEDIA_BYTES } from '@udm/network-engine';

export const DEMO_URL = 'https://demo.udm.example/watch/sample';
const demoOrigin = 'https://demo.udm.example';
const variants = JSON.parse(
  readFileSync(new URL('../fixtures/demo.json', import.meta.url), 'utf8'),
);
export { hash, DYNAMIC_DEMO_URL };
const failure = (code) => err({ code, message: 'Media operation was rejected.', retryable: false });
export const inspectMp4 = (bytes) => probeMp4(bytes) !== null;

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

const dynamicRegistration = {
  metadata: {
    ...registration.metadata,
    id: 'udm-dynamic-demo',
    name: 'UDM dynamic sample',
    resourcePath: '/dynamic/',
    capabilities: { ...registration.metadata.capabilities, static: false, dynamic: true },
  },
  strategies: {
    async dynamic(request, context) {
      if (request.url.requestUrl !== DYNAMIC_DEMO_URL)
        return extractionFailure('UNSUPPORTED_SOURCE');
      let observation;
      const result = await context.browser.withSession(async (page) => {
        if (
          !(await page.navigate(request.url.requestUrl)).ok ||
          !(await page.waitFor('udm-ready')).ok
        )
          return;
        const read = await page.readObservation?.('udm-ready');
        if (read?.ok) observation = JSON.parse(read.value);
      });
      if (!result.ok || !Array.isArray(observation) || observation.length !== 3)
        return extractionFailure('BROWSER_UNAVAILABLE');
      const formats = [];
      for (const item of observation) {
        const fixture = demo.get(item?.source);
        if (!fixture || item.id !== fixture.id) return extractionFailure('INVALID_OUTPUT');
        formats.push({
          id: item.id,
          role: 'video',
          source: { type: 'direct', url: item.source },
          width: fixture.width,
          height: fixture.height,
          container: 'mp4',
        });
      }
      return ok({ id: 'sample', title: 'UDM dynamic sample', formats });
    },
  },
};

function exactHttps(input) {
  const parsed = value(analyzeUrl(input));
  if (
    parsed.origin === demoOrigin ||
    parsed.scheme !== 'https' ||
    parsed.requestUrl !== input ||
    parsed.fragment
  )
    throw new Error('Configuration requires exact HTTPS resources outside the demo site.');
  return parsed;
}

function sitePolicy(sites) {
  if (!Array.isArray(sites) || sites.length > 8) throw new Error('Invalid site policy');
  const policies = new Map();
  for (const entry of sites) {
    if (
      !entry ||
      Object.keys(entry).sort().join(',') !== 'mediaUrls,url' ||
      !Array.isArray(entry.mediaUrls) ||
      entry.mediaUrls.length < 1 ||
      entry.mediaUrls.length > 8
    )
      throw new Error('Invalid site policy');
    const page = exactHttps(entry.url);
    const id = /^\/details\/([A-Za-z0-9][A-Za-z0-9_-]{0,127})$/.exec(page.pathname)?.[1];
    if (
      !id ||
      page.querySuffix ||
      policies.has(entry.url) ||
      !['https://archive.org', 'https://images.nasa.gov'].includes(page.origin)
    )
      throw new Error('Invalid site page');
    const nasa = page.hostname === 'images.nasa.gov';
    const metadataUrl = nasa
      ? `https://images-api.nasa.gov/asset/${id}`
      : `https://archive.org/metadata/${id}`;
    const mediaUrls = new Set();
    for (const url of entry.mediaUrls) {
      const file = exactHttps(url);
      if (
        file.querySuffix ||
        !file.pathname.toLowerCase().endsWith('.mp4') ||
        (nasa
          ? file.origin !== 'https://images-assets.nasa.gov' ||
            !file.pathname.startsWith(`/video/${id}/`)
          : file.effectivePort !== 443 ||
            !/^ia[0-9]+\.us\.archive\.org$/.test(file.hostname) ||
            !new RegExp(`^/[0-9]+/items/${id}/`).test(file.pathname))
      )
        throw new Error('Invalid site media URL');
      mediaUrls.add(url);
    }
    policies.set(entry.url, { metadataUrl, mediaUrls });
  }
  return policies;
}

// The second argument is trusted composition injection for controlled tests;
// operator env and user requests cannot select an adapter.
export function createMediaService(
  {
    urls = [],
    sites = [],
    streams = [],
    browserExecutable,
    ffmpegExecutable,
    dnsAddress,
    dnsPort = 53,
    denyCidrs = [],
  } = {},
  adapters = {},
) {
  const byOrigin = new Map();
  const directUrls = new Set();
  for (const url of urls) {
    const parsed = exactHttps(url);
    const list = byOrigin.get(parsed.origin) ?? [];
    list.push(url);
    byOrigin.set(parsed.origin, list);
    directUrls.add(url);
  }
  const streamPolicies = new Map();
  if (!Array.isArray(streams) || streams.length > 8) throw new Error('Invalid stream policy');
  for (const entry of streams) {
    if (
      !entry ||
      Object.keys(entry).sort().join(',') !== 'parts,type,url' ||
      !['hls', 'dash'].includes(entry.type) ||
      !Array.isArray(entry.parts) ||
      !entry.parts.length ||
      entry.parts.length > 17 ||
      directUrls.has(entry.url)
    )
      throw new Error('Invalid stream policy');
    const parsed = exactHttps(entry.url);
    if (!parsed.pathname.toLowerCase().endsWith(entry.type === 'hls' ? '.m3u8' : '.mpd'))
      throw new Error('Invalid manifest type');
    const parts = new Set();
    for (const part of entry.parts) {
      exactHttps(part);
      if (part === entry.url || /\.(?:m3u8|mpd)$/i.test(new URL(part).pathname))
        throw new Error('Invalid stream part');
      parts.add(part);
    }
    streamPolicies.set(entry.url, { type: entry.type, parts });
    const list = byOrigin.get(parsed.origin) ?? [];
    list.push(entry.url);
    byOrigin.set(parsed.origin, list);
    directUrls.add(entry.url);
  }
  const policies = sitePolicy(sites);
  const siteMedia = new Set();
  const approved = new Set(directUrls);
  for (const policy of streamPolicies.values()) for (const part of policy.parts) approved.add(part);
  for (const policy of policies.values()) {
    approved.add(policy.metadataUrl);
    for (const url of policy.mediaUrls) {
      approved.add(url);
      siteMedia.add(url);
    }
  }
  const reader = approved.size
    ? value(
        (adapters.createReader ?? createBoundedMediaReader)({
          approvedUrls: [...approved],
          dnsAddress,
          dnsPort,
          deploymentDenyCidrs: denyCidrs,
        }),
      )
    : undefined;
  const registrations = [registration, dynamicRegistration, nasaRegistration, archiveRegistration];
  const registry = value(
    createExtractorRegistry(registrations, {
      revision: 1,
      entries: registrations.map((item) => ({
        extractorId: item.metadata.id,
        status: 'enabled',
        priority: 1,
      })),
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
    if (!result.ok) {
      if (result.error.code === 'RESPONSE_LIMIT' && reader.readRange)
        return readRangedMedia(
          (range) => reader.readRange(url, context, signal, range, guard),
          signal,
        );
      return result;
    }
    const { status, body, contentType } = result.value;
    if (
      status !== 200 ||
      contentType?.split(';')[0]?.trim().toLowerCase() !== 'video/mp4' ||
      !inspectMp4(body)
    )
      return failure('UNSUPPORTED_SOURCE');
    return ok(Buffer.from(body));
  };
  const streamRead = async (source, operation, signal, guard) => {
    const policy = streamPolicies.get(source);
    if (!policy || !reader || signal.aborted) return failure('POLICY_DENIED');
    const sourceUrl = value(analyzeUrl(source));
    const live = () =>
      !signal.aborted &&
      Date.now() < Date.parse(operation.deadlineAt) &&
      (!guard || guard.allows(sourceUrl));
    if (!live()) return failure('CANCELLED');
    const response = await reader.read(source, operation, signal, guard);
    if (!response.ok) return response;
    const mime = response.value.contentType?.split(';')[0]?.trim().toLowerCase();
    if (
      response.value.status !== 200 ||
      !(policy.type === 'hls'
        ? ['application/vnd.apple.mpegurl', 'application/x-mpegurl'].includes(mime)
        : mime === 'application/dash+xml')
    )
      return failure('UNSUPPORTED_SOURCE');
    const parts = (policy.type === 'hls' ? parseHlsVod : parseDashVod)(
      response.value.body,
      source,
      policy.parts,
    );
    if (!parts) return failure('UNSUPPORTED_SOURCE');
    let size = 0;
    const chunks = [];
    for (const part of parts) {
      if (!live()) return failure('CANCELLED');
      const partGuard = guard && {
        purpose: 'direct-inspection',
        allows(candidate) {
          return live() && candidate.requestUrl === part;
        },
        onClose(revoke) {
          guard.onClose(revoke);
        },
      };
      const got = await reader.read(part, operation, signal, partGuard);
      if (!got.ok) return got;
      const { status, contentType, body } = got.value;
      const partMime = contentType?.split(';')[0]?.trim().toLowerCase();
      if (
        status !== 200 ||
        !(body instanceof Uint8Array) ||
        !body.length ||
        !(policy.type === 'hls'
          ? ['video/mp2t', 'application/octet-stream'].includes(partMime) && isMpegTs(body)
          : ['video/mp4', 'application/mp4', 'application/octet-stream'].includes(partMime) &&
            isDashPart(body, chunks.length === 0))
      )
        return failure('UNSUPPORTED_SOURCE');
      size += body.length;
      if (size > MAX_MEDIA_BYTES) return failure('RESPONSE_LIMIT');
      chunks.push(body);
    }
    if (!live()) return failure('CANCELLED');
    const bytes = Buffer.concat(chunks, size);
    if (policy.type === 'dash') return probeMp4(bytes) ? ok(bytes) : failure('UNSUPPORTED_SOURCE');
    return (adapters.remux ?? remuxTs)(bytes, { executable: ffmpegExecutable, operation, signal });
  };
  const demoBytes = (source) =>
    demo.has(source) ? ok(demo.get(source).buffer) : failure('UNSUPPORTED_SOURCE');

  const download = (selection, operation, signal) =>
    downloadVerified(selection, operation, signal, (source, kind, context, cancellation) => {
      if (kind === 'demo') return demoBytes(source);
      if (!(kind === 'site' ? siteMedia : directUrls).has(source)) return failure('POLICY_DENIED');
      return (streamPolicies.has(source) ? streamRead : read)(source, context, cancellation);
    });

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
          const owned = selection.extractor.metadata.id.startsWith('udm-');
          const policy = policies.get(url.requestUrl);
          if (!owned && !policy) return failure('POLICY_DENIED');
          const strategy = selection.extractor.metadata.capabilities.dynamic ? 'dynamic' : 'static';
          const browser =
            strategy === 'dynamic'
              ? (adapters.createBrowser ?? createOwnedBrowser)({
                  executable: browserExecutable,
                  operation,
                  signal,
                  guard,
                })
              : undefined;
          // Explicit child authorization: the still-live selected page, exact
          // configured endpoint, and an independent network attempt authority.
          const resourceGuard = (exact) => ({
            purpose: 'site-page',
            allows(candidate) {
              return guard.allows(url) && candidate.requestUrl === exact;
            },
            onClose(revoke) {
              guard.onClose(revoke);
            },
          });
          const scope = new ExtractionScope(
            { extractorId: selection.extractor.metadata.id, requestUrl: url.requestUrl, strategy },
            {
              operation,
              signal,
              clock: { now: () => new Date() },
              logger: { event() {} },
              network: {
                async request(request) {
                  if (
                    !policy ||
                    request.method !== 'GET' ||
                    request.requestUrl !== policy.metadataUrl ||
                    !guard.allows(url)
                  )
                    return extractionFailure('POLICY_DENIED');
                  const response = await reader.read(
                    policy.metadataUrl,
                    operation,
                    signal,
                    resourceGuard(policy.metadataUrl),
                  );
                  if (!response.ok) return extractionFailure(response.error.code);
                  if (
                    response.value.contentType?.split(';')[0]?.trim().toLowerCase() !==
                    'application/json'
                  )
                    return extractionFailure('UNSUPPORTED_SOURCE');
                  return ok({ status: response.value.status, body: response.value.body });
                },
              },
              ...(browser && { browser }),
              revoke() {
                browser?.revoke();
              },
            },
          );
          const media = await selection.extractor.extract({ url, strategy }, scope);
          if (!media.ok) return media;
          const formats = [];
          for (const f of media.value.formats) {
            if (!guard.allows(url) || signal.aborted) return failure('CANCELLED');
            if (f.source.type !== 'direct') continue;
            const source = f.source.url;
            if (!owned && !policy.mediaUrls.has(source)) continue;
            const bytes = owned
              ? demoBytes(source)
              : await read(source, operation, signal, resourceGuard(source));
            if (!bytes.ok) continue;
            const format = describeMedia(source, owned ? 'demo' : 'site', bytes.value);
            if (format) formats.push(format);
          }
          if (!formats.length) return failure('UNSUPPORTED_SOURCE');
          return ok({
            title: media.value.title.slice(0, 128),
            route: owned ? 'demo' : 'site',
            formats: normalizeFormats(formats),
          });
        },
        async direct({ url, guard }) {
          const result = await (streamPolicies.has(url.requestUrl) ? streamRead : read)(
            url.requestUrl,
            operation,
            signal,
            guard,
          );
          if (!result.ok) return result;
          const format = describeMedia(url.requestUrl, 'direct', result.value);
          return format
            ? ok({
                title: streamPolicies.has(url.requestUrl)
                  ? `${streamPolicies.get(url.requestUrl).type.toUpperCase()} VOD`
                  : 'Direct MP4',
                route: 'direct',
                formats: [format],
              })
            : failure('UNSUPPORTED_SOURCE');
        },
      });
    },
    download,
    async downloadTo(selection, operation, signal, append, resume) {
      if (
        selection.bytes > BOUNDED_MEDIA_BYTES &&
        ['site', 'direct'].includes(selection.kind) &&
        !streamPolicies.has(selection.source)
      ) {
        if (
          !(selection.kind === 'site' ? siteMedia : directUrls).has(selection.source) ||
          !reader?.readRange
        )
          return failure('POLICY_DENIED');
        return downloadRangedTo(
          selection,
          operation,
          signal,
          (range) => reader.readRange(selection.source, operation, signal, range),
          append,
          resume,
        );
      }
      if (resume) return failure('POLICY_DENIED');
      const result = await download(selection, operation, signal);
      if (!result.ok) return result;
      if (signal.aborted) return failure('CANCELLED');
      await append(result.value, 0);
      return ok(undefined);
    },
  });
}
