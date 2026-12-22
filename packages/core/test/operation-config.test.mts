import { expect, test, vi } from 'vitest';
import { err, foundationFailure, ok } from '@udm/contracts';
import { parseOperationConfig } from '@udm/core';

const invalid = err(foundationFailure('INVALID_OPERATION_CONFIG'));

test('FND-UNIT-020 validates and freezes an independent configuration snapshot', () => {
  const input = { timeoutMs: 1_500 };
  const result = parseOperationConfig(input);
  input.timeoutMs = 2_000;
  expect(result).toStrictEqual(ok({ timeoutMs: 1_500 }));
  if (!result.ok) throw new Error('Expected valid configuration');
  expect(Object.isFrozen(result.value)).toBe(true);
});

test('FND-UNIT-021 rejects non-positive or unsafe integer budgets', () => {
  for (const timeoutMs of [0, -1, 0.5, Number.NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    expect(parseOperationConfig({ timeoutMs })).toStrictEqual(invalid);
  }
});

test('FND-UNIT-022 rejects missing, extra or wrong-type fields and non-records', () => {
  for (const value of [
    undefined,
    null,
    [],
    '1500',
    {},
    { timeoutMs: '1500' },
    { timeoutMs: true },
    { timeoutMs: 1, unexpected: 'fixture-secret' },
    { timeoutMs: 1, [Symbol('unexpected')]: 2 },
  ]) {
    expect(parseOperationConfig(value)).toStrictEqual(invalid);
  }
});

test('FND-UNIT-023 rejects inherited values and does not invoke accessors', () => {
  const getter = vi.fn(() => 1_500);
  expect(parseOperationConfig(Object.create({ timeoutMs: 1_500 }))).toStrictEqual(invalid);
  expect(
    parseOperationConfig(Object.defineProperty({}, 'timeoutMs', { get: getter })),
  ).toStrictEqual(invalid);
  expect(getter).not.toHaveBeenCalled();
});

test('FND-UNIT-024 sanitizes exceptions while inspecting configuration', () => {
  const input = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error('fixture-secret');
      },
    },
  );
  expect(parseOperationConfig(input)).toStrictEqual(invalid);
});
