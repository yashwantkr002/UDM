-- Expand bounded durable direct-media size and known local storage scopes.
-- Existing charges, artifact identities and immutable selections are preserved.
ALTER TABLE media_formats DROP CONSTRAINT format_bounds;
ALTER TABLE media_formats ADD CONSTRAINT format_bounds CHECK (bytes BETWEEN 1 AND 2147483648 AND ((width IS NULL AND height IS NULL) OR (width IS NOT NULL AND height IS NOT NULL AND width > 0 AND height > 0)));
ALTER TABLE download_plans DROP CONSTRAINT local_plan_bounds;
ALTER TABLE download_plans ADD CONSTRAINT local_plan_bounds CHECK (schema_version = 1 AND revision = 1 AND expected_bytes BETWEEN 1 AND 2147483648 AND digest ~ '^[0-9a-f]{64}$');
ALTER TABLE artifacts DROP CONSTRAINT artifact_integrity;
ALTER TABLE artifacts ADD CONSTRAINT artifact_integrity CHECK (bytes BETWEEN 1 AND 2147483648 AND digest ~ '^[0-9a-f]{64}$' AND status IN ('staged','verified','deleting','deleted'));
UPDATE resource_capacity_scopes SET limit_quantity = 2147483648
WHERE resource = 'storage_bytes' AND limit_quantity = 134217728;

-- Persist a pause checkpoint identity; the adapter verifies ownership and the immutable plan.
ALTER TABLE jobs ADD COLUMN checkpoint_id UUID;
ALTER TABLE jobs DROP CONSTRAINT job_status_contract;
ALTER TABLE jobs ADD CONSTRAINT job_status_contract CHECK (status IN ('queued','running','retry_wait','pause_requested','paused','cancel_requested','completed','failed','cancelled','expired'));
ALTER TABLE jobs ADD CONSTRAINT job_pause_checkpoint CHECK (status <> 'paused' OR (kind = 'download' AND stage = 'downloading' AND checkpoint_id IS NOT NULL));
ALTER TABLE job_attempts DROP CONSTRAINT attempt_counters;
ALTER TABLE job_attempts ADD CONSTRAINT attempt_counters CHECK (generation > 0 AND fence > 0 AND status IN ('running','completed','failed','cancelled','abandoned','paused','retryable'));
