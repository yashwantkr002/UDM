# Durable local development candidate — 2026-12-23 IST

## Windows quick start

Prerequisites: previously pinned Node 26.15.0 / npm 12.2.0; Docker Desktop running Linux containers and current Docker Compose. Ports 15432, 16379 and 4173 must be free.

```powershell
git switch feat/f03-persistence-foundation
git pull --ff-only
npm ci
npm run local:start
```

Open the terminal's loopback URL, pair using its one-time code, choose the included sample, select 480p/720p/1080p and save. Stop the application with Ctrl+C; repeat `npm run local:start` to reopen it. The private config is generated once in ignored `data/local/local.env`. Preserve this file, the spool and named Docker volumes together. Protect it with your OS account permissions (on Windows, verify the directory ACL); it includes the local encryption key and database/Redis credentials. Never commit or share it. This setup is not a backup/restore design; do not use it for irreplaceable data.

To stop service containers without deleting volumes:

```powershell
docker compose --env-file data/local/local.env -f compose.local.yml stop
```

No Docker? `npm run preview` still works with temporary state. Setup script requires a working Docker daemon and does not delete or repair foreign containers, databases, credentials or volumes.

## Implemented scope

- Dedicated sample extractor and exact explicitly configured HTTPS MP4 route, using existing policy-validated network stack; unknown sites are rejected. Source identity checked before download.
- 17-model Prisma candidate schema, PostgreSQL guarded transactions and owner-scoped idempotency, internal version/fence/attempt state, normalized inspection/format/option and protected plans, durable dispatch outbox, bounded reservations, artifact/asset and job events. Redis is a trigger, not the job authority. BullMQ claims are revalidated in PostgreSQL.
- AES-256-GCM envelopes with fresh DEK and local master-key-derived wrapping and fingerprint keys; source inputs minimized and cleared. Operator key (not production KMS). Local pairing only; restart requires a new session.
- Verified private spool, SHA-256 and exact size validation, terminal success with asset reference, explicit remove and expiry cleanup. Limits: 8 MiB per file, 32 MiB charged storage, 20 outstanding jobs, one active execution, 5 minute job deadline, 15 minute selection validity, 24 hour artifact lifetime. Terminal metadata is not pruned yet. No quality conversion.
- Candidate migrations and dependency pins are based on isolated F03 qualification; separate migrator/runtime roles, loopback-only services. CI deploys twice and checks drift; disposable Linux services run the actual application integration test. Pure envelope/queue/spool controls also run on both foundation runners.

## Not production acceptance

Group C and D remain open; this is an isolated implementation candidate, not an amendment to the locked logical catalog. No regression statuses or production ADR decisions are promoted. Existing 32 table IDs and 53 API endpoint IDs remain authoritative for the final product. The schema subset and local preview routes are not production contracts.

The operator-provisioned key, app-mediated isolation, one bounded buffered MP4 workflow and local session are not hosted account auth, mobile secure storage, full production queue resilience, verified backups, retention, revocation, HLS/DASH, FFmpeg processing, scalable streaming or real-site certification. An abandoned execution whose cessation is unknown retains its capacity charge; automatic stale-process reclamation and operator recovery are not implemented. Redis unavailability and DB failures remain fail-closed; the candidate has no production metrics or outage UI. Qualification of the local Docker shortcut on the user's Windows machine remains pending. Do not expose ports remotely, remove the file-size limit, add unauthorized media sources, or deploy this as a public service.
