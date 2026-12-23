import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ok, err } from '@udm/contracts';
import { parseHlsVod, parseDashVod, MAX_MEDIA_BYTES } from '@udm/media-engine';
import { createMediaService, hash } from '../src/media.mjs';
import { readRangedMedia } from '@udm/download-engine';
const variants = JSON.parse(
  readFileSync(new URL('../fixtures/demo.json', import.meta.url), 'utf8'),
);
const mp4 = Buffer.from(variants[0].base64, 'base64');
const dashFixture = JSON.parse(
  readFileSync(new URL('../fixtures/dash.json', import.meta.url), 'utf8'),
);
const ts = Buffer.alloc(188 * 4);
for (let i = 0; i < ts.length; i += 188) ts[i] = 0x47;
const context = () => ({
  operationId: randomUUID(),
  startedAt: new Date().toISOString(),
  deadlineAt: new Date(Date.now() + 30000).toISOString(),
});
const signal = () => new AbortController().signal;
const hls = 'https://media.example/video.m3u8',
  segment = 'https://media.example/seg.ts';
const dash = 'https://media.example/file.mpd',
  init = 'https://media.example/init.mp4',
  part = 'https://media.example/part.m4s';
const playlist = Buffer.from(
  '#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXTINF:1.0,\nseg.ts\n#EXT-X-ENDLIST\n',
);
const mpd = Buffer.from(
  '<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static"><Period><AdaptationSet mimeType="video/mp4"><Representation id="one"><SegmentList><Initialization sourceURL="init.mp4"/><SegmentURL media="part.m4s"/></SegmentList></Representation></AdaptationSet></Period></MPD>',
);

test('manifest parser denies unapproved and unsupported streams before segment access', () => {
  assert.deepEqual(parseHlsVod(playlist, hls, new Set([segment])), [segment]);
  for (const input of [
    playlist.toString().replace('#EXT-X-ENDLIST', ''),
    playlist.toString().replace('seg.ts', 'https://evil.example/seg.ts'),
    playlist
      .toString()
      .replace('#EXTINF:1.0,', '#EXT-X-KEY:METHOD=AES-128,URI="key"\n#EXTINF:1.0,'),
    playlist.toString().replace('#EXTINF:1.0,', '#EXT-X-BYTERANGE:100@0\n#EXTINF:1.0,'),
    '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=10\nother.m3u8\n',
  ])
    assert.equal(parseHlsVod(Buffer.from(input), hls, new Set([segment])), null);
  assert.deepEqual(parseDashVod(mpd, dash, new Set([init, part])), [init, part]);
  for (const input of [
    mpd.toString().replace('type="static"', 'type="dynamic"'),
    mpd.toString().replace('<SegmentList>', '<ContentProtection/><SegmentList>'),
    mpd.toString().replace('part.m4s', 'https://evil.example/part.m4s'),
    mpd.toString().replace('<SegmentList>', '<SegmentTemplate>'),
    `<!DOCTYPE MPD [<!ENTITY x SYSTEM "file:///etc/passwd">]>${mpd.toString()}`,
  ])
    assert.equal(parseDashVod(Buffer.from(input), dash, new Set([init, part])), null);
});

test('exact manifest routes produce selected immutable MP4, block unapproved parts and no fallback', async () => {
  const calls = [];
  let changed = false;
  const body = new Map([
    [hls, ['application/vnd.apple.mpegurl', playlist]],
    [segment, ['video/mp2t', ts]],
    [dash, ['application/dash+xml', mpd]],
    [init, ['video/mp4', Buffer.from(dashFixture.init, 'base64')]],
    [part, ['application/octet-stream', Buffer.from(dashFixture.segment, 'base64')]],
  ]);
  const media = createMediaService(
    {
      streams: [
        { url: hls, type: 'hls', parts: [segment] },
        { url: dash, type: 'dash', parts: [init, part] },
      ],
    },
    {
      createReader({ approvedUrls }) {
        return ok({
          async read(url) {
            assert.ok(approvedUrls.includes(url));
            calls.push(url);
            const [contentType, bytes] = body.get(url);
            return ok({
              status: 200,
              contentType,
              body:
                changed && url === hls
                  ? Buffer.from(playlist.toString().replace('seg.ts', 'not-allowed.ts'))
                  : bytes,
            });
          },
        });
      },
      async remux(bytes) {
        assert.deepEqual(bytes, ts);
        return ok(mp4);
      },
    },
  );
  for (const url of [hls, dash]) {
    const result = await media.inspect(url, context(), signal());
    assert.ok(result.ok, result.error?.code);
    assert.equal(result.value.route, 'direct');
    const selection = result.value.formats[0];
    assert.equal(selection.height, url === dash ? 240 : 480);
    const downloaded = await media.download(selection, context(), signal());
    assert.ok(downloaded.ok);
    assert.equal(hash(downloaded.value), selection.digest);
  }
  assert.equal((await media.inspect(segment, context(), signal())).ok, false);
  changed = true;
  const before = calls.length;
  assert.equal((await media.inspect(hls, context(), signal())).ok, false);
  assert.deepEqual(calls.slice(before), [hls]);
});

test('large MP4 uses ordered strong-validator ranges and exact full hash; rejects changed source', async () => {
  const free = Buffer.alloc(8_388_608);
  free.writeUInt32BE(free.length);
  free.write('free', 4);
  const bytes = Buffer.concat([mp4, free]);
  const url = 'https://media.example/large.mp4';
  let changed = false,
    requests = [];
  const readRange = async (_url, _ctx, _sig, range) => {
    requests.push(range);
    const end = Math.min(range.end, bytes.length - 1);
    return ok({
      status: 206,
      contentType: 'video/mp4',
      body: bytes.subarray(range.start, end + 1),
      range: {
        start: range.start,
        end,
        total: bytes.length,
        etag: changed && range.start > 0 ? '"changed"' : '"same"',
      },
    });
  };
  const media = createMediaService(
    { urls: [url] },
    { createReader: () => ok({ read: async () => err({ code: 'RESPONSE_LIMIT' }), readRange }) },
  );
  const result = await media.inspect(url, context(), signal());
  assert.ok(result.ok, result.error?.code);
  assert.equal(result.value.formats[0].bytes, bytes.length);
  assert.equal(result.value.formats[0].digest, hash(bytes));
  assert.deepEqual(
    requests.map((r) => r.start),
    [0, 4194304, 8388608],
  );
  assert.equal(requests[1].etag, '"same"');
  const download = await media.download(result.value.formats[0], context(), signal());
  assert.ok(download.ok);
  assert.deepEqual(download.value, bytes);
  changed = true;
  assert.equal((await media.download(result.value.formats[0], context(), signal())).ok, false);
  const excessive = await readRangedMedia(
    async () =>
      ok({
        status: 206,
        contentType: 'video/mp4',
        body: Buffer.alloc(1),
        range: { start: 0, end: 0, total: MAX_MEDIA_BYTES + 1, etag: '"x"' },
      }),
    signal(),
  );
  assert.equal(excessive.ok, false);
});
