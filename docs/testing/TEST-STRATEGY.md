# Testing architecture — LLD-015 implementation reference
LLD-015 is locked, with 35 decisions and AR-471–530. All 530 traceability rows are PLANNED. The verification plan is not an executed test suite.

## Test layers
- Unit: pure URL/registry matching, format selection, parsers, state-machine transitions, errors, policy, clock/ID injection. Deterministic seeded/media fixtures; no real network dependency.
- Contract: SDK extractor output, shared DTO/version compatibility, adapters and OpenAPI request/response/event contracts. Test malformed and unknown values.
- Integration: real disposable PostgreSQL/Redis/queue and controlled HTTP test server, migration, transaction/outbox, duplicate delivery and stale attempt replay. Use isolated DB/schema and temporary files.
- Browser engine: authorized deterministic local fixture pages; dynamic content, timeout, resource caps, blocked egress, isolation/context cleanup. Never rely on unstable third-party pages for required CI.
- Media: generated/authorized direct MP4 and unencrypted manifest fixtures; truncated/corrupt input, invalid manifest, changing source identity, integrity/stream checks and expected output. Use real media tools in dedicated CI.
- E2E: direct fixture → inspect → select → enqueue → progress → verified final output saved locally; failure/retry/pause/cancel/recovery plus authorization boundaries.
- Platform: web/PWA automated browser flows plus actual device/manual native lifecycle, permission and background tests on Android/iOS and desktop. Do not interpret simulated tests as device proof.
- Security: deny-path and cross-owner tests, SSRF in a controlled environment, egress policy, untrusted IPC, schema fuzzing, file path safety, secrets/logging, process/resource containment, dependency review.
- Reliability/performance: fault injection, worker loss, partial file, full disk, queue duplicate, restart, upgrade/rollback, load with specified environment; no fixed throughput promise until measured.

## Evidence model
Map all rules to stable VER-AR-NNN identifiers in TRACEABILITY-MATRIX.csv; during implementation select exact test type and expected outcome, then record location, commit, environment, actual result, timestamp and artifact. Use additional case IDs for multiple cases per rule. An untested applicable rule cannot be marked verified; an N/A requires review and rationale. Maintain exact decision-to-test mapping before closing affected phases. The rule traceability matrix is not the original regression scenario register. The prior API scenario category counts sum to 75 (CR-023).

## Proposed tooling and gates
Use compatible pinned TypeScript test runner/toolchain, contract schema validator, real service integration fixtures, Playwright for supported web/browser automation, native test tools chosen per adapter, real FFmpeg/ffprobe for media acceptance, dependency and secret scanning, CI artifacts. Tool versions and coverage thresholds are to be confirmed against the locked source and toolchain during F01; no measured coverage currently. Coverage is supplementary: required transition, authorization deny and data-loss cases matter more than a percentage alone.
