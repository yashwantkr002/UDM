# Regression register
Status: planned; original scenario numbering requires reconciliation (CR-023). The stable trace IDs VER-AR-001 through VER-AR-530 are independent of original regression IDs. Do not relabel or reuse an existing REG identifier.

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

These are review families, not claims about exact original REG labels or executed results. Expand with original case IDs and fixtures in F01 and attach concrete tests as each workstream proceeds.
