import assert from 'node:assert/strict';
import { test } from 'vitest';
import { ok } from '@udm/contracts';
import { analyzeUrl, ExtractionScope, extractionFailure } from '@udm/core';
import { createExtractorRegistry, archiveRegistration, nasaRegistration } from '@udm/extractors';

const registry = createExtractorRegistry([archiveRegistration, nasaRegistration], {
  revision: 1,
  entries: [archiveRegistration, nasaRegistration].map((r) => ({
    extractorId: r.metadata.id,
    status: 'enabled',
    priority: 1,
  })),
});
assert.ok(registry.ok);
const encoder = new TextEncoder();
const archive = 'https://archive.org/details/sample';
const nasa = 'https://images.nasa.gov/details/sample';
const metadata = { identifier: 'sample', mediatype: 'movies', title: 'Sample title' };
const goodArchive = {
  metadata,
  d1: 'ia123.us.archive.org',
  dir: '/12/items/sample',
  files: [{ name: 'sample.mp4', size: '7000' }],
};
const nasaFile = 'https://images-assets.nasa.gov/video/sample/sample~orig.mp4';
const goodNasa = { collection: { items: [{ href: nasaFile }] } };
async function run(page: string, payload: unknown, status = 200, failed = false) {
  const url = analyzeUrl(page);
  assert.ok(url.ok);
  const selected = registry.value.reader.snapshot().resolve(url.value);
  assert.ok(selected.ok);
  const controller = new AbortController();
  const request = { url: url.value, strategy: 'static' as const };
  const scope = new ExtractionScope(
    { extractorId: selected.value.extractor.metadata.id, requestUrl: page, strategy: 'static' },
    {
      operation: {
        operationId: '12345678-1234-4abc-8abc-123456789abc',
        startedAt: new Date(Date.now() - 10).toISOString(),
        deadlineAt: new Date(Date.now() + 5000).toISOString(),
      },
      clock: { now: () => new Date() },
      signal: controller.signal,
      logger: { event() {} },
      revoke() {},
      network: {
        async request(input) {
          assert.equal(
            input.requestUrl,
            page === nasa
              ? 'https://images-api.nasa.gov/asset/sample'
              : 'https://archive.org/metadata/sample',
          );
          return failed
            ? extractionFailure('NETWORK_FAILED')
            : ok({
                status,
                body:
                  payload instanceof Uint8Array ? payload : encoder.encode(JSON.stringify(payload)),
              });
        },
      },
    },
  );
  return selected.value.extractor.extract(request, scope);
}

test('NASA API candidate parser restricts item IDs, media types, duplicate and invalid URLs', async () => {
  const result = await run(nasa, {
    collection: {
      items: [
        null,
        {},
        { href: 'https://invalid.example/video/sample/a.mp4' },
        { href: 'https://images-assets.nasa.gov/video/sample/other.jpg' },
        { href: nasaFile },
        { href: nasaFile },
      ],
    },
  });
  assert.ok(result.ok);
  assert.equal(result.value.formats.length, 1);
  assert.deepEqual(result.value.formats[0]?.source, { type: 'direct', url: nasaFile });
  for (const payload of [
    null,
    {},
    { collection: { items: Array(257).fill({}) } },
    { collection: { items: [{ href: 'http://images-assets.nasa.gov/video/sample/file.mp4' }] } },
    new Uint8Array([255]),
    new Uint8Array(1048577),
  ]) {
    assert.equal((await run(nasa, payload)).ok, false);
  }
  assert.equal((await run(nasa, goodNasa, 404)).ok, false);
  assert.equal((await run(nasa, goodNasa, 200, true)).ok, false);
});

test('Archive candidates require matching public item, qualified server path and bounded public MP4 names', async () => {
  const response = await run(archive, {
    ...goodArchive,
    files: [
      null,
      {},
      { name: 'x.webm', size: '7' },
      { name: 'private.mp4', private: true, size: '7' },
      { name: 'big.mp4', size: '8388609' },
      { name: 'zero.mp4', size: '0' },
      { name: 'missing-size.mp4' },
      { name: 'sample clip.mp4', size: '7000' },
      { name: 'sample clip.mp4', size: '7000' },
    ],
  });
  assert.ok(response.ok);
  assert.equal(response.value.title, 'Sample title');
  assert.deepEqual(response.value.formats[0]?.source, {
    type: 'direct',
    url: 'https://ia123.us.archive.org/12/items/sample/sample%20clip.mp4',
  });
  assert.equal(response.value.formats.length, 1);
  const noTitle = await run(archive, { ...goodArchive, metadata: { ...metadata, title: '' } });
  assert.ok(noTitle.ok);
  assert.equal(noTitle.value.title, 'Archive sample');
  for (const payload of [
    null,
    {},
    { ...goodArchive, metadata: { ...metadata, identifier: 'other' } },
    { ...goodArchive, metadata: { ...metadata, mediatype: 'audio' } },
    { ...goodArchive, metadata: { ...metadata, access_restricted_item: true } },
    { ...goodArchive, is_dark: true },
    { ...goodArchive, files: null },
    { ...goodArchive, files: Array(257).fill({}) },
    { ...goodArchive, d1: null },
    { ...goodArchive, d1: 'private.example' },
    { ...goodArchive, dir: null },
    { ...goodArchive, dir: '/bad' },
    { ...goodArchive, dir: '/12/items/sample/extra' },
    { ...goodArchive, dir: '/12/items/other' },
    { ...goodArchive, files: [] },
    new Uint8Array([255]),
    new Uint8Array(1048577),
  ]) {
    assert.equal((await run(archive, payload)).ok, false);
  }
  assert.equal((await run(archive, goodArchive, 404)).ok, false);
  assert.equal((await run(archive, goodArchive, 200, true)).ok, false);
});
