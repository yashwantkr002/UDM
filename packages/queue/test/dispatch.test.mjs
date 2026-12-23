import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { parseDispatch } from '../src/index.mjs';

test('queue messages allow only opaque IDs and bounded generation', () => {
  const good = {
    schemaVersion: 1,
    jobId: randomUUID(),
    eventId: randomUUID(),
    stage: 'extracting',
    generation: '1',
  };
  assert.deepEqual(parseDispatch(good), good);
  for (const patch of [
    { url: 'https://example.org/?secret=yes' },
    { stage: 'browser' },
    { generation: 1 },
    { generation: '0' },
    { generation: '9223372036854775808' },
    { jobId: '../file' },
    { schemaVersion: 2 },
    { eventId: 'invalid' },
  ])
    assert.throws(() => parseDispatch({ ...good, ...patch }), /INVALID_DISPATCH/);
});
