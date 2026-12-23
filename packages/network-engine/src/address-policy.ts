import { ok, type Result } from '@udm/contracts';
import { validateDnsAnswers } from './dns-answer-set.js';
import { contains, parseCidr, parseIp, type AddressCandidate, type Cidr } from './ip-address.js';
import { deny, type NetworkPolicyFailure } from './network-failure.js';
import { denseArray } from './records.js';

// Conservative snapshot of IANA special-purpose registries, plus multicast and
// reserved classes. Even globally reachable special-purpose entries are denied.
const blocked = [
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.0.0.0/24',
  '192.0.2.0/24',
  '192.31.196.0/24',
  '192.52.193.0/24',
  '192.88.99.0/24',
  '192.168.0.0/16',
  '192.175.48.0/24',
  '198.18.0.0/15',
  '198.51.100.0/24',
  '203.0.113.0/24',
  '224.0.0.0/4',
  '240.0.0.0/4',
  '2001::/23',
  '2001:db8::/32',
  '2002::/16',
  '2620:4f:8000::/48',
  '3fff::/20',
];

// Only IANA ordinary RIR allocated IPv6 ranges (2025-10-10 snapshot).
// All other IPv6 addresses, including mapped/compatible, NAT64, ULA,
// link-local, multicast and unallocated space, are denied by omission.
const allocatedV6 = [
  '2001:200::/23',
  '2001:400::/23',
  '2001:600::/23',
  '2001:800::/22',
  '2001:c00::/23',
  '2001:e00::/23',
  '2001:1200::/23',
  '2001:1400::/22',
  '2001:1800::/23',
  '2001:1a00::/23',
  '2001:1c00::/22',
  '2001:2000::/19',
  '2001:4000::/23',
  '2001:4200::/23',
  '2001:4400::/23',
  '2001:4600::/23',
  '2001:4800::/23',
  '2001:4a00::/23',
  '2001:4c00::/23',
  '2001:5000::/20',
  '2001:8000::/19',
  '2001:a000::/20',
  '2001:b000::/20',
  '2003::/18',
  '2400::/12',
  '2410::/12',
  '2600::/12',
  '2610::/23',
  '2620::/23',
  '2630::/12',
  '2800::/12',
  '2a00::/12',
  '2a10::/12',
  '2c00::/12',
];

function compileBuiltins(values: readonly string[]): readonly Cidr[] {
  return values.map((value) => {
    const range = parseCidr(value);
    if (!range) throw new Error('Invalid built-in destination range.');
    return range;
  });
}

const builtInDenied = compileBuiltins(blocked);
const ordinaryV6 = compileBuiltins(allocatedV6);
const MAX_DEPLOYMENT_DENY_RANGES = 128;

export interface AddressPolicy {
  classify(input: unknown): Result<AddressCandidate, NetworkPolicyFailure>;
  validateDnsAnswers(input: unknown): Result<readonly string[], NetworkPolicyFailure>;
}

/** Trusted composition configuration. Deny ranges can only tighten the baseline. */
export function createAddressPolicy(
  deploymentDenyCidrs: unknown,
): Result<AddressPolicy, NetworkPolicyFailure> {
  try {
    const values = denseArray(deploymentDenyCidrs, MAX_DEPLOYMENT_DENY_RANGES);
    if (!values) return deny('INVALID_ADDRESS_POLICY');
    const extraDenied: Cidr[] = [];
    for (const value of values) {
      const range = parseCidr(value);
      if (!range) return deny('INVALID_ADDRESS_POLICY');
      extraDenied.push(range);
    }
    const denied = [...builtInDenied, ...extraDenied];

    const classify = (input: unknown): Result<AddressCandidate, NetworkPolicyFailure> => {
      const address = parseIp(input);
      if (!address) return deny('INVALID_ADDRESS');
      if (
        denied.some((range) => contains(range, address)) ||
        (address.family === 6 && !ordinaryV6.some((range) => contains(range, address)))
      ) {
        return deny('DESTINATION_DENIED');
      }
      return ok(Object.freeze({ family: address.family, address: address.address }));
    };
    return ok(
      Object.freeze({
        classify,
        validateDnsAnswers: (input: unknown) => validateDnsAnswers(input, classify),
      }),
    );
  } catch {
    return deny('INVALID_ADDRESS_POLICY');
  }
}
