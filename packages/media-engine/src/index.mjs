// Buffered processing/preview and streamed direct transfer have distinct limits.
export const MAX_MEDIA_BYTES = 33_554_432;
export const MAX_TRANSFER_BYTES = 2_147_483_648;
const MAX_MOVIE_METADATA = 4_194_304;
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
    return probeMovie(buffer.subarray(movie.start, movie.end));
  } catch {
    return null;
  }
}

function probeMovie(buffer) {
  const tracks = boxes(buffer, 0, buffer.length).filter((box) => box.type === 'trak');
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
}

// Sequential ISO-BMFF top-level scanner. Only box headers and one bounded moov
// payload are retained. mdat and free payloads are counted without buffering.
export function createMp4StreamProbe(total) {
  if (!Number.isSafeInteger(total) || total < 16 || total > MAX_TRANSFER_BYTES) return null;
  const header = Buffer.alloc(8);
  let headerSize = 0,
    received = 0,
    remaining = 0,
    count = 0,
    type = '',
    movie,
    movieOffset = 0,
    hasMedia = false,
    failed = false;
  return Object.freeze({
    push(input) {
      if (failed || !(input instanceof Uint8Array) || received + input.length > total) {
        failed = true;
        return false;
      }
      const bytes = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
      let pos = 0;
      try {
        while (pos < bytes.length) {
          if (remaining === 0) {
            const take = Math.min(8 - headerSize, bytes.length - pos);
            bytes.copy(header, headerSize, pos, pos + take);
            pos += take;
            received += take;
            headerSize += take;
            if (headerSize !== 8) continue;
            const size = header.readUInt32BE(0);
            type = header.toString('ascii', 4, 8);
            if (
              ++count > 2048 ||
              size < 8 ||
              size - 8 > total - received ||
              (count === 1 && (type !== 'ftyp' || size < 16))
            )
              throw new Error('box');
            remaining = size - 8;
            headerSize = 0;
            if (type === 'moov') {
              if (movie || remaining < 8 || remaining > MAX_MOVIE_METADATA)
                throw new Error('movie');
              movie = Buffer.alloc(remaining);
              movieOffset = 0;
            }
            if (type === 'mdat' && remaining > 0) hasMedia = true;
            continue;
          }
          const take = Math.min(remaining, bytes.length - pos);
          if (type === 'moov') {
            bytes.copy(movie, movieOffset, pos, pos + take);
            movieOffset += take;
          }
          received += take;
          pos += take;
          remaining -= take;
        }
        return true;
      } catch {
        failed = true;
        return false;
      }
    },
    finish() {
      try {
        return !failed && received === total && !remaining && !headerSize && movie && hasMedia
          ? probeMovie(movie)
          : null;
      } catch {
        return null;
      }
    },
  });
}

// Narrow unencrypted split-track initialization validation. One actual track
// with matching handler and an explicitly supported clear sample entry.
export function isClearDashTrack(bytes, kind) {
  try {
    if (!['video', 'audio'].includes(kind) || !isDashPart(bytes, true)) return false;
    const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const moov = boxes(b, 0, b.length).find((x) => x.type === 'moov');
    const movie = boxes(b, moov.start, moov.end);
    const tracks = movie.filter((x) => x.type === 'trak');
    if (tracks.length !== 1 || movie.some((x) => x.type === 'pssh')) return false;
    const find = (parent, type) => boxes(b, parent.start, parent.end).find((x) => x.type === type);
    const mdia = find(tracks[0], 'mdia');
    const hdlr = find(mdia, 'hdlr');
    if (
      hdlr.end - hdlr.start < 12 ||
      b.toString('ascii', hdlr.start + 8, hdlr.start + 12) !== (kind === 'video' ? 'vide' : 'soun')
    )
      return false;
    const table = find(find(find(mdia, 'minf'), 'stbl'), 'stsd');
    if (table.end - table.start < 16 || b.readUInt32BE(table.start + 4) !== 1) return false;
    const entries = boxes(b, table.start + 8, table.end);
    if (entries.length !== 1 || entries[0].type !== (kind === 'video' ? 'avc1' : 'mp4a'))
      return false;
    const entry = entries[0];
    const childStart = entry.start + (kind === 'video' ? 78 : 28);
    if (childStart >= entry.end) return false;
    const fields = boxes(b, childStart, entry.end);
    return (
      fields.some((x) => x.type === (kind === 'video' ? 'avcC' : 'esds')) &&
      !fields.some((x) => ['sinf', 'pssh', 'schi'].includes(x.type))
    );
  } catch {
    return false;
  }
}

export function hasMp4Audio(bytes) {
  try {
    if (!probeMp4(bytes)) return false;
    const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const movie = boxes(b, 0, b.length).find((x) => x.type === 'moov');
    const tracks = boxes(b, movie.start, movie.end).filter((x) => x.type === 'trak');
    const handlers = tracks.map((track) => {
      const media = boxes(b, track.start, track.end).find((x) => x.type === 'mdia');
      const h = boxes(b, media.start, media.end).find((x) => x.type === 'hdlr');
      return h.end - h.start >= 12 ? b.toString('ascii', h.start + 8, h.start + 12) : '';
    });
    return handlers.length === 2 && handlers.includes('vide') && handlers.includes('soun');
  } catch {
    return false;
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

export {
  parseHlsVod,
  parseHlsMaster,
  parseDashVod,
  parseDashSplit,
  isMpegTs,
} from './manifests.mjs';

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
