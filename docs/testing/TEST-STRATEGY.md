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

## F01.07 foundation unit tests (initial implementation)

Package-owned suites are run by root `npm test` (alias of `npm run test:unit`); the shared config selects package test files and runs uncached isolated Node tests after the workspace build. Test modules exercise compiled public interfaces without direct internal imports. No real network, host clock or user data. Separate `types:verify` and `architecture:verify` gates remain mandatory.

| Foundation case IDs | Suite | Behavior | State |
|---|---|---|---|
| FND-UNIT-001–002 | packages/contracts/test/result.test.mts | Discriminated success/failure shapes | Implemented; Vitest run pending |
| FND-UNIT-003–007 | same | Preserve zero, false, empty string, null, undefined | Implemented; Vitest run pending |
| FND-UNIT-008–009 | same | Preserve payload and error identity | Implemented; Vitest run pending |
| FND-UNIT-010–013 | packages/core/test/clock.test.mts | Fixed UTC, offset, epoch and invalid reading | Implemented; Vitest run pending |
| FND-UNIT-014–016 | same | One read, fresh successive readings, input immutability | Implemented; Vitest run pending |

These new local identifiers are not the original regression case identifiers and do not resolve CR-023. Equivalent scratch behavior assertions passed under Node native type stripping, not actual Vitest execution. Record actual test counts, environment, commit and output, and review traceability before promoting any AR verification state. Coverage instrumentation and thresholds remain open.

F01.07 follow-up: user reported npm test pass at `b962b91f5b13cbfa9be89b48b1c887661b177421`; exact suite output/coverage report not supplied, so case-level recorded results remain pending. F01.08 introduces separate non-mutating lint and format checks via `npm run quality:verify` (provisional Biome 2.6.11, genuine lock and run pending). Deliberate negative compiler fixture remains type-checked and format-checked but lint-excluded. No package or architecture checks are replaced.


### F01.08 / F01.09 foundation gate evidence (2026-12-22)

Windows evidence after F01.08: user supplied actual npm install (91 packages audited, zero reported vulnerabilities), formatter (24 files, 16 fixed), lint (23 files, no warnings/errors), and format check (24 files, no changes). Remote lock and formatting reviewed at `7812c3df7172b6bfb5d811f2375edc06ae8026ce`: Biome 2.6.11 and its ten platform CLI packages added, existing dependency entries unchanged, registry integrity fields and both workspace links retained. Subsequent push reported by user; detailed post-format regression command logs not supplied.

F01.09 introduces Foundation CI on pull requests targeting main and pushes to main: Ubuntu 24.04 x64 and Windows 2025 x64, exact candidate Node 26.15.0/npm 12.2.0, committed npm lock, no shared package-manager cache, local-only Turbo cache, full-SHA-pinned checkout/setup-node actions, read-only contents permission and no checkout credential persistence. Gates: clean installation, tool versions, workspace links, lint/format, graph preview and two executions, build, strict typecheck, public contracts, positive/negative dependency boundaries, unit tests, high-or-critical npm audit threshold, clean working tree. YAML parsed, all invoked npm scripts exist and embedded shell syntax checked before commit. Hosted results pending; repeated graph logs require review for replay evidence. No branch protection, deployment, macOS or mobile validation claimed. CR-018/023 remain open, no AR/VER status promoted.
