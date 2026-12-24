import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createEnvelopeCodec } from '../src/envelopes.mjs';

test('envelopes are randomized, authenticated, and bound to owner, row and purpose', () => {
  const key = randomBytes(32).toString('base64url');
  const owner = randomUUID(),
    row = randomUUID();
  const codec = createEnvelopeCodec(key, owner);
  const secret = { source: 'https://example.org/video.mp4?token=private' };
  const first = codec.seal(row, 'source', secret);
  const second = codec.seal(row, 'source', secret);
  assert.notDeepEqual(first, second);
  assert.doesNotMatch(JSON.stringify(first), /private|example.org/);
  assert.deepEqual(codec.open(row, 'source', first), secret);
  for (const [other, id, purpose] of [
    [codec, randomUUID(), 'source'],
    [codec, row, 'plan'],
    [createEnvelopeCodec(key, randomUUID()), row, 'source'],
    [createEnvelopeCodec(randomBytes(32).toString('base64url'), owner), row, 'source'],
  ])
    assert.throws(() => other.open(id, purpose, first));
  const modified = structuredClone(first);
  modified.payload.tag = randomBytes(16).toString('base64url');
  assert.throws(() => codec.open(row, 'source', modified));
  assert.equal(codec.fingerprint(secret), createEnvelopeCodec(key, owner).fingerprint(secret));
  assert.notEqual(
    codec.fingerprint(secret),
    createEnvelopeCodec(key, randomUUID()).fingerprint(secret),
  );
  assert.throws(() => createEnvelopeCodec('bad', owner));
  assert.throws(() => codec.seal(row, 'source', { huge: 'x'.repeat(270000) }));
});
