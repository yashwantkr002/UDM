# F01.12 — foundation coverage and acceptance review

Date: 2026-12-22 IST. Status: in progress. Draft PR #1; no merge or F02 start authorized by this checklist.

## Evidence already available

- F01.11 pinned CI run [51003720500](https://github.com/yashwantkr002/UDM/actions/runs/51003720500) at `4274b34`: 38 unique unit tests executed successfully on both Windows x64 and Linux x64, with compiled exports, strict type, architecture and quality gates.
- Documentation head `7d2b87d4494a620e92fd629a6e3b198f992e0e14`: [CI run 51004107007](https://github.com/yashwantkr002/UDM/actions/runs/51004107007) completed successfully.
- 286 locked decisions, 530 AR/VER pairs (all planned), 586 catalog entries; 540 planned and 46 historical scoped passes. Structural verification is not semantic or feature verification.

## Coverage measurement

Use the same Vitest suite but separate source-coverage configuration, with exact aliases for the two public package roots. The existing compiled-entrypoint unit suite, build and type/API export checks are still mandatory. Measure executable TypeScript in contracts and core, including otherwise unimported source files, not generated dist, tests, tooling or other phases. Root index files are currently pure forwarding barrels; any executable logic or new source type requires scope review. Missing executable source coverage, unexpected report entries, invalid counts or inconsistent denominators fail the scope check. Zero-denominator metrics are not evidence of behavior coverage.

Candidate V8 provider: `@vitest/coverage-v8@5.1.2`, exact match to current Vitest pin; exact manifest/lock and pinned runner compatibility verified. Install using npm and retain the generated lockfile; do not fabricate it. `npm run coverage:measure` first checks the exact manifest, lock and installed provider, then measures the source suite and validates the generated JSON summary. Reports: `coverage/foundation/` (ignored; retain CI artifacts after qualification). Scratch scope-control checks are not coverage execution. Configuration and script must pass pinned lint/format and real execution.

Candidate acceptance floors, set before measurement and now implemented on the draft branch (policy approval and pinned enforcement evidence pending):
- 90% lines, statements, functions, and 85% branches, per executable source file with nonzero metric denominator.
- Review aggregate and uncovered branches as well. Required failure and security behavior cases are mandatory regardless of percentages. Do not lower floors simply to get green; add meaningful tests or document a specific reviewed exception.
- `npm run coverage:verify` enforces candidate thresholds and report scope in mandatory Windows/Linux CI; qualification still requires the actual run and owner review. Every source report is required, including both forwarding barrels. Only reviewed forwarding syntax with zero counters qualifies as a barrel; nonzero counters require an explicit scope review.
- Future packages, runtime modules, UI and device coverage require their own reviewed scope and qualification. This gate is not application-wide coverage.

## Initial semantic mapping review (F01 scope)

Reviewed the meaning of AR-001–024 against the linked LLD-001/002 decision labels and existing foundation evidence. Current associations are reasonable as design links, not proof of complete rules. In particular, D06 in LLD-001 captures progressive implementation, so AR-008 remains a platform deliverable rather than a foundation pass. Retain all IDs, statuses and historical regression entries.

| Rules | F01 evidence or remaining scope |
|---|---|
| AR-001,014,024 | Current packages graph, public entrypoints, negative import/boundary fixtures; repeat for all introduced packages. |
| AR-011,015,018,019 | Injected Clock/IdGenerator, internal config/context and Node composition smoke; actual API/worker adapters and composition roots deferred until executable apps. No global service locator permitted. |
| AR-002,003,004,005,006,007,009,010,012 | Extractors, SDK, registry, route policy, real media formats and protected-media rejection require F02 and subsequent feature-specific evidence; no generic fallback. |
| AR-008,013 | Platform storage adapters and real media processing have no F01 implementation. |
| AR-016,017 | Real data-entity and repository ownership tests require persistence modules. |
| AR-020,021,022 | Real extractor/download separation, failure containment and network security need later integration evidence. |
| AR-023 | Actual client/server import checks when client packages exist; current graph does not prove client isolation. |

Reviewed cross-cutting links for AR-471–485,517–524,528–529 against LLD-015 labels. Current deterministic tests, structural traceability, stable IDs and CI are partial evidence for unit/foundation scope. Contract suites, integration, controlled network fixtures, targeted mutation testing, broader defect lifecycle and release evidence require subsequent verification. AR-519 specifically requires reviewed and executed coverage thresholds; no pass yet. All other mapped rule groups remain pending phase-specific semantic review; full 530-rule review is not claimed. The catalog's generic rule intents still need specific fixtures and acceptance cases before each feature is implemented.

## Acceptance gate

| Gate | Current state |
|---|---|
| Repository/toolchain/workspaces/strict TS/current boundaries | Verified at `ad555f8` on pinned Windows/Linux; rerun after evidence and policy changes |
| Unit behavior and typed exports | Verified at `ad555f8` (38 unique unit cases on each runner); rerun on final head |
| Coverage provider, lock, report scope and real coverage baseline | Verified on Windows/Linux at `077333a`; 100% across five executable sources |
| Approved thresholds, CI enforcement and report artifacts | Candidate gate, ten controls and two uploads passed at `ad555f8`; policy approval still pending |
| Semantic review of phase-applicable mappings and remaining concrete acceptance criteria | F01 semantic scope reviewed (below); owner acceptance of phased review pending |
| Tracker and draft PR review; applicable CRs not silently waived | Pending final acceptance |
| Final branch clean, required matrix CI green, owner approval | Pending |

No original AR/VER row promoted by this step. No production API, worker, network, extractor, download, database or platform implementation; no production release qualification.

2026-12-22 (F01.12 provider lock and measurement CI): user reported local verification PASS and supplied clean synchronized branch status. Exact remote npm-generated manifest and lock entries for `@vitest/coverage-v8@5.1.2` verified at `832c4098b5554058c0b2c6600513c6d3e1229aad`; [existing Foundation CI run 51013186548](https://github.com/yashwantkr002/UDM/actions/runs/51013186548) succeeded with the new dependency. That run did not execute coverage. Added the existing `coverage:measure` command and JSON summary reporting to both pinned CI runners, after compiled unit tests. Measurement and report scope are mandatory on the next CI run, numeric floors still proposed and not enabled; actual coverage/OS results and artifact retention qualification pending. No original rule verification status promoted.

2026-12-22 (F01.12 measured coverage and candidate threshold enforcement): Windows-local report provided by user and independently matching pinned Windows/Linux CI run [51013655973](https://github.com/yashwantkr002/UDM/actions/runs/51013655973) at `077333a7c2598417c3982757b901fda604c16add` (Linux job 157495940085, Windows job 157495940696). Both compiled and source-coverage suites passed (5 files, 38 unit cases each); source scope seven files, five executable, lines 47/47, statements 54/54, functions 9/9, branches 40/40 on BOTH runners. Two forwarding barrels have zero counters for every metric, not uncovered behavior. This step adds mandatory candidate `coverage:verify` per-file numeric thresholds (90% lines/statements/functions, 85% branches), insists on all seven/current source reports and verifies forwarding-only barrels before allowing zero denominators. Ten tooling gate controls passed in scratch Node 24.24.0; pinned runner verification pending. Separate compiled unit tests unchanged. Pin official upload-artifact v7.0.2 at `cf430e030ddbb5b0abf93d22962f4752f3646cd9` for per-OS JSON summaries with 14-day retention (candidate operational setting; actual upload pending). Thresholds are enabled on the draft branch for qualification, not policy-locked until owner approval. 586 catalog entries, 46 scoped historical passes and all 530 AR/VER rows Planned unchanged; tooling controls are not additional product unit tests. No merge/F02 start.

## F01.12 acceptance review and remaining scope

Reviewed the remaining LLD-015 design links AR-486–516 and AR-525–527/530 against the locked decision labels and VER intents. These are appropriate design-level associations: AR-486–493 extractor fixtures/certification and authorized live checks; AR-494–500 real infrastructure, DB, queue, outbox and worker state; AR-501–508 safe network failures, security, media, API and full vertical slice; AR-509–516 real platforms, security, property, performance and resilience; AR-525–527/530 required release/scheduled/flaky-test handling and production release gates. These are phase-dependent obligations, not F01 product evidence. The decision-only UDM-R1-D-015-02 testing technology intent has exact F01 tool versions and pinned runner execution evidence, not later test-layer qualification.

AR-001–024 and AR-471–530 were reviewed at the decision-label, rule and phase-scope level; do not claim historical provenance, full 530-rule semantic review or any full rule pass. Some links, such as AR-008 to LLD-001-D06 plus governing D05, and AR-009 to D03 plus governing D05, are architectural context rather than complete feature-level specifications. Later implementation must review adjacent LLD contracts before concrete fixture design. Future feature CRs are not waived. No changes to baseline wording/IDs, matrix or cases are needed for this scoped review. Owner acceptance is required for this phase-based review approach; full feature mapping review stays a gate before each affected phase.

F01 evidence is technically ready for owner review, subject to final-head CI after documentation and policy lock. Draft PR #1 is unmerged. Candidate thresholds (90% lines/statements/functions and 85% branches per executable source file, zero-denominator metrics not applicable) and 14-day CI artifact retention require owner approval. Workflow checks fail the matrix on a failed gate; GitHub branch-protection/ruleset enforcement has not been independently verified, so do not describe the workflow as an unbypassable merge restriction. Explicit owner approval required before ready/merge. All 25 design-open CRs remain; F02 specifically requires CR-002 and CR-007 design approval before dependent URL analyzer/network/SDK/registry work. CR-001 remains locked: explicit policy-validated direct-media route, no generic fallback. No actual extraction or network behavior started.


2026-12-22 (F01.12 hosted threshold qualification): user reported local commands completed; exact new local console output not provided. Independently verified [Foundation CI run 51014505980](https://github.com/yashwantkr002/UDM/actions/runs/51014505980) at `ad555f8b97e90a896cc46e31e7353c36c82c4ad8` (Ubuntu 24.04 x64 job 157498766575, Windows 2025 x64 job 157498767181). Each runner passed all steps, including 38/38 compiled unit cases, 10/10 coverage tooling controls, 38/38 source-coverage cases (same unit suite, not extra unique product tests), source scope and candidate 90/90/90/85 per-file floors, zero npm vulnerabilities reported, clean status. Both reports measured 47/47 lines, 54/54 statements, 9/9 functions and 40/40 branches over five executable TypeScript files; two reviewed forwarding barrels have zero counters. Uploaded JSON artifacts: Linux 17528026472 and Windows 17526584332, expiring 2027-01-05 (14-day retention); exact run and measured counters retained here independently of artifact expiry. No full AR/VER promoted; 286 decisions, 530 planned AR/VER pairs, 586 catalog entries and 46 scoped historical passes unchanged. Candidate threshold qualification complete for F01 scope; owner policy approval, F01 acceptance and merge still pending.
