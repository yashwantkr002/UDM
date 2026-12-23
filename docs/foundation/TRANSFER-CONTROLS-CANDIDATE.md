# Durable transfer controls and dedicated Framatube candidate — 2026-12-23 IST

This candidate extends the previously green expanded media batch. No approved
HLD/LLD/CR or regression status is promoted. The following bounds supersede the
previous candidate's 128 MiB durable cap only.

## Start without Docker

Stop old UDM processes first.

```powershell
git switch feat/f03-persistence-foundation
git pull --ff-only
npm ci
npm run local:start
```

The default memory preview still needs no database, Redis or Docker. It has a
32 MiB artifact/storage bound, no persistent pause/resume and no fake transfer
progress. To use durable features, follow [native installation](DURABLE-LOCAL.md)
and, for an existing native installation, deploy the sixth additive migration
before restarting:

```powershell
npm run local:start -- --migrate
npm run local:start -- --durable
```

The migration expands the previous exact 128 MiB default storage scopes to
2 GiB (2,147,483,648 bytes), preserves other configured capacity values, charges,
sources and artifacts, adds a paused checkpoint identity, and broadens job and
attempt check constraints. No data removal, new dependencies, privileged
runtime grants or local Docker are needed.

## Transfer behavior

- 2 GiB direct/site MP4 maximum and default per-owner durable storage quota.
  The active operation must fit a fixed 15-minute job deadline (and source
  selection expiry). 4 MiB range intervals and 8 MiB HTTP response limit remain.
  Buffered preview, stream manifests and FFmpeg inputs/outputs remain 32 MiB.
  Full inspection still reads and hashes the source, and output publication
  independently checks the complete artifact. 32-bit MP4 box size syntax
  remains required. This is a bounded large-file candidate, not a throughput
  guarantee or support beyond 2 GiB.
- Registered running workers renew the original 60-second fenced lease every
  15 seconds, only under the immutable attempt guard. Failed/ambiguous renewal
  aborts work. The deadline is never extended by heartbeat or pause.
- Pause is available **only after a synced, DB-committed range checkpoint** on
  an eligible durable download. Pausing increments version, aborts network
  acquisition, and becomes paused only once the worker returns after closing
  its spool handle. No acknowledged pause without an eligible checkpoint.
- Resume uses version-checked owner control, a fresh generation/fence, the
  same charged artifact and authenticated checkpoint. Spool independently
  revalidates the prefix digest, truncates any uncommitted tail, and resumes
  with strong ETag and exact ranges. A cleanly finished paused/retryable attempt
  or a proven-dead abandoned process is required for adoption. A physical
  process death during a still-pending pause may fail rather than acknowledge
  a pause. Expired or cancelled jobs release storage only after physical
  cleanup. Paused jobs keep their admission/storage capacity while valid.
- A persistent NETWORK_FAILED or DNS_FAILED during the downloading stage
  can retry automatically via the existing bounded policy (up to three attempts
  including the first, 5/10-second backoff within deadline). One same-interval
  retry is retained for transport errors. Eligible committed checkpoints are
  reused; an empty partial is deleted before a fresh acquisition. No automatic
  retry for changed source, policy denial, cancellation or invalid content.
  Terminal manual Retry is not implemented; inspect/select again.
- Authenticated new POST /preview-api/jobs/:id/pause and /resume accept only
  a decimal version. Stale or invalid commands fail closed; refresh job state.
  The browser shows **committed** bytes and percent from encrypted checkpoint
  metadata and the observed delta of committed bytes between successful
  running polls; not instantaneous network speed or an invented ETA.
  Buffered downloads report no interim fake byte progress.

## Dedicated site expansion

Framatube (a PeerTube instance) supports canonical
`https://framatube.org/videos/watch/<uuid-v4>` using a dedicated documented
`/api/v1/videos/<uuid>` JSON adapter. Public, local, published, non-live,
download-enabled video with explicitly approved same-instance MP4 file URL
under /static/webseed/ or /static/web-videos/ only. Progressive files only;
no private videos, federation redirect, tokens, outside storage, HLS-only
PeerTube or generic page fallback. Refresh download permission before each
new download/resume attempt. Every resource still goes through exact URL
policy, SSRF, DNS/TLS and response-size controls. Actual MP4 probing determines
the available quality; metadata labels are not authoritative. Archive now
allows candidate sizes up to the same 2 GiB cap, still exact and public-only.

Source reference: https://docs.joinpeertube.org/api-rest-reference/api/video.html
(official API schema). Illustrative config, not a verified live file:

```powershell
$env:UDM_PREVIEW_DNS = "YOUR_APPROVED_IPV4_DNS"
$env:UDM_PREVIEW_SITES = '[{"url":"https://framatube.org/videos/watch/9c9de5e8-0a1e-484a-b099-e80766180a6d","mediaUrls":["https://framatube.org/static/webseed/REPLACE_WITH_EXACT_AUTHORIZED_FILE.mp4"]}]'
$env:UDM_QUALIFY_URL = "https://framatube.org/videos/watch/9c9de5e8-0a1e-484a-b099-e80766180a6d"
$env:UDM_QUALIFY_TIMEOUT_MS = "900000"
npm run source:qualify
```

Only configure URLs obtained from the permitted provider for media you have
the right to obtain. The optional qualification timeout is 1,000–900,000 ms
(default 45,000); source qualification inspects, transfers and independently
verifies a temporary artifact and cleans up. The public sample page was found
in public search, but its JSON endpoint could not be retrieved by the browsing
tool and no authorized live transfer is claimed. Controlled fixtures exercise
the API shape and revocation before download.

## Acceptance scope

Local tests exercise 2 GiB logical MP4 scan/HTTP range bounds without allocating
a 2 GiB payload, and Framatube parser/permission rejection. Real PostgreSQL
and Redis CI must qualify the additive migration, 132 MiB-plus killed-worker
recovery (larger than previous cap), and pause/restart/resume/retry with original
owned media and a live interval heartbeat. Full 2 GiB public egress/throughput,
power-loss, arbitrary media types/DRM and production isolation remain
unqualified. Verified device delivery still streams from disk and rehashes the
artifact when opened; large-file random-range performance needs measurement.

Desktop and Android/iOS native shells, native download destinations, signed
packages and platform-specific lifecycle/security tests remain pending. The
existing responsive loopback browser UI is not an installed native client.
Do not expose the local service or credential stores to a network to simulate
mobile access.

## Browser cold-start follow-up

CI 51375130814 attempts 1 and 2 passed durable integration and Windows but
Linux Chromium failed at Browser.getVersion with BROWSER_TIMEOUT_START.
The follow-up uses the installed Chrome binary directly rather than its launcher
script (private pipe file descriptors), and permits at most 30 seconds for
startup/owned observation, no longer than the operation deadline. A controlled
stalled startup verifies that a short operation deadline still fails closed.
The browser policy, sandbox, CSP, network restrictions and required jobs remain
unchanged. New candidate CI must pass; this is a targeted mitigation, not proof
of the OS-level root cause.
