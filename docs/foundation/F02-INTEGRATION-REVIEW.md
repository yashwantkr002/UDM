# F02.08 integration and merge review

Reviewed on 2026-12-23 IST for [PR #2](https://github.com/yashwantkr002/UDM/pull/2). The change delivers internal routing and network controls for controlled use. No application endpoint, user-facing downloader or production network capability is activated. The reviewed decisions are CR-001, CR-002 and CR-007 under ADR-001, ADR-006 and ADR-007.

## What the integrated test proves

[The integration suite](../../tests/integration/f02-routing.test.mts) composes the public core factory, in-memory registry, real SDK wrapper, restricted extraction scope and private network adapters. The test strategy reads an ID from a loopback HTTP response and returns a synthetic media candidate. It never requests the candidate. The [test transport](../../packages/network-engine/test/controlled-transport.mts) injects a controlled DNS answer and substitutes the loopback coordinates only after consuming a valid one-use grant. The production classifier, exact resource policy, grant checks and socket peer comparison still run. No test mode was added to production code.

| Cases under UDM-R1-F02-FLOW | Review result | Selected rule links |
| --- | --- | --- |
| 001–002 | The provider and site use separate authorities. One SDK strategy runs. A listed direct resource calls only inspection. Exact queries survive. | AR-003, 031, 059, 062, 066, 068, 391 |
| 003–005 | A disabled site wins over overlapping direct policy. A site redirect to a listed file stops before its DNS lookup. Invalid media output produces a fixed error. | AR-003, 034, 038, 045, 064, 072, 390 |
| 006 | A mixed DNS answer stops before grant consumption and socket creation. | AR-067, 068, 386, 388 |
| 007–009 | Abort and deadline settle stalled callbacks. Scope closure cancels pending DNS even after an early successful return. | AR-035, 036, 068, 071, 389, 391 |
| 010 | Unknown resources, unsupported paths and changed queries open no ports. | AR-003, 059, 066, 072 |

The [catalog](../testing/REGRESSION-CATALOG-v1.csv) contains the exact VER and LLD decision links. The verifier checks the ten flow IDs against test declarations, restricts their evidence path and rejects missing cases and production claims. All 530 rule-level records retain their existing status.

## Defect found during review

The F02.07 router awaited the final inspection callback before checking abort and time again. A controlled callback that never resolved kept dispatch pending after cancellation and after the deadline. A callback could also finish while a network request was still resolving.

[The router](../../packages/core/src/media-router.ts) now bounds the wait using the remaining operation budget and removes its listener and timer on exit. The route closes before cleanup. [The HTTP adapter](../../packages/network-engine/src/http-transport.ts) registers its authority for synchronous revocation during that cleanup. A rejected or stalled callback cannot select another route. The guard cannot interrupt arbitrary synchronous code. Trusted adapters still own cleanup of unrelated resources.

## Scope across the locked decisions

| Decisions | Evidence in this PR | Remaining boundary |
| --- | --- | --- |
| F02-AD-001–004 | Strict syntax, registry ownership, approved direct resources and bounded provider handoff | No generic extractor or inference from file extensions |
| F02-AD-005–006 | SDK strategy selection, scoped ports, fake browser leases and cancellation | Real browser execution and sandbox checks await F05 |
| F02-AD-007–009 | Exact resource policy, controlled DNS and grant tests, loopback HTTP and TLS | Production resolver provenance, deployment egress and IPv6 qualification remain open |
| F02-AD-010–012 | Redirect checks, bounded reads, revocation, redaction, import boundaries and negative fixtures | Future manifest, segment, refresh, transfer and browser consumers must qualify independently |

F2-NET-012 remains open for deployment. The current evidence does not authorize live egress. F04 must verify real media, file integrity and delivery. F05 must verify site behavior and browser isolation. No locked design or dependency version changed in F02.08.

## Protected merge review

The repository reports protected main at `bcc595e0bd818ef22b263f4e09363b770c291cd0`. [Ruleset 30202300](https://github.com/yashwantkr002/UDM/rules/30202300) targets only main, is active and has no bypass actors. It blocks deletion and force pushes, requires a PR and resolved threads, and requires up-to-date Foundation checks for Ubuntu 24.04 and Windows 2025 from integration 15368. The required approval count is zero. No review or unresolved thread was present during the review. These observations describe the checked revision. Recheck the current head, base, threads and both jobs before merging.

The evidence update has its own CI run linked on the PR. Keep the PR in draft pending the project owner's merge decision. No production switch, schema migration or data backfill is involved. If rollback becomes necessary after merge, revert the F02 change through a protected PR and verify both jobs. Keep unavailable capabilities disabled.

## CI evidence

[Implementation df75bd60](https://github.com/yashwantkr002/UDM/commit/df75bd60862d48aaebb89dd7b20aa4c391c9d5a6) passed [Foundation CI 51237486798](https://github.com/yashwantkr002/UDM/actions/runs/51237486798). Both runners passed 16 test files including ten new integration cases. The coverage gate checked all 29 reported files against ADR-004. Both jobs passed dependency audit, architecture checks, type contracts, negative controls and the clean-tree check.

| Runner | Compiled | Source | Coverage artifact ID |
| --- | --- | --- | --- |
| [Foundation (ubuntu-24.04)](https://github.com/yashwantkr002/UDM/actions/runs/51237486798/job/158265575858) | 233/233 | 233/233 | 17622917736 |
| [Foundation (windows-2025)](https://github.com/yashwantkr002/UDM/actions/runs/51237486798/job/158265576306) | 233/233 | 233/233 | 17623006656 |

Reproduce with the pinned Node and npm versions.

```sh
npm ci --include=dev --include=optional --registry=https://registry.npmjs.org
npm run workspaces:verify
npm run quality:verify
npm run traceability:verify
npm run graph:verify
npm run build
npm run typecheck
npm run types:verify
npm run architecture:verify
npm test
npm run coverage:controls
npm run coverage:verify
npm audit --audit-level=high --registry=https://registry.npmjs.org
git status --short --branch
```

No database, migration or client change is included. The CI artifact retention policy is documented in ADR-004.
