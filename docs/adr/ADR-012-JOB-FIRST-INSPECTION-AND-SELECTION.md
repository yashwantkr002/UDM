# ADR-012 — Job-first inspection and immutable selection

**Proposed on 2026-12-23 IST. Owner approval pending.** Resolves CR-005 if approved. Refines LLD-010, LLD-011 and LLD-012 without changing the locked job graph or the current endpoint IDs. Depends on approved ADR-001, ADR-006–011 and proposed ADR-013/014.

| ID | Proposed contract | Primary rules |
| --- | --- | --- |
| F03-AD-027 | Admit an owner-authorized inspection job with protected input, receipt, admission reservation, event and outbox in one transaction before any inspection snapshot exists. | AR-192–194, AR-208–210, AR-249–250, AR-265, AR-275–279 |
| F03-AD-028 | Publish exactly one immutable successful snapshot and its admitted formats/options in the same fenced transaction that completes the inspection job. No partial or unsuccessful snapshot. | AR-194, AR-200, AR-214, AR-246–250, AR-256, AR-258–261 |
| F03-AD-029 | Refresh produces a new inspection job with a distinct AAD-bound input envelope and ancestry. Deny expired or unauthorized input and preserve prior snapshots. | AR-214, AR-248–250, AR-254–256, AR-377 |
| F03-AD-030 | Accept a selected download only from an available same-owner snapshot and option, with exact selection and output intent. Create job and its first immutable plan plus required reservations atomically. | AR-192–194, AR-249–250, AR-256–257, AR-265, AR-275–279 |
| F03-AD-031 | Enforce kind-specific relationships and a single canonical lock order across identity, job, selection, plan and capacity operations. Reauthorize exact replay before returning the original result. | AR-239–250, AR-258–261, AR-265, AR-270, AR-275–279, AR-318–322 |

## Creation and completion

1. API-001 (and API-006 refresh) validates the request, current authorization and preliminary URL syntax/routing eligibility. Allocate a server job UUID for ADR-010 envelope AAD. Bound input expiry by creation + 15 minutes, operation deadline and any observed upstream expiry. External policy/crypto preparation happens outside the transaction; recheck the current owner, deadline, policy/config revision and prepared input inside. The worker must still perform the final dedicated routing or explicit validated direct-media path. No generic extraction fallback.
2. In one short transaction lock identity/owner and the idempotency key, then insert DB-010 kind inspection with protected `inspection_input`, no inspection or option FK, queued initial version 1, generation 1, fence 0, dispatch marker, DB-017 admission allocation, DB-022 receipt, DB-015 event and DB-023 dispatch. Any failed predicate/insert rolls everything back. No network, KMS or queue publication inside. API-001/006 return the accepted job identity (proposed 202); exact response envelopes await CR-012.
3. A worker claims by ADR-008. Resolve the registered extractor/config revision and enforce approved scoped ports, policy and freshness. Stage bounded normalized data outside the database. During finalization reauthorize under the current job, generation, attempt, worker, lease, fence, stage, version and deadline. Under that same transaction insert DB-004 successful snapshot, DB-005 media, DB-006 formats, DB-007 encrypted sources and DB-008 selectable options; complete the job, release/settle allocations and append event/outbox. If no policy-admissible option exists, finish via a typed unsuccessful path with no selectable snapshot. Cancellation, expiry, failed extraction or stale worker cannot publish.
4. API-002–005 show only permitted successful snapshots. API-011 job reads derive the linked inspection identity from DB-004's inverse unique job relationship. Selection lifetime is at most 15 minutes from publication. Each option also expires no later than its selected source references' known expiry; one expired option must not invalidate another still-admissible option. Expired metadata may remain in authorized history without conferring selection authority.

## Refresh and download

API-006 uses the original inspection job's protected input by reference, and requires current owner authorization, usable input and renewed route policy. New job gets a fresh envelope encrypted with its own AAD, bounded by its new operation deadline, creation lifetime and known upstream expiry. Never transplant ciphertext or extend an already expired input grant. When the old input is unavailable, require the URL again. An optional same-owner `refresh_of_inspection_job_id` points to the prior inspection job. It is distinct from ADR-008's retry predecessor. Retain old snapshots unchanged. A new idempotency key can request an independent refresh; exact accepted replay returns the same original job.

API-007 first authorizes the historical selection and validates prepared candidate plan outside the transaction without granting work. In the transaction lock the owner, receipt and relevant prior job(s), check snapshot and exact option availability, policy/capability revision, composition and intended output again. Allocate the new DB-010 download job linked to that snapshot and option, insert DB-009 revision 1 and DB-018 revision 1 if required, bind any prepared private staged descriptor artifact only after the job parent exists (no external file writes in this transaction), reserve admission, append event/outbox and store receipt. Insert no job if a new selection is invalid or capacity denied. On exact same-key/body replay, reauthorize the recorded job/result before returning it even if the original selection is now expired. A different body conflicts. Request canonicalization, exact conflict status and error schema await CR-012.

## Candidate relational integrity

| Record | Proposed invariant |
| --- | --- |
| DB-010 inspection job | Protected input on creation; input lifecycle permits later ciphertext purge; inspection/option columns absent. Optional refresh ancestry references a same-owner inspection job. |
| DB-004 snapshot | Unique inspection_job_id, composite owner/job/kind reference to DB-010; immutable facts and data version; mutable availability/retention fields only. |
| DB-005–008 selection graph | All parents and chosen sources belong to the same owner, inspection and media item as appropriate. DB-008 restrictions in ADR-013. |
| DB-010 download job | Required same-owner, same-snapshot option reference; no inspection input envelope. |
| DB-009, DB-018 | Unique job/revision and matching owner, selection and plan references. Latest committed revision is the execution candidate; no circular mandatory current-plan FK. |
| DB-011, DB-013 | Attempt/checkpoint identifies its exact immutable plan revision where applicable. |

Physical PostgreSQL CHECK, UNIQUE, composite FK and guarded transition implementation must enforce the invariants. A nullable composite FK alone is insufficient for a kind-dependent required relationship. Keep referenced immutable metadata until history dependencies drain under ADR-011. A fresh inspection needs only its job parent before snapshot creation, resolving the insertion cycle.

Lock identity/owner and idempotency first, existing jobs in UUID order, lease and attempt, then applicable snapshot/media/format/source/option/plan/artifact rows in canonical table/ID order, then budgets and resource scopes, then append-only records. New job IDs are preallocated and protected by the enclosing operation. Cross-module writes occur only through the transaction-bound module operations of ADR-008. No reverse lock order in cleanup, refresh, claim or publication.

## Alternatives, tests and rollout

Rejected provisional snapshots visible during extraction (partial results and circular prerequisites), mutable selections (races with the user and stale work) and copying encrypted input across jobs (breaks context binding). The selected design requires clients to follow job completion before using the inspection. Test real PostgreSQL rollback after each intermediate insert, two completion writers, owner/media/option mismatch, cancel-first/complete-first, refresh at the expiry boundary, consumed grant and receipt replay after expiry/revocation. No tests are marked passed by this document. Additive schema review, compatible deployment and drain/reconciliation precede actual migrations. No destructive reset or new endpoint is introduced here.
