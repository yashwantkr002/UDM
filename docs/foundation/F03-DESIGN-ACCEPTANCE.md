# F03.01 — Persistence and job control review

**Started 2026-12-23 IST. Design proposals await owner approval.** F02 merged through [PR #2](https://github.com/yashwantkr002/UDM/pull/2) at [601ceab](https://github.com/yashwantkr002/UDM/commit/601ceab1092981e2fc1a9dba463ea477bcd79902). [Post-merge CI 51239721974](https://github.com/yashwantkr002/UDM/actions/runs/51239721974) passed on both required runners with 233 compiled tests and the same 233 source tests per runner. Deployment egress, live site access and real transfers remain gated.

## Decision requested first

Review [ADR-008](../adr/ADR-008-JOB-TRANSACTIONS-AND-FENCING.md) together with CR-003, CR-027 and CR-028. The decision is whether one application service should serialize job transitions, use a transaction port across module owners and distinguish worker handoff from retry, pause and cancellation. F03-AD-001 through F03-AD-008 are proposed additions. No existing decision or rule has been relabeled.

An example shows why this comes first. A worker hands off a verified stage and loses its queue acknowledgement. A replacement starts the next stage. The first worker then wakes up and reports success. The old result must be rejected by the database even if both workers saw the same running status. The proposed design uses a generation to reject stale messages and a fence to reject stale writes.

## All ten F03 dependencies

The [consolidation register](../adr/CONSOLIDATION-REVIEW.md) sets each item below to P0 for its dependent work. The groups below describe review order. They do not require all ten to close before any independent work begins.

| Group | Open CR | Decision still needed | First affected boundary and proof |
| --- | --- | --- | --- |
| A | CR-003 | Transition authority, job version, attempt, lease and handoff | DB-010–016, DB-023–024. Exercise duplicate claims and stale writers. |
| A | CR-027 | One application transaction with module ownership | DB-022–025. Roll back a failed use case and verify no partial writes or private repository imports. |
| A | CR-028 | Pause, cancel, retry, lost worker and shutdown precedence | API-015–018. Race stop requests with publication and exercise shutdown recovery. |
| B | CR-011 | Account to owner mapping, session and credential lifecycle, hosted administrator MFA and recovery | DB-001, DB-026–032 and API-041–053. Prove ownership and revocation. The 53 routes do not yet include hosted MFA provisioning. |
| B | CR-015 | Encrypted input and source references, key lifecycle, expiry and cleanup | DB-004, DB-007, DB-009. Check reauthorization, restart, rotation and redaction. |
| B | CR-025 | Retention by data class with backup and deletion behavior | DB-013, DB-019–025 and identity data. Test active references and idempotent purge. Preserve provisional LLD defaults until reviewed. |
| C | CR-005 | Remove circular job and inspection creation dependencies | API-001–006 and DB-004, DB-010. A proposed job-first transaction must locate protected input before snapshot creation. Verify refresh creates an independent snapshot. |
| C | CR-004 | Versioned contracts for selected formats, tracks, plan, segments and processing intent | DB-005–009, DB-018 and API-007. Round-trip plans and reject incompatible or expired options. No fabricated qualities. |
| C | CR-010 | Atomic capacity reservations and expiry | DB-017. Exercise concurrent quota claims, crash reconciliation and resource release. Coordinate F04 storage work with CR-026. |
| D | CR-012 | Exact request and response DTOs, idempotent replay, ETags, pagination and public errors | API-001–053. Compare OpenAPI, runtime validation and consumer fixtures. Protected routes require server-derived identity. |

## Baseline check available now

Run `npm run f03:verify` from the repository root. It requires Node and the checked-in repository files only. The CI job executes this after traceability on Ubuntu and Windows.

- [Verifier](../../scripts/verify-f03-baseline.mjs) compares the 32 table ID/name pairs and 53 endpoint ID/method/path tuples to the [review fixture](../../tests/foundation/f03-catalog.json). It separately compares the LLD-010 transition graph, including four immutable terminal states.
- Nine in-memory negative cases cover missing, duplicated or reassigned catalog entries, method drift, illegal handoff, terminal reopening and cancellation drift. The checks do not change repository files.
- The fixture captures the approved logical identities from the F02 merge. Review any intentional ID or graph change against its ADR. Column definitions, DTO bodies, executable constraints, live services and security behavior still require implementation and evidence.
- `npm run traceability:verify` remains the check for all 286 original decisions, 530 planned AR/VER pairs and 781 regression entries. No new runtime cases are promoted by this preflight.

## Proposed order of implementation

| Step | Work and entry condition | Exit evidence |
| --- | --- | --- |
| F03.01 | Catalog integrity, design review, infrastructure prerequisites | Baseline CI and owner disposition of group A |
| F03.02 | Qualify the F03 toolchain under ADR-002. This is independent of the product schema. | Record exact versions and lockfile, clean installation, disposable PostgreSQL and Redis checks, Prisma migration and client smoke tests, BullMQ enqueue, redelivery and restart evidence |
| F03.03 | After group A approval, implement pure job state, command and transaction ports with injected time and IDs | Deterministic transition, replay, race and module-boundary tests. No live adapter claim |
| F03.04 | After B and relevant C decisions, review physical schema and additive migrations, then implement owner, job, inspection and capacity integrity | Real PostgreSQL composite ownership, constraints, transaction rollback, locking, empty database and upgrade tests |
| F03.05 | Integrate queue, outbox, leases and fenced recovery using the qualified adapters | Independent workers, duplicate delivery, lost acknowledgement, crash and cleanup evidence |
| F03.06 | Complete approved scoped authentication, inspection and job command contracts with group D | Runtime validators, OpenAPI consistency, authorization, idempotency, session and redaction tests |
| F03.07 | Verify combined phase scope | Two-platform CI, infrastructure evidence, reviewed catalog links and protected merge review |

## F03.02 prerequisites

Keep the existing Node 26.15.0 and npm 12.2.0 baseline unless a reviewed qualification change is needed. The current dependency lock provides the F01/F02 toolchain. PostgreSQL, Prisma, Redis and BullMQ are selected technologies. Exact versions and runtime compatibility remain unqualified. Do not infer compatibility from a package installation.

Record server build or pinned image identity, CLI and client versions, applicable driver and adapter versions, platform and architecture, lockfile revision and actual commands. Use disposable isolated services per run, separate migration and application privileges and synthetic data. Exercise database create, migrate, reconnect, transactional rollback, queue acknowledgement, redelivery and teardown. Never test against user data or print connection credentials. Report the client OS and service host separately. A green foundation job alone cannot qualify services.

## Group A verification plan

These scenarios are proposals for eventual admission under ADR-003. They have no passed status. The database and queue cases require real dependencies under AR-293 and AR-494–500.

| Scenario | Required observation |
| --- | --- |
| Two claimers race one dispatch | Only one fresh attempt, fence, lease and reservation commit. The loser cannot send work. |
| Lease expires exactly at the guard instant | Heartbeat, checkpoint and publication all reject the old lease. Recovery allocates a greater fence before new work. |
| Handoff commits before queue acknowledgement | Next stage and pending generation survive restart. A duplicate delivery cannot repeat the side effects. |
| Worker dies before or after commit | Uncommitted changes vanish. A committed outbox record can be delivered again without duplicating the aggregate transition. |
| Cancellation and publication race in both orders | The first permitted transition wins. The loser cannot publish an asset or rewrite a terminal job. |
| Pause, cancel and shutdown overlap | A valid checkpoint is required to pause. Cancel supersedes pause. Drain timeouts cannot manufacture an owner command. |
| Same key is replayed after version change or access revocation | An authorized exact replay returns the recorded result. Revoked access discloses nothing. A different body conflicts. |
| Retry budget is exhausted | Stop scheduling, record a redacted dead letter and preserve attempt history. A manual retry creates a distinct linked job. |
| A module operation fails after an earlier write | No partial job, event, reservation or outbox change survives. No external side effect runs during the transaction. |

Rollback of F03.01 needs only a reviewed repository revert. It creates no database, deployment, service, secret, migration or queue. Future migrations require separate review under AR-283–286.
