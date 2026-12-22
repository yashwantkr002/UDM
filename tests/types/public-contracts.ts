import {
  err,
  foundationFailure,
  ok,
  type FoundationFailure,
  type Result,
} from '@udm/contracts';
import {
  OperationContextFactory,
  parseOperationConfig,
  readUtcTimestamp,
  type Clock,
  type ClockError,
  type IdGenerator,
  type OperationConfig,
  type OperationContext,
} from '@udm/core';

export const clock: Clock = { now: () => new Date('2026-01-01T00:00:00.000Z') };
export const timestamp: Result<string, ClockError> = readUtcTimestamp(clock);

export function unwrap(result: Result<number, string>): number | string {
  return result.ok ? result.value : result.error;
}
export const valid: Result<number, string> = ok(42);
export const invalid: Result<number, string> = err('example');

// @ts-expect-error Wrong success value type must be rejected.
export const wrongResult: Result<number, string> = ok('42');

// @ts-expect-error A clock adapter must return a Date.
export const wrongClock: Clock = { now: () => '2026-01-01' };

// @ts-expect-error Optional properties cannot be explicitly undefined.
export const wrongOptional: { value?: string } = { value: undefined };

export const numbers: number[] = [];
// @ts-expect-error Indexed access can be undefined.
export const unchecked: number = numbers[0];

// @ts-expect-error Node globals must not leak into shared package compilation.
export const nodeGlobal = process;
// @ts-expect-error DOM globals must not leak into shared package compilation.
export const browserGlobal = window;

// @ts-expect-error Only the public package root is exported.
import type { Result as HiddenResult } from '@udm/contracts/src/result.js';
export type ForbiddenContractImport = HiddenResult;

// @ts-expect-error Core internal files are not public entrypoints.
import type { Clock as HiddenClock } from '@udm/core/dist/clock.js';
export type ForbiddenCoreImport = HiddenClock;

export const config: Result<OperationConfig, FoundationFailure<'INVALID_OPERATION_CONFIG'>> =
  parseOperationConfig({ timeoutMs: 100 });
export const ids: IdGenerator = { next: () => '12345678-1234-4abc-8abc-123456789abc' };
export const factory: Result<OperationContextFactory, FoundationFailure<'INVALID_OPERATION_CONFIG'>> =
  OperationContextFactory.create({ timeoutMs: 100 }, clock, ids);
export const failure: FoundationFailure<'INVALID_OPERATION_CONFIG'> =
  foundationFailure('INVALID_OPERATION_CONFIG');

// @ts-expect-error Arbitrary error codes are not foundation error codes.
export const badFailure = foundationFailure('RAW_UPSTREAM_ERROR');
// @ts-expect-error Identifier adapters must return a string.
export const badIds: IdGenerator = { next: () => 42 };
// @ts-expect-error Creation must go through configuration validation.
export const bypass = new OperationContextFactory(clock, ids, { timeoutMs: 0 });

export function readonlyContracts(
  config: OperationConfig,
  context: OperationContext,
  failure: FoundationFailure,
) {
  // @ts-expect-error The validated configuration is readonly.
  config.timeoutMs = 0;
  // @ts-expect-error Internal operation context is readonly.
  context.deadlineAt = '';
  // @ts-expect-error Failure codes are readonly.
  failure.code = 'INVALID_CLOCK_READING';
  // @ts-expect-error Raw causes are intentionally excluded.
  return failure.cause;
}
