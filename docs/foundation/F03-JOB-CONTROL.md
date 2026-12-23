# F03.03 — Job state and owner command transaction foundation

Status on 2026-12-23 IST — implementation and local gates passed. Hosted verification is recorded on [PR #3 checks](https://github.com/yashwantkr002/UDM/pull/3/checks). The design authority remains [ADR-008](../adr/ADR-008-JOB-TRANSACTIONS-AND-FENCING.md).

## Implementation

| File | Responsibility |
| --- | --- |
| [job-state.ts](../../packages/core/src/job-state.ts) | Immutable internal job snapshots, generation and fence guards, stage handoff, capability-based control, bounded retry and recovery, minimal dispatch identity |
| [job-commands.ts](../../packages/core/src/job-commands.ts) | Owner command orchestration with current authorization, idempotency lookup before version checks, conditional mutations, transaction-bound application operations, durable event and outbox intent |
| [job-state.test.mts](../../packages/core/test/job-state.test.mts) | Deterministic lifecycle, stale dispatch/worker, counter, deadline, checkpoint, cancellation and recovery tests |
| [job-commands.test.mts](../../packages/core/test/job-commands.test.mts) | Serial transaction double, replay, version contention, authorization and injected rollback failures |
| [job-contracts.ts](../../tests/types/job-contracts.ts) | Compile-time checks for immutable aggregate versions, decimal queue generations and absence of infrastructure access through the transaction port |

The pure model takes the guard time as an integer UTC epoch millisecond value. Identifiers are supplied from the existing injected ID generator or, for claims, by the trusted future worker application service. Counters are bigint internally and the queue generation is decimal text. All visible transitions increment version once. Heartbeats preserve version. A successful handoff advances stage and generation without returning to queued or resetting the job fence. A later claim increments fence again.

The internal ordered stage list is supplied by trusted orchestration. It admits a nonempty ordered subset of inspection or download stages, omitting stages that are unnecessary for a route. This is an implementation representation for state-machine tests. The actual selection, plan admission and route-specific mandatory stages remain dependent on CR-004 and CR-005. A boolean or opaque checkpoint reference in a test represents an already verified observation from a trusted application boundary. It cannot establish real artifact, source or reservation integrity.

A retry-wait job whose durable prerequisites fail permanently can enter failed through a version- and generation-conditional action. If a running handoff has no worker and its deadline elapses, it enters failed with a deadline incident. Queued, paused and retry-wait jobs use the existing expired transition. These behaviors preserve the approved LLD graph. Cleanup recovery uses a separate bounded deadline supplied by its application operation. The 60-second lease cap still applies. Cleanup exhaustion preserves cancel_requested and surfaces a reconciliation incident.

## Transaction boundary

The owner command service calls authorization, owner/action/key serialization and replay lookup, then locks the job and checks the public version. Resume requires a verified checkpoint identity. Retry requires a failed parent and a newly authorized successor plan. An accepted command writes its state, event, audit, dispatch where needed, and idempotency record in one unit of work. A domain rejection throws inside that unit and becomes a typed failure after abort. Infrastructure errors propagate. A replay returns the previously committed receipt only after current authorization. The internal fingerprint is supplied by the trusted request boundary. Exact HTTP canonicalization and response DTOs remain CR-012.

The application port has no raw SQL, Prisma, nested transaction or queue connection. A concrete transaction adapter must implement the ADR lock order, short-lived operation scopes, bounded retries, ambiguous commit recovery, event uniqueness and consistent module-owned writes. Worker state decisions are pure. Binding attempts, leases, checkpoints, reservations and worker dispatch to a single guarded write set remains the subsequent physical adapter implementation. No service is enabled here.

## Local verification

Pinned Node 26.15.0 and npm 12.2.0 on Linux x64.

- 284 compiled tests and 284 source coverage tests passed, including 51 new job tests.
- Strict build, source typecheck, public type and runtime verification, dependency boundaries, lint and format passed.
- Per-file coverage floors passed. The job-state implementation measured 100% on all four metrics; job-commands measured 98% lines, 98.24% statements, 100% functions and 98.21% branches.
- Traceability still covers 286 original decisions, 530 architecture rule/verification identities and 781 catalog cases. The F03 logical baseline checks 32 table identities, 53 route identities and ten job states. No catalog case was promoted.
- Build tooling telemetry is disabled in hosted CI.

These are pure behavior and transaction-double results. Database row-level concurrency, rollback under real PostgreSQL, worker fencing against persistent state, verified media checkpoints, dispatch reconciliation and capacity reservation proofs require F03.04–F03.05. F03.02's isolated qualification remains independent evidence. No production schema, broker, external I/O or application dependency has been added.

## Next review

Before F03.04 physical schema and migration work, resolve group B (CR-011, CR-015, CR-025) and the relevant group C decisions (CR-005, CR-004, CR-010). CR-012 remains a separate API-contract prerequisite. The unresolved decisions retain their existing status.
