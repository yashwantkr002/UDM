# ADR-014 — Atomic capacity and resource reservations

**Proposed on 2026-12-23 IST. Owner approval pending.** Resolves CR-010 if approved, including proposed additive logical table DB-ADD-002 / DB-033. Refines LLD-008–011 and ADR-008/011. No physical quota or scheduler enforcement is active yet.

| ID | Proposed contract | Primary rules |
| --- | --- | --- |
| F03-AD-040 | Add durable typed capacity-scope rows as canonical lock targets and authoritative versioned limits even when no reservations exist. | AR-140–145, AR-218–219, AR-241–244, AR-265–266 |
| F03-AD-041 | Charge all relevant scopes atomically under canonical ordered row locks and a fresh post-lock aggregate read; admission and claim roll back on denial. | AR-140–145, AR-200, AR-218–219, AR-265–266, AR-275–279 |
| F03-AD-042 | Bound each owner's outstanding admitted jobs and separate active execution quotas from admission and retained-resource commitments. | AR-213, AR-218–219, AR-232–235, AR-266 |
| F03-AD-043 | Reserve worker/host/volume resources and enforce local permit consumption, with bounded storage and explicit deployment budgets. | AR-140–145, AR-167–174, AR-218–219, AR-266, AR-405–408 |
| F03-AD-044 | Fence allocation renewal/release and include reclaim-pending commitments until quiescence or cleanup is verified. Lease expiry alone never proves a physical resource is free. | AR-211–215, AR-221–228, AR-265–269 |
| F03-AD-045 | Grow reservations before use and settle staged/retained storage with fenced publication and proven deletion, preserving accounting across restart. | AR-143–155, AR-221–234, AR-265–269, AR-405–408 |
| F03-AD-046 | Defer unavailable-capacity dispatch without consuming execution attempts; use bounded priority aging, due scheduling and durable dispatch identity. | AR-203–208, AR-216–219, AR-223–228, AR-271–273 |

## Proposed additive table and reservation contract

DB-ADD-002 / **DB-033 resource_capacity_scopes** is an explicit candidate addition (32 existing + 1 = 33 logical tables only after owner approval and catalog review). DB-017 remains resource_reservations. Locking only existing reservation rows leaves an empty-scope race; using Redis as quota authority would break atomic job acceptance. Advisory locks can serialize empty scopes but do not provide a durable authoritative capacity row. Prefer a normalized lock/limit row over mixed reservation sentinel rows. The current catalog and verifier are unchanged pending approval.

| Record | Required logical attributes |
| --- | --- |
| DB-033 | immutable scope UUID; kind deployment/owner/job/worker/host/volume; stable registered scope key; typed resource and unit; nonnegative BIGINT limit; positive policy revision; enabled and timestamps; unique kind/key/resource |
| DB-017 | reservation id, allocation group id, scope FK, owner/job and optional attempt, type admission/attempt/retained, positive BIGINT quantity, scope policy revision, state held/reclaim_pending/released, generation/fence where attempt-owned, expiry/deadline, release/reconciliation proof and time; unique group/scope |

Scope identity comes from trusted server composition/registration. Worker incarnation IDs are distinct after restart and bound to qualified host and volume identities. Provision deployment/host/volume/worker limits before service eligibility; provision owner/job scopes from authoritative versioned settings under the same owner/job lock. Missing, disabled or inconsistent scopes deny new allocation. No client supplies limit, unit, worker identity or scope key. Admin changes are audited and serialized with claims. Lowering limits never removes existing commitments; deny new grants until within the new cap.

## Transaction protocol

Use Read Committed under ADR-008. Lock identity, relevant job(s), lease/attempt, applicable selection/artifact rows and budget first. Lock every affected DB-033 row in sorted UUID order. After all locks are held, run a separate aggregate statement over DB-017 so the read observes preceding committed allocations. Count every chargeable held or reclaim_pending commitment, including expired rows until quiescence/reconciliation is proved. Check all requested amounts against all applicable limits, validate unit and overflow, then insert all allocation rows or none. Job admission and initial outbox or current claim/lease/fence change use the same transaction. No race-prone count followed by an unlocked insert, no Redis authority, no partial grants. Enforce through the quota module's transaction-bound public operation with reviewed database write privileges; no bypassing raw repositories. Same ordered locks for renew, increase, release, policy updates and reconciliation. Exact authorized idempotent replay returns the prior accepted job rather than charging new admission. No external I/O under database locks.

## Product limits and physical capacity

Retain the approved provisional concurrency values below. Explicit proposed interpretation: the current **20 pending jobs per owner** becomes a cap of **20 outstanding accepted nonterminal jobs per owner**. Queued, active, paused, retry_wait, cancelling and handoff jobs continue holding one admission slot until terminal state. This avoids an active job returning to a full pending queue and prevents unlimited paused jobs. It is deliberately stricter and requires owner approval. Terminal transition releases admission independently of physical cleanup.

