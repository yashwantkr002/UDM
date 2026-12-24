# Integrated media pipeline candidate — 2026-12-23 IST

This is a bounded implementation batch on F03 draft, not release approval. CR/ADR/AR/VER and existing release gates remain unchanged. No Docker dependency for local development, no new external npm package. The local UI supports the original sample, explicit HTTPS MP4 resources, the owned browser sample, and two operator-authorized real-site API adapters.

## Run without Docker

```powershell
git switch feat/f03-persistence-foundation
git pull --ff-only
npm ci
npm run local:start
```

Original sample: use the included sample button. Browser-assisted sample: stop the process, configure an installed Chromium-family browser executable with the actual absolute path, restart, and paste `https://demo.udm.example/dynamic/sample`.

```powershell
$env:UDM_BROWSER_EXECUTABLE = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
Test-Path $env:UDM_BROWSER_EXECUTABLE
npm run local:start
```

If the path is not present use your actual installed Chrome/Edge path. The browser executes only a project-owned, self-contained document, with a disposable profile, no user page script, bounded private DevTools pipes (no TCP debugging listener), fixed DOM commands, and restricted environment without app credentials. The browser observation crosses a scoped readiness/observation port, not arbitrary JavaScript evaluation. Sandbox is not disabled. Browser egress enforcement and process-tree quiescence for arbitrary third-party pages are not qualified; remote page navigation remains disabled.

## Dedicated site adapters

NASA Image and Video Library: page `https://images.nasa.gov/details/ITEM_ID`, manifest `https://images-api.nasa.gov/asset/ITEM_ID`. Internet Archive: page `https://archive.org/details/ITEM_ID`, manifest `https://archive.org/metadata/ITEM_ID`. Both use documented public read APIs, not scraped arbitrary HTML. NASA [API documentation](https://images.nasa.gov/docs/images.nasa.gov_api_docs.pdf); [Internet Archive Metadata API](https://blog.archive.org/2013/07/04/the-internet-archive-metadata-api/).

Configure only resources you have permission to obtain. The following is a configuration *shape*, not a verified live asset:

```powershell
$env:UDM_PREVIEW_DNS = "YOUR_APPROVED_IPV4_DNS"
$env:UDM_PREVIEW_SITES = '[{"url":"https://images.nasa.gov/details/ITEM_ID","mediaUrls":["https://images-assets.nasa.gov/video/ITEM_ID/FILE.mp4"]}]'
npm run local:start
```

Use real item identifiers and exact canonical HTTPS asset URL(s) from the site's manifest; up to eight approved media assets per page. Archive assets must be the matching `iaNNN.us.archive.org/NN/items/ITEM_ID/FILE.mp4` server path from the item's metadata. Existing explicit direct-media policy remains separate. Unknown site, unconfigured page, redirect, metadata from wrong item, restricted Archive item, wrong media content type, excessive response, and unapproved candidate fail closed. No generic fallback, credentials, cookies, DRM bypass or arbitrary browser navigation. Actual public egress, source permission and availability have not been certified by this controlled test batch; many real files exceed the 8 MiB development limit.

## Engines and integration

- `@udm/browser-engine`: scoped Chromium owned-page subprocess and bounded DOM-derived observation.
- `@udm/extractors`: separate NASA and Archive modules, selected by Registry, static documented APIs. Dynamic owned-sample registration uses browser port.
- `@udm/media-engine`: bounded ISO-BMFF structure/video track verification and dimensions from track header when available, no quality fabrication; byte-identical formats deduplicated and ordered.
- `@udm/download-engine`: exact source, bounded MP4 re-read, size and SHA-256 integrity; cancellation. No HLS/DASH segments, parallel ranges, resume or FFmpeg conversion.
- Existing HTTP UI, temporary jobs and native PostgreSQL/BullMQ workflows share composition. Additive candidate migration introduces a site inspection/source discriminant without changing the prior applied migration. Run native `npm run local:start -- --migrate` before restarting `--durable`; see [native instructions](DURABLE-LOCAL.md).

Local tests exercise actual bundled binaries, both real-site API shapes with controlled responses, no unapproved asset request, revoked route guards, dynamic port scope, wrong bytes, previous preview regressions, source coverage and architecture. Hosted Linux runs a disposable PostgreSQL/BullMQ test with site selection persistence. Installed Chromium smoke runs on Linux and Windows; protocol fixtures check the owned-page command allowlist, fragmented frames and malformed-frame failure independently. Actual host browser support is qualified only if those smoke checks pass. Windows native database installation and live third-party source downloads remain unqualified. Scope excludes DRM/encryption, HLS/DASH, transport streaming beyond 8 MiB, remote account auth, production browser sandbox, large-scale extraction and native clients.

Qualification history: [CI 51345385750](https://github.com/yashwantkr002/UDM/actions/runs/51345385750) passed Linux database migration/restart/durable integration, but the headless DOM-dump browser timed out. The browser adapter now uses bounded private debugger pipes, preserves Chromium sandboxing, and reports only phase-specific fixed diagnostic codes. Browser qualification is not assumed until actual CI succeeds.

[CI 51346377642](https://github.com/yashwantkr002/UDM/actions/runs/51346377642) reached the private DevTools target successfully but timed out on file navigation on Linux. The owned document now uses a fixed data URL, not filesystem navigation.
