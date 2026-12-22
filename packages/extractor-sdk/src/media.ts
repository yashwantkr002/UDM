import { candidate, identifier, list, record, requireValue, text } from './validation.js';

export type MediaSource =
  | { readonly type: 'direct'; readonly url: string }
  | { readonly type: 'hls' | 'dash'; readonly manifest: string };

export interface MediaFormat {
  readonly id: string;
  readonly source: MediaSource;
  readonly role: 'video' | 'audio' | 'muxed';
  readonly width?: number;
  readonly height?: number;
  readonly fps?: number;
  readonly bitrate?: number;
  readonly codecs?: string;
  readonly container?: string;
  readonly expiresAt?: string;
}

/** Backend-only observations. Source URLs are untrusted candidates, never download authority. */
export interface ExtractedMedia {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly thumbnail?: string;
  readonly durationMs?: number;
  readonly formats: readonly MediaFormat[];
}

export interface Capabilities {
  readonly static: boolean;
  readonly dynamic: boolean;
  readonly hls: boolean;
  readonly dash: boolean;
  readonly audio: boolean;
  readonly playlist: boolean;
}

function source(input: unknown, capabilities: Capabilities): MediaSource {
  const { type, url, manifest } = record(input, 'type url manifest');
  if (type === 'direct') {
    requireValue(manifest === undefined);
    return Object.freeze({ type, url: candidate(url) });
  }
  requireValue((type === 'hls' || type === 'dash') && capabilities[type] && url === undefined);
  return Object.freeze({ type, manifest: candidate(manifest) });
}

function positive(input: unknown): number {
  requireValue(typeof input === 'number' && Number.isSafeInteger(input) && input > 0);
  return input;
}

function format(input: unknown, flags: Capabilities): MediaFormat {
  const data = record(input, 'id source role width height fps bitrate codecs container expiresAt');
  const { role, width, height, fps, bitrate, codecs, container, expiresAt } = data;
  requireValue(role === 'video' || role === 'muxed' || (role === 'audio' && flags.audio));
  if (role === 'audio') {
    requireValue(width === undefined && height === undefined && fps === undefined);
  }
  if (fps !== undefined) requireValue(typeof fps === 'number' && Number.isFinite(fps) && fps > 0);
  if (expiresAt !== undefined) {
    requireValue(typeof expiresAt === 'string' && new Date(expiresAt).toISOString() === expiresAt);
  }
  return Object.freeze({
    id: identifier(data.id),
    source: source(data.source, flags),
    role,
    ...(width !== undefined && { width: positive(width) }),
    ...(height !== undefined && { height: positive(height) }),
    ...(fps !== undefined && { fps }),
    ...(bitrate !== undefined && { bitrate: positive(bitrate) }),
    ...(codecs !== undefined && { codecs: text(codecs, 128) }),
    ...(container !== undefined && { container: text(container, 32) }),
    ...(expiresAt !== undefined && { expiresAt }),
  });
}

export function parseMedia(input: unknown, flags: Capabilities): ExtractedMedia {
  const data = record(input, 'id title description thumbnail durationMs formats');
  const { description, thumbnail, durationMs } = data;
  const formats = list(data.formats, 256, (item) => format(item, flags));
  requireValue(new Set(formats.map((item) => item.id)).size === formats.length);
  return Object.freeze({
    id: identifier(data.id),
    title: text(data.title, 1024),
    ...(description !== undefined && { description: text(description, 8192) }),
    ...(thumbnail !== undefined && { thumbnail: candidate(thumbnail) }),
    ...(durationMs !== undefined && { durationMs: positive(durationMs) }),
    formats,
  });
}
