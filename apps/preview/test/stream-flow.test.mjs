import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ok, err } from '@udm/contracts';
import {
  parseHlsVod,
  parseDashVod,
  parseHlsMaster,
  parseDashSplit,
  createMp4StreamProbe,
  MAX_MEDIA_BYTES,
  MAX_TRANSFER_BYTES,
} from '@udm/media-engine';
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

test('streaming MP4 inspection handles large payload and split top-level headers without buffered download', async () => {
  // Position the next 8-byte header across a range boundary, with moov after it.
  const firstBox = mp4.readUInt32BE(0);
  const freeSize = 10 * 4194304 - firstBox - 4;
  const free = Buffer.alloc(freeSize);
  free.writeUInt32BE(freeSize);
  free.write('free', 4);
  const bytes = Buffer.concat([mp4.subarray(0, firstBox), free, mp4.subarray(firstBox)]);
  assert.ok(bytes.length > MAX_MEDIA_BYTES);
  const url = 'https://media.example/large-streamed.mp4';
  const ranges = [];
  const media = createMediaService(
    { urls: [url] },
    {
      createReader: () =>
        ok({
          async read() {
            return err({ code: 'RESPONSE_LIMIT' });
          },
          async readRange(_url, _op, _signal, range) {
            ranges.push(range);
            const end = Math.min(range.end, bytes.length - 1);
            return ok({
              status: 206,
              contentType: 'video/mp4',
              body: bytes.subarray(range.start, end + 1),
              range: { start: range.start, end, total: bytes.length, etag: '"large-v1"' },
            });
          },
        }),
    },
  );
  const inspected = await media.inspect(url, context(), signal());
  assert.ok(inspected.ok, inspected.error?.code);
  const selection = inspected.value.formats[0];
  assert.equal(selection.height, 480);
  assert.equal(selection.bytes, bytes.length);
  assert.equal(selection.digest, hash(bytes));
  assert.equal((await media.download(selection, context(), signal())).error.code, 'RESPONSE_LIMIT');
  ranges.length = 0;
  let written = 0;
  const download = await media.downloadTo(selection, context(), signal(), async (chunk, start) => {
    assert.ok(chunk.length <= 4194304);
    assert.equal(start, written);
    assert.deepEqual(chunk, bytes.subarray(start, start + chunk.length));
    written += chunk.length;
  });
  assert.ok(download.ok);
  assert.equal(written, bytes.length);
  assert.ok(ranges.slice(1).every((r) => r.etag === '"large-v1"'));
});

test('HLS master exposes measured approved variants, rejects rogue children and revalidates parent on download', async () => {
  const master = 'https://media.example/master.m3u8';
  const low = 'https://media.example/low.m3u8',
    high = 'https://media.example/high.m3u8';
  const lowPart = 'https://media.example/low.ts',
    highPart = 'https://media.example/high.ts';
  const highMp4 = Buffer.from(variants[1].base64, 'base64');
  const lowTs = Buffer.from(ts),
    highTs = Buffer.from(ts);
  highTs[10] = 1;
  const calls = [];
  let changed = false,
    rogue = false;
  const leaf = (part) =>
    Buffer.from(`#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXTINF:1,\n${part}\n#EXT-X-ENDLIST\n`);
  const masterText = () =>
    Buffer.from(
      '#EXTM3U\n#EXT-X-VERSION:3\n' +
        '#EXT-X-STREAM-INF:BANDWIDTH=500000,RESOLUTION=3840x2160,CODECS="avc1.64001f,mp4a.40.2"\n' +
        (rogue ? 'evil.m3u8\n' : 'low.m3u8\n') +
        (changed ? '' : '#EXT-X-STREAM-INF:BANDWIDTH=1000000,RESOLUTION=1280x720\nhigh.m3u8\n'),
    );
  const media = createMediaService(
    {
      streams: [
        {
          type: 'hls-master',
          url: master,
          variants: [
            { url: low, parts: [lowPart] },
            { url: high, parts: [highPart] },
          ],
        },
      ],
    },
    {
      createReader({ approvedUrls }) {
        return ok({
          async read(url) {
            assert.ok(approvedUrls.includes(url));
            calls.push(url);
            const body =
              url === master
                ? masterText()
                : url === low
                  ? leaf('low.ts')
                  : url === high
                    ? leaf('high.ts')
                    : url === lowPart
                      ? lowTs
                      : highTs;
            return ok({
              status: 200,
              contentType: url.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : 'video/mp2t',
              body,
            });
          },
        });
      },
      async remux(input) {
        return ok(input[10] ? highMp4 : mp4);
      },
    },
  );
  const result = await media.inspect(master, context(), signal());
  assert.ok(result.ok, result.error?.code);
  // Fake declared 2160p is ignored; actual verified MP4 determines the label.
  assert.deepEqual(
    result.value.formats.map((f) => f.height),
    [480, 720],
  );
  const highSelection = result.value.formats[1];
  assert.equal(highSelection.source, high);
  const fetched = await media.download(highSelection, context(), signal());
  assert.ok(fetched.ok);
  assert.deepEqual(fetched.value, highMp4);
  assert.equal((await media.inspect(high, context(), signal())).ok, false);
  changed = true;
  calls.length = 0;
  assert.equal((await media.download(highSelection, context(), signal())).ok, false);
  assert.deepEqual(calls, [master]);
  changed = false;
  rogue = true;
  calls.length = 0;
  assert.equal((await media.inspect(master, context(), signal())).ok, false);
  assert.deepEqual(calls, [master]);
});

