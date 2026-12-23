# Durable local development candidate — 2026-12-23 IST

## Windows quick start — no external services

Prerequisites: pinned Node 26.15.0 / npm 12.2.0. No Docker Desktop, PostgreSQL or Redis is required for temporary preview mode.

```powershell
git switch feat/f03-persistence-foundation
git pull --ff-only
npm ci
npm run local:start
```

Open the terminal's loopback URL, use the one-time pairing code, choose the included sample, select 480p/720p/1080p and save. Preview jobs and server-side files are temporary; files saved by the user survive restart. Stop with Ctrl+C. The default command always explicitly selects preview; it does not read durable credentials or fall back from a failed durable instance.

## Native durable mode — optional

Install or use existing password-protected PostgreSQL and Redis-compatible native services bound to 127.0.0.1, with versions compatible with the qualified PostgreSQL 18.7 and Redis 8.12.2 stack. On Windows, the Redis service may run via an independently installed compatible server or WSL; no container tool is invoked. Compatibility of a substitute server/version must be verified before use. Keep the services running yourself. Do not reuse a production database or elevate the runtime role.

1. For a fresh dedicated database, use an interactive administrative PostgreSQL session and the supplied script. This creates new roles and prompts for their passwords, not changing existing roles or data. If names already exist, stop and review your existing installation rather than dropping anything.

   ```powershell
   psql -X -h 127.0.0.1 -U postgres -d postgres -f infra/local/init.sql
   npm run local:start -- --init
   notepad data/local/local.env
   ```

2. Replace each `REPLACE_PASSWORD` placeholder with the appropriate URL-encoded password; adjust the ports for the running local services. The user provisioned Redis password must already work. Preserve the generated owner ID and master key. Keep `data/local/local.env` private and keep the spool, database and key together. The script never overwrites existing configuration. If an earlier Docker configuration exists, update only its service URLs for your native services while preserving the owner and encryption key; do not assume the old database data has been transferred.

3. Deploy the migration as the restricted migration role, grant data-only privileges to the runtime role as the administrator, then start the application:

   ```powershell
   npm run local:start -- --migrate
   psql -X -h 127.0.0.1 -U postgres -d udm_local -f infra/local/grant-runtime.sql
   npm run local:start -- --durable
   ```

   Use the actual PostgreSQL port (add `-p PORT` to the psql commands if non-default). No admin credentials are passed to application runtime. Migration and runtime URLs must refer to the same local UDM database with distinct roles. The launch command checks configuration and fails explicitly; it does not change databases, start servers, grant permissions, or fall back to temporary mode. Restart with the same durable command and configuration. Native service installation/configuration is operator-owned and is not a backup/restore design; never expose Redis or PostgreSQL remotely.

## Implemented scope

- Dedicated sample extractor and exact explicitly configured HTTPS MP4 route, using existing policy-validated network stack; unknown sites are rejected. Source identity checked before download.
- 17-model Prisma candidate schema, PostgreSQL guarded transactions and owner-scoped idempotency, internal version/fence/attempt state, normalized inspection/format/option and protected plans, durable dispatch outbox, bounded reservations, artifact/asset and job events. Redis is a trigger, not the job authority. BullMQ claims are revalidated in PostgreSQL.
- AES-256-GCM envelopes with fresh DEK and local master-key-derived wrapping and fingerprint keys; source inputs minimized and cleared. Operator key (not production KMS). Local pairing only; restart requires a new session.
- Verified private spool, SHA-256 and exact size validation, terminal success with asset reference, explicit remove and expiry cleanup. Limits: 32 MiB per file after the additive media-capacity migration, 32 MiB charged storage, 20 outstanding jobs, one active execution, 5 minute job deadline, 15 minute selection validity, 24 hour artifact lifetime. Terminal metadata is not pruned yet. No quality conversion.
- Candidate migrations and dependency pins are based on isolated F03 qualification; separate migrator/runtime roles, loopback-only services. CI deploys twice and checks drift; disposable Linux services run the actual application integration test. Pure envelope/queue/spool controls also run on both foundation runners.

## Not production acceptance

Group C and D remain open; this is an isolated implementation candidate, not an amendment to the locked logical catalog. No regression statuses or production ADR decisions are promoted. Existing 32 table IDs and 53 API endpoint IDs remain authoritative for the final product. The schema subset and local preview routes are not production contracts.

The operator-provisioned key, app-mediated isolation, one bounded buffered MP4 workflow and local session are not hosted account auth, mobile secure storage, full production queue resilience, verified backups, retention, revocation, HLS/DASH, FFmpeg processing, scalable streaming or real-site certification. An abandoned execution whose cessation is unknown retains its capacity charge; automatic stale-process reclamation and operator recovery are not implemented. Redis unavailability and DB failures remain fail-closed; the candidate has no production metrics or outage UI. Native service installation and durable startup on the user's specific Windows machine remain unverified; CI uses isolated service containers only for its hosted disposable integration tests, not for the local workflow. Do not expose ports remotely, remove the file-size limit, add unauthorized media sources, or deploy this as a public service.
