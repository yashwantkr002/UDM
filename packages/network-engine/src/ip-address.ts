import { isIP } from 'node:net';

/** Classification only; no permission to connect. */
export interface AddressCandidate {
  readonly family: 4 | 6;
  readonly address: string;
}

export interface NumericAddress extends AddressCandidate {
  readonly value: bigint;
}

export interface Cidr {
  readonly family: 4 | 6;
  readonly network: bigint;
  readonly shift: bigint;
}

function ipv4Value(address: string): bigint {
  return address.split('.').reduce((value, part) => (value << 8n) + BigInt(part), 0n);
}

/** Use the pinned Node syntax validator, then normalize to numeric identity; no I/O. */
export function parseIp(input: unknown): NumericAddress | undefined {
  if (typeof input !== 'string' || input.length > 45 || input.includes('%')) return undefined;
  const family = isIP(input);
  if (family === 4) return { family, address: input, value: ipv4Value(input) };
  if (family !== 6) return undefined;

  // Convert the valid dotted IPv4 tail (if present) into two hextets.
  let hex = input.toLowerCase();
  if (hex.includes('.')) {
    const index = hex.lastIndexOf(':') + 1;
    const tail = ipv4Value(hex.slice(index));
    hex = `${hex.slice(0, index)}${(tail >> 16n).toString(16)}:${(tail & 65535n).toString(16)}`;
  }

  const compression = hex.indexOf('::');
  const parts = (value: string) => (value === '' ? [] : value.split(':'));
  const left = parts(compression === -1 ? hex : hex.slice(0, compression));
  const right = parts(compression === -1 ? '' : hex.slice(compression + 2));
  const words = [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right];
  const normalized = words.map((word) => word.padStart(4, '0')).join(':');
  return { family, address: normalized, value: BigInt(`0x${normalized.replaceAll(':', '')}`) };
}

/** Strict CIDR; reject noncanonical network bits instead of silently masking them. */
export function parseCidr(input: unknown): Cidr | undefined {
  if (typeof input !== 'string' || input.length > 49) return undefined;
  const [address, length, extra] = input.split('/');
  if (length === undefined || extra !== undefined || !/^(0|[1-9][0-9]{0,2})$/.test(length)) {
    return undefined;
  }
  const parsed = parseIp(address);
  if (!parsed) return undefined;
  const bits = parsed.family === 4 ? 32 : 128;
  const prefix = Number(length);
  if (prefix > bits) return undefined;
  const shift = BigInt(bits - prefix);
  const network = parsed.value >> shift;
  if (network << shift !== parsed.value) return undefined;
  return { family: parsed.family, network, shift };
}

export function contains(range: Cidr, address: NumericAddress): boolean {
  return range.family === address.family && address.value >> range.shift === range.network;
}
