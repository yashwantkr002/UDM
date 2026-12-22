import { ok, type Result } from '@udm/contracts';
import type { AddressCandidate } from './ip-address.js';
import { deny, type NetworkPolicyFailure } from './network-failure.js';
import { denseArray, exactRecord } from './records.js';

const MAX_RAW_RECORDS = 256;
const MAX_DISTINCT_ADDRESSES = 64;

type Classify = (input: unknown) => Result<AddressCandidate, NetworkPolicyFailure>;

function familyAnswers(input: unknown): Result<readonly unknown[], NetworkPolicyFailure> {
  const singleton = exactRecord(input, ['status']);
  if (singleton) {
    if (singleton.status === 'nodata') return ok([]);
    if (
      typeof singleton.status === 'string' &&
      ['nxdomain', 'timeout', 'servfail', 'error'].includes(singleton.status)
    ) {
      return deny('DNS_FAILED');
    }
    return deny('INVALID_DNS_ANSWER');
  }
  const record = exactRecord(input, ['status', 'addresses']);
  if (!record || record.status !== 'answers') return deny('INVALID_DNS_ANSWER');
  const length: unknown = Array.isArray(record.addresses)
    ? Object.getOwnPropertyDescriptor(record.addresses, 'length')?.value
    : undefined;
  if (typeof length === 'number' && length > MAX_RAW_RECORDS) {
    return deny('DNS_ANSWER_LIMIT');
  }
  const addresses = denseArray(record.addresses, MAX_RAW_RECORDS);
  if (!addresses || addresses.length === 0) return deny('INVALID_DNS_ANSWER');
  return ok(addresses);
}

/**
 * Validate complete, freshly resolved A/AAAA data supplied by a future trusted resolver.
 * Explicit NODATA is an adapter assertion, not proof of authoritative DNS in this module.
 * No IPv6 transport capability, DNS request, connection grant or partial result is issued.
 */
export function validateDnsAnswers(
  input: unknown,
  classify: Classify,
): Result<readonly string[], NetworkPolicyFailure> {
  try {
    const answer = exactRecord(input, ['a', 'aaaa']);
    if (!answer) return deny('INVALID_DNS_ANSWER');
    const a = familyAnswers(answer.a);
    if (!a.ok) return a;
    const aaaa = familyAnswers(answer.aaaa);
    if (!aaaa.ok) return aaaa;
    const count = a.value.length + aaaa.value.length;
    if (count === 0) return deny('DNS_FAILED');
    if (count > MAX_RAW_RECORDS) return deny('DNS_ANSWER_LIMIT');

    const v4 = new Set<string>();
    const v6 = new Set<string>();
    for (const [family, values, unique] of [
      [4, a.value, v4],
      [6, aaaa.value, v6],
    ] as const) {
      for (const input of values) {
        const classified = classify(input);
        if (!classified.ok) return classified;
        if (classified.value.family !== family) return deny('INVALID_DNS_ANSWER');
        unique.add(classified.value.address);
        if (v4.size + v6.size > MAX_DISTINCT_ADDRESSES) return deny('DNS_ANSWER_LIMIT');
      }
    }
    // A public IPv6 answer is still an unsupported destination until real parity qualification.
    if (v6.size > 0) return deny('UNSUPPORTED_ADDRESS_FAMILY');
    return ok(Object.freeze([...v4].sort()));
  } catch {
    return deny('INVALID_DNS_ANSWER');
  }
}
