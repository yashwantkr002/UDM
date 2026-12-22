import { err, foundationFailure, ok, type FoundationFailure, type Result } from '@udm/contracts';
import type { Clock } from './clock.js';
import { parseOperationConfig, type OperationConfig } from './operation-config.js';

/** Application-owned port for newly generated operation UUIDv4 identifiers. */
export interface IdGenerator {
  next(): string;
}

/** Immutable internal context, not an HTTP DTO or timer/cancellation mechanism. */
export interface OperationContext {
  readonly operationId: string;
  readonly startedAt: string;
  readonly deadlineAt: string;
}

const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// TypeScript private constructors are erased at runtime. Guard the JS entry as well.
const constructionKey = Symbol('OperationContextFactory');

export class OperationContextFactory {
  readonly #clock: Clock;
  readonly #ids: IdGenerator;
  readonly #config: OperationConfig;

  private constructor(
    key: typeof constructionKey,
    clock: Clock,
    ids: IdGenerator,
    config: OperationConfig,
  ) {
    if (key !== constructionKey) throw new TypeError('Use OperationContextFactory.create.');
    this.#clock = clock;
    this.#ids = ids;
    this.#config = config;
  }

  static create(
    input: unknown,
    clock: Clock,
    ids: IdGenerator,
  ): Result<OperationContextFactory, FoundationFailure<'INVALID_OPERATION_CONFIG'>> {
    const config = parseOperationConfig(input);
    if (!config.ok) return config;
    return ok(new OperationContextFactory(constructionKey, clock, ids, config.value));
  }

  createContext(): Result<OperationContext, FoundationFailure> {
    let startedMs: number;
    try {
      startedMs = Date.prototype.getTime.call(this.#clock.now());
    } catch {
      return err(foundationFailure('CLOCK_DEPENDENCY_FAILED'));
    }
    if (!Number.isFinite(startedMs)) {
      return err(foundationFailure('INVALID_CLOCK_READING'));
    }

    const deadline = new Date(startedMs + this.#config.timeoutMs);
    if (!Number.isFinite(deadline.getTime())) {
      return err(foundationFailure('OPERATION_DEADLINE_OUT_OF_RANGE'));
    }

    let operationId: unknown;
    try {
      operationId = this.#ids.next();
    } catch {
      return err(foundationFailure('ID_DEPENDENCY_FAILED'));
    }
    if (
      typeof operationId !== 'string' ||
      operationId.length !== 36 ||
      !uuidV4.test(operationId)
    ) {
      return err(foundationFailure('INVALID_OPERATION_ID'));
    }

    return ok(
      Object.freeze({
        operationId: operationId.toLowerCase(),
        startedAt: new Date(startedMs).toISOString(),
        deadlineAt: deadline.toISOString(),
      }),
    );
  }
}
