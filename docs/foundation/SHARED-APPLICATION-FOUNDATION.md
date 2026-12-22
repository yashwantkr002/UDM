# F01.11 — Shared application foundation

Status: Implemented on draft PR #1; pinned TypeScript/Vitest/CI results pending. Related approved decisions LLD-001-D04, LLD-002-D01/D02/D05/D07, LLD-015-D03/D05/D06/D07/D30. CR-018/023 remain governed by ADR-002/003. No feature behavior or new design approval claimed.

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

Scoped case links use existing AR-011/015/476/481/484/485 where relevant; no whole rule is marked verified. All 22 new tests are planned in the catalog until hosted evidence is reviewed. No real user data used. Next: verify pinned CI, review semantic mapping and coverage thresholds, then F01 admission/merge decision.


2026-12-22 (F01.11 first hosted attempt): [CI run 51003495355](https://github.com/yashwantkr002/UDM/actions/runs/51003495355) at `7889c92` stopped at Biome formatting on Linux (three files) and an informational template literal finding in the newline-invalid-ID test. Applied exactly the formatter line wraps and equivalent test literal; no checks/fixtures or implementation behavior weakened. Pinned rerun pending.
