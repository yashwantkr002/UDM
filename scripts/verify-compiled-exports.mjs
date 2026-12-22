import assert from 'node:assert/strict';
import { err, ok } from '@udm/contracts';
import { readUtcTimestamp } from '@udm/core';

assert.deepEqual(ok(42), { ok: true, value: 42 });
assert.deepEqual(err('example'), { ok: false, error: 'example' });
console.log('PASS: contracts compiled public export');

const fixed = '2026-01-01T00:00:00.000Z';
assert.deepEqual(readUtcTimestamp({ now: () => new Date(fixed) }), ok(fixed));
assert.deepEqual(
  readUtcTimestamp({ now: () => new Date(Number.NaN) }),
  err('INVALID_CLOCK_READING'),
);
console.log('PASS: core compiled public export and deterministic clock');

await assert.rejects(
  import('@udm/contracts/dist/result.js'),
  { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' },
);
await assert.rejects(
  import('@udm/core/dist/clock.js'),
  { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' },
);
console.log('PASS: both runtime deep imports rejected');
