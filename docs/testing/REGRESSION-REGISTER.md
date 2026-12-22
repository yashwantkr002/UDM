# Regression register
Status: original family register retained for provenance; CR-023 design approved in ADR-003. The stable trace IDs VER-AR-001 through VER-AR-530 are independent of original regression IDs. Do not relabel or reuse an existing REG identifier.

| Regression family | Required invariant |
|---|---|
| REG family — routing | No unknown-site generic extraction, no disabled-extractor bypass, approved direct route separate. |
| REG family — quality | Only inspected compatible formats; source vs derived output distinguished. |
| REG family — network | Deny forbidden redirect, private/reserved destinations and invalid scheme; controlled independent egress verification. |
| REG family — lifecycle | Duplicate request/queue messages, stale lease, cancellation/publication races, restart and resume safe. |
| REG family — data | Migrations, uniqueness, ownership constraints, outbox atomicity and auth revocation. |
| REG family — media | No partial publication, corrupt payload fails, correct file signature/hash/streams, cleanup/reconciliation. |
| REG family — delivery | Scoped authorization, expiry/range handling, actual local destination, device/platform limits. |
| REG family — privacy | No credentials or sensitive source data in public errors/logs/queue messages, retention and deletion. |

These are review families, not claims about exact original REG labels or executed results. Preserve recoverable original case IDs without renaming. [Versioned replacement catalog v1](REGRESSION-CATALOG-v1.csv) uses new IDs, preserves all VER-AR references, and records planned intents separately from actual scoped pass evidence. Do not infer historical mapping. Expand intents with concrete cases and fixtures in each workstream.


## Version 1 inventory

564 catalog entries: 530 rule intents, 10 decision-only intents, 16 existing FND-UNIT cases and 8 scoped architecture checks (one positive and seven negative). 540 planned, 24 historical scoped passes; no full AR promoted. The architecture IDs are newly assigned references to observed prior CI assertions, not previous source labels. The source files and run/commit identify the evidence; all 530 rules remain planned. `npm run traceability:verify` validates IDs, exact associations, coverage and evidence-field integrity. It does not verify that planned intent equals a tested feature or that semantic links are historically exact.
