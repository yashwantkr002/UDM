# UDM LLD v1.0 — consolidated design reference
Status: 15/15 approved on 2026-12-22. Rule and decision IDs are authoritative in ../MASTER-TRACKER.md. The contracts below describe approved semantics, not compilable code. Open issues in ../adr/CONSOLIDATION-REVIEW.md must be addressed before affected implementation.

| LLD | Boundary / contract | Key implementation obligations |
|---|---|---|
| 001 | Workspaces + Turborepo, modular monolith | Progressive build; no cycles, cross-extractor imports, generic fallback, third-party downloader APIs or yt-dlp; FFmpeg processing only |
| 002 | Core public ports; infrastructure adapters; manual constructor DI | Module-owned data, separate composition roots, no service locator or cross-repository access; automated boundaries |
| 003 | SiteExtractor {metadata, match(url), extract(request, context)} | Immutable ID/version/SDK range; pure match; context network/browser/logger/clock/signal/deadline; discriminated typed result, validated internal sources |
| 004 | Registry resolution {resolved extractor + match / rejected error} | Explicit domains, exact hostname index then path; unique highest priority, ambiguity fail closed; enabled/disabled/maintenance separate from health; atomic config snapshots |
| 005 | AnalyzeUrlRequest → UrlAnalysisResult | WHATWG parser, immutable normalized/resolved strings; HTTP(S) scheme-default ports; preserve resource path/query; short links registered; redirect and connection validation |
| 006 | BrowserPort.withSession(request, callback), restricted session/page ports | Playwright adapter only; fresh context/job, bounded lease and cleanup; no raw objects, no universal network-idle, isolated sandbox/egress |
| 007 | NormalizedMediaFormat, DownloadOption, DownloadPlan | Direct/HLS/DASH; actual dimensions, fps/codecs, video/audio classification; exact/estimated/unknown sizes; identity-aware dedup, valid pairing, opaque reference, expiry |
| 008 | DownloadEnginePort.execute(request, context) → result | Strategy by source type; streaming/backpressure; ranges only with verified response + stable identity; ordered segments; durable checkpoints; bounded retries/quotas; verified artifacts |
| 009 | MediaProbePort, MediaProcessorPort, versioned MediaProcessingPlan | Probe verified local inputs; passthrough preferred, then stream copy, explicit transcode; container-aware assembly; safe process runner and network denial; output checks and publication |
| 010 | Inspection jobs + download jobs; JobManagementPort | Durable status/stage, attempts, commands, leases/fencing, state version, retry budgets, outbox, idempotency, dead letter, recovery, delivery separate |
| 011 | PostgreSQL/Prisma ports; UnitOfWork | 32 logical tables after auth addendum; UUID, UTC, BIGINT, JSONB; owner-consistent composite relationships; migrations and retention |
| 012 | REST /api/v1, SSE/polling, shared DTOs | Async 202, strict inputs, typed errors, ETag + If-Match, idempotency, secure Range delivery, cursor pagination, health and capability API |
| 013 | Security policies, principal/owner context, session adapters | Authenticated access, opaque credentials, Argon2id, rotating refresh, RBAC/ownership, encryption, egress and process isolation, secure release gates |
| 014 | PlatformAdapter and capability-specific DeliveryPort | Shared client-core, platform-sdk, UI packages and tokens; secure native auth/storage/transfer, PWA no sensitive caching, no false browser save |
| 015 | Layered verification and evidence | Independent fixture tests; real infrastructure; fault injection; CI gates, traceability CSV, regression register, release evidence |

## Important contracts and invariants

### Extraction / routing
- Metadata: id, name, version, sdkVersion (range proposed/approved at LLD-004), supportedDomains, capability flags static/dynamic/HLS/DASH/audio/playlist; registry owns status and priority.
- SDK match returns matched/resourceType/resourceId or rejection reason; network I/O forbidden during matching. Context is scoped; deadlines inherited; cancellation and cleanup mandatory. Resolver accepts analyzed URL; registry must not parse media.
- Source union direct(url), HLS(manifest), DASH(manifest) is backend-only. Raw source expiry and authorized request context remain internal. Do not fabricate media formats or use generic fallback. Direct standalone route is now explicit and policy-validated per [ADR-001](../adr/ADR-001-DIRECT-MEDIA-ROUTING.md), CR-001 locked. Registered-site matching, disabled status and failures are authoritative; route dispatch does not proceed by fallback. Exact routing/network and API schemas remain gated by CR-002/007/012.
- Extraction success holds media id/title/optional description, thumbnail, duration, format list; failure contains code/message/retryable. Final versioned schemas remain to be implemented.

### Media and download
- Format fields: id, source type, source reference, width/height/fps, codecs/container, roles, bitrate, duration, size discriminant exact/estimated/unknown, expiry. Public option has opaque ID and output intent; internal plan contains stream refs, processing and output specification, expiry and revision.
- Pair only compatible tracks from same resource/timeline and rendition/adaptation grouping; account for language/default and container constraints. Do not silently substitute formats after refresh. Native quality is source-derived.
- Plan binds owner, inspection, option, job, source identity and immutable revision; validated, server-generated. Source refresh creates a revision only if requested characteristics remain compatible (otherwise ask user).
- Transfer context carries signal/deadline/progress. Result completed with verified artifacts, paused checkpoint, cancelled or typed failure. Checkpoint stores plan/source identity, verified parts/bytes, version, time and opaque refs; no signed URLs or credentials.
- Processing requests contain job/attempt, verified artifacts, versioned steps, output specification. Operations passthrough, assemble, merge, remux, extract-audio and explicit transcode. Verified output contains asset/job/ref/filename/container/MIME/size/hash/streams/duration/createdAt. Never publish partial output. Define exact shared plan and segment descriptor before implementation (CR-004).

