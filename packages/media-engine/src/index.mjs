export const MAX_MEDIA_BYTES = 33_554_432;
const LIMIT = MAX_MEDIA_BYTES;
function boxes(buffer, start, end) {
  const result = [];
  for (let pos = start; pos < end; ) {
    if (end - pos < 8 || result.length >= 2048) throw new Error('Invalid box layout');
    const size = buffer.readUInt32BE(pos);
    const type = buffer.toString('ascii', pos + 4, pos + 8);
    if (size < 8 || size > end - pos) throw new Error('Invalid box size');
    result.push({ type, start: pos + 8, end: pos + size });
    pos += size;
  }
  return result;
}

// Bounded ISO-BMFF inspection: deliberately rejects extended/zero-size boxes
// and ambiguous tracks. No codec decoding, transcoding or inferred qualities.
export function probeMp4(bytes) {
  try {
    if (!(bytes instanceof Uint8Array) || bytes.length < 16 || bytes.length > LIMIT) return null;
    const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const top = boxes(buffer, 0, buffer.length);
    if (top[0]?.type !== 'ftyp' || top[0].end - top[0].start < 8) return null;
    const movies = top.filter((box) => box.type === 'moov');
    if (movies.length !== 1 || !top.some((box) => box.type === 'mdat' && box.end > box.start))
      return null;
    const movie = movies[0];
    const tracks = boxes(buffer, movie.start, movie.end).filter((box) => box.type === 'trak');
    let dimensions = null;
    let videos = 0;
    for (const track of tracks) {
      const fields = boxes(buffer, track.start, track.end);
      const media = fields.find((box) => box.type === 'mdia');
      if (!media) continue;
      const handler = boxes(buffer, media.start, media.end).find((box) => box.type === 'hdlr');
      if (
        !handler ||
        handler.end - handler.start < 12 ||
        buffer.toString('ascii', handler.start + 8, handler.start + 12) !== 'vide'
      )
        continue;
      videos++;
      const header = fields.find((box) => box.type === 'tkhd');
      if (!header) continue;
      const version = buffer[header.start];
      const length = version === 0 ? 84 : version === 1 ? 96 : 0;
      if (!length || header.end - header.start !== length) continue;
      const width = buffer.readUInt32BE(header.end - 8) / 65536;
      const height = buffer.readUInt32BE(header.end - 4) / 65536;
      if (
        Number.isInteger(width) &&
        Number.isInteger(height) &&
        width > 0 &&
        height >= 10 &&
        width <= 16384 &&
        height <= 9999
      )
        dimensions = { width, height };
    }
    // Require a video track, even if its exact display size is unknown.
    if (!videos) return null;
    return Object.freeze(videos === 1 && dimensions ? dimensions : { width: null, height: null });
  } catch {
    return null;
  }
}

export const formatLabel = (probe) => (probe.height === null ? 'Original' : `${probe.height}p`);

// Exact byte identity deduplicates observations without conflating equal-height
// alternatives. Sort verified dimensions, then stable original observation order.
export function normalizeFormats(entries) {
  const seen = new Set();
  return entries
    .filter((entry) => {
      const key = `${entry.digest}:${entry.bytes}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((left, right) => (left.height ?? 0) - (right.height ?? 0));
}

export { parseHlsVod, parseDashVod, isMpegTs } from './manifests.mjs';

export function isDashPart(bytes, initialization) {
  try {
    if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > LIMIT) return false;
    const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const top = boxes(buffer, 0, buffer.length);
    if (initialization)
      return (
        top[0]?.type === 'ftyp' &&
        top.filter((b) => b.type === 'moov').length === 1 &&
        top.every((b) => ['ftyp', 'moov', 'free', 'sidx'].includes(b.type))
      );
    let pending = false,
      pairs = 0;
    for (const box of top) {
      if (box.type === 'moof' && !pending) pending = true;
      else if (box.type === 'mdat' && pending && box.end > box.start) {
        pending = false;
        pairs++;
      } else if (!['styp', 'sidx', 'free', 'emsg', 'mfra'].includes(box.type) || pending)
        return false;
    }
    return pairs > 0 && !pending;
  } catch {
    return false;
  }
}
