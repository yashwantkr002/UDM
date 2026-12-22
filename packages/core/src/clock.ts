import { err, ok, type Result } from '@udm/contracts';

/** Application-owned time port. Adapters supply the clock at composition time. */
export interface Clock {
  now(): Date;
}

export type ClockError = 'INVALID_CLOCK_READING';

/** Read an injected clock and serialize a valid instant as UTC ISO 8601. */
export function readUtcTimestamp(clock: Clock): Result<string, ClockError> {
  const instant = clock.now();
  if (!Number.isFinite(instant.getTime())) {
    return err('INVALID_CLOCK_READING');
  }
  return ok(instant.toISOString());
}
