# Architecture decision record index
The locked decision register is ../MASTER-TRACKER.md. The 28 tracked consolidation items are in CONSOLIDATION-REVIEW.md. Three amendments are approved and locked (25 design items open); CR-023 validation remains pending.

| ADR | Related CR | Status | Evidence |
|---|---|---|---|
| [ADR-001](ADR-001-DIRECT-MEDIA-ROUTING.md) | CR-001 | Approved / Locked | Implementation and verification planned |
| [ADR-002](ADR-002-STAGED-TOOLCHAIN-QUALIFICATION.md) | CR-018 | Approved / Locked | F01 toolchain verified; mandatory later phase qualifications |
| [ADR-003](ADR-003-VERSIONED-REGRESSION-CATALOG.md) | CR-023 | Approved / Locked | Catalog and pinned CI structural gate verified; semantic mapping review pending |

 For each approved CR, create ADR-NNN with:
- status, date, owner, related CR and impacted prior decisions/rules;
- context, alternatives, chosen decision, consequences and scope;
- exact contract/schema changes, migration/reversal implications and tests;
- review/approval evidence and related implementation commits.
Preserve all historic decisions and document supersession explicitly.
