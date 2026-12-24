import assert from 'node:assert/strict';
import { test } from 'vitest';
import { ok } from '@udm/contracts';
import { analyzeUrl, ExtractionScope, extractionFailure } from '@udm/core';
import {
  createExtractorRegistry,
  archiveRegistration,
  nasaRegistration,
  framatubeRegistration,
  parseFramatubeVideo,
  tilvidsRegistration,
  parseTilvidsVideo,
} from '@udm/extractors';

const registry = createExtractorRegistry(
  [archiveRegistration, nasaRegistration, framatubeRegistration, tilvidsRegistration],
  {
    revision: 1,
    entries: [
      archiveRegistration,
      nasaRegistration,
      framatubeRegistration,
      tilvidsRegistration,
    ].map((r) => ({
      extractorId: r.metadata.id,
      status: 'enabled',
      priority: 1,
    })),
  },
);
assert.ok(registry.ok);
const encoder = new TextEncoder();
const archive = 'https://archive.org/details/sample';
const nasa = 'https://images.nasa.gov/details/sample';
const framaId = '9c9de5e8-0a1e-484a-b099-e80766180a6d';
const frama = `https://framatube.org/videos/watch/${framaId}`;
const til = `https://tilvids.com/videos/watch/${framaId}`;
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
              : page === frama
                ? `https://framatube.org/api/v1/videos/${framaId}`
                : page === til
                  ? `https://tilvids.com/api/v1/videos/${framaId}`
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
      { name: 'big.mp4', size: '2147483649' },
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

test('Framatube parser requires public published local non-live download-enabled metadata', async () => {
  const file = 'https://framatube.org/static/webseed/owned.mp4';
  const payload = {
    uuid: framaId,
    name: 'Sample',
    isLocal: true,
    isLive: false,
    downloadEnabled: true,
    privacy: { id: 1 },
    state: { id: 1 },
    files: [{ fileUrl: file, size: 12345, hasVideo: true }],
  };
  const result = await run(frama, payload);
  assert.ok(result.ok);
  assert.deepEqual(result.value.formats[0]?.source, { type: 'direct', url: file });
  const bad = [
    null,
    {},
    { ...payload, uuid: 'other' },
    { ...payload, isLocal: false },
    { ...payload, isLive: true },
    { ...payload, downloadEnabled: false },
    { ...payload, privacy: { id: 2 } },
    { ...payload, state: { id: 2 } },
    { ...payload, files: [] },
    { ...payload, files: Array(33).fill({}) },
    { ...payload, files: [{ fileUrl: 'https://evil.example/static/webseed/owned.mp4', size: 10 }] },
    { ...payload, files: [{ fileUrl: file, size: 2147483649 }] },
    { ...payload, files: [{ fileUrl: file, size: 0 }] },
    { ...payload, files: [{ fileUrl: file, size: 100, hasVideo: false }] },
    { ...payload, files: [{ fileUrl: `${file}?token=secret`, size: 100 }] },
  ];
  for (const candidate of bad) assert.equal((await run(frama, candidate)).ok, false);
  assert.equal((await run(frama, payload, 404)).ok, false);
  assert.equal((await run(frama, payload, 200, true)).ok, false);
  assert.equal(parseFramatubeVideo('bad', encoder.encode(JSON.stringify(payload))), null);
  assert.equal(parseFramatubeVideo(framaId, new Uint8Array([255])), null);
  assert.equal(parseFramatubeVideo(framaId, new Uint8Array(1048577)), null);
  const fallback = await run(frama, {
    ...payload,
    name: '',
    files: [null, {}, payload.files[0], payload.files[0]],
  });
  assert.ok(fallback.ok);
  assert.equal(fallback.value.formats.length, 1);
  assert.equal(fallback.value.title, 'Framatube video');
});

test('Tilvids parser requires public published local non-live download-enabled metadata', async () => {
  const file = 'https://tilvids.com/static/webseed/owned.mp4';
  const payload = {
    uuid: framaId,
    name: 'Sample',
    isLocal: true,
    isLive: false,
    downloadEnabled: true,
    privacy: { id: 1 },
    state: { id: 1 },
    files: [{ fileUrl: file, size: 12345, hasVideo: true }],
  };
  const result = await run(til, payload);
  assert.ok(result.ok);
  assert.deepEqual(result.value.formats[0]?.source, { type: 'direct', url: file });
  const bad = [
    null,
    {},
    { ...payload, uuid: 'other' },
    { ...payload, isLocal: false },
    { ...payload, isLive: true },
    { ...payload, downloadEnabled: false },
    { ...payload, privacy: { id: 2 } },
    { ...payload, state: { id: 2 } },
    { ...payload, files: [] },
    { ...payload, files: Array(33).fill({}) },
    { ...payload, files: [{ fileUrl: 'https://evil.example/static/webseed/owned.mp4', size: 10 }] },
    { ...payload, files: [{ fileUrl: file, size: 2147483649 }] },
    { ...payload, files: [{ fileUrl: file, size: 0 }] },
    { ...payload, files: [{ fileUrl: file, size: 100, hasVideo: false }] },
    { ...payload, files: [{ fileUrl: `${file}?token=secret`, size: 100 }] },
  ];
  for (const candidate of bad) assert.equal((await run(til, candidate)).ok, false);
  assert.equal((await run(til, payload, 404)).ok, false);
  assert.equal((await run(til, payload, 200, true)).ok, false);
  assert.equal(parseTilvidsVideo('bad', encoder.encode(JSON.stringify(payload))), null);
  assert.equal(parseTilvidsVideo(framaId, new Uint8Array([255])), null);
  assert.equal(parseTilvidsVideo(framaId, new Uint8Array(1048577)), null);
  const fallback = await run(til, {
    ...payload,
    name: '',
    files: [null, {}, payload.files[0], payload.files[0]],
  });
  assert.ok(fallback.ok);
  assert.equal(fallback.value.formats.length, 1);
  assert.equal(fallback.value.title, 'TILvids video');
});
