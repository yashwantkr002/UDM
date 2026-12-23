# F03.04 prerequisites — Group C design review

**Proposed on 2026-12-23 IST. Owner approval pending.** Group A and [Group B](F03-GROUP-B-DESIGN-REVIEW.md) are locked. The remaining F03 design dependencies are CR-004/005/010/012. This review addresses the first three. CR-012 (Group D) must still define exact APIs, including additive identity/MFA and deletion operations.

| CR | Proposed ADR | Decisions | Review focus |
| --- | --- | --- | --- |
| CR-005 | [ADR-012](../adr/ADR-012-JOB-FIRST-INSPECTION-AND-SELECTION.md) | F03-AD-027–031 (5) | Job-first creation, atomic successful snapshot, refresh ancestry, authorized selection, kind-specific constraints |
| CR-004 | [ADR-013](../adr/ADR-013-VERSIONED-MEDIA-AND-PLAN-CONTRACTS.md) | F03-AD-032–039 (8) | V1 formats/tracks/sizes/options, bounded immutable transfer and processing plans, compatible plan revision |
| CR-010 | [ADR-014](../adr/ADR-014-ATOMIC-CAPACITY-AND-RESOURCE-RESERVATIONS.md) | F03-AD-040–046 (7) | Durable scope limits, all-or-none grants, admission, physical capacity, reconciliation and scheduling |

20 proposed additive decisions, one proposed additive table (DB-ADD-002 / DB-033 resource_capacity_scopes). Neither candidate schema nor API catalog has been changed. Eleven of 28 CRs are locked; 17 remain open (9 P0, 8 P1), including four F03 items. If all three Group C CRs are approved, 14 will be locked and 14 open (6 P0, 8 P1), with only CR-012 open among F03 prerequisites.

## User-visible workflow and integrity

```mermaid
flowchart TD
    A["Paste authorized URL"] --> B["Accept inspection job"]
    B --> C["Policy-validated route"]
    C --> D{"Admissible media?"}
    D -->|No| E["Typed job failure"]
    D -->|Yes| F["Commit successful snapshot"]
    F --> G["Show actual options"]
    G --> H["Select exact output"]
    H --> I["Accept download job and plan"]
    I --> J["Claim capacity and execute"]
    J --> K["Verify and publish"]
    K --> L["Save to device"]
```

The creation receipt contains a job identity. Snapshot and options do not exist until successful inspection completion. Refresh creates a separate job and snapshot. Download creation requires the chosen authorized option, not a URL posted directly to the download endpoint. Display 1080p, 720p, 480p etc. only if actually available; a lone direct 720p file does not imply other resolutions. The first vertical slice ends with verified local delivery in F04, not with these database designs.

| Concern | Candidate resolution |
| --- | --- |
| Inspection and job reference each other | DB-010 inspection parent first, DB-004 unique successful snapshot child. No mandatory circular creation dependency. |
| Option authority | DB-005–008 same-owner and same-item constraints; explicit selected intent, actual formats, independent selection TTL. |
| Execution | DB-009 immutable plan revision with DB-018 if required. Bind attempts and checkpoints to revision. Reauthorize protected data before use. |
| First reservation race | Proposed DB-033 row exists even before DB-017 has any grants. Serialize all affected scope locks before aggregating commitments. |
| Crash and resource cleanup | Expired attempt is fenced out; charge physical commitments until verified process/file reconciliation. |
| Delivery | Later CR-009/013/026 decide file publication, delivery and exact storage amplification. Saving to device remains distinct from server job success. |

## Material choices requiring owner approval

- 20 outstanding nonterminal jobs per owner instead of 20 queued-only jobs; admission includes paused work, retry and handoff. Existing active limits retained.
- Add one durable capacity scope table, rather than making Redis authoritative or locking only reservation rows. Baseline 32 identities remain until reviewed additive change.
- A maximum of 16 typed processing steps and 16 MiB canonical descriptor metadata per plan, in addition to the existing manifest/candidate/ref bounds. Large protected artifacts need later storage qualification.
- Failed, cancelled or unsupported inspections produce no selectable snapshot. Refresh requires still-valid original input or a new paste. Selection does not authorize arbitrary source substitutions or generate additional qualities.
- Immutable revision and source compatibility proof before resume; no hot swap or old-plan fallback. Capacity remains charged after lease expiry until verified reclaim. Scheduler aging interval 60 seconds; capacity deferral 1–5 seconds without charging execution attempts.

## Acceptance plan

| Gate | Planned evidence |
| --- | --- |
| Atomic inspection and download | Real PostgreSQL concurrent requests and rollback at each write boundary. No partial snapshot, job, receipt, allocation or dispatch. |
| Relationship constraints | Negative same-owner/wrong-item, wrong-job-kind, mismatched option/plan revision, invalid discriminants and duplicate completion fixtures. |
| Freshness and replay | Exact input/selection/source expiry boundaries, refreshed ancestry and AAD isolation, revoked-owner replay and correct replay after selection expiration. |
| Versioned contracts | Strict validators, canonical hash agreement, bounded descriptor artifacts, no leaked secrets, exact vs estimated vs unknown size, muxed/source dedup and incompatible pair. |
| Plan recovery | Refresh/claim races, stale generation/attempt, changed resource identity, matching or mismatched checkpoint and unsupported conversion. |
| Quota integrity | Empty scope race, overlapping scopes, denial rollback, idempotency, limit reduction, fenced renew/release and durable deferral. |
| Physical quota | Independently prove stream permits, bounded transfer, process isolation, disk growth prevention, worker death, retained artifacts and reconciliation before releasing charge. |
| Schema change | Review DB-033 additive catalog and verifier change, actual DDL/Prisma migrations, privileges, indexes, lock order, empty install and upgrade with existing state. |

All evidence is planned. No new regression case is marked passed. F03.02's isolated service evidence and F03.03's pure job tests do not verify these new contracts. After approval, proceed to physical database design for F03.04 and review exact Group D HTTP contracts before dependent API activation. CR-006/008/009/013/016/017/026 remain separate implementation or release dependencies. Do not activate live extraction/download or deploy new services at this step.

**Approval scope:** ADR-012/013/014, CR-005/004/010, F03-AD-027–046 and DB-ADD-002 (DB-033). Explicit owner approval is required before revising the approved logical catalog or implementing the dependent migrations.
