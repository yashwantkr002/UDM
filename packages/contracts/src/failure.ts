/** Shared internal failure shape. API/SDK envelopes remain separately versioned. */
export interface Failure<Code extends string> {
  readonly code: Code;
  readonly message: string;
  readonly retryable: boolean;
}

const messages = {
  INVALID_OPERATION_CONFIG: 'Invalid operation configuration.',
  INVALID_CLOCK_READING: 'The clock returned an invalid instant.',
  CLOCK_DEPENDENCY_FAILED: 'The clock dependency failed.',
  INVALID_OPERATION_ID: 'The identifier generator returned an invalid identifier.',
  ID_DEPENDENCY_FAILED: 'The identifier dependency failed.',
  OPERATION_DEADLINE_OUT_OF_RANGE: 'The operation deadline is outside the supported time range.',
} as const;

export type FoundationErrorCode = keyof typeof messages;
export type FoundationFailure<Code extends FoundationErrorCode = FoundationErrorCode> =
  Failure<Code>;

/** Only fixed diagnostic text is emitted; no caller data, cause, or stack is copied. */
export function foundationFailure<Code extends FoundationErrorCode>(
  code: Code,
): FoundationFailure<Code> {
  if (typeof code !== 'string' || !Object.hasOwn(messages, code)) {
    throw new TypeError('Unknown foundation error code.');
  }
  return Object.freeze({ code, message: messages[code], retryable: false });
}
