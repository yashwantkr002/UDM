import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { ok } from '@udm/contracts';
import { createMediaService, hash } from '../src/media.mjs';
test('installed FFmpeg: owned MPEG-TS HLS manifest remuxes to reproducible MP4, static DASH assembles real fMP4', {
  timeout: 30000,
}, async () => {
  const executable = process.env.UDM_FFMPEG_EXECUTABLE;
  assert.ok(executable);
  const ts = execFileSync(
    executable,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=c=blue:s=320x240:r=10:d=1',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-f',
      'mpegts',
      'pipe:1',
    ],
    { maxBuffer: 1024 * 1024 },
  );
  const url = 'https://media.example/video.m3u8',
    seg = 'https://media.example/seg.ts';
  const context = () => ({
    operationId: randomUUID(),
    startedAt: new Date().toISOString(),
    deadlineAt: new Date(Date.now() + 20000).toISOString(),
  });
  const signal = new AbortController().signal;
  const media = createMediaService(
    { streams: [{ type: 'hls', url, parts: [seg] }], ffmpegExecutable: executable },
    {
      createReader: () =>
        ok({
          async read(source) {
            return ok(
              source === url
                ? {
                    status: 200,
                    contentType: 'application/vnd.apple.mpegurl',
                    body: Buffer.from(
                      '#EXTM3U\n#EXT-X-TARGETDURATION:1\n#EXTINF:1,\nseg.ts\n#EXT-X-ENDLIST\n',
                    ),
                  }
                : { status: 200, contentType: 'video/mp2t', body: ts },
            );
          },
        }),
    },
  );
  const result = await media.inspect(url, context(), signal);
  assert.ok(result.ok, result.error?.code);
  const selected = result.value.formats[0];
  assert.equal(selected.height, 240);
  const actual = await media.download(selected, context(), signal);
  assert.ok(actual.ok, actual.error?.code);
  assert.equal(hash(actual.value), selected.digest);
  const buffer = actual.value;
  let offset = 0;
  while (offset < buffer.length && buffer.toString('ascii', offset + 4, offset + 8) !== 'moof')
    offset += buffer.readUInt32BE(offset);
  assert.ok(offset > 0 && offset < buffer.length);
  const dash = 'https://media.example/demo.mpd',
    initialization = 'https://media.example/init.mp4',
    segment = 'https://media.example/chunk.m4s';
  const xml =
    '<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static"><Period><AdaptationSet mimeType="video/mp4"><Representation><SegmentList><Initialization sourceURL="init.mp4"/><SegmentURL media="chunk.m4s"/></SegmentList></Representation></AdaptationSet></Period></MPD>';
  const dashMedia = createMediaService(
    { streams: [{ type: 'dash', url: dash, parts: [initialization, segment] }] },
    {
      createReader: () =>
        ok({
          async read(source) {
            return ok(
              source === dash
                ? { status: 200, contentType: 'application/dash+xml', body: Buffer.from(xml) }
                : {
                    status: 200,
                    contentType: 'video/mp4',
                    body:
                      source === initialization
                        ? buffer.subarray(0, offset)
                        : buffer.subarray(offset),
                  },
            );
          },
        }),
    },
  );
  const dashResult = await dashMedia.inspect(dash, context(), signal);
  assert.ok(dashResult.ok, dashResult.error?.code);
  const dashFile = await dashMedia.download(dashResult.value.formats[0], context(), signal);
  assert.ok(dashFile.ok, dashFile.error?.code);
  assert.deepEqual(dashFile.value, buffer);
});
