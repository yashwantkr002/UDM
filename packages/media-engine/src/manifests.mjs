// Strict, small subsets of public unencrypted media manifests. Unknown tags
// fail closed; no credentials, encryption, live streams or generic page scraping.
const MAX_TEXT = 65536;
const MAX_PARTS = 16;
function text(bytes) {
  if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > MAX_TEXT)
    throw new Error('manifest bounds');
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}
function resource(value, base, allowed) {
  if (
    typeof value !== 'string' ||
    [...value].some((char) => char.charCodeAt(0) <= 32 || char === '\\')
  )
    throw new Error('uri');
  const target = new URL(value, base);
  if (
    target.protocol !== 'https:' ||
    target.username ||
    target.password ||
    target.hash ||
    !allowed.has(target.href)
  )
    throw new Error('resource policy');
  return target.href;
}

export function parseHlsVod(bytes, url, allowed) {
  try {
    const lines = text(bytes)
      .split(/\r?\n/)
      .filter((line) => line.length);
    if (lines.shift() !== '#EXTM3U' || lines.pop() !== '#EXT-X-ENDLIST') return null;
    let pending = false,
      duration = 0,
      target = false;
    const segments = [];
    for (const line of lines) {
      if (line.startsWith('#EXTINF:')) {
        const match = /^#EXTINF:([0-9]{1,3}(?:\.[0-9]{1,6})?),[^\r\n]*$/.exec(line);
        if (pending || !match || Number(match[1]) <= 0 || Number(match[1]) > 600) return null;
        duration += Number(match[1]);
        pending = true;
      } else if (line.startsWith('#')) {
        if (pending) return null;
        if (/^#EXT-X-TARGETDURATION:[1-9][0-9]{0,2}$/.test(line)) {
          if (target) return null;
          target = true;
        } else if (
          !/^(#EXT-X-VERSION:[1-9][0-9]?|#EXT-X-MEDIA-SEQUENCE:[0-9]{1,10}|#EXT-X-PLAYLIST-TYPE:VOD|#EXT-X-INDEPENDENT-SEGMENTS)$/.test(
            line,
          )
        )
          return null;
      } else {
        if (!pending || segments.length >= MAX_PARTS) return null;
        segments.push(resource(line, url, allowed));
        pending = false;
      }
    }
    return !pending && target && segments.length && duration <= 3600 ? segments : null;
  } catch {
    return null;
  }
}

export function isMpegTs(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 188 * 3 || bytes.length % 188 !== 0)
    return false;
  for (let pos = 0; pos < bytes.length; pos += 188)
    if (bytes[pos] !== 0x47 || bytes[pos + 1] & 0x80 || bytes[pos + 3] & 0xc0) return false;
  return true;
}

// Static DASH, one already-muxed MP4 representation with an explicit SegmentList.
// Reject XML entities, DTDs, external links, BaseURL, templates, audio-only split
// tracks and ContentProtection. This is not a general-purpose XML parser.
export function parseDashVod(bytes, url, allowed) {
  try {
    let xml = text(bytes)
      .trim()
      .replace(/^<\?xml version="1\.0"(?: encoding="UTF-8")?\?>\s*/, '');
    if (/[&!]/.test(xml) || xml.includes('<?')) return null;
    const stack = [];
    const sequence = ['MPD', 'Period', 'AdaptationSet', 'Representation', 'SegmentList'];
    const segments = [];
    let level = 0,
      initialized = false,
      closed = false;
    while (xml.length) {
      const token = /^\s*<(\/?)([A-Za-z][A-Za-z0-9]*)([^<>]*?)(\/?)>/.exec(xml);
      if (!token) return null;
      xml = xml.slice(token[0].length);
      const [, closing, name, attrs, self] = token;
      const values = {};
      let rest = attrs.trim();
      while (rest) {
        const attr = /^([A-Za-z][A-Za-z0-9]*)="([^"]*)"\s*/.exec(rest);
        if (!attr || Object.hasOwn(values, attr[1])) return null;
        values[attr[1]] = attr[2];
        rest = rest.slice(attr[0].length);
      }
      if (closing) {
        if (self || Object.keys(values).length || stack.pop() !== name) return null;
        if (name === 'MPD') closed = true;
      } else if (!self) {
        if (closed || sequence[level] !== name || stack.length !== level) return null;
        const permitted = {
          MPD: ['xmlns', 'type', 'mediaPresentationDuration', 'minBufferTime', 'profiles'],
          Period: ['id', 'duration', 'start'],
          AdaptationSet: ['id', 'mimeType', 'contentType', 'segmentAlignment'],
          Representation: ['id', 'bandwidth', 'mimeType', 'width', 'height', 'codecs'],
          SegmentList: ['timescale', 'duration', 'startNumber'],
        };
        if (Object.keys(values).some((key) => !permitted[name].includes(key))) return null;
        if (
          name === 'MPD' &&
          (values.type !== 'static' || values.xmlns !== 'urn:mpeg:dash:schema:mpd:2011')
        )
          return null;
        if (
          name === 'AdaptationSet' &&
          ((values.contentType && values.contentType !== 'video') ||
            (values.mimeType && values.mimeType !== 'video/mp4'))
        )
          return null;
        if (name === 'Representation' && values.mimeType && values.mimeType !== 'video/mp4')
          return null;
        stack.push(name);
        level++;
      } else {
        if (stack.at(-1) !== 'SegmentList' || segments.length >= MAX_PARTS + 1) return null;
        if (
          name === 'Initialization' &&
          !initialized &&
          Object.keys(values).join() === 'sourceURL'
        ) {
          segments.push(resource(values.sourceURL, url, allowed));
          initialized = true;
        } else if (name === 'SegmentURL' && initialized && Object.keys(values).join() === 'media')
          segments.push(resource(values.media, url, allowed));
        else return null;
      }
      xml = xml.trimStart();
    }
    return closed && !stack.length && initialized && segments.length >= 2 ? segments : null;
  } catch {
    return null;
  }
}