### Job state machine
```text
queued -> running | cancelled | expired
running -> completed | failed | retry_wait | pause_requested | cancel_requested
retry_wait -> queued | failed | cancelled | expired
pause_requested -> paused | cancel_requested | failed
paused -> queued | cancelled | expired
cancel_requested -> cancelled
completed, failed, cancelled, expired -> terminal (immutable)
```
Status separate from stages validating/resolving_extractor/extracting/normalizing/preparing_download/downloading/processing/verifying/finalizing. Inspection cannot pause; resumable media transfer may pause; FFmpeg pause not MVP. Manual terminal retry creates successor. Stage handoff scheduling and lost-lease races need explicit transition refinement (CR-003).
- Job version, generation, durable job lease, attempt and monotonic fencing counter protect authoritative mutations. Queue payload minimal versioned identifiers; workers reload authoritative state. At-least-once delivery + durable idempotency. All terminal transitions audited; attempt budgets independent from successful handoffs. Completion/cancellation serialized under job guard.
- PostgreSQL + outbox transaction, Redis progress ephemeral, durable checkpoints separate, no external operations inside database transaction. Active delivery protects cleanup from deleting a still-serving asset. Physical candidate staged outside publication transaction; database commit authorizes accessibility.

### API, persistence and platform
See DATABASE-CATALOG and API-CATALOG. Public results use success/data/meta or failure/error/meta; binary streams/SSE and HEAD/204/304 are exceptions. DTO BigInt represented decimal string, time UTC ISO-8601. Error codes typed and sanitized. Job availableActions from server. Web session cookie; native opaque credentials protected by OS; role and ownership enforcement required in use cases. Versioned API, strict mutations and additive response tolerance.
- Delivery is device-side lifecycle separate from backend source/download job; local checkpoint binds asset ID, strong ETag, expected bytes/hash, destination grant. Web/PWA browser-managed default; native transfers verify bytes/hash before publication, with OS restrictions. Offline shell only, no automatic mutation replay. Backend jobs continue when UI closes.
- Remote Electron first, local configured backend later; no separate SQLite persistence semantics. Native Android scoped storage/MediaStore/SAF, iOS sandbox/URLSession/export. Notification privacy; push future.

## Configurable baseline defaults (not measured)
| Area | Approved starting defaults |
|---|---|
| URL | one input, max 8192 chars, 5 redirects, 10s redirect deadline, default HTTP80/HTTPS443, raw IP blocked, no downgrade |
| Browser | 1 warm / 2 max browser instances per worker, 3 contexts/instance, 6 sessions, 2 pages/session, acquisition 15s, navigation 30s, session 60s, idle 5min, recycle after 100 sessions |
| Media | 2 MiB manifest, 500 candidates, depth 3, 50,000 refs, analysis 30s, inspection max 15min capped by source expiry |
| Download | 3 jobs/worker, 4 transfers/job, 4 requests/origin/worker, 12 active stream requests/worker, 8 MiB chunk, progress 500ms, checkpoint 5s + completed part, 10 GiB transfer/job, 3 retries/part, backoff 1–30s |
| Processor | 2 processing jobs, 1 video transcode, 2 probes/worker, requested encoder threads 2, probe 30s, merge/remux 10min, transcode 60min, progress 500ms, termination grace 5s, diagnostics 1 MiB |
| Job | lease 60s, heartbeat 15s, scan 30s, shutdown 30s; owner active inspection/download/processing 2/2/1; pending 20; stage attempts 3/3/2; recovery cycles 3; backoff 5s–5min |
| Retention | output + paused artifacts 24h, failed recoverable artifacts 6h, history 90d, idempotency minimum 24h and active records retained, dead letters 30d, workspace scan 15min; published outbox 7d, audit 180d, extractor history 365d |
| DB | pools API10 / worker5 / maintenance2, acquisition5s, statement10s, lock3s, txn15s; page20/max100; backup objectives RPO15m/RTO2h subject to verified restore |
| API | JSON64KiB, deadline15s (streaming separate), key128 chars, filename180 chars; inspection/download each10/min, general120/min, job control30/min, SSE5/owner, delivery2/owner; SSE2 updates/s/job, heartbeat15s, reconnect1–30s, polling2–30s |
| Auth | Argon2id 64MiB/t3/p1, password15–128 chars; web idle24h / absolute7d; native access15min, refresh idle30d/absolute90d; reset15min, email verify24h, admin idle15min; login failure5/15min/account, ingress30/15min/IP, recovery3/hour/account, registration5/hour/IP |
| Testing | Coverage thresholds and provisional performance targets in TEST-STRATEGY; mandatory gates independent of coverage |

These are defaults requiring resource/compatibility validation; no silently changed approved values.
