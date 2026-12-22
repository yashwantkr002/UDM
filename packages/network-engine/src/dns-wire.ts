// Strict DNS-over-TCP subset. Each reply must stand on its own, without
// referral chasing, unrelated records or an implicit OS resolver fallback.
export type RecordType = 1 | 28;

function requireValid(condition: boolean): asserts condition {
  if (!condition) throw new Error('Invalid DNS exchange.');
}

const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

export function query(host: string, type: RecordType): Buffer {
  requireValid(host.endsWith('.') && host.length <= 254);
  const labels = host.slice(0, -1).split('.');
  requireValid(labels.length >= 2 && labels.every((part) => label.test(part)));
  const frame = Buffer.alloc(2 + 12 + host.length + 1 + 4);
  frame.writeUInt16BE(frame.length - 2);
  crypto.getRandomValues(frame.subarray(2, 4));
  frame.writeUInt16BE(0x0100, 4);
  frame.writeUInt16BE(1, 6);
  let offset = 14;
  for (const part of labels) {
    frame[offset++] = part.length;
    offset += frame.write(part, offset, 'ascii');
  }
  frame.writeUInt16BE(type, offset + 1);
  frame.writeUInt16BE(1, offset + 3);
  return frame;
}

export function readReply(packet: Buffer, sent: Buffer, type: RecordType) {
  let cursor = 0;
  const word = () => {
    const value = packet.readUInt16BE(cursor);
    cursor += 2;
    return value;
  };

  // Only permit references to completed earlier label boundaries. No forward
  // pointers, cycles or recursion. Limit the expanded DNS name to 255 octets.
  const suffixes = new Map<number, string>();
  function name(): string {
    const parts: [number, string][] = [];
    let suffix = '';
    const start = cursor;
    for (;;) {
      const at = cursor;
      const length = packet.readUInt8(cursor++);
      if (length === 0) break;
      if (length >= 192) {
        const target = ((length & 63) << 8) | packet.readUInt8(cursor++);
        const existing = suffixes.get(target);
        requireValid(existing !== undefined);
        suffix = existing;
        break;
      }
      requireValid(length <= 63 && cursor - start + length <= 254);
      const part = packet.toString('latin1', cursor, cursor + length);
      requireValid(part.length === length && label.test(part));
      cursor += length;
      parts.push([at, part.toLowerCase()]);
    }
    for (const [at, part] of parts.reverse()) {
      suffix = `${part}.${suffix}`;
      requireValid(suffix.length <= 254);
      suffixes.set(at, suffix);
    }
    return suffix;
  }

  requireValid(word() === sent.readUInt16BE(2));
  const flags = word();
  // QR set, standard successful complete reply. Only AA, RD, RA and AD may vary.
  requireValid((flags & 0xfa5f) === 0x8000);
  requireValid(word() === 1);
  const answers = word();
  const authority = word();
  requireValid(answers <= 264 && authority <= 1 && word() === 0);
  let owner = name();
  requireValid(word() === type && word() === 1);
  requireValid(packet.subarray(12, cursor).equals(sent.subarray(14)));
  const chain = [owner];
  const addresses: string[] = [];
  for (let i = 0; i < answers; i++) {
    requireValid(name() === owner);
    const kind = word();
    requireValid(word() === 1);
    cursor += 4;
    const length = word();
    const end = cursor + length;
    requireValid(end <= packet.length);
    if (kind === 5) {
      const target = name();
      requireValid(addresses.length === 0 && chain.length <= 8 && target.includes('.'));
      requireValid(!chain.includes(target));
      chain.push(target);
      owner = target;
    } else {
      requireValid(kind === type && length === (type === 1 ? 4 : 16));
      const data = packet.subarray(cursor, end);
      if (type === 1) addresses.push([...data].join('.'));
      else {
        const words = Array.from({ length: 8 }, (_, i) => data.readUInt16BE(i * 2).toString(16));
        addresses.push(words.join(':'));
      }
      cursor = end;
    }
    requireValid(cursor === end);
  }

  if (addresses.length === 0) {
    // An authoritative negative requires a matching enclosing SOA. An empty
    // recursive response, referral or alias-only negative is insufficient.
    requireValid(authority === 1 && (flags & 0x0400) !== 0 && chain.length === 1);
    const zone = name();
    requireValid(zone !== '' && (zone === owner || owner.endsWith(`.${zone}`)));
    requireValid(word() === 6 && word() === 1);
    cursor += 4;
    const length = word();
    const end = cursor + length;
    requireValid(name() !== '' && name() !== '');
    cursor += 20;
    requireValid(cursor === end);
  } else {
    requireValid(authority === 0);
  }
  requireValid(cursor === packet.length);
  return {
    canonical: chain.join('|'),
    data: addresses.length ? { status: 'answers', addresses } : { status: 'nodata' },
  };
}
