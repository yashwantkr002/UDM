import { readFileSync } from 'node:fs';
import { ok, err } from '@udm/contracts';
import { analyzeUrl, createMediaRouter, ExtractionScope, extractionFailure } from '@udm/core';
import {
  createExtractorRegistry,
  nasaRegistration,
  archiveRegistration,
  framatubeRegistration,
  parseFramatubeVideo,
  tilvidsRegistration,
  parseTilvidsVideo,
} from '@udm/extractors';
import { createOwnedBrowser, DYNAMIC_DEMO_URL } from '@udm/browser-engine';
import {
  probeMp4,
  normalizeFormats,
  parseHlsVod,
  parseHlsMaster,
  parseDashVod,
  parseDashSplit,
  isClearDashTrack,
  isMpegTs,
  isDashPart,
  MAX_MEDIA_BYTES,
} from '@udm/media-engine';
import { remuxTs, mergeDash } from '@udm/media-processor';
import {
  hash,
  describeMedia,
  describeRangedMedia,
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
    const peerSite = ['https://framatube.org', 'https://tilvids.com'].includes(page.origin);
    const id = (
      peerSite
        ? /^\/videos\/watch\/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/
        : /^\/details\/([A-Za-z0-9][A-Za-z0-9_-]{0,127})$/
    ).exec(page.pathname)?.[1];
    if (
      !id ||
      page.querySuffix ||
      policies.has(entry.url) ||
      ![
        'https://archive.org',
        'https://images.nasa.gov',
        'https://framatube.org',
        'https://tilvids.com',
      ].includes(page.origin)
    )
      throw new Error('Invalid site page');
    const nasa = page.hostname === 'images.nasa.gov';
    const metadataUrl = peerSite
      ? `${page.origin}/api/v1/videos/${id}`
      : nasa
        ? `https://images-api.nasa.gov/asset/${id}`
        : `https://archive.org/metadata/${id}`;
    const mediaUrls = new Set();
    for (const url of entry.mediaUrls) {
      const file = exactHttps(url);
      if (
        file.querySuffix ||
        !file.pathname.toLowerCase().endsWith('.mp4') ||
        (peerSite
          ? file.origin !== page.origin ||
            !/^\/static\/(?:webseed|web-videos)\/[A-Za-z0-9_-]+\.mp4$/.test(file.pathname)
          : nasa
            ? file.origin !== 'https://images-assets.nasa.gov' ||
              !file.pathname.startsWith(`/video/${id}/`)
            : file.effectivePort !== 443 ||
              !/^ia[0-9]+\.us\.archive\.org$/.test(file.hostname) ||
              !new RegExp(`^/[0-9]+/items/${id}/`).test(file.pathname))
      )
        throw new Error('Invalid site media URL');
      mediaUrls.add(url);
    }
    policies.set(entry.url, { metadataUrl, mediaUrls, peerSite, id, origin: page.origin });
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
  const approvedParts = (url, list, maximum) => {
    if (!Array.isArray(list) || !list.length || list.length > maximum)
      throw new Error('Invalid stream parts');
    const parts = new Set();
    for (const part of list) {
      exactHttps(part);
      if (part === url || /\.(?:m3u8|mpd)$/i.test(new URL(part).pathname) || parts.has(part))
        throw new Error('Invalid stream part');
      parts.add(part);
    }
    return parts;
  };
  for (const entry of streams) {
    if (
      !entry ||
      !['hls', 'hls-master', 'dash'].includes(entry.type) ||
      directUrls.has(entry.url) ||
      streamPolicies.has(entry.url)
    )
      throw new Error('Invalid stream policy');
    const parsed = exactHttps(entry.url);
    if (!parsed.pathname.toLowerCase().endsWith(entry.type === 'dash' ? '.mpd' : '.m3u8'))
      throw new Error('Invalid manifest type');
    if (entry.type === 'hls-master') {
      if (
        Object.keys(entry).sort().join(',') !== 'type,url,variants' ||
        !Array.isArray(entry.variants) ||
        !entry.variants.length ||
        entry.variants.length > 4
      )
        throw new Error('Invalid master policy');
      const children = new Set();
      for (const variant of entry.variants) {
        if (
          !variant ||
          Object.keys(variant).sort().join(',') !== 'parts,url' ||
          variant.url === entry.url ||
          directUrls.has(variant.url) ||
          streamPolicies.has(variant.url)
        )
          throw new Error('Invalid master variant');
        const leaf = exactHttps(variant.url);
        if (!leaf.pathname.toLowerCase().endsWith('.m3u8'))
          throw new Error('Invalid master variant');
        children.add(variant.url);
        streamPolicies.set(variant.url, {
          type: 'hls',
          parent: entry.url,
          parts: approvedParts(variant.url, variant.parts, 16),
        });
      }
      streamPolicies.set(entry.url, { type: 'hls-master', children, parts: children });
    } else {
      if (Object.keys(entry).sort().join(',') !== 'parts,type,url')
        throw new Error('Invalid stream policy');
      streamPolicies.set(entry.url, {
        type: entry.type,
        parts: approvedParts(entry.url, entry.parts, entry.type === 'dash' ? 34 : 17),
      });
    }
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
  const registrations = [
    registration,
    dynamicRegistration,
    nasaRegistration,
    archiveRegistration,
    framatubeRegistration,
    tilvidsRegistration,
  ];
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
  // Unlike the bounded legacy download API, range inspection only retains box
  // headers and a bounded moov payload, even for a 2 GiB representation.
  const inspectResource = async (source, kind, operation, signal, guard) => {
    if (!reader) return failure('UNSUPPORTED_SOURCE');
    const response = await reader.read(source, operation, signal, guard);
    if (!response.ok) {
      if (response.error.code === 'RESPONSE_LIMIT' && reader.readRange)
        return describeRangedMedia(
          source,
          kind,
          (range) => reader.readRange(source, operation, signal, range, guard),
          signal,
        );
      return response;
    }
    const { status, contentType, body } = response.value;
    if (status !== 200 || contentType?.split(';')[0]?.trim().toLowerCase() !== 'video/mp4')
      return failure('UNSUPPORTED_SOURCE');
    const format = describeMedia(source, kind, body);
    return format ? ok(format) : failure('UNSUPPORTED_SOURCE');
  };
  const manifestRead = async (source, type, operation, signal, guard) => {
    const response = await reader.read(source, operation, signal, guard);
    if (!response.ok) return response;
    const mime = response.value.contentType?.split(';')[0]?.trim().toLowerCase();
    return response.value.status === 200 &&
      (type === 'dash'
        ? mime === 'application/dash+xml'
        : ['application/vnd.apple.mpegurl', 'application/x-mpegurl'].includes(mime))
      ? ok(response.value.body)
      : failure('UNSUPPORTED_SOURCE');
  };
  const masterRead = async (source, operation, signal, guard) => {
    const policy = streamPolicies.get(source);
    if (!reader || policy?.type !== 'hls-master') return failure('POLICY_DENIED');
    const response = await manifestRead(source, 'hls', operation, signal, guard);
    if (!response.ok) return response;
    const variants = parseHlsMaster(response.value, source, policy.children);
    return variants ? ok(variants) : failure('UNSUPPORTED_SOURCE');
  };
  const streamRead = async (source, operation, signal, guard, verifiedParent) => {
    const policy = streamPolicies.get(source);
    if (!policy || policy.type === 'hls-master' || !reader || signal.aborted)
      return failure('POLICY_DENIED');
    const root = value(analyzeUrl(policy.parent ?? source));
    const live = () =>
      !signal.aborted &&
      Date.now() < Date.parse(operation.deadlineAt) &&
      (!guard || guard.allows(root));
    const childGuard = (part) =>
      guard && {
        purpose: 'direct-inspection',
        allows(candidate) {
          return live() && candidate.requestUrl === part;
        },
        onClose(revoke) {
          guard.onClose(revoke);
        },
      };
    if (!live()) return failure('CANCELLED');
    if (policy.parent && verifiedParent !== policy.parent) {
      const master = await masterRead(policy.parent, operation, signal, childGuard(policy.parent));
      if (!master.ok) return master;
      if (!master.value.includes(source)) return failure('POLICY_DENIED');
    }
    const response = await manifestRead(source, policy.type, operation, signal, childGuard(source));
    if (!response.ok) return response;
    const hls = policy.type === 'hls';
    const parts = (hls ? parseHlsVod : parseDashVod)(response.value, source, policy.parts);
    const split = !hls && !parts ? parseDashSplit(response.value, source, policy.parts) : null;
    if (!parts && !split) return failure('UNSUPPORTED_SOURCE');
    let size = 0;
    const readParts = async (list, track) => {
      const chunks = [];
      let count = 0;
      for (const part of list) {
        if (!live()) return failure('CANCELLED');
        const got = await reader.read(part, operation, signal, childGuard(part));
        if (!got.ok) return got;
        const { status, contentType, body } = got.value;
        const mime = contentType?.split(';')[0]?.trim().toLowerCase();
        if (
          status !== 200 ||
          !(body instanceof Uint8Array) ||
          !body.length ||
          !(hls
            ? ['video/mp2t', 'application/octet-stream'].includes(mime) && isMpegTs(body)
            : ['video/mp4', 'audio/mp4', 'application/mp4', 'application/octet-stream'].includes(
                mime,
              ) && isDashPart(body, chunks.length === 0)) ||
          (track && !chunks.length && !isClearDashTrack(body, track))
        )
          return failure('UNSUPPORTED_SOURCE');
        size += body.length;
        count += body.length;
        if (size > MAX_MEDIA_BYTES) return failure('RESPONSE_LIMIT');
        chunks.push(body);
      }
      return live() ? ok(Buffer.concat(chunks, count)) : failure('CANCELLED');
    };
    const video = await readParts(parts ?? split.video, split ? 'video' : null);
    if (!video.ok) return video;
    if (split) {
      const audio = await readParts(split.audio, 'audio');
      if (!audio.ok) return audio;
      return (adapters.merge ?? mergeDash)(video.value, audio.value, {
        executable: ffmpegExecutable,
        operation,
        signal,
      });
    }
    if (!hls) return probeMp4(video.value) ? video : failure('UNSUPPORTED_SOURCE');
    return (adapters.remux ?? remuxTs)(video.value, {
      executable: ffmpegExecutable,
      operation,
      signal,
    });
  };
  const demoBytes = (source) =>
    demo.has(source) ? ok(demo.get(source).buffer) : failure('UNSUPPORTED_SOURCE');

  const refreshSitePermission = async (source, operation, signal) => {
    const matching = [...policies.values()].filter((p) => p.peerSite && p.mediaUrls.has(source));
    if (!matching.length) return ok(undefined);
    if (matching.length !== 1 || !reader || signal.aborted) return failure('POLICY_DENIED');
    const policy = matching[0];
    const response = await reader.read(policy.metadataUrl, operation, signal);
    if (!response.ok) return response;
    if (
      response.value.status !== 200 ||
      response.value.contentType?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
    )
      return failure('POLICY_DENIED');
    const parse = policy.origin === 'https://tilvids.com' ? parseTilvidsVideo : parseFramatubeVideo;
    const media = parse(policy.id, response.value.body);
    return media?.formats.some((f) => f.source.type === 'direct' && f.source.url === source)
      ? ok(undefined)
      : failure('POLICY_DENIED');
  };
  const download = (selection, operation, signal) =>
    downloadVerified(selection, operation, signal, async (source, kind, context, cancellation) => {
      if (kind === 'demo') return demoBytes(source);
      if (
        !(kind === 'site' ? siteMedia : directUrls).has(source) &&
        !(kind === 'direct' && streamPolicies.get(source)?.parent)
      )
        return failure('POLICY_DENIED');
      if (kind === 'site') {
        const refreshed = await refreshSitePermission(source, context, cancellation);
        if (!refreshed.ok) return refreshed;
      }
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
            if (owned) {
              const bytes = demoBytes(source);
              const format = bytes.ok && describeMedia(source, 'demo', bytes.value);
              if (format) formats.push(format);
            } else {
              const inspected = await inspectResource(
                source,
                'site',
                operation,
                signal,
                resourceGuard(source),
              );
              if (inspected.ok) formats.push(inspected.value);
            }
          }
          if (!formats.length) return failure('UNSUPPORTED_SOURCE');
          return ok({
            title: media.value.title.slice(0, 128),
            route: owned ? 'demo' : 'site',
            formats: normalizeFormats(formats),
          });
        },
        async direct({ url, guard }) {
          const source = url.requestUrl;
          const policy = streamPolicies.get(source);
          if (policy?.type === 'hls-master') {
            const master = await masterRead(source, operation, signal, guard);
            if (!master.ok) return master;
            const formats = [];
            for (const variant of master.value) {
              const result = await streamRead(variant, operation, signal, guard, source);
              if (!result.ok) return result;
              const format = describeMedia(variant, 'direct', result.value);
              if (!format) return failure('UNSUPPORTED_SOURCE');
              formats.push(format);
            }
            return ok({ title: 'HLS VOD', route: 'direct', formats: normalizeFormats(formats) });
          }
          if (policy) {
            const result = await streamRead(source, operation, signal, guard);
            if (!result.ok) return result;
            const format = describeMedia(source, 'direct', result.value);
            return format
              ? ok({
                  title: `${policy.type.toUpperCase()} VOD`,
                  route: 'direct',
                  formats: [format],
                })
              : failure('UNSUPPORTED_SOURCE');
          }
          const format = await inspectResource(source, 'direct', operation, signal, guard);
          return format.ok
            ? ok({ title: 'Direct MP4', route: 'direct', formats: [format.value] })
            : format;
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
        if (selection.kind === 'site') {
          const refreshed = await refreshSitePermission(selection.source, operation, signal);
          if (!refreshed.ok) return refreshed;
        }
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
