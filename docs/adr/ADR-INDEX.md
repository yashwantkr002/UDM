# Architecture decision record index
The locked decision register is ../MASTER-TRACKER.md. The 28 tracked consolidation items are in CONSOLIDATION-REVIEW.md. Three consolidation CRs are approved and locked (25 design items open); ADR-004 adds three separately approved foundation policies. CR-023 F01-scope validation accepted, later phase-specific review mandatory.

| ADR | Related CR | Status | Evidence |
|---|---|---|---|
| [ADR-001](ADR-001-DIRECT-MEDIA-ROUTING.md) | CR-001 | Approved / Locked | Implementation and verification planned |
| [ADR-002](ADR-002-STAGED-TOOLCHAIN-QUALIFICATION.md) | CR-018 | Approved / Locked | F01 toolchain verified; mandatory later phase qualifications |
| [ADR-003](ADR-003-VERSIONED-REGRESSION-CATALOG.md) | CR-023 | Approved / Locked | Catalog and pinned CI structural gate verified; F01-scope review accepted under ADR-004 |
| [ADR-004](ADR-004-FOUNDATION-ACCEPTANCE-POLICY.md) | F01-AD-001/002/003 | Approved / Locked | Scoped coverage, retention and phased review qualified; merge separate |

 For each approved CR, create ADR-NNN with:
- status, date, owner, related CR and impacted prior decisions/rules;
- context, alternatives, chosen decision, consequences and scope;
- exact contract/schema changes, migration/reversal implications and tests;
- review/approval evidence and related implementation commits.
Preserve all historic decisions and document supersession explicitly.

2026-12-22 (F01 acceptance and policy lock): project owner explicitly approved F01-AD-001 (per-file 90% lines/statements/functions, 85% branches), F01-AD-002 (14-day coverage summary retention), and F01-AD-003 (phase-wise semantic mapping review) and requested F01 acceptance/remaining merge-gate verification. Recorded all three in [ADR-004 (F01 policies)](ADR-004-FOUNDATION-ACCEPTANCE-POLICY.md). Foundation implementation and scoped technical acceptance approved: [run 51014505980](https://github.com/yashwantkr002/UDM/actions/runs/51014505980) at `ad555f8` and documentation-head [run 51015158307](https://github.com/yashwantkr002/UDM/actions/runs/51015158307) at `728f6d79e76c12d73f0c9afaac85a72402427262` passed on both pinned OS runners. CR-018 qualified in F01 only, CR-023 F01-scope review accepted; subsequent phase-specific semantic/fixture reviews remain mandatory. 286 original LLD decisions, 530 planned AR/VER IDs, 586 catalog entries (46 scoped historical passes) unchanged; F01-AD IDs are separate additive operational decisions. 25 design-open CRs remain. PR #1 unmerged; final policy-record head requires CI. No review submissions or unresolved threads were returned; mergeability observed, not a substitute for required branch checks. No authenticated branch protection/ruleset visibility: connector lacks that endpoint and settings browser returned signed-out 404, not proof of absence. Verify both classic branch protection and active rules before merge; no settings changed, no merge authorization inferred. F02 implementation remains blocked until foundation integration and CR-002/007 approvals.
