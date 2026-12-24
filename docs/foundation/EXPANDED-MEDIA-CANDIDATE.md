# Expanded bounded media candidate — 2026-12-23 IST

This batch extends the local checkpoint candidate. It does not change approved
routing decisions, promote production regression cases, or merge the draft PR.
The limits below supersede the previous transfer caps for this candidate only.

## Local operation

Stop old UDM processes first. In the Windows repository:

```powershell
git switch feat/f03-persistence-foundation
git pull --ff-only
npm ci
npm run local:start
```

Default temporary preview has no database, Redis, Docker or FFmpeg requirement
for the bundled sample. Memory-backed downloads and total stored preview files
remain limited to 32 MiB. For larger files use the native durable setup in
[DURABLE-LOCAL.md](DURABLE-LOCAL.md). Existing native installations should deploy
the fifth additive migration before restarting with:

```powershell
npm run local:start -- --migrate
npm run local:start -- --durable
```

Use existing local services and preserve data/local/local.env, the database and
private spool. No new privileged runtime grants or dependencies are needed by
this migration. Existing 32 MiB storage scopes become 128 MiB; existing charges
and artifacts are preserved. Other capacity values are not overwritten.
128 MiB is both the durable single-file bound and default owner storage quota,
not an unlimited-download claim. Remove saved/staged assets through the
application when capacity is exhausted.

## Direct MP4 and checkpoint recovery

The response limit remains 8 MiB. On a response-limit failure, exact 4 MiB
ranges are scanned and hashed without retaining the media payload. Inspection
requires a stable total, strong ETag, exact 206 ranges, validated destination and
content type, and a complete supported MP4 layout (bounded 4 MiB moov,
32-bit box sizes, video dimensions). The complete representation must be read
during inspection, within the existing operation deadline. The download phase
checks the same selection independently before publication. The prior synced
disk checkpoint, dead-worker proof, fencing, immutable SHA-256 and authenticated
device delivery remain in effect. A controlled 72 MiB-plus fixture exercises
actual child-process death and continuation, above half the new storage quota.
Larger/unvalidated sources still fail closed; this is not arbitrary file-type or
multi-gigabyte support.

## HLS master and DASH split tracks

Use exact operator-owned/authorized source URLs. Real destination validation
and explicit per-source policies are required; there is no generic extractor.
Example placeholders (not downloadable sources):

```powershell
$env:UDM_PREVIEW_DNS = "YOUR_APPROVED_IPV4_DNS"
$env:UDM_FFMPEG_EXECUTABLE = "C:\Tools\ffmpeg\bin\ffmpeg.exe"
$env:UDM_PREVIEW_STREAMS = '[{"type":"hls-master","url":"https://media.example/master.m3u8","variants":[{"url":"https://media.example/480.m3u8","parts":["https://media.example/480.ts"]},{"url":"https://media.example/720.m3u8","parts":["https://media.example/720.ts"]}]},{"type":"dash","url":"https://media.example/split.mpd","parts":["https://media.example/vi.mp4","https://media.example/vs.m4s","https://media.example/ai.mp4","https://media.example/as.m4s"]}]'
npm run local:start
```

HLS master supports up to four exact permitted child VOD playlists, each with
up to sixteen approved MPEG-TS parts; actual output dimensions determine the
quality labels. Each selected child must still be a member of the parent at
download time. No standalone access to a child through the direct route.
Only narrow muxed HLS variants, with no alternative audio/subtitle groups,
encryption, byte range, discontinuity, dynamic/live or recursive masters.
DASH accepts the existing single muxed representation or one clear H.264 video
and one AAC audio track, each via explicit SegmentList with init plus up to
sixteen fragments. No DRM, dynamic MPD, arbitrary representations, BaseURL or
SegmentTemplate. Split tracks go through fixed FFmpeg pipe stream-copy; output
must contain both audio and video and match the inspected SHA-256. Combined
processing input and each output remain limited to 32 MiB, not 128 MiB.
No transcoding or invented quality versions. The existing process sandbox is
still a constrained adapter, not full OS isolation.

## Qualification

Local controlled tests cover range bounds, complete incremental MP4 scanning,
large media selection/digest, strict manifest topology, changed master member
and direct child denial. Actual installed FFmpeg remuxes original generated
TS clips at 240p and 360p and merges independently generated H.264/AAC
fragmented MP4 tracks; results are reproducible. No third-party media is used.
CI must verify real PostgreSQL/Redis migration and killed-worker recovery,
Windows/Linux and browser/processor steps at the candidate SHA.

For explicit live-source qualification, configure the approved source policy
above (or existing direct/site policy). Choose an unambiguous measured height
or omit it to test the first format:

```powershell
$env:UDM_QUALIFY_URL = "https://media.example/master.m3u8"
$env:UDM_QUALIFY_HEIGHT = "720"
npm run source:qualify
```

The command fails if that height is absent or ambiguous and reports selected
height, bytes and verified SHA-256 without logging destination URLs. It uses
temporary private storage with cleanup, one bounded operation, no fallback or
policy bypass. A real authorized source requires actual operator egress;
controlled fixtures do not establish public site availability. No live-source
pass is claimed. Native app packaging, multi-GB budgets, broader site coverage,
persistent streaming checkpoints and full production security remain open.
