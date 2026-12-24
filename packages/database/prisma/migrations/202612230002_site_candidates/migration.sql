ALTER TABLE source_inspections DROP CONSTRAINT inspection_kind_and_expiry;
ALTER TABLE source_inspections ADD CONSTRAINT inspection_kind_and_expiry CHECK (job_kind = 'inspection' AND expires_at > created_at AND schema_version = 1 AND route IN ('demo','direct','site'));
ALTER TABLE media_sources DROP CONSTRAINT protected_source;
ALTER TABLE media_sources ADD CONSTRAINT protected_source CHECK (kind IN ('demo','direct','site') AND digest ~ '^[0-9a-f]{64}$');
