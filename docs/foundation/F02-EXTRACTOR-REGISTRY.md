# F02.06 Extractor Registry

The private `@udm/extractors` workspace implements LLD-004 for one running process. It selects a registered extractor without executing a strategy or contacting a website. [ADR-001](../adr/ADR-001-DIRECT-MEDIA-ROUTING.md) and [ADR-006](../adr/ADR-006-URL-AND-SCOPED-PORT-CONTRACTS.md) govern the handoff. A selected extractor does not confer permission to make network requests.

## Register code and activate configuration

Trusted composition passes explicit metadata and handlers to `createExtractorRegistry(registrations, config)`. The registry calls the public SDK factory for every definition before indexing any host. A duplicate extractor ID, incompatible SDK range or invalid declaration rejects the catalog as a whole, including disabled definitions. There is no plugin discovery, dynamic module loading or configurable matcher. See [the SDK contract](F02-EXTRACTOR-SDK.md) for the supported path grammar.

Configuration contains a positive safe integer revision and exactly one row per code ID. Each row supplies only `extractorId`, `priority` and an administrative status of `enabled`, `disabled` or `maintenance`. Priorities are safe integers. A larger number wins. Runtime health belongs to a separate system and cannot override administrative status. An empty catalog requires an explicit empty configuration. Both lists have an initial in-process guard of 1,024 rows. These are implementation choices for the controlled scope.

Give the routing service only `reader`. Give the trusted configuration synchronizer only `manager`. Capture `reader.snapshot()` once per operation. The snapshot exposes its revision, a frozen list of declared hostnames and a resolver. The hostname list includes disabled and maintenance registrations, which still own their domains.

## Resolve one analyzed URL

| Condition | Result |
|---|---|
| Invalid or internally inconsistent URL data | `INVALID_URL` |
| Exact canonical hostname absent from the index | `UNREGISTERED_HOST` |
| Registered hostname without a matching path | `UNSUPPORTED_SOURCE` |
| Several matching definitions at the highest priority | `EXTRACTOR_AMBIGUOUS` |
| Unique leader disabled or in maintenance | `EXTRACTOR_DISABLED` or `EXTRACTOR_MAINTENANCE` |
| Unique enabled leader | Frozen selection with snapshot revision, SDK extractor and resource match |

For example, if both definitions match `/watch/v-1`, a disabled priority 20 definition blocks an enabled priority 10 definition. A priority 30 definition that only matches `/video/` is irrelevant. Equal priorities on unrelated paths cause no conflict.

Only `UNREGISTERED_HOST` allows F02.07 to consider the separate short-link or explicit direct-media policy. That outcome alone never authorizes a request. A registered path rejection, ambiguous winner, disabled winner or subsequent strategy failure is terminal. Never fall back to another extractor or a generic page inspector.

## Update a running process

`manager.replace(config)` accepts only a complete, newer snapshot for the same code catalog. It builds a private hostname index and checks the current revision immediately before publishing it in one assignment. Stale, invalid and partial replacements retain the last valid state. Captured snapshots retain their original configuration. Emergency revocation must independently cancel affected work at the operation and network boundaries. Persistence, configuration history, cross-process distribution and production revocation are outside this in-memory gate.

## Verify

Use the pinned toolchain and run `npm ci` after pulling the new workspace link. Run `npm run test:unit`, `npm run types:verify`, `npm run architecture:verify`, `npm run coverage:verify` and `npm run traceability:verify`.

- REG-001–009 check exact hosts, explicit aliases, path selection, priority ties and terminal status.
- REG-010–015 check catalog validation, one-to-one configuration and administrative separation.
- REG-016–023 check separate interfaces, immutable views, stale writes, malformed inputs, reentrant publication and empty registration.
- REG-024 invokes a failing test strategy outside the registry and verifies no alternate invocation. F02.07 must also test the integrated dispatcher with a direct-inspector spy.

Only fixtures under reserved example domains are used. No real extractor, production registration, database row or live browser session is installed. Static checks reject private imports, raw platform dependencies and cross-site helper imports under `src/sites/<id>/`.

## Execution evidence

2026-12-22 (F02.06 in-memory registry evidence). [CI 51088996848](https://github.com/yashwantkr002/UDM/actions/runs/51088996848) for branch commit `5f18600fc94c2e3845577843b253800abdfc0243` passed Ubuntu 24.04 job 157753732399 and Windows 2025 job 157753731734. Each ran 191 tests in 14 files and repeated them for source coverage. Promoted only UDM-R1-F02-REG-001–024. The catalog now has 739 entries, 199 passed-scoped and 540 planned. All 286 original decisions and 530 planned AR/VER pairs remain unchanged. The private @udm/extractors workspace uses explicit SDK definitions and versioned in-memory configuration. It resolves exact hosts and paths before comparing priority and checking the unique winner's administrative state. No generic fallback is permitted. F02.07 must verify integrated direct and short-link routing. Persistence, live site certification and deployment isolation remain open. PR #2 stays draft.

Both jobs exercised the temporary PR merge commit `64b04f2ce5b4fa37983b39de243495c5775eca33`. Aggregate source coverage on each runner was 1017/1022 lines, 1187/1213 statements, 164/165 functions and 848/873 branches. For registry.ts, the counts were 95/95 lines, 112/112 statements, 11/11 functions and 65/65 branches. Both runners passed the per-file floors, coverage controls, workspace, build, public type and export, architecture, lint, traceability, dependency audit and clean-tree checks. Coverage artifact IDs were 17557819893 for Ubuntu and 17559577207 for Windows. No coverage thresholds changed.

A separate local check compared three overlapping definitions with an independent maximum-priority calculation. It exercised priorities −1, 0 and 1, all three administrative states and all six row orders. All 4,374 comparisons agreed. This supplementary exercise is excluded from the CI and regression case counts.
