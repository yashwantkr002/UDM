# F03.04 prerequisites — Group B design review

**Approved and locked on 2026-12-23 IST by the project owner at [78a7983](https://github.com/yashwantkr002/UDM/commit/78a79834347b182f9de964d13140828b3d11c186).** F03.03 verified at [233894e7](https://github.com/yashwantkr002/UDM/commit/233894e7afaba879ee3ba75ed3b541d6fce68d1c) in [Foundation CI 51288530299](https://github.com/yashwantkr002/UDM/actions/runs/51288530299). Windows 2025 job 158433662849 and Ubuntu 24.04 job 158433663439 passed 284 compiled tests and the same 284 source tests, coverage floors, dependency boundaries, traceability and isolated toolchain qualification. No live UDM schema or service was created.

## Locked decisions

| Consolidation item | Approved ADR | Additive decisions | Locked scope |
| --- | --- | --- | --- |
| CR-011 | [ADR-009](../adr/ADR-009-IDENTITY-SESSIONS-AND-ADMIN-MFA.md) | F03-AD-009–016 (8) | Immutable owner mapping, verified accounts, opaque credentials, strict rotation/revocation, platform security, hosted WebAuthn MFA provisioning/recovery and constrained identity tables |
| CR-015 | [ADR-010](../adr/ADR-010-ENCRYPTED-SOURCE-REFERENCES.md) | F03-AD-017–021 (5) | Per-envelope authenticated encryption, context binding, authorized references, key lifecycle and redaction |
| CR-025 | [ADR-011](../adr/ADR-011-RETENTION-DELETION-AND-RESTORE.md) | F03-AD-022–026 (5) | Explicit retention clocks, safe cleanup, account deletion, encrypted backup/restore reconciliation and minimized logs |

All 18 decisions are **approved and locked**. Eleven consolidation items are locked and 17 remain open overall (9 P0 and 8 P1); four of these are F03 prerequisites. The original 286 LLD decisions, 530 rule/verification IDs, 32 table identities and 53 endpoint identities remain unchanged.

### Material new product decisions

- Remote jobs require a verified account. Email-first registration activates the password only during verified enrollment. Hosted privileged access requires password plus user-verified WebAuthn, two independently recoverable enrolled authenticators and operator-managed recovery. Ordinary users keep the approved password/session defaults; local installations remain distinct and their packaging qualification stays CR-021.
- Native refresh is strictly single-use. A verified consumed-token replay revokes its family. A lost refresh response can require re-login. Session/logout revocation is separate from owner suspension and does not cancel already authorized jobs.
- 12h privileged absolute lifetime, five-minute MFA freshness for privileged mutations, 15min enrollment bootstrap and five-minute challenge. The approved 15min privileged idle default stays.
- AES-256-GCM encrypted source envelopes, one DEK per payload and external provider wrapping, 90-day initial key rotation policy, separate HMAC token/fingerprint keys, explicit reauthorization and no raw secrets in event/queue/log data.
- Preserve approved provisional retention defaults (24h output/paused artifacts, 6h failed artifacts, 90d history, minimum 24h idempotency, 30d dead letters, 7d published outbox, 180d audit, 365d extractor history, 15min workspace scan). Approved additions include 7d unverified registration, 24h terminal credential purge with family replay exception, 14d operational logs, 30d maximum backup retention and independent deletion/revocation journal with a 35d minimum window.
- Propose self-service account deletion and hosted MFA enrollment/list/revoke operations. Exact new API IDs and schemas are deferred to CR-012. Account deletion does not remove already saved device files. Encrypted backup residues expire within the reviewed backup window; restores cannot reopen a deleted account or replay old sessions.

The owner explicitly approved these product, identity and retention design choices. Actual schema changes, additional route IDs and production security still require review and implementation evidence.

## Dependencies and next work

1. Group B approval completed. Each of the 18 decisions is recorded separately in the master tracker.
2. [Group C review](F03-GROUP-C-DESIGN-REVIEW.md) covers CR-005 inspection/job creation, CR-004 versioned plan contracts, CR-010 reservations. The storage locations and relationships in ADR-009–011 guide that physical schema review. Group D (CR-012) defines exact HTTP and possible additive API contracts. CR-021 remains separate for local packaging; CR-009/013/026 remain separate for artifact/delivery/storage integration.
3. Implement reviewed PostgreSQL/Prisma migrations and module-owned operations with qualified dependencies. Test empty install and additive upgrade, real concurrency and owner integrity. Worker recovery, cleanup and release still require their own evidence.

## Proposed acceptance evidence

| Candidate scenario | Required observation / layer |
| --- | --- |
| Duplicate registration, activation or owner creation | Unique normalized email and one eligible owner/account under concurrent real PostgreSQL transactions; no public enumeration or attacker-chosen pre-registration password activation. |
| Cross-owner record/asset/token/attempt association | Composite constraints reject invalid association and use-case ports deny access. |
| Exact session/access/token expiry and wrong secret | Equality denied; a bad secret never revokes valid session/family. Use database guard time. |
| Parallel valid refresh/replay and lost response | One successor at most, verified used-token replay commits revocation before generic failure, old access fails. |
| Reset, logout-all, owner suspension or role change vs job control | Current authorization rechecked under identity locks; revoked access cannot replay existing receipts; owner suspension blocks publication; ordinary logout does not cancel existing owner jobs. |
| MFA bootstrap, missing factor, replayed challenge, wrong RP/origin | Pending session never gets administration, stale or incorrect proof fails, correct two-factor onboarding required, privileged mutations demand fresh MFA. |
| Lost all factors and role recovery | Only restricted audited provisioning/recovery authority can restore pending role; no email-only bypass. |
| Envelope tampering/swap across owner/table/purpose/environment | Authenticated encryption rejects with no plaintext or diagnostic disclosure. |
| Key rotation, provider outage and interrupted rewrap | New writes on new key; authorized old reads when allowed; conditional rewrap is restart-safe; missing key blocks use. |
| Expired input/source, compatible refresh and stale-worker write | No expired grant or stale fence can be used to publish; selection expiry does not unlawfully mutate existing plan. |
| Delete vs active transfer and cleanup crash | Immediate access denial, bounded drain and fenced idempotent deletion of only the correct artifact; missing object reconciliation. |
| Idempotency / refresh evidence retention | Active work and usable token families retain required replay evidence; terminal digests purge without weakening reuse detection. |
| Account deletion and restore to pre-deletion snapshot | Independent journal reconciles owner and media deletion; all restored sessions inactive; restored worker incarnation isolated; credentials/privileges not resurrected. |
| Unavailable journal/key, restore backup dependencies | Restore remains isolated, backup windows respected, actual RPO/RTO measured. |

No proposed scenario is a passed regression case. Admit tests under ADR-003 as their owning modules are implemented. Environment-specific provider, MFA library, mail transport, backup and storage qualification remain separate. No application dependency, DDL, credentials, backup, file removal or data migration is performed by the design review.
