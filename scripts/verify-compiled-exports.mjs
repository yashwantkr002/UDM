import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { err, foundationFailure, ok } from '@udm/contracts';
import { analyzeUrl, OperationContextFactory, readUtcTimestamp } from '@udm/core';
import { createAddressPolicy } from '@udm/network-engine';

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

await assert.rejects(import('@udm/contracts/dist/result.js'), {
  code: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
});
await assert.rejects(import('@udm/core/dist/clock.js'), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
console.log('PASS: both runtime deep imports rejected');

// Node-only composition smoke: adapters remain outside platform-neutral core.
// The actual API/worker composition roots arrive with their executable hosts.
const composed = OperationContextFactory.create(
  { timeoutMs: 1000 },
  { now: () => new Date() },
  { next: randomUUID },
);
assert.ok(composed.ok);
const context = composed.value.createContext();
assert.ok(context.ok);
assert.equal(Date.parse(context.value.deadlineAt) - Date.parse(context.value.startedAt), 1000);
assert.equal(context.value.operationId.length, 36);
assert.ok(Object.isFrozen(context.value));
assert.deepEqual(
  OperationContextFactory.create({}, { now: () => new Date() }, { next: randomUUID }),
  err(foundationFailure('INVALID_OPERATION_CONFIG')),
);
await assert.rejects(import('@udm/core/dist/operation-context.js'), {
  code: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
});
await assert.rejects(import('@udm/contracts/dist/failure.js'), {
  code: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
});
console.log('PASS: Node composition smoke and new deep imports rejected');

const url = analyzeUrl('HTTPS://media.example:443/video%2Fpart?k=1&k=2#nav');
assert.ok(url.ok);
assert.equal(url.value.requestUrl, 'https://media.example/video%2Fpart?k=1&k=2');
assert.equal(url.value.fragment, '#nav');
assert.ok(Object.isFrozen(url.value));
await assert.rejects(import('@udm/core/dist/url-analyzer.js'), {
  code: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
});
console.log('PASS: compiled immutable URL analyzer and private deep import rejected');

const addressPolicy = createAddressPolicy([]);
assert.ok(addressPolicy.ok);
assert.deepEqual(addressPolicy.value.classify('8.8.8.8'), {
  ok: true,
  value: { family: 4, address: '8.8.8.8' },
});
assert.equal(addressPolicy.value.classify('127.0.0.1').ok, false);
await assert.rejects(import('@udm/network-engine/dist/ip-address.js'), {
  code: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
});
await assert.rejects(import('@udm/network-engine/dist/dns-answer-set.js'), {
  code: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
});
console.log('PASS: compiled network address policy and private deep imports rejected');

await assert.rejects(import('@udm/network-engine/dist/operation-scope.js'), {
  code: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
});
const networkExports = await import('@udm/network-engine');
assert.deepEqual(Object.keys(networkExports), [
  'BOUNDED_MEDIA_BYTES',
  'createAddressPolicy',
  'createBoundedMediaReader',
]);
console.log('PASS: operation-scope creation and handles excluded from public package root');

await assert.rejects(import('@udm/network-engine/dist/attempt-authority.js'), {
  code: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
});
console.log('PASS: resolver port, attempt authority and grant handles remain engine-private');

for (const name of [
  'dns-wire',
  'dns-resolver',
  'http-exchange',
  'http-transport',
  'bounded-media-reader',
]) {
  await assert.rejects(import(`@udm/network-engine/dist/${name}.js`), {
    code: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
  });
}
console.log('PASS: DNS and socket adapters remain engine-private');

const sdk = await import('@udm/extractor-sdk');
assert.deepEqual(Object.keys(sdk), ['SDK_VERSION', 'defineExtractor']);
assert.equal(sdk.SDK_VERSION, '1.0.0');
for (const name of ['extractor', 'media', 'validation']) {
  await assert.rejects(import(`@udm/extractor-sdk/dist/${name}.js`), {
    code: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
  });
}
await assert.rejects(import('@udm/core/dist/extraction-ports.js'), {
  code: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
});
console.log('PASS: SDK public exports and private implementation paths');

const registry = await import('@udm/extractors');
assert.deepEqual(Object.keys(registry), [
  'archiveRegistration',
  'createExtractorRegistry',
  'framatubeRegistration',
  'nasaRegistration',
  'parseFramatubeVideo',
  'parseTilvidsVideo',
  'tilvidsRegistration',
]);
assert.equal(registry.archiveRegistration.metadata.id, 'internet-archive');
assert.equal(registry.nasaRegistration.metadata.id, 'nasa-media');
const empty = registry.createExtractorRegistry([], { revision: 1, entries: [] });
assert.ok(empty.ok);
assert.equal(empty.value.reader.snapshot().resolve(url.value).error.code, 'UNREGISTERED_HOST');
await assert.rejects(import('@udm/extractors/dist/registry.js'), {
  code: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
});
console.log('PASS: registry public entrypoint and private implementation paths');

const routing = (await import('@udm/core')).createMediaRouter(empty.value.reader.snapshot(), {
  revision: 1,
  direct: [],
  providers: [],
});
assert.ok(routing.ok);
for (const name of ['media-router', 'routing-policy']) {
  await assert.rejects(import(`@udm/core/dist/${name}.js`), {
    code: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
  });
}
console.log('PASS: public media router and private route policy implementation');

for (const [name, exports] of [
  ['browser-engine', ['DYNAMIC_DEMO_URL', 'createOwnedBrowser']],
  [
    'media-engine',
    [
      'MAX_MEDIA_BYTES',
      'MAX_TRANSFER_BYTES',
      'createMp4StreamProbe',
      'formatLabel',
      'hasMp4Audio',
      'isClearDashTrack',
      'isDashPart',
      'isMpegTs',
      'normalizeFormats',
      'parseDashSplit',
      'parseDashVod',
      'parseHlsMaster',
      'parseHlsVod',
      'probeMp4',
    ],
  ],
  ['media-processor', ['mergeDash', 'remuxTs']],
  [
    'download-engine',
    [
      'describeMedia',
      'describeRangedMedia',
      'downloadRangedTo',
      'downloadVerified',
      'hash',
      'readRangedMedia',
    ],
  ],
]) {
  const entry = await import(`@udm/${name}`);
  assert.deepEqual(Object.keys(entry), exports);
  await assert.rejects(import(`@udm/${name}/src/index.mjs`), {
    code: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
  });
}
console.log('PASS: bounded engine public entrypoints and private paths');
