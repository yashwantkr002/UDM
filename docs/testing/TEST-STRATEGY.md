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
| FND-UNIT-001–002 | packages/contracts/test/result.test.mts | Discriminated success/failure shapes | Verified in CI run 50998467352 |
| FND-UNIT-003–007 | same | Preserve zero, false, empty string, null, undefined | Verified in CI run 50998467352 |
| FND-UNIT-008–009 | same | Preserve payload and error identity | Verified in CI run 50998467352 |
| FND-UNIT-010–013 | packages/core/test/clock.test.mts | Fixed UTC, offset, epoch and invalid reading | Verified in CI run 50998467352 |
| FND-UNIT-014–016 | same | One read, fresh successive readings, input immutability | Verified in CI run 50998467352 |

These new local identifiers are not the original regression case identifiers and do not resolve CR-023. Equivalent scratch behavior assertions passed under Node native type stripping, not actual Vitest execution. Record actual test counts, environment, commit and output, and review traceability before promoting any AR verification state. Coverage instrumentation and thresholds remain open.

F01.07 follow-up: user reported npm test pass at `b962b91f5b13cbfa9be89b48b1c887661b177421`; exact suite output/coverage report not supplied, so case-level recorded results remain pending. F01.08 introduces separate non-mutating lint and format checks via `npm run quality:verify` (provisional Biome 2.6.11, genuine lock and run pending). Deliberate negative compiler fixture remains type-checked and format-checked but lint-excluded. No package or architecture checks are replaced.


### F01.08 / F01.09 foundation gate evidence (2026-12-22)

Windows evidence after F01.08: user supplied actual npm install (91 packages audited, zero reported vulnerabilities), formatter (24 files, 16 fixed), lint (23 files, no warnings/errors), and format check (24 files, no changes). Remote lock and formatting reviewed at `7812c3df7172b6bfb5d811f2375edc06ae8026ce`: Biome 2.6.11 and its ten platform CLI packages added, existing dependency entries unchanged, registry integrity fields and both workspace links retained. Subsequent push reported by user; detailed post-format regression command logs not supplied.

F01.09 introduces Foundation CI on pull requests targeting main and pushes to main: Ubuntu 24.04 x64 and Windows 2025 x64, exact candidate Node 26.15.0/npm 12.2.0, committed npm lock, no shared package-manager cache, local-only Turbo cache, full-SHA-pinned checkout/setup-node actions, read-only contents permission and no checkout credential persistence. Gates: clean installation, tool versions, workspace links, lint/format, graph preview and two executions, build, strict typecheck, public contracts, positive/negative dependency boundaries, unit tests, high-or-critical npm audit threshold, clean working tree. YAML parsed, all invoked npm scripts exist and embedded shell syntax checked before commit. Hosted results pending; repeated graph logs require review for replay evidence. No branch protection, deployment, macOS or mobile validation claimed. CR-018/023 remain open, no AR/VER status promoted.


### F01.09 actual hosted execution

