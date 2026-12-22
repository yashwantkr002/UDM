import { describe, expect, test } from 'vitest';
import { err, ok } from '@udm/contracts';

describe('Result public contract', () => {
  test('FND-UNIT-001 returns a success discriminant and value only', () => {
    expect(ok(42)).toStrictEqual({ ok: true, value: 42 });
  });

  test('FND-UNIT-002 returns a failure discriminant and error only', () => {
    expect(err('INVALID')).toStrictEqual({ ok: false, error: 'INVALID' });
  });

  const falsyValues = [
    { id: 'FND-UNIT-003', label: 'zero', value: 0 },
    { id: 'FND-UNIT-004', label: 'false', value: false },
    { id: 'FND-UNIT-005', label: 'empty string', value: '' },
    { id: 'FND-UNIT-006', label: 'null', value: null },
    { id: 'FND-UNIT-007', label: 'undefined', value: undefined },
  ] as const;

  for (const { id, label, value } of falsyValues) {
    test(`${id} preserves a successful ${label} payload`, () => {
      expect(ok(value)).toStrictEqual({ ok: true, value });
    });
  }

  test('FND-UNIT-008 preserves object payload identity', () => {
    const payload = { id: ' fixture ' };
    const result = ok(payload);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('Unexpected failure');
    expect(result.value).toBe(payload);
  });

  test('FND-UNIT-009 preserves structured error identity', () => {
    const error = { code: 'FIXTURE_ERROR', retryable: false };
    const result = err(error);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Unexpected success');
    expect(result.error).toBe(error);
  });
});
