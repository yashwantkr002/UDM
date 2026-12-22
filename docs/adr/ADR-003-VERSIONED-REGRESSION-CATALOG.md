# ADR-003 — Versioned regression catalog (CR-023)

Status: Approved / Locked, 2026-12-22 IST. Owner: UDM project owner. Approval: explicit user instruction to approve CR-023 versioned regression catalog approach and continue F01 acceptance.

## Context and decision
The reconstructed baseline preserves 286 locked decisions, AR-001–AR-530 and VER-AR-001–VER-AR-530. Exact historical REG identifiers and original scenario links are not proven. The prior API category counts sum to 75 (8+10+12+5+8+12+10+10), not 76; the separate LLD-014 platform scenario count is not changed.

Adopt a new versioned catalog rather than inventing historic case names. Preserve the existing regression family register and any recoverable old IDs. Use `UDM-R1-AR-NNN` for rule-level planned verification intents, `UDM-R1-D-NNN-NN` for decisions without a direct rule link, and preserve existing `FND-UNIT-NNN` test IDs. Additional foundation architecture evidence uses `UDM-R1-FND-ARCH-NNN`. IDs are independent of historical REG and stable VER identifiers; never repurpose them. Mapping is a new semantic association based on the locked reconstructed decision/rule wording, not a recovery of original historical mappings.

Retain all rule records and existing phase scopes, and associate each AR with at least one specific decision and its governing architecture rule-set decision. Unlinked decisions receive separate verification intents; do not force fabricated AR links. Each new intent must be expanded into concrete cases with fixture, action, exact assertion, layer, and evidence before the dependent implementation gate. A planned intent is not a runnable test.

The catalog records the scope, expected outcome, status, source path, tested commit and execution evidence. The 16 existing unit cases and 8 architecture assertions are scoped historical passed evidence at `9ac6db5` only (both CI jobs). An individual scoped pass cannot promote a whole AR. All 530 rule statuses remain planned; future rule-level promotions require reviewed evidence and coordinated tracker/matrix/gate updates. No historical identifiers or locked wording changed; no database/API schema change.

Impacted decisions: LLD-015-D26/D29/D30/D31/D32/D33/D34; AR-517/518/521/522/523/524/528/529. Replaces the incomplete original regression mapping requirement with an approved new catalog, retaining provenance. Adoption and structural validation do not certify every rule's implementation.

## Implementation and verification
- [Traceability matrix](../testing/TRACEABILITY-MATRIX.csv): exact decision IDs, original AR/VER and rule wording/phase unchanged.
- [Regression catalog v1](../testing/REGRESSION-CATALOG-v1.csv): 564 catalog entries: 530 rule intents, 10 decision-only intents, 16 existing FND-UNIT cases and 8 scoped architecture checks (one positive and seven negative). 540 planned, 24 historical scoped passes; no full AR promoted.
- `npm run traceability:verify`: dependency-free structural validation, locked wording digest and deliberate negative mutations; wired into Foundation CI. The gate checks consistency/provenance fields, not remote log content or semantic sufficiency of future cases. Human review remains required.
- Local Node 24.24.0 scratch verification passed (including malformed CSV rejection and 13 negative catalog/matrix cases). Pinned CI structural validation also passed on both runners (see evidence below). CR-023 design approved; F01 gate remains subject to mapping review. No merge or feature start until remaining requirements close.


2026-12-22 (F01.10 hosted evidence): [Foundation CI run 51001221962](https://github.com/yashwantkr002/UDM/actions/runs/51001221962) on `e6934a07ce1a6c49b3ea4f90feed74089e7bac3b` completed successfully at 07:34:18 UTC. Both Ubuntu 24.04 x64 job 157454549768 and Windows 2025 x64 job 157454550425: all steps succeeded, including quality and `npm run traceability:verify`. Actual logs confirm 286 decisions, 530 AR/VER pairs, 564 entries, 540 planned, 24 historical scoped passes; rejection of all 13 negative mutations, and malformed CSV rejection by assertion. Both runners also passed 16/16 unit tests and current foundation gates, zero npm vulnerabilities reported. Structural validation verified; semantic mapping is authored against the reconstructed text and still subject to review; do not claim historical equivalence or full AR execution. All 530 AR statuses planned. No F01 acceptance or merge yet; shared foundation scope and coverage/release gates remain.
