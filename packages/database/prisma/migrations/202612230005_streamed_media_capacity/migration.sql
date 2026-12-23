-- Expand bounded durable direct-media size and known local storage scopes.
-- Existing charges, artifact identities and immutable selections are preserved.
ALTER TABLE media_formats DROP CONSTRAINT format_bounds;
ALTER TABLE media_formats ADD CONSTRAINT format_bounds CHECK (bytes BETWEEN 1 AND 134217728 AND ((width IS NULL AND height IS NULL) OR (width IS NOT NULL AND height IS NOT NULL AND width > 0 AND height > 0)));
ALTER TABLE download_plans DROP CONSTRAINT local_plan_bounds;
ALTER TABLE download_plans ADD CONSTRAINT local_plan_bounds CHECK (schema_version = 1 AND revision = 1 AND expected_bytes BETWEEN 1 AND 134217728 AND digest ~ '^[0-9a-f]{64}$');
ALTER TABLE artifacts DROP CONSTRAINT artifact_integrity;
ALTER TABLE artifacts ADD CONSTRAINT artifact_integrity CHECK (bytes BETWEEN 1 AND 134217728 AND digest ~ '^[0-9a-f]{64}$' AND status IN ('staged','verified','deleting','deleted'));
UPDATE resource_capacity_scopes SET limit_quantity = 134217728
WHERE resource = 'storage_bytes' AND limit_quantity = 33554432;
