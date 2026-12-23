# F03.02 — Persistence and queue qualification

**Controlled qualification passed on 2026-12-23 IST.** [CI 51243388187](https://github.com/yashwantkr002/UDM/actions/runs/51243388187) ran for [commit 184d580c](https://github.com/yashwantkr002/UDM/commit/184d580cf733d6dfbccad4c8c8cde9386bec039b) against the test merge `dcf22d2cc163fce8d30f26a45f6f1bb94a85c2f9`.

| Runner | Evidence |
| --- | --- |
| [Windows 2025 x64](https://github.com/yashwantkr002/UDM/actions/runs/51243388187/job/158285000750) | Fresh npm installation, dependency audit, Prisma validation, client generation and driver imports |
| [Ubuntu 24.04 x64](https://github.com/yashwantkr002/UDM/actions/runs/51243388187/job/158285000340) | All client checks plus the two Linux services, migration, rollback, durable receipt, redelivery and teardown |

Both runners also passed the existing 233 compiled and 233 source tests. The service checks run in a separate step. The original 781 catalog entries retain their statuses.

## Scope

The [fixture](../../tests/qualification/f03/) has its own package manifest, npm lockfile, Prisma schema and one disposable migration. It runs outside the product workspaces. It introduces no application tables, migration history, service URL, credentials or root package dependency. The integration code is a compatibility test and must never run against an application database. No UDM API or production queue is active.

| Component | Candidate tested | Boundary |
| --- | --- | --- |
| Node.js and npm | 26.15.0 and 12.2.0 | Existing foundation pins on x64 |
| Prisma CLI, client and PostgreSQL adapter | 7.10.1 each | ESM client generated from the probe schema with native TypeScript imports |
| PostgreSQL driver | pg 8.23.1 | PrismaPg using the restricted role |
| Queue and Redis driver | BullMQ 6.9.0 and ioredis 5.11.1 | Dedicated Redis instance and a synthetic job |
| PostgreSQL | 18.7, bookworm image | Linux container, single database and a disposable receipt table |
| Redis | 8.12.2, trixie image | Linux container, no eviction and append-only persistence |

This qualification is empirical for the specified builds. The [Prisma compatibility matrix](https://www.prisma.io/docs/orm/reference/system-requirements) reviewed during selection lists Node 20, 22 and 24 for Prisma 7. The selected package manifests permit the pinned Node 26 runtime. Recheck vendor support before production rollout. Do not infer support for another major runtime, client architecture, host OS or native Windows services.

## Candidate selection

The initial isolated npm audit on BullMQ 5.81.6 with the unmodified Prisma 7.10.1 dependency tree reported four high and three moderate findings including transitive dependencies. Discarded that installation. The replacement uses BullMQ 6.9.0 with scoped overrides for effect 3.22.6 under @prisma/config and mysql2 3.27.0 under prisma. Neither override changes the root workspace. The CLI dependency tree contains these packages even though this fixture targets PostgreSQL. Revisit both overrides on every Prisma update and remove them when the regular dependency tree passes the same checks. Production admission requires repeating the audit and integration against the actual workspace lock.

The [probe lock](../../tests/qualification/f03/package-lock.json) is generated using the pinned npm version. CI installs with lifecycle scripts disabled, checks the dependency tree and audit, then explicitly validates the schema and generates the client. The fixture runs in a new temporary directory with the normal package and engine download caches.

The [first service run](https://github.com/yashwantkr002/UDM/actions/runs/51242892384) passed the migration and rollback checks but timed out during restart. The container was no longer running and the original log did not identify the cause. The revised fixture mounts a read-only Redis configuration, pins both image digests, stops and starts the same containers explicitly and checks each container separately.

| Input | SHA-256 |
| --- | --- |
| Isolated package-lock.json | `80ae7f52d5ef9ac7f453ea7fb5fb04510275ef36bf1830ec110f24d4750d0ed0` |
| PostgreSQL image | `d010eedf02d9fddccef1645e12d6ea4154b2b412606e130bc2149740613fcbc0` |
| Redis image | `1a83f8503a70bf0197c8a1dbf96a12ade5954714e9170955cc6e9159431b7a71` |

## Test sequence

1. Run the client check on both runners. Generate the client and import it, PrismaPg, Queue, Worker and ioredis. Windows ends after these checks.
2. Start fresh service containers on Linux with ephemeral loopback ports. Generate disposable role credentials and use a separate migration login. Commit no secrets. Each run records resolved image digests and verifies the service versions.
3. Apply the migration twice. Check migration status and require an empty schema diff. The runtime role can read and insert receipts. It has neither schema creation nor receipt deletion privilege. Force an exception inside an interactive transaction and verify the inserted row disappeared.
4. Add one synthetic queue message. The first worker persists a receipt with a unique UUID and a BIGINT above the safe JavaScript integer range. It exits with code 42 before queue acknowledgement.
5. Restart both containers with their existing state. A new process checks the unacknowledged job and the exact database value. BullMQ must deliver the same job a second time. The second insert skips the existing key. Require one durable row and a completed queue job. Remove containers, volumes and temporary files.

This demonstrates a controlled process exit and service restart under the fixture configuration. The test intentionally handles duplicate delivery. It does not certify ADR-008 application fencing, queue loss recovery, high availability, failover, backup restoration, a power failure, production durability or exactly-once execution. Short queue locks are specific to this test. Keep the approved application lease and heartbeat values unchanged.

## Reproduction

From the checkout root with the pinned Node and npm versions, run the client check in Bash or Git Bash.

```bash
bash tests/qualification/f03/qualify.sh clients
```

The full test needs a disposable Linux host with local Docker, network access to the pinned packages and images, and permission to use its local daemon. The command creates its own services and cleans up only those services.

```bash
bash tests/qualification/f03/qualify.sh services
```

Rollback removes the isolated test directory and the two qualification steps by reviewed revert. No product schema rollback is involved.