2026-12-22 (F01.09 verified): GitHub [Foundation CI run 50998467352](https://github.com/yashwantkr002/UDM/actions/runs/50998467352) attempt 1 succeeded on PR #1 at `9ac6db5b91b38f71076c51f423a9af291b4cfe55`, completed 07:17:38 UTC (12:47:38 IST). Both job summaries and logs inspected: Windows 2025 x64 job 157445555088; Ubuntu 24.04 x64 job 157445555317. Each ran exact Node 26.15.0/npm 12.2.0 and the seven pinned development packages; clean npm ci, workspace checks, lint/format, graph preview, 2/2 cold workspace tasks (0 cached), 2/2 repeat hits, build, typecheck, compiled public contracts (both deep imports rejected), real source graph with zero violations and all seven negative boundary checks (including type-only reverse and physical dist bypass), two Vitest suites (9 Result + 7 Clock tests, 16/16 per runner), npm audit (0 vulnerabilities reported) and clean working tree all passed. This proves the current foundation scope, not all future packages or platform/production/security behavior. User supplied a clean, fast-forward synchronized local status at the tested head.

Both suites passed in the pinned Vitest runner (not 32 unique cases: 16 unique cases executed on each OS). No coverage report, separate test-source compiler gate, integration/device or production release qualification claimed. All 530 baseline AR verification entries remain planned; exact decision/AR/case traceability and coverage policy still require review. Detailed former local user-only reports are historical; the hosted gates are independently verified.


### F01.10 regression catalog (ADR-003)

User approved new versioned catalog approach; historical register remains. 564 catalog entries: 530 rule intents, 10 decision-only intents, 16 existing FND-UNIT cases and 8 scoped architecture checks (one positive and seven negative). 540 planned, 24 historical scoped passes; no full AR promoted. All 286 decisions are linked by rule intents or decision-only intents, all 530 AR/VER pairs preserved, no rule verification status promoted. Specific decision associations are new semantic mappings; review them before accepting CR-023. Each intent is a requirement-level starting point, not an executable test or substitute for concrete phase-specific fixtures. `npm run traceability:verify` validates the locked baseline digest, CSV schemas, referential integrity, full coverage, scoped evidence shape and negative mutations. Pinned CI results pending; local Node 24.24.0 checks passed. Coverage thresholds and later integration/device qualification remain separate.


2026-12-22 (F01.10 hosted evidence): [Foundation CI run 51001221962](https://github.com/yashwantkr002/UDM/actions/runs/51001221962) on `e6934a07ce1a6c49b3ea4f90feed74089e7bac3b` completed successfully at 07:34:18 UTC. Both Ubuntu 24.04 x64 job 157454549768 and Windows 2025 x64 job 157454550425: all steps succeeded, including quality and `npm run traceability:verify`. Actual logs confirm 286 decisions, 530 AR/VER pairs, 564 entries, 540 planned, 24 historical scoped passes; rejection of all 13 negative mutations, and malformed CSV rejection by assertion. Both runners also passed 16/16 unit tests and current foundation gates, zero npm vulnerabilities reported. Structural validation verified; semantic mapping is authored against the reconstructed text and still subject to review; do not claim historical equivalence or full AR execution. All 530 AR statuses planned. No F01 acceptance or merge yet; shared foundation scope and coverage/release gates remain.


### F01.11 — foundation error, config and context cases

F01.11 introduces foundation-safe fixed-code/message/non-retryable failure descriptors (no arbitrary cause or data), strict explicit positive-safe-integer operation timeout validation, injected Clock and UUIDv4 IdGenerator ports, and immutable internal operation context with start/deadline UTC values. Configuration is snapshotted; unknown fields/accessors/inherited fields/invalid budgets fail closed. Adapter exceptions are converted to fixed diagnostics; deadline overflow and malformed IDs rejected. Node composition smoke outside shared packages wires new Date and randomUUID; actual API/worker composition roots, environment loading, timer/AbortSignal enforcement and public error/HTTP schemas remain gated. Existing Result/Clock contracts unchanged, no new dependencies or lock changes. Added 22 unit cases FND-UNIT-017–038 (38 total, planned until pinned run), compile contract and real source graph assertions. Local scratch Node 24 type-stripped equivalent runtime and composition assertions passed (not pinned tsc/Vitest). No AR-level promotion; semantic traceability and coverage policy review still pending.

| Case IDs | Source | Scope |
|---|---|---|
| FND-UNIT-017–019 | packages/contracts/test/failure.test.mts | Fixed typed failures, immutability, unknown runtime code |
| FND-UNIT-020–024 | packages/core/test/operation-config.test.mts | Strict validation, snapshot, accessors, proxy/redaction |
| FND-UNIT-025–038 | packages/core/test/operation-context.test.mts | Deterministic operation context, invalid dependencies, overflow, guarded runtime creation |

Catalog planned entries added without source/evidence fields until actual pinned execution. All prior scoped pass records retained. Coverage thresholds and instrumentation remain separately reviewed and not measured.


2026-12-22 (F01.11 actual hosted verification): [Foundation CI run 51003720500](https://github.com/yashwantkr002/UDM/actions/runs/51003720500) at `4274b343866b3db87f6eb85c6edecbd838dc5768` completed successfully at 07:48:51 UTC. Ubuntu 24.04 x64 job 157462721421 and Windows 2025 x64 job 157462720996 both passed every step: exact pinned tools, clean install, quality, traceability gate (586 entries before evidence promotion), graph, build, standalone typecheck and expected-negative type contracts, Node composition smoke and rejected public deep imports, expanded real source graph and original seven negative boundary checks, 5 test files / 38 of 38 tests (3 failure, 5 config, 14 context, 7 Clock, 9 Result) on EACH runner, audit with zero vulnerabilities reported, clean status. Actual job logs reviewed. Promoted only FND-UNIT-017–038 to passed-scoped with tested commit/source/run; catalog now 586 entries: 540 planned, 46 scoped passes (38 unit + 8 architecture assertions). All AR/VER statuses remain Planned. This is proof of the internal foundation scope, not a production API/worker composition root, timer enforcement, database/network policy or HTTP error/schema acceptance. Coverage threshold and semantic mapping review remain before F01 acceptance. No feature merge.

2026-12-22 (F01.12 started): previous user-reported local completion noted; hosted documentation head `7d2b87d` was green (run 51004107007). Added separate source coverage configuration, exact provider/lock preflight and report-scope validation, keeping compiled unit suite untouched. Candidate provider `@vitest/coverage-v8@5.1.2` requires genuine npm install/lock and real Windows measurement before CI coverage enforcement. Proposed per-file floors (90% lines/statements/functions, 85% branches) are not approved or measured; no threshold gate enabled. Scratch syntax and synthetic scope controls passed (complete source set accepted; missing logic source, compiled file, bad denominator and zero executable counts rejected), not Vitest coverage evidence. Initial AR-001–024 and selected LLD-015 semantic mapping review and remaining acceptance gates recorded in [foundation acceptance](../foundation/FOUNDATION-ACCEPTANCE.md). 586 catalog entries, 46 scoped historical passes and 530 planned ARs unchanged. No merge or F02 start.

2026-12-22 (F01.12 provider lock and measurement CI): user reported local verification PASS and supplied clean synchronized branch status. Exact remote npm-generated manifest and lock entries for `@vitest/coverage-v8@5.1.2` verified at `832c4098b5554058c0b2c6600513c6d3e1229aad`; [existing Foundation CI run 51013186548](https://github.com/yashwantkr002/UDM/actions/runs/51013186548) succeeded with the new dependency. That run did not execute coverage. Added the existing `coverage:measure` command and JSON summary reporting to both pinned CI runners, after compiled unit tests. Measurement and report scope are mandatory on the next CI run, numeric floors still proposed and not enabled; actual coverage/OS results and artifact retention qualification pending. No original rule verification status promoted.
