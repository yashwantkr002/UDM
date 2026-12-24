# Extended media transfer and processing candidate — 2026-12-23 IST

This implementation extends the already-qualified bounded local media vertical slice. No locked HLD/LLD or regression statuses change. Direct media stays separately, explicitly authorized; dedicated site extractors remain unchanged. No local Docker or new third-party npm package.

## Run

```powershell
git switch feat/f03-persistence-foundation
git pull --ff-only
npm ci
npm run local:start
```

Default sample still works without FFmpeg, database or Redis. Existing native durable installations must apply the additive migration with `npm run local:start -- --migrate` before restarting `--durable`. Previous data and the 32 MiB installation-wide storage quota are preserved.

## Bounded direct MP4 transfer and resume

- Ordinary exact-approved HTTPS GET retains its 8 MiB transport-response limit. If it exceeds that limit, sequential 4 MiB byte-range requests use the same DNS/address/TLS/peer policy with fresh one-use grants. Require HTTP 206, exact Content-Range and Content-Length, identity coding, a strong ETag across all ranges and stable total size. No range redirects, weak/missing validator, fallback to an arbitrary source, or raw request headers.
- Per-artifact cap is now 32 MiB. Verification still reads the entire bounded candidate and computes exact SHA-256 at inspection, then re-reads and compares the selected bytes on download. This is bounded chunk acquisition into memory, not unbounded disk streaming.
- Verified local assets respond to authenticated HEAD and single byte ranges (206), including suffix and open-ended ranges; 416 for invalid/unsatisfiable ranges. Strong immutable SHA-256 ETag and If-Range mismatch returning a full 200 support resuming **device delivery** of already-completed assets. Native durable assets survive service restart and repair the same session via re-pairing. This is not persistent upstream transfer checkpoint/resume. No multi-range responses or parallel upstream ranges.

## Explicit stream manifest policy

Only use media you are authorized to obtain. Configure a particular standalone manifest and every allowed part, using exact canonical HTTPS URLs. The shapes below are illustrative placeholders, not live sources:

```powershell
$env:UDM_PREVIEW_DNS = "YOUR_APPROVED_IPV4_DNS"
$env:UDM_PREVIEW_STREAMS = '[{"type":"hls","url":"https://media.example/video.m3u8","parts":["https://media.example/part1.ts","https://media.example/part2.ts"]},{"type":"dash","url":"https://media.example/video.mpd","parts":["https://media.example/init.mp4","https://media.example/part1.m4s"]}]'
$env:UDM_FFMPEG_EXECUTABLE = "C:\Tools\ffmpeg\bin\ffmpeg.exe"
npm run local:start
```

Use the installed absolute FFmpeg executable path, not an arbitrary executable from a webpage. HLS is a strict VOD media-playlist MPEG-TS subset: EXTINF, target duration, ENDLIST, up to sixteen parts, explicit authorized segments, no key tags, live mode, discontinuity, byte-range or master playlist. The separate `@udm/media-processor` adapter verifies TS packet shape, invokes FFmpeg without a shell, with narrow inherited environment and only the pipe protocol; fixed stream-copy arguments produce a bounded fragmented MP4. No external URLs go to FFmpeg. It remuxes, not transcodes. Installed FFmpeg is trusted; full OS process-tree/resource sandboxing and decoder security qualification remain pending.

DASH is a deliberately narrow static MPD subset: one muxed video MP4 representation with explicit SegmentList, Initialization and SegmentURL entries, approved resources, correct initialization and fragment box structure. No XML entities/DTD, BaseURL, SegmentTemplate, multiple representations, split A/V tracks, DRM or dynamic MPD. Validated initialization plus media fragments are assembled into MP4. A source may yield one measured format; no invented 1080p/720p options. The same source is reprocessed and full bytes checked against selected digest; changed or nondeterministic remux fails closed. All variants or manifests beyond this subset remain unsupported.

`npm run processor:integration` requires `UDM_FFMPEG_EXECUTABLE` pointing to an installed FFmpeg with H.264 encoder for the generated test fixture. Actual Linux FFmpeg qualification uses an original color clip; no network source is required. Controlled tests cover exact resource mapping, manifest rejection, range and validator checks, digest, authenticated local range delivery and durable migration. Public live-source availability and full production transport/storage/client requirements remain unqualified.

Hosted Linux FFmpeg qualification provisions the exact apt candidate from the signed OS package repositories if the runner lacks FFmpeg, and records the actual binary version. This is a staged runtime qualification, not a production FFmpeg version lock or an automatic install on the user PC. CI 51351020114 passed migration and durable large-media recovery but stopped because the runner had no FFmpeg on PATH.
