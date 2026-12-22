import { err, foundationFailure, ok, type FoundationFailure, type Result } from '@udm/contracts';

/** An internal, explicitly supplied budget; no environment reads or hidden defaults. */
export interface OperationConfig {
  readonly timeoutMs: number;
}

type ConfigFailure = FoundationFailure<'INVALID_OPERATION_CONFIG'>;

export function parseOperationConfig(input: unknown): Result<OperationConfig, ConfigFailure> {
  const invalid = () => err(foundationFailure('INVALID_OPERATION_CONFIG'));
  if (typeof input !== 'object' || input === null) return invalid();

  try {
    const prototype: unknown = Object.getPrototypeOf(input);
    if (prototype !== Object.prototype && prototype !== null) return invalid();

    const keys = Reflect.ownKeys(input);
    if (keys.length !== 1 || keys[0] !== 'timeoutMs') return invalid();

    const descriptor = Object.getOwnPropertyDescriptor(input, 'timeoutMs');
    if (!descriptor || !Object.hasOwn(descriptor, 'value')) return invalid();

    const timeoutMs: unknown = descriptor.value;
    if (typeof timeoutMs !== 'number' || !Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) {
      return invalid();
    }
    return ok(Object.freeze({ timeoutMs }));
  } catch {
    // Do not reflect arbitrary values, accessors or proxy trap exceptions.
    return invalid();
  }
}
