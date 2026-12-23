import { err, ok } from '@udm/contracts';
import type { ExtractorMetadata, ExtractionStrategy, MediaFormat } from '@udm/extractor-sdk';

declare const TextDecoder: new (
  label: string,
  options: { fatal: boolean },
) => { decode(input: Uint8Array): string };
const deny = () =>
  err({
    code: 'UNSUPPORTED_SOURCE' as const,
    message: 'No eligible Archive video assets.',
    retryable: false,
  });

const metadata: ExtractorMetadata = {
  id: 'internet-archive',
  name: 'Internet Archive',
  version: '1.0.0',
  sdkVersion: { min: '1.0.0', maxExclusive: '2.0.0' },
  supportedDomains: ['archive.org'],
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
    requestUrl: `https://archive.org/metadata/${id}`,
  });
  if (!response.ok) return response;
  if (response.value.status !== 200 || response.value.body.length > 1048576) return deny();
  try {
    const data: {
      metadata?: {
        identifier?: unknown;
        mediatype?: unknown;
        access_restricted_item?: unknown;
        title?: unknown;
      };
      files?: { name?: unknown; private?: unknown; size?: unknown }[];
      d1?: unknown;
      dir?: unknown;
      is_dark?: unknown;
    } = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(response.value.body));
    if (
      !data?.metadata ||
      data.metadata.identifier !== id ||
      data.metadata.mediatype !== 'movies' ||
      data.metadata.access_restricted_item ||
      data.is_dark ||
      !Array.isArray(data.files) ||
      data.files.length > 256
    )
      return deny();
    const formats: MediaFormat[] = [];
    // Do not follow the archive.org download redirect; derive a server candidate
    // only from the matching metadata record and let exact operator policy decide.
    const host = data.d1,
      dir = data.dir;
    if (
      typeof host !== 'string' ||
      !/^ia[0-9]+\.us\.archive\.org$/.test(host) ||
      typeof dir !== 'string' ||
      !/^\/[0-9]+\/items\//.test(dir) ||
      dir.split('/').length !== 4 ||
      !dir.endsWith(`/items/${id}`)
    )
      return deny();
    for (const file of data.files) {
      const name = file?.name;
      if (
        typeof name !== 'string' ||
        !/^[A-Za-z0-9 _.-]+\.mp4$/i.test(name) ||
        file.private ||
        !Number.isSafeInteger(Number(file.size)) ||
        Number(file.size) > 2147483648 ||
        Number(file.size) <= 0
      )
        continue;
      const url = `https://${host}${dir}/${encodeURIComponent(name)}`;
      if (formats.some((f) => f.source.type === 'direct' && f.source.url === url)) continue;
      formats.push({
        id: `file-${formats.length + 1}`,
        source: { type: 'direct', url },
        role: 'muxed',
        container: 'mp4',
      });
    }
    const title =
      typeof data.metadata.title === 'string' && data.metadata.title.trim()
        ? data.metadata.title.slice(0, 128)
        : `Archive ${id}`.slice(0, 128);
    return formats.length ? ok({ id, title, formats }) : deny();
  } catch {
    return deny();
  }
};

export const archiveRegistration = { metadata, strategies: { static: inspect } };
