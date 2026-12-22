import { expect, test, vi } from 'vitest';
import { err, foundationFailure, ok } from '@udm/contracts';
import { OperationContextFactory, type Clock, type IdGenerator } from '@udm/core';

const first = '12345678-1234-4abc-8abc-123456789abc';
const second = '12345678-1234-4abc-9abc-123456789abc';
const fixed = '2026-01-01T00:00:00.000Z';

function factory(
  clock: Clock = { now: () => new Date(fixed) },
  ids: IdGenerator = { next: () => first },
  input: unknown = { timeoutMs: 1_500 },
) {
  const result = OperationContextFactory.create(input, clock, ids);
  if (!result.ok) throw new Error('Expected valid configuration');
  return result.value;
}

test('FND-UNIT-025 creates a context from the injected dependencies and freezes it', () => {
  const now = vi.fn(() => new Date(fixed));
  const next = vi.fn(() => first);
  const result = factory({ now }, { next }).createContext();
  expect(result).toStrictEqual(
    ok({
      operationId: first,
      startedAt: fixed,
      deadlineAt: '2026-01-01T00:00:01.500Z',
    }),
  );
  expect(now).toHaveBeenCalledTimes(1);
  expect(next).toHaveBeenCalledTimes(1);
  if (!result.ok) throw new Error('Expected context');
  expect(Object.isFrozen(result.value)).toBe(true);
});

test('FND-UNIT-026 obtains fresh dependencies on every invocation', () => {
  const now = vi.fn().mockReturnValueOnce(new Date(fixed)).mockReturnValueOnce(new Date(0));
  const next = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(second);
  const contextFactory = factory({ now }, { next });
  expect(contextFactory.createContext()).toStrictEqual(
    ok({ operationId: first, startedAt: fixed, deadlineAt: '2026-01-01T00:00:01.500Z' }),
  );
  expect(contextFactory.createContext()).toStrictEqual(
    ok({
      operationId: second,
      startedAt: '1970-01-01T00:00:00.000Z',
      deadlineAt: '1970-01-01T00:00:01.500Z',
    }),
  );
  expect(now).toHaveBeenCalledTimes(2);
  expect(next).toHaveBeenCalledTimes(2);
});

test('FND-UNIT-027 rejects invalid configuration before invoking either dependency', () => {
  const now = vi.fn(() => new Date(fixed));
  const next = vi.fn(() => first);
  expect(OperationContextFactory.create({ timeoutMs: 0 }, { now }, { next })).toStrictEqual(
    err(foundationFailure('INVALID_OPERATION_CONFIG')),
  );
  expect(now).not.toHaveBeenCalled();
  expect(next).not.toHaveBeenCalled();
});

test('FND-UNIT-028 returns a typed failure for invalid clock readings before generating an ID', () => {
  const next = vi.fn(() => first);
  expect(factory({ now: () => new Date(Number.NaN) }, { next }).createContext()).toStrictEqual(
    err(foundationFailure('INVALID_CLOCK_READING')),
  );
  expect(next).not.toHaveBeenCalled();
});

test('FND-UNIT-029 sanitizes thrown clock errors and skips identifier generation', () => {
  const now = () => {
    throw new Error('fixture-secret');
  };
  const next = vi.fn(() => first);
  expect(factory({ now }, { next }).createContext()).toStrictEqual(
    err(foundationFailure('CLOCK_DEPENDENCY_FAILED')),
  );
  expect(next).not.toHaveBeenCalled();
});

test('FND-UNIT-030 rejects an adapter returning a non-Date at runtime', () => {
  const now = () => 'fixture-secret' as unknown as Date;
  expect(factory({ now }).createContext()).toStrictEqual(
    err(foundationFailure('CLOCK_DEPENDENCY_FAILED')),
  );
});

test('FND-UNIT-031 rejects deadlines beyond the supported Date range', () => {
  const next = vi.fn(() => first);
  const contextFactory = factory({ now: () => new Date(8_640_000_000_000_000) }, { next });
  expect(contextFactory.createContext()).toStrictEqual(
    err(foundationFailure('OPERATION_DEADLINE_OUT_OF_RANGE')),
  );
  expect(next).not.toHaveBeenCalled();
});

test('FND-UNIT-032 rejects invalid generated UUIDs including wrong version and variant', () => {
  for (const value of [
    '',
    'fixture-secret',
    first + '\n',
    '00000000-0000-0000-0000-000000000000',
    '12345678-1234-1abc-8abc-123456789abc',
    '12345678-1234-4abc-7abc-123456789abc',
    42 as unknown as string,
  ]) {
    const contextFactory = factory(undefined, { next: () => value });
    expect(contextFactory.createContext()).toStrictEqual(
      err(foundationFailure('INVALID_OPERATION_ID')),
    );
  }
});

test('FND-UNIT-033 sanitizes thrown identifier errors', () => {
  const next = () => {
    throw new Error('fixture-secret');
  };
  expect(factory(undefined, { next }).createContext()).toStrictEqual(
    err(foundationFailure('ID_DEPENDENCY_FAILED')),
  );
});

test('FND-UNIT-034 normalizes uppercase valid operation UUIDs', () => {
  expect(factory(undefined, { next: () => first.toUpperCase() }).createContext()).toStrictEqual(
    ok({ operationId: first, startedAt: fixed, deadlineAt: '2026-01-01T00:00:01.500Z' }),
  );
});

test('FND-UNIT-035 does not mutate input Date or use later config mutations', () => {
  const time = new Date(fixed);
  const config = { timeoutMs: 1_500 };
  const contextFactory = factory({ now: () => time }, undefined, config);
  config.timeoutMs = 5_000;
  expect(contextFactory.createContext()).toStrictEqual(
    ok({ operationId: first, startedAt: fixed, deadlineAt: '2026-01-01T00:00:01.500Z' }),
  );
  expect(time.toISOString()).toBe(fixed);
});

test('FND-UNIT-036 factory instances retain isolated adapter and budget choices', () => {
  const one = factory();
  const two = factory({ now: () => new Date(0) }, { next: () => second }, { timeoutMs: 10 });
  expect(two.createContext()).toStrictEqual(
    ok({
      operationId: second,
      startedAt: '1970-01-01T00:00:00.000Z',
      deadlineAt: '1970-01-01T00:00:00.010Z',
    }),
  );
  expect(one.createContext()).toStrictEqual(
    ok({ operationId: first, startedAt: fixed, deadlineAt: '2026-01-01T00:00:01.500Z' }),
  );
});

test('FND-UNIT-037 converts clock offsets to canonical UTC instants', () => {
  const contextFactory = factory({ now: () => new Date('2026-01-01T05:30:00.000+05:30') });
  expect(contextFactory.createContext()).toStrictEqual(
    ok({ operationId: first, startedAt: fixed, deadlineAt: '2026-01-01T00:00:01.500Z' }),
  );
});

test('FND-UNIT-038 rejects direct construction at runtime', () => {
  expect(() => Reflect.construct(OperationContextFactory, [])).toThrow(
    'Use OperationContextFactory.create.',
  );
});
