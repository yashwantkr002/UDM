import { expect, test, vi } from 'vitest';
import { createAddressPolicy, type NetworkPolicyErrorCode } from '@udm/network-engine';

function policy(denied: unknown = []) {
  const result = createAddressPolicy(denied);
  if (!result.ok) throw new Error('Expected valid fixture policy');
  return result.value;
}

function check(input: unknown, expected: NetworkPolicyErrorCode, denied: unknown = []) {
  const result = policy(denied).classify(input);
  if (result.ok) throw new Error('Expected fixture address denial');
  expect(result.error.code).toBe(expected);
  expect(result.error.retryable).toBe(false);
}

test('UDM-R1-F02-IP-001 classifies ordinary IPv4 numeric candidates', () => {
  for (const address of ['8.8.8.8', '1.1.1.1', '100.63.255.255', '100.128.0.0']) {
    const result = policy().classify(address);
    expect(result).toStrictEqual({ ok: true, value: { family: 4, address } });
    if (!result.ok) throw new Error('Expected valid fixture');
    expect(Object.isFrozen(result.value)).toBe(true);
  }
});

test('UDM-R1-F02-IP-002 rejects ambiguous or malformed numeric inputs without coercion', () => {
  const coerce = vi.fn(() => '8.8.8.8');
  for (const input of [
    null,
    undefined,
    123,
    { toString: coerce },
    '',
    '8.8.8',
    '008.8.8.8',
    '0x08080808',
    '134744072',
    '8.8.8.256',
    '8.8.8.8 ',
    '8.8.8.8/32',
    '[2606:4700::1]',
    'fe80::1%eth0',
    '2001:::1',
    '1'.repeat(46),
  ]) {
    check(input, 'INVALID_ADDRESS');
  }
  expect(coerce).not.toHaveBeenCalled();
});

test('UDM-R1-F02-IP-003 denies private, shared, loopback and link-local IPv4 ranges', () => {
  for (const address of [
    '0.0.0.0',
    '0.255.255.255',
    '10.0.0.0',
    '10.255.255.255',
    '100.64.0.0',
    '100.127.255.255',
    '127.0.0.1',
    '127.255.255.255',
    '169.254.0.0',
    '169.254.255.255',
    '172.16.0.0',
    '172.31.255.255',
    '192.168.0.0',
    '192.168.255.255',
  ]) {
    check(address, 'DESTINATION_DENIED');
  }
});

test('UDM-R1-F02-IP-004 denies all reviewed IPv4 special-purpose and reserved ranges', () => {
  for (const address of [
    '192.0.0.9',
    '192.0.2.1',
    '192.31.196.1',
    '192.52.193.1',
    '192.88.99.2',
    '192.175.48.1',
    '198.18.0.1',
    '198.19.255.255',
    '198.51.100.1',
    '203.0.113.1',
    '224.0.0.0',
    '239.255.255.255',
    '240.0.0.0',
    '255.255.255.255',
  ]) {
    check(address, 'DESTINATION_DENIED');
  }
});

test('UDM-R1-F02-IP-005 normalizes native public IPv6 representations numerically', () => {
  const expected = {
    ok: true,
    value: { family: 6, address: '2606:4700:0000:0000:0000:0000:0000:0001' },
  };
  const classifier = policy();
  expect(classifier.classify('2606:4700::1')).toStrictEqual(expected);
  expect(classifier.classify('2606:4700:0:0:0:0:0:1')).toStrictEqual(expected);
  expect(classifier.classify('2606:4700::ABCD')).toStrictEqual({
    ok: true,
    value: { family: 6, address: '2606:4700:0000:0000:0000:0000:0000:abcd' },
  });
  expect(classifier.classify('2606:4700::1.2.3.4')).toStrictEqual({
    ok: true,
    value: { family: 6, address: '2606:4700:0000:0000:0000:0000:0102:0304' },
  });
});

test('UDM-R1-F02-IP-006 denies IPv6 special, mapped, transition and internal ranges', () => {
  for (const address of [
    '::',
    '::1',
    '::ffff:8.8.8.8',
    '::ffff:808:808',
    '::8.8.8.8',
    '64:ff9b::808:808',
    '64:ff9b:1::1',
    '100::1',
    '100:0:0:1::1',
    '2001::1',
    '2001:1::1',
    '2001:db8::1',
    '2002:808:808::1',
    '2620:4f:8000::1',
    '3fff::1',
    '5f00::1',
    'fc00::1',
    'fd00::1',
    'fe80::1',
    'fec0::1',
    'ff02::1',
  ]) {
    check(address, 'DESTINATION_DENIED');
  }
});

test('UDM-R1-F02-IP-007 denies unallocated IPv6 space rather than blanket 2000::/3', () => {
  for (const address of ['2000::1', '2001:1000::1', '2004::1', '2d00::1', '3000::1']) {
    check(address, 'DESTINATION_DENIED');
  }
});

test('UDM-R1-F02-IP-008 snapshots deployment deny ranges and only tightens policy', () => {
  const ranges = ['8.8.8.0/24', '2606:4700::/32'];
  const classifier = policy(ranges);
  ranges.length = 0;
  expect(classifier.classify('8.8.8.8')).toMatchObject({
    ok: false,
    error: { code: 'DESTINATION_DENIED' },
  });
  expect(classifier.classify('2606:4700::1')).toMatchObject({
    ok: false,
    error: { code: 'DESTINATION_DENIED' },
  });
  expect(classifier.classify('8.8.9.0').ok).toBe(true);
  expect(classifier.classify('127.0.0.1').ok).toBe(false);
  expect(Object.isFrozen(classifier)).toBe(true);
});

test('UDM-R1-F02-IP-009 rejects malformed deployment policy including invalid CIDRs', () => {
  const getter = vi.fn(() => '8.8.8.0/24');
  const accessor = Object.defineProperty([''], '0', { get: getter });
  const proxy = new Proxy([], {
    getPrototypeOf() {
      throw new Error('fixture-secret');
    },
  });
  for (const input of [
    undefined,
    null,
    {},
    '8.8.8.0/24',
    new Array(1),
    accessor,
    proxy,
    Array.from({ length: 129 }, () => '8.8.8.0/24'),
    ['8.8.8.8'],
    ['8.8.8.0/033'],
    ['8.8.8.0/33'],
    ['8.8.8.1/24'],
    ['8.8.8.0/24/1'],
    ['invalid/8'],
    ['2606:4700::/129'],
    ['2606:4700::1/64'],
    ['x'.repeat(50)],
  ]) {
    const result = createAddressPolicy(input);
    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_ADDRESS_POLICY' } });
    expect(JSON.stringify(result)).not.toContain('fixture-secret');
  }
  expect(getter).not.toHaveBeenCalled();
});

test('UDM-R1-F02-IP-010 supports exact CIDR endpoints and explicit deny-all', () => {
  for (const address of ['8.8.8.0', '8.8.8.255']) {
    check(address, 'DESTINATION_DENIED', ['8.8.8.0/24']);
  }
  check('8.8.8.8', 'DESTINATION_DENIED', ['0.0.0.0/0']);
  check('2606:4700::1', 'DESTINATION_DENIED', ['::/0']);
  expect(policy(['8.8.8.8/32']).classify('8.8.8.7').ok).toBe(true);
  check('8.8.8.8', 'DESTINATION_DENIED', ['8.8.8.8/32']);
  check('2606:4700::1', 'DESTINATION_DENIED', ['2606:4700::1/128']);
});
