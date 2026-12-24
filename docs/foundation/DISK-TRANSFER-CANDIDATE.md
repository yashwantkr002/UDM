# Disk-backed transfer and client boundary candidate — 2026-12-23 IST

The previous bounded media pipeline was qualified on both Windows and Linux at
`e4c914ee` ([CI 51351575768](https://github.com/yashwantkr002/UDM/actions/runs/51351575768)).
This batch does not amend locked decisions, promote AR/VER rows, activate new site policy, or increase storage limits.

## Run locally (no Docker)

```powershell
git switch feat/f03-persistence-foundation
git pull --ff-only
npm ci
npm run preview:test
npm run local:start
```

The default startup remains a temporary memory preview. The new disk-backed path
requires the existing native PostgreSQL + Redis durable setup documented in
[DURABLE-LOCAL.md](DURABLE-LOCAL.md); start it with `npm run local:start -- --durable`.
No additional migration, runtime package, container, or storage quota change is
required by this batch (previous migrations must already be applied).

## Transfer and delivery

- For selected approved direct/site MP4 larger than the existing 8 MiB GET
  response cap, download into an exclusive attempt-owned spool file in 4 MiB
  intervals. Each interval must be HTTP 206, exact length and offsets, stable
  total and strong ETag. The next interval uses If-Range. If a transport
  interruption returns NETWORK_FAILED, retry only that interval once under the
  same active job lease, deadline, source authorization and validator, with a new
  physical attempt grant. Never retry policy failures, TLS failures, changed
  validators, cancellation or deadline expiry. The inspected SHA-256 must match
  the entire result; every interval is synced before advancing.
- Verify the staged file with bounded 256 KiB reads and independently compare
  its SHA-256 to the committed immutable selection, then hand off to existing
  fenced DB publication. Failed partial files remain inaccessible; existing
  database lifecycle owns their cleanup and quota accounting.
- Durable completed asset delivery opens the verified file handle, rechecks
  current DB authorization, and streams the requested interval with bounded
  buffers and HTTP backpressure. HEAD / 416 close the handle without streaming.
  In-process readers prevent file cleanup until their handles close. Browser
  downloads use a same-origin attachment with no raw URL, bearer token or
  generated in-memory Blob.
- The spool root is trusted private local storage. Same-account hostile file
  mutation and cross-process reader/deletion coordination are not qualified.
  No cross-lease reuse, paused job continuation or crash-resume is enabled.
  Active attempt retry is not restart recovery. A lost worker's reservations
  still follow the existing conservative reclaim policy.
- Inspection still buffers at most 32 MiB to probe the source. Small direct/demo
  downloads and HLS/DASH processing still use their bounded memory path. The
  32 MiB per-artifact and overall storage cap remains; this batch is not a
  multi-gigabyte downloader. VOD support is unchanged.

## Client boundary

The browser adapter detects the anchor download capability, otherwise uses the
server's Content-Disposition attachment path. The user initiates the save; there
is no hidden credential or platform bridge call. It reports no native background
or offline transfer support. Remote/mobile access is not opened: the service
continues binding to 127.0.0.1. React/PWA install and Electron/Android/iOS native
secure-store and save adapters are still required, including signed build and
actual-device testing. Responsive web UI alone is not native mobile support.

## Explicit live source qualification

Use only an authorized resource. Set the exact existing direct/site/stream policy
and IPv4 DNS configuration (see [MEDIA-TRANSFER-CANDIDATE.md](MEDIA-TRANSFER-CANDIDATE.md)
and [MEDIA-PIPELINE-CANDIDATE.md](MEDIA-PIPELINE-CANDIDATE.md)), then set
`UDM_QUALIFY_URL` to the same configured entry. Run:

```powershell
npm run source:qualify
```

The operator command performs a bounded inspection, reports measured formats,
downloads the first measured format, independently verifies exact bytes on disk
and prints only the route, measured formats, length and SHA-256 on success.
It cleans its own temporary directory and exits nonzero on failure; no database,
raw source logging, automatic public site probe or generic extraction fallback.
The lower-resolution first format is chosen only for this smoke test. No real
public site availability is claimed from controlled fixtures or this unexecuted
live command. Do not expose the local server to LAN/mobile until remote auth,
TLS and device authorization are qualified.

## Tests

Controlled regressions cover a >8 MiB transfer with interruption after a
committed interval, exact retried offset, validator continuity, failed
cancellation/policy/hash/length, quota-safe in-process reader cleanup, ordered
writes, bounded file stream, same-origin save and unsupported platform
capability. The real PostgreSQL/BullMQ integration also injects one mid-transfer
interruption and asserts the exact ordered range requests, completed file bytes,
restart delivery and cleanup. GitHub Actions evidence must be checked at the
actual candidate commit before calling these gates passed.
