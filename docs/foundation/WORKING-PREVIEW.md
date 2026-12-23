# UDM working preview and batch implementation mode

2026-12-23 IST. The owner requested faster implementation in a consolidated batch, rather than asking for approval and waiting for CI after every small step. Maintain this repository as the durable context. Batch tests and report once per coherent candidate; do not promote untested features, change a locked policy silently, deploy, or bypass protected-main review. Material security/product changes and actual release approval remain distinct.

## Start now (Windows)

From the repository root on the working draft branch, use the established Node 26.15.0/npm 12.2.0 toolchain:

```powershell
npm ci
npm run preview
```

Open the printed loopback address (default http://127.0.0.1:4173), enter the one-time local pairing code from the terminal and choose **Try the included sample**. Inspect, choose 480p, 720p or 1080p, wait for the download job, then choose **Save file**. The sample is an original one-second FFmpeg-generated test pattern, three independently encoded actual MP4 files, not simulated quality labels. Local ffprobe confirmed video dimensions and H.264 stream metadata. An HTTP test verified that each selected binary matches its inspection SHA-256 and exact size, and that unauthorized file access and generic fallback are denied. The browser/OS manages save; the server does not claim a device save confirmation. Restart to obtain another pairing code.

To use an authorized direct MP4 resource, configure only exact canonical HTTPS URLs you are entitled to download and the address of a trusted DNS resolver that supports DNS over TCP. No default public resolver or redirect target is enabled. Example placeholders (replace both with trusted operator configuration, not arbitrary submitted URL lists):

```powershell
$env:UDM_PREVIEW_APPROVED_URLS = '["https://media.example.org/authorized.mp4"]'
$env:UDM_PREVIEW_DNS = '<trusted resolver IPv4 address>'
npm run preview
```

The dedicated direct route uses the existing complete-address and numeric-peer policy, bounded DNS/TLS transport, exact resource scope, no redirects to other URLs, identity encoding, MP4 MIME plus bounded top-level box validation, and a fresh GET with exact byte hash comparison at download. Maximum 8 MiB per response, 10-second HTTP exchange and original job deadline. The [extended transfer candidate](MEDIA-TRANSFER-CANDIDATE.md) additionally supports exact strong-validator ranges up to a 32 MiB artifact. Container structure is not a full playback or malware verification; direct format resolution stays unknown. Live network and production egress remain unqualified in this environment. No unrestricted network in the app. Production use remains disabled. Default demo operation uses no external network.

Run `npm run preview:test` after `npm run build`. Foundation CI retains the existing guards and adds preview HTTP tests. Existing core package source coverage floors apply to the new network reader. The preview tests are separate integration checks, not full AR verification or measured app coverage.

## Implementation boundary and remaining release work

This is a **local development harness**, not an approved substitute for the target React/Express/PostgreSQL/Redis architecture. It uses Node HTTP + small responsive browser UI in apps/preview, one local installation pairing session, process-local immutable core job transitions and bounded memory-only results. The original sample site is a dedicated SDK/registry entry, deliberately not a certified live extractor. No anonymous remote access, raw source URL in output DTOs, generic page fallback, cloud service, public API contract or native installer. No pause/resume or retry of remote media, background device support, real HLS/DASH, processing or encryption/retention provider is activated. Job history and outputs disappear at restart. The preview deliberately caps cached artifacts to 32 MiB and admitted outstanding work to 20, serializes execution and expires selections in 15 minutes. These are conservative preview-only implementation limits, not new approved production defaults. The pairing secret is displayed deliberately in the local start terminal for the operator; do not redirect/share that terminal output.

| Batch | Required implementation/evidence before release |
| --- | --- |
| Durable F03/F04 | Group C/D contract review, real PostgreSQL migrations and constraints, encrypted refs and identity, transactional outbox/BullMQ, quota/lease recovery, streamed verified artifact publication and cleanup, authorized delivery; qualify exact dependencies and crash tests. |
| Extraction and processing | Dedicated authorized site implementations, browser isolation, qualified unencrypted VOD parser, FFprobe/FFmpeg compatibility and exact output verification. |
| Clients | Target React web/PWA, Electron and Android/iOS client adapters; real device save, signed packaging and platform lifecycle evidence. Responsive preview alone is not native support. |
| Release | Scope traceability, benchmark and security/isolation evidence, backup/restore, supported platform matrix and explicit protected merge/release decision. |

Group C is still proposed (11 CRs locked / 17 open); no actual DB-033 table, new catalog entry or baseline rule status is promoted. Treat this file, the master tracker status, and GitHub PR head as the restart checkpoint. Do not reload the full historical conversation or reapprove unchanged design. Continue concrete implementation work in one candidate batch, then give the owner a short results/blockers summary.