test('boundaries: incremental MP4, unsupported master tags and split manifest ambiguity', () => {
  const scanner = createMp4StreamProbe(mp4.length);
  for (let i = 0; i < mp4.length; i += 7) assert.equal(scanner.push(mp4.subarray(i, i + 7)), true);
  assert.equal(scanner.finish().height, 480);
  assert.equal(createMp4StreamProbe(MAX_TRANSFER_BYTES + 1), null);
  const truncated = createMp4StreamProbe(mp4.length);
  assert.equal(truncated.push(mp4.subarray(0, mp4.length - 1)), true);
  assert.equal(truncated.finish(), null);
  const malformed = Buffer.from(mp4);
  malformed.writeUInt32BE(0);
  assert.equal(createMp4StreamProbe(malformed.length).push(malformed), false);
  const leaf = 'https://media.example/leaf.m3u8';
  for (const tag of [
    '#EXT-X-KEY:METHOD=AES-128,URI="key"',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a"',
    '#EXT-X-STREAM-INF:BANDWIDTH=1,AUDIO="a"',
  ]) {
    assert.equal(
      parseHlsMaster(Buffer.from(`#EXTM3U\n${tag}\nleaf.m3u8\n`), hls, new Set([leaf])),
      null,
    );
  }
  const audioInit = 'https://media.example/audio-init.mp4',
    audioPart = 'https://media.example/audio.m4s';
  const audio =
    '<AdaptationSet mimeType="audio/mp4"><Representation><SegmentList><Initialization sourceURL="audio-init.mp4"/><SegmentURL media="audio.m4s"/></SegmentList></Representation></AdaptationSet>';
  const split = mpd.toString().replace('</Period>', `${audio}</Period>`);
  const allowed = new Set([init, part, audioInit, audioPart]);
  assert.deepEqual(parseDashSplit(Buffer.from(split), dash, allowed), {
    video: [init, part],
    audio: [audioInit, audioPart],
  });
  assert.equal(parseDashVod(Buffer.from(split), dash, allowed), null);
  assert.equal(
    parseDashSplit(Buffer.from(split.replace('</Period>', `${audio}</Period>`)), dash, allowed),
    null,
  );
  assert.equal(
    parseDashSplit(
      Buffer.from(split.replace('sourceURL="audio-init.mp4"', 'sourceURL="init.mp4"')),
      dash,
      allowed,
    ),
    null,
  );
  assert.equal(
    parseDashSplit(
      Buffer.from(
        split.replace('mimeType="audio/mp4"', 'mimeType="audio/mp4" contentType="video"'),
      ),
      dash,
      allowed,
    ),
    null,
  );
});

