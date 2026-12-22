# F01.12 — foundation coverage and acceptance review

Date: 2026-12-22 IST. Status: in progress. Draft PR #1; no merge or F02 start authorized by this checklist.

## Evidence already available

- F01.11 pinned CI run [51003720500](https://github.com/yashwantkr002/UDM/actions/runs/51003720500) at `4274b34`: 38 unique unit tests executed successfully on both Windows x64 and Linux x64, with compiled exports, strict type, architecture and quality gates.
- Documentation head `7d2b87d4494a620e92fd629a6e3b198f992e0e14`: [CI run 51004107007](https://github.com/yashwantkr002/UDM/actions/runs/51004107007) completed successfully.
- 286 locked decisions, 530 AR/VER pairs (all planned), 586 catalog entries; 540 planned and 46 historical scoped passes. Structural verification is not semantic or feature verification.

## Coverage measurement

Use the same Vitest suite but separate source-coverage configuration, with exact aliases for the two public package roots. The existing compiled-entrypoint unit suite, build and type/API export checks are still mandatory. Measure executable TypeScript in contracts and core, including otherwise unimported source files, not generated dist, tests, tooling or other phases. Root index files are currently pure forwarding barrels; any executable logic or new source type requires scope review. Missing executable source coverage, unexpected report entries, invalid counts or inconsistent denominators fail the scope check. Zero-denominator metrics are not evidence of behavior coverage.

Candidate V8 provider: `@vitest/coverage-v8@5.1.2`, exact match to current Vitest pin; installation/registry metadata and actual runner compatibility still require evidence. Install using npm and retain the generated lockfile; do not fabricate it. `npm run coverage:measure` first checks the exact manifest, lock and installed provider, then measures the source suite and validates the generated JSON summary. Reports: `coverage/foundation/` (ignored; retain CI artifacts after qualification). Scratch scope-control checks are not coverage execution. Configuration and script must pass pinned lint/format and real execution.

Proposed acceptance floors, set before measurement (not yet approved, enabled or measured):
- 90% lines, statements, functions, and 85% branches, per executable source file with nonzero metric denominator.
- Review aggregate and uncovered branches as well. Required failure and security behavior cases are mandatory regardless of percentages. Do not lower floors simply to get green; add meaningful tests or document a specific reviewed exception.
- Once reviewed, enforce thresholds and report scope in mandatory Windows/Linux CI; actual results with source revision, toolchain and evidence required.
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
| Repository/toolchain/workspaces/strict TS/current boundaries | Prior pinned CI evidence, rerun on final head |
| Unit behavior and typed exports | 38 scoped tests previously passed twice across OS matrix; rerun on final head |
| Coverage provider, lock, report scope and real coverage baseline | Pending Windows install and measurement |
| Approved thresholds, CI enforcement and report artifacts | Pending |
| Semantic review of phase-applicable mappings and remaining concrete acceptance criteria | Initial foundation review above; pending completion/approval |
| Tracker and draft PR review; applicable CRs not silently waived | Pending final acceptance |
| Final branch clean, required matrix CI green, owner approval | Pending |

No original AR/VER row promoted by this step. No production API, worker, network, extractor, download, database or platform implementation; no production release qualification.

2026-12-22 (F01.12 provider lock and measurement CI): user reported local verification PASS and supplied clean synchronized branch status. Exact remote npm-generated manifest and lock entries for `@vitest/coverage-v8@5.1.2` verified at `832c4098b5554058c0b2c6600513c6d3e1229aad`; [existing Foundation CI run 51013186548](https://github.com/yashwantkr002/UDM/actions/runs/51013186548) succeeded with the new dependency. That run did not execute coverage. Added the existing `coverage:measure` command and JSON summary reporting to both pinned CI runners, after compiled unit tests. Measurement and report scope are mandatory on the next CI run, numeric floors still proposed and not enabled; actual coverage/OS results and artifact retention qualification pending. No original rule verification status promoted.
