import { expect, test, vi } from 'vitest';
import { createAddressPolicy, type NetworkPolicyErrorCode } from '@udm/network-engine';

const nodata = { status: 'nodata' };
const answers = (...addresses: unknown[]) => ({ status: 'answers', addresses });
const both = (a: unknown, aaaa: unknown) => ({ a, aaaa });

function validate(input: unknown, denied: unknown = []) {
  const result = createAddressPolicy(denied);
  if (!result.ok) throw new Error('Expected valid fixture policy');
  return result.value.validateDnsAnswers(input);
}

function reject(input: unknown, code: NetworkPolicyErrorCode, denied: unknown = []) {
  const result = validate(input, denied);
  if (result.ok) throw new Error('Expected fixture answer denial');
  expect(result.error.code).toBe(code);
  expect(result.error.retryable).toBe(false);
  expect(Object.isFrozen(result.error)).toBe(true);
  expect(JSON.stringify(result.error)).not.toContain('fixture-secret');
}

test('UDM-R1-F02-DNS-001 accepts complete A answers and explicit AAAA NODATA only', () => {
  const result = validate(both(answers('8.8.8.8'), nodata));
  expect(result).toStrictEqual({ ok: true, value: ['8.8.8.8'] });
  if (!result.ok) throw new Error('Expected valid fixture');
  expect(Object.isFrozen(result.value)).toBe(true);
  expect(Reflect.set(result.value, '0', '127.0.0.1')).toBe(false);
});

test('UDM-R1-F02-DNS-002 denies both NODATA and explicit resolver errors in either family', () => {
  reject(both(nodata, nodata), 'DNS_FAILED');
  for (const status of ['nxdomain', 'timeout', 'servfail', 'error']) {
    reject(both({ status }, nodata), 'DNS_FAILED');
    reject(both(answers('8.8.8.8'), { status }), 'DNS_FAILED');
  }
});

test('UDM-R1-F02-DNS-003 denies any blocked address in a mixed answer set', () => {
  reject(both(answers('8.8.8.8', '127.0.0.1'), nodata), 'DESTINATION_DENIED');
  reject(both(answers('127.0.0.1', '8.8.8.8'), nodata), 'DESTINATION_DENIED');
  reject(both(answers('8.8.8.8'), answers('::ffff:8.8.8.8')), 'DESTINATION_DENIED');
  reject(both(answers('8.8.8.8'), answers('2606:4700::1', 'fd00::1')), 'DESTINATION_DENIED');
  reject(both(answers('8.8.8.8', '1.1.1.1'), nodata), 'DESTINATION_DENIED', ['8.8.8.0/24']);
});

test('UDM-R1-F02-DNS-004 fails closed on public IPv6 until transport qualification', () => {
  reject(both(nodata, answers('2606:4700::1')), 'UNSUPPORTED_ADDRESS_FAMILY');
  reject(both(answers('8.8.8.8'), answers('2606:4700::1')), 'UNSUPPORTED_ADDRESS_FAMILY');
});

test('UDM-R1-F02-DNS-005 denies family mismatch, malformed IP and non-string answers', () => {
  reject(both(answers('2606:4700::1'), nodata), 'INVALID_DNS_ANSWER');
  reject(both(answers('8.8.8.8'), answers('1.1.1.1')), 'INVALID_DNS_ANSWER');
  reject(both(answers('8.8.8.8', 'fixture-secret'), nodata), 'INVALID_ADDRESS');
  reject(both(answers(123), nodata), 'INVALID_ADDRESS');
});

test('UDM-R1-F02-DNS-006 deduplicates only after validation and sorts deterministically', () => {
  const result = validate(both(answers('8.8.8.8', '1.1.1.1', '8.8.8.8'), nodata));
  expect(result).toStrictEqual({ ok: true, value: ['1.1.1.1', '8.8.8.8'] });
});

test('UDM-R1-F02-DNS-007 enforces 64 distinct address limit across families', () => {
  const samples = Array.from({ length: 65 }, (_, i) => `8.8.8.${i + 1}`);
  expect(validate(both(answers(...samples.slice(0, 64)), nodata)).ok).toBe(true);
  reject(both(answers(...samples), nodata), 'DNS_ANSWER_LIMIT');
  reject(both(answers(...samples.slice(0, 64)), answers('2606:4700::1')), 'DNS_ANSWER_LIMIT');
});

test('UDM-R1-F02-DNS-008 enforces raw record budget including duplicate records', () => {
  const samples = Array.from({ length: 256 }, () => '8.8.8.8');
  expect(validate(both(answers(...samples), nodata)).ok).toBe(true);
  reject(both(answers(...samples, '8.8.8.8'), nodata), 'DNS_ANSWER_LIMIT');
  reject(both(answers(...samples), answers('2606:4700::1')), 'DNS_ANSWER_LIMIT');
});

test('UDM-R1-F02-DNS-009 denies missing, ambiguous, malformed and empty family responses', () => {
  for (const input of [
    undefined,
    null,
    {},
    { a: answers('8.8.8.8') },
    { a: answers('8.8.8.8'), wrong: nodata },
    Object.create(both(answers('8.8.8.8'), nodata)),
    { ...both(answers('8.8.8.8'), nodata), extra: true },
    both([], nodata),
    both({ status: 'unknown' }, nodata),
    both({ status: 'nodata', addresses: [] }, nodata),
    both({ status: 'answers', addresses: '8.8.8.8' }, nodata),
    both(answers(), nodata),
    both({ status: 'answers', addresses: new Array(1) }, nodata),
  ]) {
    reject(input, 'INVALID_DNS_ANSWER');
  }
});

test('UDM-R1-F02-DNS-010 rejects accessors and exceptional data without raw error exposure', () => {
  const getter = vi.fn(() => answers('8.8.8.8'));
  const record = Object.defineProperty({ aaaa: nodata }, 'a', { get: getter });
  const array = Object.defineProperty([''], '0', { get: getter });
  const coerce = vi.fn(() => 'nodata');
  const proxy = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error('fixture-secret');
      },
    },
  );
  reject(record, 'INVALID_DNS_ANSWER');
  reject(both({ status: 'answers', addresses: array }, nodata), 'INVALID_DNS_ANSWER');
  reject(both({ status: { toString: coerce } }, nodata), 'INVALID_DNS_ANSWER');
  reject(proxy, 'INVALID_DNS_ANSWER');
  const missing = new Proxy(
    {},
    {
      ownKeys: () => ['a', 'aaaa'],
    },
  );
  reject(missing, 'INVALID_DNS_ANSWER');
  expect(getter).not.toHaveBeenCalled();
  expect(coerce).not.toHaveBeenCalled();
});
