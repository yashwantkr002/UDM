# Logical database catalog (LLD-011 + DB-ADD-001)
PostgreSQL durable truth, Redis ephemeral, media outside relational DB. The following is the approved 32-table logical catalog, listing key attributes and invariants; not executable Prisma schema. Detailed column types, constraints, migration SQL and auth ownership relationships must be defined/verified before use.

| ID | Table | Key fields, relationships and constraints |
|---|---|---|
| DB-001 | owners | UUID id, type/account/anonymous_session/local_device, status, lifecycle timestamps; anonymous remote jobs disabled by LLD-013 |
| DB-002 | extractor_registrations | extractor_id string PK; code-owned metadata snapshot, status, priority, config_revision, timestamps |
| DB-003 | extractor_config_history | id, extractor_id, revision, prior/new configuration, actor, reason, created_at; unique extractor/revision |
| DB-004 | source_inspections | id, owner_id, unique inspection_job_id, encrypted source URL, keyed fingerprint, hostname, extractor/version, status, schemaVersion, timestamps, expiry |
| DB-005 | media_items | id, owner, inspection, external media ID, resource type, title, description, thumbnail ref, duration_ms, metadata |
| DB-006 | media_formats | id, owner, media item, external format ID, dimensions/fps, container, codecs, bitrate, size, has_video/audio, expiry; size accuracy gap CR-006 |
| DB-007 | media_sources | id, owner, format, source type, encrypted payload, encryption version, source identity, expiry |
| DB-008 | download_options | id, owner, inspection, media item, nullable video/audio format refs, output container, processing intent, schema version, expiry; at least one valid format |
| DB-009 | download_plans | id, job, owner, inspection, option, revision, schema version, output spec, encrypted source snapshot, identity, hash, expiry; unique job/revision |
| DB-010 | jobs | id/owner, type/status/stage/priority, version/generation/fencing_counter, parent/inspection/option, counters, next_run/deadline, error, timestamps |
| DB-011 | job_attempts | id, job/owner, attempt_number, generation, stage, worker, fence, status, error, started/finished; unique job/attempt_number |
| DB-012 | job_leases | job PK, owner, unique attempt, worker, fence, acquired/heartbeat/expiry; one lease/job, fence never resets |
| DB-013 | job_checkpoints | id, job/owner/attempt/plan, revision, schema, source identity, verified bytes, bounded JSON or manifest reference, created_at |
| DB-014 | job_commands | id, job/owner, type/status, request_id, generation, created/applied/error |
| DB-015 | job_events | id, job/owner, sequence, type/schema, redacted payload, correlation, created_at; append-only, unique job/sequence |
| DB-016 | job_stage_budgets | job/stage composite PK, attempts_used/max_attempts, updated_at |
| DB-017 | resource_reservations | id, owner/job/attempt, resource/scope/units, fence, expiry; serialized scope reservation |
| DB-018 | processing_plans | id, job/owner/download plan, revision, schema, operations, output spec, hash; unique job/revision |
| DB-019 | artifacts | id, job/attempt/owner, type, backend/ref/scope, status, bytes, hash, fence, timestamps; staged/verified/quarantined/deleting/deleted |
| DB-020 | output_assets | id, unique job and artifact, owner, filename/container/MIME/size/hash/duration/streams, availability, expiry/deletion |
| DB-021 | delivery_records | id, asset/owner, platform/status, bytes, timestamps, confirmation type; server vs client confirmation distinct |
| DB-022 | idempotency_records | id, owner, operation/key, request hash, result ref, status, timestamps/expiry; unique owner/operation/key |
| DB-023 | outbox_events | id, aggregate type/id (text ID), event type/schema, redacted payload/status, attempts, availability, claim/expiry, publication timestamp |
| DB-024 | dead_letter_records | id, job/attempt/stage, code, attempts, redacted diagnostics/correlation, created/resolved |
| DB-025 | audit_events | id, actor type/id, owner, action/resource/outcome, redacted metadata, correlation and timestamp; restricted append-only |
| DB-026 | accounts | Account identity/lifecycle; exact columns and owner relation pending |
| DB-027 | account_credentials | Argon2id password hash and credential metadata; details pending |
| DB-028 | auth_sessions | Session lifecycle/revocation; details pending |
| DB-029 | refresh_tokens | Rotating digest and family tracking; details pending |
| DB-030 | account_roles | Role assignments; details pending |
| DB-031 | password_reset_tokens | Single-use hashed recovery credential; details pending |
| DB-032 | email_verification_tokens | Single-use hashed email verification credential; details pending |

## Integrity and transactions
All identifiers UUID except external/extractor IDs; UTC TIMESTAMPTZ; byte counts/durations/versions/counters BIGINT; structured extensible documents versioned JSONB. Use composite FKs tying same owner and same job/media identity where relevant. Unique one final output per job. Positive sizes and dimensions where applicable, nonnegative counts, at least one role, bounded budgets. Raw SQL must update timestamps consistently. Cross-row invariants require guarded transactions rather than pretending simple CHECK can enforce them.
- Job creation transaction: owner, idempotency, option, capacity, job, immutable plan, event and outbox.
- Claim: eligible generation/state, increment fence, attempt/lease, reservations and events.
- Handoff/publication: current lease/fence/generation/status, verified artifact records, attempt release, outbox/next stage or unique asset + completion. Candidate already staged privately; reconcile physical storage separately.
- Read Committed default, explicit row locks/conditional updates, scope-serialized quota, SKIP LOCKED outbox claims, bounded retries. No external network/FFmpeg inside transaction.
- Owner/date/id and status/next_run indexes; active expiry, lease and outbox indexes; stable cursor (created_at,id); verify real query plans. Restrictive deletes and reference-aware purge.
- Git migrations, use real PostgreSQL; separate migrator/runtime roles, backups encrypted and restore drills. New additive auth schema (DB-ADD-001) approved; detailed constraints and hosted MFA schema still pending.
