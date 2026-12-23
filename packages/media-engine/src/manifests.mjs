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

// Static DASH with explicit SegmentList, one Period and at most one video
// and one audio Representation. No DTD/entity, templates, BaseURL or DRM.
function parseDashManifest(bytes, url, allowed) {
  try {
    let xml = text(bytes)
      .trim()
      .replace(/^<\?xml version="1\.0"(?: encoding="UTF-8")?\?>\s*/, '');
    if (/[&!]/.test(xml) || xml.includes('<?')) return null;
    const parents = {
      MPD: ['Period'],
      Period: ['AdaptationSet'],
      AdaptationSet: ['Representation'],
      Representation: ['SegmentList'],
      SegmentList: ['Initialization', 'SegmentURL'],
    };
    const permitted = {
      MPD: ['xmlns', 'type', 'mediaPresentationDuration', 'minBufferTime', 'profiles'],
      Period: ['id', 'duration', 'start'],
      AdaptationSet: ['id', 'mimeType', 'contentType', 'segmentAlignment'],
      Representation: [
        'id',
        'bandwidth',
        'mimeType',
        'width',
        'height',
        'codecs',
        'audioSamplingRate',
      ],
      SegmentList: ['timescale', 'duration', 'startNumber'],
      Initialization: ['sourceURL'],
      SegmentURL: ['media'],
    };
    const stack = [];
    let root,
      count = 0;
    while (xml.length) {
      const token = /^\s*<(\/?)([A-Za-z][A-Za-z0-9]*)([^<>]*?)(\/?)>/.exec(xml);
      if (!token || ++count > 160) return null;
      xml = xml.slice(token[0].length).trimStart();
      const [, closing, name, attrs, self] = token;
      if (!Object.hasOwn(permitted, name)) return null;
      const values = Object.create(null);
      let rest = attrs.trim();
      while (rest) {
        const attr = /^([A-Za-z][A-Za-z0-9]*)="([^"]*)"\s*/.exec(rest);
        if (!attr || Object.hasOwn(values, attr[1]) || !permitted[name].includes(attr[1]))
          return null;
        values[attr[1]] = attr[2];
        rest = rest.slice(attr[0].length);
      }
      if (closing) {
        if (self || Object.keys(values).length || stack.pop()?.name !== name) return null;
        continue;
      }
      const node = { name, values, children: [] };
      if (!stack.length) {
        if (root || name !== 'MPD') return null;
        root = node;
      } else {
        const parent = stack.at(-1);
        if (!parents[parent.name]?.includes(name)) return null;
        parent.children.push(node);
      }
      if (self !== (name === 'Initialization' || name === 'SegmentURL' ? '/' : '')) return null;
      if (!self) stack.push(node);
    }
    if (
      !root ||
      stack.length ||
      root.values.type !== 'static' ||
      root.values.xmlns !== 'urn:mpeg:dash:schema:mpd:2011' ||
      root.children.length !== 1
    )
      return null;
    const sets = root.children[0].children;
    if (sets.length < 1 || sets.length > 2) return null;
    const result = {};
    for (const set of sets) {
      if (set.children.length !== 1 || set.children[0].children.length !== 1) return null;
      const rep = set.children[0];
      const types = [set.values.contentType, set.values.mimeType, rep.values.mimeType]
        .filter((x) => x !== undefined)
        .map((x) => x.replace(/\/mp4$/, ''));
      const kind = types[0] ?? 'video';
      if (
        !['video', 'audio'].includes(kind) ||
        types.some((v) => v !== kind) ||
        (set.values.contentType && set.values.contentType !== kind) ||
        (set.values.mimeType && set.values.mimeType !== `${kind}/mp4`) ||
        (rep.values.mimeType && rep.values.mimeType !== `${kind}/mp4`) ||
        result[kind]
      )
        return null;
      const items = rep.children[0].children;
      if (
        items.length < 2 ||
        items.length > MAX_PARTS + 1 ||
        items[0].name !== 'Initialization' ||
        items.slice(1).some((x) => x.name !== 'SegmentURL')
      )
        return null;
      const parts = items.map((x, i) =>
        resource(i ? x.values.media : x.values.sourceURL, url, allowed),
      );
      if (new Set(parts).size !== parts.length || parts.includes(url)) return null;
      result[kind] = parts;
    }
    if (!result.video || (result.audio && result.video.some((x) => result.audio.includes(x))))
      return null;
    return result;
  } catch {
    return null;
  }
}
export function parseDashVod(bytes, url, allowed) {
  const result = parseDashManifest(bytes, url, allowed);
  return result && !result.audio ? result.video : null;
}
export function parseDashSplit(bytes, url, allowed) {
  const result = parseDashManifest(bytes, url, allowed);
  return result?.audio ? result : null;
}

// A master is only a list of exact authorized, muxed media-playlist children.
// External audio groups, subtitles, I-frame lists, encryption and unknown tags
// are rejected instead of silently losing tracks or bypassing access policy.
export function parseHlsMaster(bytes, url, allowed) {
  try {
    const lines = text(bytes)
      .split(/\r?\n/)
      .filter((line) => line.length);
    if (lines.shift() !== '#EXTM3U') return null;
    const variants = [];
    let pending = false;
    for (const line of lines) {
      if (pending) {
        if (line.startsWith('#') || variants.length >= 4) return null;
        const uri = resource(line, url, allowed);
        if (variants.includes(uri) || uri === url) return null;
        variants.push(uri);
        pending = false;
      } else if (line.startsWith('#EXT-X-STREAM-INF:')) {
        let rest = line.slice('#EXT-X-STREAM-INF:'.length);
        const attrs = new Map();
        while (rest) {
          const match = /^([A-Z][A-Z0-9-]*)=("[^"\r\n]+"|[^,\s"]+)(,|$)/.exec(rest);
          if (!match || attrs.has(match[1])) return null;
          attrs.set(match[1], match[2]);
          rest = rest.slice(match[0].length);
          if (match[3] && !rest) return null;
        }
        if (
          [...attrs.keys()].some(
            (k) =>
              !['BANDWIDTH', 'AVERAGE-BANDWIDTH', 'RESOLUTION', 'CODECS', 'FRAME-RATE'].includes(k),
          ) ||
          !/^[1-9][0-9]{0,9}$/.test(attrs.get('BANDWIDTH') ?? '') ||
          (attrs.has('AVERAGE-BANDWIDTH') &&
            !/^[1-9][0-9]{0,9}$/.test(attrs.get('AVERAGE-BANDWIDTH'))) ||
          (attrs.has('RESOLUTION') &&
            !/^[1-9][0-9]{0,4}x[1-9][0-9]{0,4}$/.test(attrs.get('RESOLUTION'))) ||
          (attrs.has('FRAME-RATE') &&
            !/^[0-9]{1,3}(?:\.[0-9]{1,3})?$/.test(attrs.get('FRAME-RATE'))) ||
          (attrs.has('CODECS') && !/^"[A-Za-z0-9.,-]+"$/.test(attrs.get('CODECS')))
        )
          return null;
        pending = true;
      } else if (!/^#EXT-X-(?:VERSION:[1-9][0-9]?|INDEPENDENT-SEGMENTS)$/.test(line)) return null;
    }
    return !pending && variants.length ? variants : null;
  } catch {
    return null;
  }
}
