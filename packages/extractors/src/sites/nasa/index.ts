import { err, ok } from '@udm/contracts';
import type { ExtractorMetadata, ExtractionStrategy, MediaFormat } from '@udm/extractor-sdk';

declare const TextDecoder: new (
  label: string,
  options: { fatal: boolean },
) => { decode(input: Uint8Array): string };
const deny = () =>
  err({
    code: 'UNSUPPORTED_SOURCE' as const,
    message: 'No eligible NASA video assets.',
    retryable: false,
  });

const metadata: ExtractorMetadata = {
  id: 'nasa-media',
  name: 'NASA Image and Video Library',
  version: '1.0.0',
  sdkVersion: { min: '1.0.0', maxExclusive: '2.0.0' },
  supportedDomains: ['images.nasa.gov'],
  capabilities: {
    static: true,
    dynamic: false,
    hls: false,
    dash: false,
    audio: false,
    playlist: false,
  },
  resourcePath: '/details/',
  resourceType: 'video',
};

const inspect: ExtractionStrategy = async ({ match }, context) => {
  const id = match.resourceId;
  const response = await context.network.request({
    method: 'GET',
    requestUrl: `https://images-api.nasa.gov/asset/${id}`,
  });
  if (!response.ok) return response;
  if (response.value.status !== 200 || response.value.body.length > 1048576) return deny();
  try {
    const parsed: { collection?: { items?: { href?: unknown }[] } } = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(response.value.body),
    );
    const items = parsed?.collection?.items;
    if (!Array.isArray(items) || items.length > 256) return deny();
    const prefix = `https://images-assets.nasa.gov/video/${id}/`;
    const formats: MediaFormat[] = [];
    for (const item of items) {
      const href = item?.href;
      if (
        typeof href !== 'string' ||
        !href.startsWith(prefix) ||
        !/^[A-Za-z0-9_%~.-]+\.mp4$/i.test(href.slice(prefix.length)) ||
        formats.some((f) => f.source.type === 'direct' && f.source.url === href)
      )
        continue;
      formats.push({
        id: `asset-${formats.length + 1}`,
        source: { type: 'direct', url: href },
        role: 'muxed',
        container: 'mp4',
      });
    }
    return formats.length ? ok({ id, title: `NASA ${id}`.slice(0, 128), formats }) : deny();
  } catch {
    return deny();
  }
};

export const nasaRegistration = { metadata, strategies: { static: inspect } };
