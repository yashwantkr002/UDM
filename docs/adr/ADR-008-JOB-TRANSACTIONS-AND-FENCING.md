# ADR-008 — Job transactions, worker ownership and controls

**Approved and locked on 2026-12-23 IST.** The project owner approved ADR-008, CR-003, CR-027, CR-028 and F03-AD-001 through F03-AD-008 at reviewed commit [8f5593c7](https://github.com/yashwantkr002/UDM/commit/8f5593c7dfe8c28b877f3b164d3f4a2e357f60a3). This is a design decision. It changes no approved rule, migration or endpoint.

## Problem

The [job graph](../lld/LLD-v1.0.md#job-state-machine) has no transition from running to queued. A successful stage must be able to give work to a different worker without consuming a retry or rewinding job status. A worker may also resume after losing its lease. Its old writes must fail even if the job still says running.

The alternative of making the queue responsible for status leaves a gap between committing a database update and sending the next message. Using retry_wait for every successful handoff would conflate success and failure. The approved design uses a durable handoff marker with the existing status graph.

## Locked decisions

| ID | Locked contract | Primary rules |
| --- | --- | --- |
| F03-AD-001 | Job Management alone changes job status, stage, generation, version and fence. PostgreSQL holds the authoritative state. Engines return observations. | AR-192, AR-195–202, AR-258–261 |
| F03-AD-002 | Core defines a transaction port. The adapter binds module-owned application operations to one database transaction. The application never receives Prisma or another module's repository. | AR-014–018, AR-239, AR-241, AR-275–279 |
| F03-AD-003 | Each dispatch has a generation. Each claim issues a fresh attempt UUID and strictly larger job fence. Authoritative worker mutations require the current lease, identity, stage, generation and expected version. | AR-200, AR-211–215, AR-258–261 |
| F03-AD-004 | A successful cross-worker handoff keeps running status, advances stage, releases the old lease and schedules the next generation atomically. Only one pending handoff may be claimed. | AR-197–198, AR-207, AR-228, AR-265, AR-271 |
| F03-AD-005 | The outbox dispatches versioned identifiers. Duplicate, delayed and reordered messages cannot repeat a claim. A reconciler can reissue missing delivery for the same eligible generation. | AR-203–208, AR-227, AR-271–272 |
| F03-AD-006 | Pause requires a resumable transfer and a verified checkpoint. Cancel takes precedence over pause. Database serialization decides completion versus cancellation. | AR-220–222, AR-262, AR-264, AR-316 |
| F03-AD-007 | Shutdown drains work for a bounded interval. Failed execution and lost leases consume bounded budgets. Retry of an immutable terminal job creates a linked successor after renewed authorization. | AR-199, AR-223–228, AR-263, AR-273, AR-317 |
| F03-AD-008 | Each accepted owner command commits its idempotency record, expected-version update, durable event and necessary outbox messages together. Reauthorize before replay. | AR-209–210, AR-235, AR-265, AR-270, AR-318–322, AR-341 |

Impacted decisions include LLD-002-D01–D07, LLD-010-D01–D11, D14–D18 and D20–D23, LLD-011-D09–D13, D16–D20 and D23, and the LLD-012 conditional mutation and job-control contracts. See the [catalog](../lld/DATABASE-CATALOG.md) and [API catalog](../lld/API-CATALOG.md).

## Transaction boundary

Core defines `UnitOfWork.run<T>(work: (operations: TransactionOperations) => Promise<T>): Promise<T>`. The composition root supplies one adapter. TransactionOperations is a short-lived set of public command and query interfaces. It exposes no SQL client, repository lookup, transaction nesting or queue connection. An operation failure aborts the transaction. A result becomes visible only after commit. Each operation validates its invariants inside the same transaction. Calls after scope exit fail.

| Logical data | Exclusive write responsibility |
| --- | --- |
| DB-010–016 and DB-024 | Job Management owns jobs, attempts, leases, checkpoints, commands, events, stage budgets and dead letters |
| DB-017 | Capacity service reserves, renews and releases through its transaction interface under CR-010 |
| DB-022 | Idempotency service owns request keys and result references |
| DB-023 | Outbox service owns append, claim, publication and retry bookkeeping. The originating use case determines the event. |
| DB-025 | Audit service appends restricted records for the transaction |

Use the locked Read Committed default. Serialize locks in one order for every operation that touches the relevant rows. Start with owner authorization and idempotency, then jobs ordered by UUID, lease and attempt, budget and resource scopes in canonical order, then append event, audit and outbox records. Recheck authoritative predicates after acquiring locks. Reserve capacity through a public operation. External calls, queue publication, file writes and media work run outside transactions. Limit deadlock or serialization retries to three total transaction attempts within the original deadline. After an ambiguous commit outcome, use a fresh transaction to look up the durable idempotency or attempt result before repeating work. A lost commit acknowledgement alone cannot establish rollback.

## Locked logical storage contracts

- DB-010 jobs gains nullable `dispatch_generation BIGINT`. A non-null value must equal the positive current generation. It is admitted only for queued work or a running job between workers. The claim clears it under lock. A cross-table guard enforces exclusivity with DB-012. A queued initial job starts at version 1, generation 1 and fence 0. Increment version once per externally visible aggregate mutation. Heartbeat renewals do not change the public version. Keep generation and fence independent.
- DB-011 retains a unique job and attempt-number pair and unique job and fence pair. DB-012 has at most one row per job. Bind its owner, job, attempt, generation, worker and fence to the matching DB-011 identity with a composite foreign key. Each successful claim increments the persistent fence, including a recovery claim. Deleting a lease never resets it.
- DB-014 records command identity, authorized owner, generation and requested action. DB-015 uses unique job and sequence, allocated under the job lock. DB-016 tracks failed or abandoned tries by stage. DB-022 has a unique owner, operation and key. DB-023 uses an immutable event UUID and a unique logical dispatch identity for the job, stage and generation. Re-delivery reuses that identity. The queue payload is limited to schema version 1, eventId, jobId, stage and generation as decimal text for the counter. No URL, token, user input or media payload may enter it.
- Compare claim eligibility using the database clock at the point of mutation. The domain receives that instant as data. A valid lease requires `expires_at > now`. Equality is expired. Cap renewal at the operation deadline. Guard every attempt-owned state change by owner, job, attempt, worker, generation, fence, stage, live lease, expected status and version. A zero-row update stops the entire write set. On a control-driven version change reload the command and use its allowed acknowledgement path. Never retry an old success with a newer version.
- These fields refine existing logical tables. Exact DDL, composite unique keys, timeouts and query plans require subsequent review and real PostgreSQL tests. No schema application is authorized by this proposal.

## Execution and race rules

| Event | Guard and atomic outcome |
| --- | --- |
| First claim or handoff claim | Match pending generation, stage, deadline and capacity, with no active lease. Allocate the next attempt and fence, reserve capacity and clear the marker. Queued enters running. A handoff remains running. |
| Successful handoff | Verify the current attempt and any required artifact identity. End that attempt, remove its lease and release its reservations. Set next stage, increment generation, set the dispatch marker, append the event and outbox record. No retry charge against the next stage. |
| Duplicate delivery | If the stage, generation or marker differs, do no work. Acknowledge only after the durable result is known. On unavailable capacity leave the marker eligible and defer delivery. |
| Pause and resume | Only a currently resumable download may enter pause_requested. Stop new work, verify and persist a checkpoint, release resources and transition to paused. Resume rechecks ownership, capability and source identity, then queues a fresh generation. Unsupported stages, inspections and handoff gaps cannot pause. |
| Cancellation | Queued, retry_wait or paused can enter cancelled directly. Running or pause_requested enters cancel_requested and clears pending dispatch. Only cleanup may then finish cancellation. The live worker or a fenced recovery owner confirms durable cleanup before cancelled. A pending handoff with no worker uses the recovery path. |
| Completion race | A committed terminal state is immutable. If cancellation intent commits first, publication fails. If final publication commits first, a later cancel cannot undo it. Physical file publication and reconciliation remain CR-009. |
| Retry and recovery | An eligible transient running failure enters retry_wait. When due, queue a new generation. An expired lease is fenced out before recovery. The scanner locks the job, verifies expiry and closes the abandoned attempt. For pause_requested recover a verified checkpoint or fail. For cancel_requested continue cleanup only. A running handoff with no lease uses its existing dispatch. |
| Shutdown | Stop claims, allow up to 30 seconds of drain within the remaining deadline, then relinquish through the guarded recovery path or let the lease expire. Existing cancel or pause intent wins. Shutdown never fabricates user intent. |
| Exhaustion | A permanent or exhausted execution failure ends in failed with a redacted reason. Record exhaustion in DB-024. A failed job may be retried manually only as a new, independently authorized job with a parent reference. A cancelled job cannot be resurrected. |

Initial lease, heartbeat and recovery scan intervals remain 60, 15 and 30 seconds. Apply the existing three recovery cycle ceiling and 5-second to 5-minute backoff. Keep a distinct attempt row for each claim. For retry budgeting, use a maximum of three tries for inspection stages, three for transfer stages and two for processing stages. Increment the failed-attempt count once when a try fails or is abandoned, then compare it with the limit before rescheduling. Successful handoffs and verified pauses neither charge nor reset failures. Lease recovery also consumes the separate recovery budget. Exhausted cancellation cleanup remains cancel_requested, releases execution authority, records a redacted operational incident and requires reconciliation. It cannot silently become completed or failed.

## Delivery and replay

The publisher claims a bounded due batch via SKIP LOCKED in a short transaction. Publish outside that transaction, then mark sent only if the claim still belongs to the publisher. Expired claims can be reclaimed. The scanner can reactivate an outstanding dispatch after queue loss, even if publication had been acknowledged. It locks and rechecks the same pending identity. A queue acknowledgement cannot establish job completion.

For API-015–018, authenticate and recheck ownership first. Only an authorized replay of the same operation, target and payload may return the recorded result before version comparison. A reused key with a different request returns 409. A new conditional command requires If-Match, returning 428 when absent, 412 when stale and 409 for a disallowed transition. A pending command response describes its accepted intent. Only durable acknowledgement establishes paused or cancelled. The final DTOs, comparison format, retention and endpoint-specific replay rules remain CR-012 and CR-025.

## Consequences and reversal

The extra marker makes a handoff visible to the reconciler and keeps job status stable across workers. It also requires a pending-dispatch index and consistent lock ordering. The approved LLD and all 32 logical table identities remain unchanged. Future rollout must use additive migrations, deploy compatible readers before writers and drain outstanding generations before disabling the new claim path. Preserve event, attempt and fence history. Never reset the database for rollback.

The race and fault cases in the [F03.01 review](../foundation/F03-DESIGN-ACCEPTANCE.md) are required evidence for dependent implementation. Approval of this ADR alone cannot qualify a runtime, release a public API, enable real downloads or close the other seven F03 change requests.
