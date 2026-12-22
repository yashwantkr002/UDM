# UDM product requirements — consolidated v1.0
Date: 2026-12-22. Status: approved scope reconstructed from HLD and LLD; acceptance refinements are proposed.

## Objective
Provide a single interface to paste a supported source URL, resolve the appropriate independently maintained site extractor, discover permitted media and actual available qualities, select an option, and save a verified file on the user's device. “Universal” describes the extensible architecture, not a promise that every website is downloadable.

## Approved product requirements
- Web, installable PWA, Electron desktop, native Android and iOS. Three client codebases, shared REST contracts.
- Dedicated extractor per registered website/resource family; exact hostname plus path routing; no generic page fallback; no disabled extractor bypass. Dynamic extraction is a dedicated strategy per extractor, shared policy-controlled Chromium infrastructure. A separate explicit policy-validated direct-media inspection route is approved (ADR-001); it cannot bypass registered-site decisions.
- Show actual available formats, resolution, codecs, audio presence, exact/estimated/unknown size, and processing requirements. Never claim unavailable qualities; no automatic upscaling or silent downgrade.
- Independently selectable direct, separate audio/video and supported unencrypted HLS/DASH VOD options. Live streams, protected media and complex playlists not in MVP.
- Durable asynchronous inspection and download jobs; matching format IDs, explicit user selection, progress, retries, supported resume, cancellation, history and expiry. Final file delivery distinct from server processing completion.
- Authorized downloads only: media the user owns or is permitted to download; do not bypass DRM, access controls or site restrictions. Unsupported sites or features fail explicitly.
- Local device delivery: browser-managed downloads, native save/export for desktop/mobile. Server temporary storage is permitted only for execution/delivery with retention and quota controls.
- Secure identity, account ownership, admin controls, no implicit admin access to private media. Remote jobs require authentication; local loopback service uses installation-bound authentication.
- Accessibility, privacy, bounded resources, test-backed release.

## Acceptance journey (first vertical slice, proposed sequencing)
1. Authenticate to an isolated development instance.
2. Submit an authorized direct fixture URL that matches the explicit direct-media policy. Site-extractor acceptance is separate and follows in F05.
3. View successful inspection and source-derived selectable qualities.
4. Select an opaque option ID and create one idempotent durable download job.
5. Worker transfers a known direct file, checks length/hash and probes media, publishes output only if valid.
6. Client retrieves authorized output through UDM delivery API and saves it; known fixture verifies byte-for-byte.
7. Invalid URL, unsupported site, disabled extractor, unauthorized owner, interrupted transfer and failed integrity are rejected with typed errors.
8. CI evidence verifies applicable contracts and security boundaries. Additional HLS/DASH, dynamic extraction and native platform capabilities are expanded in subsequent milestones.

## Non-goals for the first release
All websites; access-control bypass; arbitrary plugins or shell commands; live recording; protected streams; unrestricted background execution; unverified platform store approval; user-selectable arbitrary backend filesystem paths. No third-party downloader API or yt-dlp. FFmpeg is local processing/probing only.
