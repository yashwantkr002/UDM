import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ok } from '@udm/contracts';
import { analyzeUrl } from '@udm/core';
import { createMediaService, DYNAMIC_DEMO_URL } from '../src/media.mjs';

const variants = JSON.parse(
  readFileSync(new URL('../fixtures/demo.json', import.meta.url), 'utf8'),
);
const nasa = 'https://images.nasa.gov/details/sample';
const nasaAsset = 'https://images-assets.nasa.gov/video/sample/sample~orig.mp4';
const nasaUnapproved = 'https://images-assets.nasa.gov/video/sample/unapproved.mp4';
const archive = 'https://archive.org/details/sample';
const archiveAsset = 'https://ia123.us.archive.org/12/items/sample/sample.mp4';
const contexts = () => ({
  operationId: randomUUID(),
  startedAt: new Date().toISOString(),
  deadlineAt: new Date(Date.now() + 10000).toISOString(),
});

test('dedicated real-site API shapes, exact asset authorization, measured quality and immutable download', async () => {
  const calls = [];
  const guards = [];
  let changed = false;
  const media = createMediaService(
    {
      sites: [
        { url: nasa, mediaUrls: [nasaAsset] },
        { url: archive, mediaUrls: [archiveAsset] },
      ],
    },
    {
      createReader({ approvedUrls }) {
        const allowed = new Set(approvedUrls);
        return ok({
          async read(url, _operation, _signal, guard) {
            assert.ok(allowed.has(url));
            if (guard) {
              assert.ok(guard.allows(analyzeUrl(url).value));
              guards.push([guard, url]);
            }
            calls.push(url);
            let payload;
            if (url === 'https://images-api.nasa.gov/asset/sample')
              payload = { collection: { items: [{ href: nasaUnapproved }, { href: nasaAsset }] } };
            if (url === 'https://archive.org/metadata/sample')
              payload = {
                metadata: { identifier: 'sample', mediatype: 'movies' },
                d1: 'ia123.us.archive.org',
                dir: '/12/items/sample',
                files: [{ name: 'sample.mp4', size: '10000' }],
              };
            return ok(
              payload
                ? {
                    status: 200,
                    contentType: 'application/json',
                    body: Buffer.from(JSON.stringify(payload)),
                  }
                : {
                    status: 200,
                    contentType: 'video/mp4',
                    body: Buffer.from(variants[changed ? 1 : 0].base64, 'base64'),
                  },
            );
          },
        });
      },
    },
  );
  const signal = new AbortController().signal;
  for (const site of [nasa, archive]) {
    const result = await media.inspect(site, contexts(), signal);
    assert.ok(result.ok, result.error?.code);
    assert.equal(result.value.route, 'site');
    assert.equal(result.value.formats.length, 1);
    const format = result.value.formats[0];
    assert.equal(format.height, 480);
    assert.equal(format.label, '480p');
    const downloaded = await media.download(format, contexts(), signal);
    assert.ok(downloaded.ok);
    changed = true;
    assert.equal((await media.download(format, contexts(), signal)).error.code, 'SOURCE_CHANGED');
    changed = false;
  }
  assert.equal(calls.includes(nasaUnapproved), false);
  assert.ok(guards.every(([guard, url]) => !guard.allows(analyzeUrl(url).value)));
  const before = calls.length;
  assert.equal(
    (await media.inspect('https://images.nasa.gov/details/other', contexts(), signal)).ok,
    false,
  );
  assert.equal((await media.inspect(nasaAsset, contexts(), signal)).ok, false);
  assert.equal(calls.length, before);
});

test('dynamic site consumes bounded scoped browser observation; unconfigured real browser fails closed', async () => {
  const signal = new AbortController().signal;
  assert.equal(
    (await createMediaService().inspect(DYNAMIC_DEMO_URL, contexts(), signal)).error.code,
    'BROWSER_UNAVAILABLE',
  );
  const media = createMediaService(
    {},
    {
      createBrowser() {
        return {
          revoke() {},
          async withSession(callback) {
            await callback({
              async navigate(url) {
                assert.equal(url, DYNAMIC_DEMO_URL);
                return ok(undefined);
              },
              async waitFor(id) {
                assert.equal(id, 'udm-ready');
                return ok(undefined);
              },
              async readObservation(id) {
                assert.equal(id, 'udm-ready');
                return ok(
                  JSON.stringify(
                    variants.map((v) => ({
                      id: v.id,
                      source: `https://demo.udm.example/media/${v.id}.mp4`,
                    })),
                  ),
                );
              },
            });
            return ok(undefined);
          },
        };
      },
    },
  );
  const result = await media.inspect(DYNAMIC_DEMO_URL, contexts(), signal);
  assert.ok(result.ok, result.error?.code);
  assert.deepEqual(
    result.value.formats.map((f) => f.height),
    [480, 720, 1080],
  );
});