test('Framatube is a dedicated exact-policy route and checks the download permission again before transfer', async () => {
  const id = '9c9de5e8-0a1e-484a-b099-e80766180a6d';
  const page = `https://framatube.org/videos/watch/${id}`;
  const endpoint = `https://framatube.org/api/v1/videos/${id}`;
  const file = 'https://framatube.org/static/webseed/owned-file.mp4';
  let allowed = true;
  const calls = [];
  const media = createMediaService(
    { sites: [{ url: page, mediaUrls: [file] }] },
    {
      createReader({ approvedUrls }) {
        assert.deepEqual(new Set(approvedUrls), new Set([endpoint, file]));
        return ok({
          async read(url) {
            calls.push(url);
            return url === endpoint
              ? ok({
                  status: 200,
                  contentType: 'application/json',
                  body: Buffer.from(
                    JSON.stringify({
                      uuid: id,
                      name: 'Owned sample',
                      isLocal: true,
                      isLive: false,
                      downloadEnabled: allowed,
                      privacy: { id: 1 },
                      state: { id: 1 },
                      files: [{ fileUrl: file, size: mp4.length, hasVideo: true }],
                    }),
                  ),
                })
              : ok({ status: 200, contentType: 'video/mp4', body: mp4 });
          },
        });
      },
    },
  );
  const inspected = await media.inspect(page, context(), signal());
  assert.ok(inspected.ok, inspected.error?.code);
  assert.equal(inspected.value.route, 'site');
  assert.equal(inspected.value.formats[0].height, variants[0].height);
  assert.equal((await media.inspect(file, context(), signal())).ok, false);
  const selected = inspected.value.formats[0];
  calls.length = 0;
  assert.ok((await media.download(selected, context(), signal())).ok);
  assert.deepEqual(calls, [endpoint, file]);
  allowed = false;
  calls.length = 0;
  assert.equal((await media.download(selected, context(), signal())).ok, false);
  assert.deepEqual(calls, [endpoint]);
  assert.equal((await media.inspect(page, context(), signal())).ok, false);
});

test('stream scanner handles exact 2 GiB logical MP4 using a reused 4 MiB buffer', () => {
  const total = 2147483648;
  assert.equal(MAX_TRANSFER_BYTES, total);
  assert.equal(createMp4StreamProbe(total + 1), null);
  const scanner = createMp4StreamProbe(total);
  const header = Buffer.alloc(8);
  header.writeUInt32BE(total - mp4.length);
  header.write('free', 4);
  assert.ok(scanner.push(mp4));
  assert.ok(scanner.push(header));
  const chunk = Buffer.alloc(4194304);
  for (let remaining = total - mp4.length - 8; remaining > 0; remaining -= chunk.length)
    assert.ok(scanner.push(chunk.subarray(0, Math.min(chunk.length, remaining))));
  assert.equal(scanner.finish().height, variants[0].height);
});

test('TILvids is a dedicated exact-policy route and checks the download permission again before transfer', async () => {
  const id = '9c9de5e8-0a1e-484a-b099-e80766180a6d';
  const page = `https://tilvids.com/videos/watch/${id}`;
  const endpoint = `https://tilvids.com/api/v1/videos/${id}`;
  const file = 'https://tilvids.com/static/webseed/owned-file.mp4';
  let allowed = true;
  const calls = [];
  const media = createMediaService(
    { sites: [{ url: page, mediaUrls: [file] }] },
    {
      createReader({ approvedUrls }) {
        assert.deepEqual(new Set(approvedUrls), new Set([endpoint, file]));
        return ok({
          async read(url) {
            calls.push(url);
            return url === endpoint
              ? ok({
                  status: 200,
                  contentType: 'application/json',
                  body: Buffer.from(
                    JSON.stringify({
                      uuid: id,
                      name: 'Owned sample',
                      isLocal: true,
                      isLive: false,
                      downloadEnabled: allowed,
                      privacy: { id: 1 },
                      state: { id: 1 },
                      files: [{ fileUrl: file, size: mp4.length, hasVideo: true }],
                    }),
                  ),
                })
              : ok({ status: 200, contentType: 'video/mp4', body: mp4 });
          },
        });
      },
    },
  );
  const inspected = await media.inspect(page, context(), signal());
  assert.ok(inspected.ok, inspected.error?.code);
  assert.equal(inspected.value.route, 'site');
  assert.equal(inspected.value.formats[0].height, variants[0].height);
  assert.equal((await media.inspect(file, context(), signal())).ok, false);
  const selected = inspected.value.formats[0];
  calls.length = 0;
  assert.ok((await media.download(selected, context(), signal())).ok);
  assert.deepEqual(calls, [endpoint, file]);
  allowed = false;
  calls.length = 0;
  assert.equal((await media.download(selected, context(), signal())).ok, false);
  assert.deepEqual(calls, [endpoint]);
  assert.equal((await media.inspect(page, context(), signal())).ok, false);
});
