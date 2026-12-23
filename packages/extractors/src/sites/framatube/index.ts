import { err, ok } from '@udm/contracts';
import type {
  ExtractedMedia,
  ExtractorMetadata,
  ExtractionStrategy,
  MediaFormat,
} from '@udm/extractor-sdk';

declare const TextDecoder: new (
  label: string,
  options: { fatal: boolean },
) => { decode(input: Uint8Array): string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const filePattern =
  /^https:\/\/framatube\.org\/static\/(?:webseed|web-videos)\/[A-Za-z0-9_-]+\.mp4$/;
const deny = () =>
  err({
    code: 'UNSUPPORTED_SOURCE' as const,
    message: 'No authorized progressive Framatube video.',
    retryable: false,
  });
const metadata: ExtractorMetadata = {
  id: 'framatube',
  name: 'Framatube',
  version: '1.0.0',
  sdkVersion: { min: '1.0.0', maxExclusive: '2.0.0' },
  supportedDomains: ['framatube.org'],
  capabilities: {
    static: true,
    dynamic: false,
    hls: false,
    dash: false,
    audio: false,
    playlist: false,
  },
  resourcePath: '/videos/watch/',
  resourceType: 'video',
};

// Pure parser shared with the composition root for a fresh permission check.
// API fields are observations, never destination authority. Only local, public,
// published, non-live videos with downloads explicitly enabled are eligible.
export function parseFramatubeVideo(id: string, body: Uint8Array): ExtractedMedia | null {
  if (!uuid.test(id) || body.length > 1048576) return null;
  try {
    const data: {
      uuid?: unknown;
      name?: unknown;
      privacy?: { id?: unknown };
      state?: { id?: unknown };
      isLocal?: unknown;
      isLive?: unknown;
      downloadEnabled?: unknown;
      files?: { fileUrl?: unknown; size?: unknown; hasVideo?: unknown }[];
    } = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body));
    if (
      !data ||
      data.uuid !== id ||
      data.privacy?.id !== 1 ||
      data.state?.id !== 1 ||
      data.isLocal !== true ||
      data.isLive !== false ||
      data.downloadEnabled !== true ||
      !Array.isArray(data.files) ||
      data.files.length > 32
    )
      return null;
    const formats: MediaFormat[] = [];
    for (const file of data.files) {
      const url = file?.fileUrl;
      if (
        typeof url !== 'string' ||
        !filePattern.test(url) ||
        typeof file.size !== 'number' ||
        !Number.isSafeInteger(file.size) ||
        file.size < 1 ||
        file.size > 2147483648 ||
        file.hasVideo === false ||
        formats.some((f) => f.source.type === 'direct' && f.source.url === url)
      )
        continue;
      formats.push({
        id: `file-${formats.length + 1}`,
        source: { type: 'direct', url },
        role: 'muxed',
        container: 'mp4',
      });
    }
    return formats.length
      ? {
          id,
          title:
            typeof data.name === 'string' && data.name.trim()
              ? data.name.trim().slice(0, 128)
              : 'Framatube video',
          formats,
        }
      : null;
  } catch {
    return null;
  }
}
const inspect: ExtractionStrategy = async ({ match }, context) => {
  const id = match.resourceId;
  if (!uuid.test(id)) return deny();
  const response = await context.network.request({
    method: 'GET',
    requestUrl: `https://framatube.org/api/v1/videos/${id}`,
  });
  if (!response.ok) return response;
  if (response.value.status !== 200) return deny();
  const media = parseFramatubeVideo(id, response.value.body);
  return media ? ok(media) : deny();
};
export const framatubeRegistration = { metadata, strategies: { static: inspect } };
