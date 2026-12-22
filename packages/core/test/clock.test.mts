import { describe, expect, test, vi } from 'vitest';
import { readUtcTimestamp, type Clock } from '@udm/core';

const FIXED = '2026-01-01T00:00:00.000Z';

describe('Injected Clock public behavior', () => {
  test('FND-UNIT-010 serializes a fixed clock reading in UTC', () => {
    const clock: Clock = { now: () => new Date(FIXED) };
    expect(readUtcTimestamp(clock)).toStrictEqual({ ok: true, value: FIXED });
  });

  test('FND-UNIT-011 normalizes an explicit offset to UTC', () => {
    const clock: Clock = { now: () => new Date('2026-01-01T05:30:00.000+05:30') };
    expect(readUtcTimestamp(clock)).toStrictEqual({ ok: true, value: FIXED });
  });

  test('FND-UNIT-012 accepts the Unix epoch', () => {
    const clock: Clock = { now: () => new Date(0) };
    expect(readUtcTimestamp(clock)).toStrictEqual({
      ok: true, value: '1970-01-01T00:00:00.000Z',
    });
  });

  test('FND-UNIT-013 returns a typed failure for an invalid date', () => {
    expect(readUtcTimestamp({ now: () => new Date(Number.NaN) })).toStrictEqual({
      ok: false, error: 'INVALID_CLOCK_READING',
    });
  });

  test('FND-UNIT-014 reads the injected clock exactly once per call', () => {
    const now = vi.fn(() => new Date(FIXED));
    expect(readUtcTimestamp({ now })).toStrictEqual({ ok: true, value: FIXED });
    expect(now).toHaveBeenCalledTimes(1);
  });

  test('FND-UNIT-015 reads fresh values on successive calls', () => {
    const second = '2026-01-01T00:00:01.000Z';
    const now = vi.fn()
      .mockReturnValueOnce(new Date(FIXED))
      .mockReturnValueOnce(new Date(second));
    const clock: Clock = { now };

    expect(readUtcTimestamp(clock)).toStrictEqual({ ok: true, value: FIXED });
    expect(readUtcTimestamp(clock)).toStrictEqual({ ok: true, value: second });
    expect(now).toHaveBeenCalledTimes(2);
  });

  test('FND-UNIT-016 does not mutate the clock-provided Date', () => {
    const instant = new Date(FIXED);
    const before = instant.getTime();
    expect(readUtcTimestamp({ now: () => instant })).toStrictEqual({ ok: true, value: FIXED });
    expect(instant.getTime()).toBe(before);
  });
});
