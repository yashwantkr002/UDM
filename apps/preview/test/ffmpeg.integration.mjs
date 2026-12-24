import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { ok } from '@udm/contracts';
import { hasMp4Audio, isClearDashTrack } from '@udm/media-engine';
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

test('installed FFmpeg merges independent clear H.264 and AAC DASH fragments with both tracks and repeatable digest', {
  timeout: 30000,
}, async () => {
  const executable = process.env.UDM_FFMPEG_EXECUTABLE;
  assert.ok(executable);
  const fixture = (input, args) =>
    execFileSync(
      executable,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        input,
        ...args,
        '-movflags',
        '+frag_keyframe+empty_moov+default_base_moof',
        '-f',
        'mp4',
        'pipe:1',
      ],
      { maxBuffer: 1024 * 1024 },
    );
  const video = fixture('color=c=blue:s=320x240:r=10:d=1', [
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
  ]);
  const audio = fixture('sine=frequency=440:duration=1', ['-c:a', 'aac']);
  const split = (buffer) => {
    let offset = 0;
    while (offset < buffer.length && buffer.toString('ascii', offset + 4, offset + 8) !== 'moof')
      offset += buffer.readUInt32BE(offset);
    assert.ok(offset > 0 && offset < buffer.length);
    return [buffer.subarray(0, offset), buffer.subarray(offset)];
  };
  const [vi, vs] = split(video),
    [ai, as] = split(audio);
  assert.equal(isClearDashTrack(vi, 'video'), true);
  assert.equal(isClearDashTrack(ai, 'audio'), true);
  assert.equal(isClearDashTrack(ai, 'video'), false);
  const source = 'https://media.example/split.mpd';
  const urls = ['vi.mp4', 'vs.m4s', 'ai.mp4', 'as.m4s'].map((x) => new URL(x, source).href);
  const node = (type, initial, segment) =>
    `<AdaptationSet mimeType="${type}/mp4"><Representation><SegmentList><Initialization sourceURL="${initial}"/><SegmentURL media="${segment}"/></SegmentList></Representation></AdaptationSet>`;
  const manifest = Buffer.from(
    `<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static"><Period>${node('video', 'vi.mp4', 'vs.m4s')}${node('audio', 'ai.mp4', 'as.m4s')}</Period></MPD>`,
  );
  const bodies = new Map([[source, manifest], ...[vi, vs, ai, as].map((x, i) => [urls[i], x])]);
  const media = createMediaService(
    { streams: [{ type: 'dash', url: source, parts: urls }], ffmpegExecutable: executable },
    {
      createReader: () =>
        ok({
          async read(url) {
            assert.ok(bodies.has(url));
            return ok({
              status: 200,
              contentType: url === source ? 'application/dash+xml' : 'application/mp4',
              body: bodies.get(url),
            });
          },
        }),
    },
  );
  const context = () => ({
    operationId: randomUUID(),
    startedAt: new Date().toISOString(),
    deadlineAt: new Date(Date.now() + 20000).toISOString(),
  });
  const signal = new AbortController().signal;
  const result = await media.inspect(source, context(), signal);
  assert.ok(result.ok, result.error?.code);
  const selected = result.value.formats[0];
  assert.equal(selected.height, 240);
  const output = await media.download(selected, context(), signal);
  assert.ok(output.ok, output.error?.code);
  assert.equal(hash(output.value), selected.digest);
  assert.equal(hasMp4Audio(output.value), true);
});

test('installed FFmpeg exposes measured HLS master qualities and downloads the selected child', {
  timeout: 30000,
}, async () => {
  const executable = process.env.UDM_FFMPEG_EXECUTABLE;
  assert.ok(executable);
  const url = 'https://media.example/master.m3u8';
  const variants = [240, 360].map((height) => ({
    url: new URL(`${height}.m3u8`, url).href,
    parts: [new URL(`${height}.ts`, url).href],
  }));
  const bodies = new Map([
    [
      url,
      {
        contentType: 'application/vnd.apple.mpegurl',
        body: Buffer.from(
          '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=200000,RESOLUTION=320x240\n240.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=400000,RESOLUTION=640x360\n360.m3u8\n',
        ),
      },
    ],
  ]);
  for (const [i, height] of [240, 360].entries()) {
    const variant = variants[i];
    const ts = execFileSync(
      executable,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        `color=c=blue:s=${height === 240 ? 320 : 640}x${height}:r=10:d=1`,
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
    bodies.set(variant.url, {
      contentType: 'application/vnd.apple.mpegurl',
      body: Buffer.from(
        `#EXTM3U\n#EXT-X-TARGETDURATION:1\n#EXTINF:1,\n${height}.ts\n#EXT-X-ENDLIST\n`,
      ),
    });
    bodies.set(variant.parts[0], { contentType: 'video/mp2t', body: ts });
  }
  const media = createMediaService(
    { streams: [{ type: 'hls-master', url, variants }], ffmpegExecutable: executable },
    {
      createReader: () =>
        ok({
          async read(source) {
            assert.ok(bodies.has(source));
            return ok({ status: 200, ...bodies.get(source) });
          },
        }),
    },
  );
  const context = () => ({
    operationId: randomUUID(),
    startedAt: new Date().toISOString(),
    deadlineAt: new Date(Date.now() + 20000).toISOString(),
  });
  const signal = new AbortController().signal;
  const inspected = await media.inspect(url, context(), signal);
  assert.ok(inspected.ok, inspected.error?.code);
  assert.deepEqual(
    inspected.value.formats.map((x) => x.height).sort((a, b) => a - b),
    [240, 360],
  );
  for (const chosen of inspected.value.formats) {
    const output = await media.download(chosen, context(), signal);
    assert.ok(output.ok, output.error?.code);
    assert.equal(hash(output.value), chosen.digest);
  }
});
