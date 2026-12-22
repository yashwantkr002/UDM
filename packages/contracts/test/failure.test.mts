import { expect, test } from 'vitest';
import { foundationFailure, type FoundationErrorCode } from '@udm/contracts';

test('FND-UNIT-017 returns fixed typed error data for every foundation code', () => {
  const codes = [
    'INVALID_OPERATION_CONFIG',
    'INVALID_CLOCK_READING',
    'CLOCK_DEPENDENCY_FAILED',
    'INVALID_OPERATION_ID',
    'ID_DEPENDENCY_FAILED',
    'OPERATION_DEADLINE_OUT_OF_RANGE',
  ] as const satisfies readonly FoundationErrorCode[];

  for (const code of codes) {
    const failure = foundationFailure(code);
    expect(failure).toStrictEqual({ code, message: expect.any(String), retryable: false });
    expect(failure.message.length).toBeGreaterThan(0);
  }
});

test('FND-UNIT-018 freezes the failure descriptor', () => {
  expect(Object.isFrozen(foundationFailure('INVALID_CLOCK_READING'))).toBe(true);
});

test('FND-UNIT-019 rejects unknown codes without reflecting caller data', () => {
  expect(() => foundationFailure('fixture-secret' as FoundationErrorCode)).toThrow(
    'Unknown foundation error code.',
  );
  expect(() => foundationFailure('__proto__' as FoundationErrorCode)).toThrow(
    'Unknown foundation error code.',
  );
  expect(() => foundationFailure(42 as unknown as FoundationErrorCode)).toThrow(
    'Unknown foundation error code.',
  );
});