| Scope | Initial product limit / rule |
| --- | --- |
| Owner | 20 outstanding jobs; max 2 active inspections, 2 active download jobs (including their processing stage), 1 active processing job; a processing download consumes both applicable owner slots; retain the owner download slot across a running-stage handoff, charging it once per job |
| Worker | 3 active download transfers, 2 processing, 1 transcode, 2 probes; browser limits follow approved LLD (1 warm, 2 maximum processes, bounded contexts) |
| Streams | At most 12 simultaneous stream requests per worker, 4 per job, 4 per approved origin per worker. Book bounded job and worker permits in the attempt grant (max 4/job). Acquire per-origin permit in the trusted local adapter after policy validation; re-evaluate on redirect. No extractor-owned bypass. |
| Transfer and storage | Existing 10 GiB total transfer ceiling per job; separate finite host/volume storage budgets cover inputs, intermediates, outputs and overhead. Unknown size reserves a conservative bounded maximum and a qualified bounded processing profile or is denied. |
| Bandwidth, memory, CPU | Explicit finite deployment/worker and host limits are mandatory before eligible operation. Reserve unit-typed capacity, enforce local byte-rate token buckets, process/OS memory and CPU limits. No invented hardware-specific capacity figures; prove limits and calibrate under CR-022/026. |

The worker may consume only the capacity bound to its current allocation and live authorized attempt. Translate logical quotas into qualified process/network/storage enforcement before enabling workload; a database counter alone is not physical isolation. Disk commitments include allocated and actually occupied managed bytes until verified deletion, not remaining capacity plus a duplicate charge for the same bytes. Verify real free space and OS quota before writing; external disk use can still cause a typed resource failure. Exact worst-case amplification and artifact publication remain CR-026/009.

## Lifecycle and crash responsibility

Admission stays chargeable until terminal transition. Attempt grants have renewal capped by the 60-second lease and operation deadline; 15-second heartbeat and equality-expired guard from ADR-008. On pause, handoff, finish or cancellation, release stage-specific execution quantities only when that stage's work has stopped; preserve applicable job-level active slots across a running handoff until leaving running execution; keep actual retained bytes charged. A dead process or expired lease loses authority immediately but an expired grant may still represent running work or occupied disk. Mark reclaim_pending and charge until trusted evidence of quiescence or verified cleanup. A fresh fenced attempt may claim only if capacity still exists; never use lease expiry as proof of physical release. Reconciliation of worker/volume incarnation and artifacts must establish the released quantity; unavailable proof is an operator incident, not a free slot. Stale attempts cannot renew, free or modify a newer allocation.

Increase all affected reservations atomically **before** exceeding an allocated amount. Failure stops growth and follows approved failure/recovery. At fenced publication, atomically convert the verified retained artifact commitment and release only proved-unused quantities. Charge both physical copies when both still exist; same bytes on the same volume are not charged twice on a metadata-only move. Paused, failed, quarantined or cancelled workspace bytes remain charged until reconciled under ADR-011. Preserve cleanup responsibility through restart without silently releasing resources or extending source authority.

## Capacity-aware scheduling

PostgreSQL determines eligibility, due time and dispatch generation; queue delivery is a wake-up hint. Select bounded due candidates, skip unavailable capacity without creating an attempt or consuming retry/recovery budget. Propose internal priority base low/normal/high = 0/1/2; eligible age promotes one level per 60 seconds up to 2, tie by oldest eligible timestamp then job UUID. Retain eligible-since across capacity deferrals; no customer-supplied privileged priority. Store a bounded 1–5-second jittered next_run_at deferral and reissue the same durable generation. Acknowledge a capacity-denied queue delivery only after durable deferral, not as successful work. A bounded search should skip blocked candidates, but fairness is conditional on capacity and availability; no unlimited waiting guarantee beyond deadline. Fresh execution uses ADR-008's failure/recovery budgets only for actual attempts.

## Tests, migration and consequences

Test two simultaneous claims into a previously empty scope, overlapping scopes in reverse request order, owner admission denial and replay, quota lowered during active grant, worker/host/volume oversubscription, failed partial acquisition, stale renew/release after fence change, expired-but-still-running process, hard kill and verified disk cleanup, reservation growth and publication failures, paused storage, capacity deferral without attempt consumption and aging under feasible load. Use real PostgreSQL transactions for allocation proof and independent worker/volume fixtures for actual enforcement. Redact resource diagnostics and prohibit private media or tokens in scope identifiers. Roll forward additively, reconcile preexisting active work before turning on writers, require all scopes present. A rollback cannot discard existing commitments or grant new unbounded work. No actual DB-033 table or schema count change is performed here.

References: [PostgreSQL 18 row locks and explicit locking](https://www.postgresql.org/docs/18/explicit-locking.html), [Read Committed visibility](https://www.postgresql.org/docs/18/transaction-iso.html).
