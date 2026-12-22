# F01.11 — Shared application foundation

Status: Verified for internal foundation scope on both pinned CI runners; draft PR #1 remains unmerged. Related approved decisions LLD-001-D04, LLD-002-D01/D02/D05/D07, LLD-015-D03/D05/D06/D07/D30. CR-018/023 remain governed by ADR-002/003. No feature behavior or new design approval claimed.

## Scope

| File | Responsibility |
|---|---|
| packages/contracts/src/failure.ts | Internal `Failure<Code>` type and six fixed foundation error descriptors |
| packages/core/src/operation-config.ts | Validates and freezes the explicit operation timeout snapshot |
| packages/core/src/operation-context.ts | Owns the `IdGenerator` port and constructor-injected context factory using existing `Clock` |
| scripts/verify-compiled-exports.mjs | Node-only composition smoke using system time and crypto.randomUUID outside shared packages |
| tests/types/public-contracts.ts | Positive and expected-negative compile checks of exported types |
| scripts/verify-architecture.mjs | Asserts new production source edges and retains original negative import fixtures |

Dependencies: core -> contracts only; contracts -> none. Use public roots, never internals. Existing Clock.readUtcTimestamp helper and Result shape unchanged. No environment reads, Node/DOM globals or external packages in shared source.

## Internal contracts and choices

- `foundationFailure(code)`: typed fixed code, safe message, retryable false (scope contains only invalid config/adapter failures; future retry behavior belongs to feature policy). No dynamic raw cause, upstream message, stack, headers, or URL fields. Unknown runtime codes throw a fixed programmer-error TypeError. This is an internal primitive, not an HTTP/SDK error envelope or replacement for unresolved CR-012.
- `parseOperationConfig(input)`: exactly one own data property `timeoutMs`, positive safe integer, no implicit coercion/default or accessors. No new resource default is approved. Returns a frozen new snapshot; invalid input returns fixed typed failure. Caller assembles explicitly; actual environment/config package and domain-specific limits are implemented before affected feature use.
- `OperationContextFactory.create(input, clock, ids)`: validates once, assembles an instance using constructor injection, returns Result. Guards direct runtime construction as well as TypeScript private constructor. `createContext()` reads the injected clock once, computes a representable deadline, then reads ID once. Newly generated *operation* IDs use canonical UUIDv4, matching Node's randomUUID adapter; this does not constrain existing database/entity ID schemes or decide API correlation-header formats. Frozen context stores strings, never a mutable Date. Invalid clock/ID or thrown adapters return fixed typed failures; invalid clock/deadline never consumes an ID. No uniqueness guarantee proved by the port; adapter and future ownership/persistence semantics remain relevant.
- This context records a deadline; it does not start timers, enforce cancellation, schedule work, authenticate callers, or permit network requests. Those behaviors remain scoped to affected phases. No claim that actual API/worker composition roots exist yet: smoke assembly demonstrates explicit adapters at a boundary without adding an unused app skeleton.

## Evidence

User Windows output at `078419a` confirmed fast-forward, clean synchronized branch, 286 decisions, 530 AR/VER IDs, 564 catalog entries, all 13 negative mutations rejected, lint and formatting passed. Latest documentation-only hosted run [51001675517](https://github.com/yashwantkr002/UDM/actions/runs/51001675517) also succeeded.

F01.11 introduces foundation-safe fixed-code/message/non-retryable failure descriptors (no arbitrary cause or data), strict explicit positive-safe-integer operation timeout validation, injected Clock and UUIDv4 IdGenerator ports, and immutable internal operation context with start/deadline UTC values. Configuration is snapshotted; unknown fields/accessors/inherited fields/invalid budgets fail closed. Adapter exceptions are converted to fixed diagnostics; deadline overflow and malformed IDs rejected. Node composition smoke outside shared packages wires new Date and randomUUID; actual API/worker composition roots, environment loading, timer/AbortSignal enforcement and public error/HTTP schemas remain gated. Existing Result/Clock contracts unchanged, no new dependencies or lock changes. Added 22 unit cases FND-UNIT-017–038 (38 total, planned until pinned run), compile contract and real source graph assertions. Local scratch Node 24 type-stripped equivalent runtime and composition assertions passed (not pinned tsc/Vitest). No AR-level promotion; semantic traceability and coverage policy review still pending.

Scoped case links use existing AR-011/015/476/481/484/485 where relevant; no whole rule is marked verified. All 22 new tests have reviewed scoped CI evidence in the catalog (not full AR promotion). No real user data used. Next: verify pinned CI, review semantic mapping and coverage thresholds, then F01 admission/merge decision.


2026-12-22 (F01.11 first hosted attempt): [CI run 51003495355](https://github.com/yashwantkr002/UDM/actions/runs/51003495355) at `7889c92` stopped at Biome formatting on Linux (three files) and an informational template literal finding in the newline-invalid-ID test. Applied exactly the formatter line wraps and equivalent test literal; no checks/fixtures or implementation behavior weakened. Pinned rerun pending.


2026-12-22 (F01.11 actual hosted verification): [Foundation CI run 51003720500](https://github.com/yashwantkr002/UDM/actions/runs/51003720500) at `4274b343866b3db87f6eb85c6edecbd838dc5768` completed successfully at 07:48:51 UTC. Ubuntu 24.04 x64 job 157462721421 and Windows 2025 x64 job 157462720996 both passed every step: exact pinned tools, clean install, quality, traceability gate (586 entries before evidence promotion), graph, build, standalone typecheck and expected-negative type contracts, Node composition smoke and rejected public deep imports, expanded real source graph and original seven negative boundary checks, 5 test files / 38 of 38 tests (3 failure, 5 config, 14 context, 7 Clock, 9 Result) on EACH runner, audit with zero vulnerabilities reported, clean status. Actual job logs reviewed. Promoted only FND-UNIT-017–038 to passed-scoped with tested commit/source/run; catalog now 586 entries: 540 planned, 46 scoped passes (38 unit + 8 architecture assertions). All AR/VER statuses remain Planned. This is proof of the internal foundation scope, not a production API/worker composition root, timer enforcement, database/network policy or HTTP error/schema acceptance. Coverage threshold and semantic mapping review remain before F01 acceptance. No feature merge.
