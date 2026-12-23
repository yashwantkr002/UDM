-- The operator provisions public and grants schema-local CREATE/USAGE.
-- The migrator does not have database-level CREATE privilege.

-- CreateTable
CREATE TABLE "owners" (
    "id" UUID NOT NULL,
    "kind" VARCHAR(24) NOT NULL,
    "status" VARCHAR(24) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "key_check" CHAR(64) NOT NULL,

    CONSTRAINT "owners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "jobs" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "kind" VARCHAR(16) NOT NULL,
    "status" VARCHAR(24) NOT NULL,
    "stage" VARCHAR(32) NOT NULL,
    "stages" TEXT[],
    "stage_index" INTEGER NOT NULL,
    "version" BIGINT NOT NULL,
    "generation" BIGINT NOT NULL,
    "fence" BIGINT NOT NULL,
    "dispatch_generation" BIGINT,
    "deadline_at" TIMESTAMPTZ(3) NOT NULL,
    "retry_at" TIMESTAMPTZ(3),
    "failures" JSONB NOT NULL,
    "recoveries" INTEGER NOT NULL DEFAULT 0,
    "incident" VARCHAR(40),
    "error" VARCHAR(64),
    "label" VARCHAR(64) NOT NULL,
    "input_envelope" JSONB,
    "input_expires_at" TIMESTAMPTZ(3),
    "stage_envelope" JSONB,
    "inspection_id" UUID,
    "option_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_attempts" (
    "id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "generation" BIGINT NOT NULL,
    "fence" BIGINT NOT NULL,
    "stage" VARCHAR(32) NOT NULL,
    "worker_id" UUID NOT NULL,
    "status" VARCHAR(24) NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "job_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_leases" (
    "job_id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "attempt_id" UUID NOT NULL,
    "generation" BIGINT NOT NULL,
    "fence" BIGINT NOT NULL,
    "worker_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "deadline_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "job_leases_pkey" PRIMARY KEY ("job_id")
);

-- CreateTable
CREATE TABLE "source_inspections" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "inspection_job_id" UUID NOT NULL,
    "job_kind" VARCHAR(16) NOT NULL DEFAULT 'inspection',
    "schema_version" INTEGER NOT NULL DEFAULT 1,
    "route" VARCHAR(16) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "source_inspections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media_items" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "inspection_id" UUID NOT NULL,
    "title" VARCHAR(128) NOT NULL,

    CONSTRAINT "media_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media_formats" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "media_id" UUID NOT NULL,
    "label" VARCHAR(32) NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "bytes" BIGINT NOT NULL,

    CONSTRAINT "media_formats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media_sources" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "media_id" UUID NOT NULL,
    "format_id" UUID NOT NULL,
    "kind" VARCHAR(16) NOT NULL,
    "envelope" JSONB,
    "digest" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "media_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "download_options" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "inspection_id" UUID NOT NULL,
    "media_id" UUID NOT NULL,
    "format_id" UUID NOT NULL,
    "schema_version" INTEGER NOT NULL DEFAULT 1,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "download_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "download_plans" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "inspection_id" UUID NOT NULL,
    "option_id" UUID NOT NULL,
    "revision" BIGINT NOT NULL DEFAULT 1,
    "schema_version" INTEGER NOT NULL DEFAULT 1,
    "envelope" JSONB,
    "expected_bytes" BIGINT NOT NULL,
    "digest" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "download_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resource_capacity_scopes" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "resource" VARCHAR(20) NOT NULL,
    "limit_quantity" BIGINT NOT NULL,

    CONSTRAINT "resource_capacity_scopes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resource_reservations" (
    "id" UUID NOT NULL,
    "scope_id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "attempt_id" UUID,
    "fence" BIGINT,
    "quantity" BIGINT NOT NULL,
    "status" VARCHAR(24) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "released_at" TIMESTAMPTZ(3),

    CONSTRAINT "resource_reservations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "artifacts" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "attempt_id" UUID NOT NULL,
    "fence" BIGINT NOT NULL,
    "status" VARCHAR(20) NOT NULL,
    "bytes" BIGINT NOT NULL,
    "digest" CHAR(64) NOT NULL,
    "storage_reservation_id" UUID NOT NULL,

    CONSTRAINT "artifacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "output_assets" (
    "job_id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "artifact_id" UUID NOT NULL,
    "available" BOOLEAN NOT NULL DEFAULT true,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "output_assets_pkey" PRIMARY KEY ("job_id")
);

-- CreateTable
CREATE TABLE "idempotency_records" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "operation" VARCHAR(20) NOT NULL,
    "key" VARCHAR(128) NOT NULL,
    "fingerprint" CHAR(64) NOT NULL,
    "job_id" UUID NOT NULL,
    "receipt" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotency_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_events" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "version" BIGINT NOT NULL,
    "type" VARCHAR(24) NOT NULL,
    "status" VARCHAR(24) NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "job_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbox_events" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "stage" VARCHAR(32) NOT NULL,
    "generation" BIGINT NOT NULL,
    "available_at" TIMESTAMPTZ(3) NOT NULL,
    "published_at" TIMESTAMPTZ(3),

    CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "jobs_owner_id_status_created_at_idx" ON "jobs"("owner_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "jobs_owner_id_dispatch_generation_idx" ON "jobs"("owner_id", "dispatch_generation");

-- CreateIndex
CREATE UNIQUE INDEX "jobs_id_owner_id_key" ON "jobs"("id", "owner_id");

-- CreateIndex
CREATE UNIQUE INDEX "jobs_id_owner_id_kind_key" ON "jobs"("id", "owner_id", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "jobs_id_owner_id_inspection_id_option_id_key" ON "jobs"("id", "owner_id", "inspection_id", "option_id");

-- CreateIndex
CREATE UNIQUE INDEX "job_attempts_job_id_fence_key" ON "job_attempts"("job_id", "fence");

-- CreateIndex
CREATE UNIQUE INDEX "job_attempts_id_job_id_owner_id_generation_fence_worker_id_key" ON "job_attempts"("id", "job_id", "owner_id", "generation", "fence", "worker_id");

-- CreateIndex
CREATE UNIQUE INDEX "job_attempts_id_job_id_owner_id_fence_key" ON "job_attempts"("id", "job_id", "owner_id", "fence");

-- CreateIndex
CREATE UNIQUE INDEX "job_leases_attempt_id_key" ON "job_leases"("attempt_id");

-- CreateIndex
CREATE INDEX "job_leases_owner_id_expires_at_idx" ON "job_leases"("owner_id", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "job_leases_job_id_owner_id_key" ON "job_leases"("job_id", "owner_id");

-- CreateIndex
CREATE UNIQUE INDEX "job_leases_attempt_id_job_id_owner_id_generation_fence_work_key" ON "job_leases"("attempt_id", "job_id", "owner_id", "generation", "fence", "worker_id");

-- CreateIndex
CREATE UNIQUE INDEX "source_inspections_inspection_job_id_key" ON "source_inspections"("inspection_job_id");

-- CreateIndex
CREATE INDEX "source_inspections_owner_id_expires_at_idx" ON "source_inspections"("owner_id", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "source_inspections_inspection_job_id_owner_id_job_kind_key" ON "source_inspections"("inspection_job_id", "owner_id", "job_kind");

-- CreateIndex
CREATE UNIQUE INDEX "source_inspections_id_owner_id_key" ON "source_inspections"("id", "owner_id");

-- CreateIndex
CREATE UNIQUE INDEX "media_items_id_owner_id_inspection_id_key" ON "media_items"("id", "owner_id", "inspection_id");

-- CreateIndex
CREATE UNIQUE INDEX "media_items_id_owner_id_key" ON "media_items"("id", "owner_id");

-- CreateIndex
CREATE UNIQUE INDEX "media_items_inspection_id_owner_id_key" ON "media_items"("inspection_id", "owner_id");

-- CreateIndex
CREATE UNIQUE INDEX "media_formats_id_owner_id_media_id_key" ON "media_formats"("id", "owner_id", "media_id");

-- CreateIndex
CREATE UNIQUE INDEX "media_sources_format_id_key" ON "media_sources"("format_id");

-- CreateIndex
CREATE UNIQUE INDEX "media_sources_format_id_owner_id_media_id_key" ON "media_sources"("format_id", "owner_id", "media_id");

-- CreateIndex
CREATE UNIQUE INDEX "download_options_id_owner_id_inspection_id_key" ON "download_options"("id", "owner_id", "inspection_id");

-- CreateIndex
CREATE UNIQUE INDEX "download_plans_job_id_key" ON "download_plans"("job_id");

-- CreateIndex
CREATE UNIQUE INDEX "download_plans_job_id_owner_id_inspection_id_option_id_key" ON "download_plans"("job_id", "owner_id", "inspection_id", "option_id");

-- CreateIndex
CREATE UNIQUE INDEX "resource_capacity_scopes_owner_id_resource_key" ON "resource_capacity_scopes"("owner_id", "resource");

-- CreateIndex
CREATE UNIQUE INDEX "resource_capacity_scopes_id_owner_id_key" ON "resource_capacity_scopes"("id", "owner_id");

-- CreateIndex
CREATE INDEX "resource_reservations_scope_id_status_idx" ON "resource_reservations"("scope_id", "status");

-- CreateIndex
CREATE INDEX "resource_reservations_job_id_status_idx" ON "resource_reservations"("job_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "resource_reservations_id_owner_id_job_id_attempt_id_fence_key" ON "resource_reservations"("id", "owner_id", "job_id", "attempt_id", "fence");

-- CreateIndex
CREATE UNIQUE INDEX "artifacts_storage_reservation_id_key" ON "artifacts"("storage_reservation_id");

-- CreateIndex
CREATE INDEX "artifacts_owner_id_status_idx" ON "artifacts"("owner_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "artifacts_storage_reservation_id_owner_id_job_id_attempt_id_key" ON "artifacts"("storage_reservation_id", "owner_id", "job_id", "attempt_id", "fence");

-- CreateIndex
CREATE UNIQUE INDEX "artifacts_id_owner_id_job_id_key" ON "artifacts"("id", "owner_id", "job_id");

-- CreateIndex
CREATE UNIQUE INDEX "output_assets_artifact_id_key" ON "output_assets"("artifact_id");

-- CreateIndex
CREATE INDEX "output_assets_owner_id_available_expires_at_idx" ON "output_assets"("owner_id", "available", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "output_assets_job_id_owner_id_key" ON "output_assets"("job_id", "owner_id");

-- CreateIndex
CREATE UNIQUE INDEX "output_assets_artifact_id_owner_id_job_id_key" ON "output_assets"("artifact_id", "owner_id", "job_id");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_records_owner_id_operation_key_key" ON "idempotency_records"("owner_id", "operation", "key");

-- CreateIndex
CREATE UNIQUE INDEX "job_events_job_id_version_key" ON "job_events"("job_id", "version");

-- CreateIndex
CREATE INDEX "outbox_events_owner_id_available_at_idx" ON "outbox_events"("owner_id", "available_at");

-- CreateIndex
CREATE UNIQUE INDEX "outbox_events_job_id_stage_generation_key" ON "outbox_events"("job_id", "stage", "generation");

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "owners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_option_id_owner_id_inspection_id_fkey" FOREIGN KEY ("option_id", "owner_id", "inspection_id") REFERENCES "download_options"("id", "owner_id", "inspection_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_attempts" ADD CONSTRAINT "job_attempts_job_id_owner_id_fkey" FOREIGN KEY ("job_id", "owner_id") REFERENCES "jobs"("id", "owner_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_leases" ADD CONSTRAINT "job_leases_job_id_owner_id_fkey" FOREIGN KEY ("job_id", "owner_id") REFERENCES "jobs"("id", "owner_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_leases" ADD CONSTRAINT "job_leases_attempt_id_job_id_owner_id_generation_fence_wor_fkey" FOREIGN KEY ("attempt_id", "job_id", "owner_id", "generation", "fence", "worker_id") REFERENCES "job_attempts"("id", "job_id", "owner_id", "generation", "fence", "worker_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_inspections" ADD CONSTRAINT "source_inspections_inspection_job_id_owner_id_job_kind_fkey" FOREIGN KEY ("inspection_job_id", "owner_id", "job_kind") REFERENCES "jobs"("id", "owner_id", "kind") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_items" ADD CONSTRAINT "media_items_inspection_id_owner_id_fkey" FOREIGN KEY ("inspection_id", "owner_id") REFERENCES "source_inspections"("id", "owner_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_formats" ADD CONSTRAINT "media_formats_media_id_owner_id_fkey" FOREIGN KEY ("media_id", "owner_id") REFERENCES "media_items"("id", "owner_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_sources" ADD CONSTRAINT "media_sources_format_id_owner_id_media_id_fkey" FOREIGN KEY ("format_id", "owner_id", "media_id") REFERENCES "media_formats"("id", "owner_id", "media_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "download_options" ADD CONSTRAINT "download_options_media_id_owner_id_inspection_id_fkey" FOREIGN KEY ("media_id", "owner_id", "inspection_id") REFERENCES "media_items"("id", "owner_id", "inspection_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "download_options" ADD CONSTRAINT "download_options_format_id_owner_id_media_id_fkey" FOREIGN KEY ("format_id", "owner_id", "media_id") REFERENCES "media_formats"("id", "owner_id", "media_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "download_plans" ADD CONSTRAINT "download_plans_job_id_owner_id_inspection_id_option_id_fkey" FOREIGN KEY ("job_id", "owner_id", "inspection_id", "option_id") REFERENCES "jobs"("id", "owner_id", "inspection_id", "option_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resource_capacity_scopes" ADD CONSTRAINT "resource_capacity_scopes_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "owners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resource_reservations" ADD CONSTRAINT "resource_reservations_scope_id_owner_id_fkey" FOREIGN KEY ("scope_id", "owner_id") REFERENCES "resource_capacity_scopes"("id", "owner_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resource_reservations" ADD CONSTRAINT "resource_reservations_job_id_owner_id_fkey" FOREIGN KEY ("job_id", "owner_id") REFERENCES "jobs"("id", "owner_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resource_reservations" ADD CONSTRAINT "resource_reservations_attempt_id_job_id_owner_id_fence_fkey" FOREIGN KEY ("attempt_id", "job_id", "owner_id", "fence") REFERENCES "job_attempts"("id", "job_id", "owner_id", "fence") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "artifacts" ADD CONSTRAINT "artifacts_job_id_owner_id_fkey" FOREIGN KEY ("job_id", "owner_id") REFERENCES "jobs"("id", "owner_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "artifacts" ADD CONSTRAINT "artifacts_attempt_id_job_id_owner_id_fence_fkey" FOREIGN KEY ("attempt_id", "job_id", "owner_id", "fence") REFERENCES "job_attempts"("id", "job_id", "owner_id", "fence") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "artifacts" ADD CONSTRAINT "artifacts_storage_reservation_id_owner_id_job_id_attempt_i_fkey" FOREIGN KEY ("storage_reservation_id", "owner_id", "job_id", "attempt_id", "fence") REFERENCES "resource_reservations"("id", "owner_id", "job_id", "attempt_id", "fence") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "output_assets" ADD CONSTRAINT "output_assets_job_id_owner_id_fkey" FOREIGN KEY ("job_id", "owner_id") REFERENCES "jobs"("id", "owner_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "output_assets" ADD CONSTRAINT "output_assets_artifact_id_owner_id_job_id_fkey" FOREIGN KEY ("artifact_id", "owner_id", "job_id") REFERENCES "artifacts"("id", "owner_id", "job_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_records" ADD CONSTRAINT "idempotency_records_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "owners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_records" ADD CONSTRAINT "idempotency_records_job_id_owner_id_fkey" FOREIGN KEY ("job_id", "owner_id") REFERENCES "jobs"("id", "owner_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_events" ADD CONSTRAINT "job_events_job_id_owner_id_fkey" FOREIGN KEY ("job_id", "owner_id") REFERENCES "jobs"("id", "owner_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outbox_events" ADD CONSTRAINT "outbox_events_job_id_owner_id_fkey" FOREIGN KEY ("job_id", "owner_id") REFERENCES "jobs"("id", "owner_id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Local slice constraints deliberately stronger than untyped application JSON.
ALTER TABLE owners ADD CONSTRAINT local_owner_kind CHECK (kind = 'local_device' AND status IN ('active','disabled'));
ALTER TABLE jobs ADD CONSTRAINT job_counters CHECK (version > 0 AND generation > 0 AND fence >= 0 AND recoveries BETWEEN 0 AND 3);
ALTER TABLE jobs ADD CONSTRAINT job_stage_contract CHECK (stages IS NOT NULL AND (
  (kind = 'inspection' AND stages = ARRAY['extracting','finalizing'] AND inspection_id IS NULL AND option_id IS NULL)
  OR (kind = 'download' AND stages = ARRAY['downloading','finalizing'] AND inspection_id IS NOT NULL AND option_id IS NOT NULL AND input_envelope IS NULL)
));
ALTER TABLE jobs ADD CONSTRAINT job_current_stage CHECK (stage_index BETWEEN 0 AND 1 AND stage = stages[stage_index + 1]);
ALTER TABLE jobs ADD CONSTRAINT job_status_contract CHECK (status IN ('queued','running','retry_wait','cancel_requested','completed','failed','cancelled','expired'));
ALTER TABLE jobs ADD CONSTRAINT job_pending_dispatch CHECK (
  (dispatch_generation IS NULL OR (dispatch_generation = generation AND status IN ('queued','running')))
  AND (status <> 'queued' OR dispatch_generation IS NOT NULL)
);
ALTER TABLE job_attempts ADD CONSTRAINT attempt_counters CHECK (generation > 0 AND fence > 0 AND status IN ('running','completed','failed','cancelled','abandoned'));
ALTER TABLE job_leases ADD CONSTRAINT lease_deadline CHECK (generation > 0 AND fence > 0 AND expires_at <= deadline_at);
ALTER TABLE source_inspections ADD CONSTRAINT inspection_kind_and_expiry CHECK (job_kind = 'inspection' AND expires_at > created_at AND schema_version = 1 AND route IN ('demo','direct'));
ALTER TABLE media_formats ADD CONSTRAINT format_bounds CHECK (bytes BETWEEN 1 AND 8388608 AND ((width IS NULL AND height IS NULL) OR (width IS NOT NULL AND height IS NOT NULL AND width > 0 AND height > 0)));
ALTER TABLE media_sources ADD CONSTRAINT protected_source CHECK (kind IN ('demo','direct') AND digest ~ '^[0-9a-f]{64}$');
ALTER TABLE download_options ADD CONSTRAINT option_version CHECK (schema_version = 1);
ALTER TABLE download_plans ADD CONSTRAINT local_plan_bounds CHECK (schema_version = 1 AND revision = 1 AND expected_bytes BETWEEN 1 AND 8388608 AND digest ~ '^[0-9a-f]{64}$');
ALTER TABLE resource_capacity_scopes ADD CONSTRAINT local_capacity_scope CHECK (resource IN ('admission','execution','storage_bytes') AND limit_quantity > 0);
ALTER TABLE resource_reservations ADD CONSTRAINT reservation_lifecycle CHECK (
  quantity > 0 AND status IN ('held','reclaim_pending','released') AND
  ((attempt_id IS NULL AND fence IS NULL) OR (attempt_id IS NOT NULL AND fence IS NOT NULL AND fence > 0)) AND
  ((status = 'released' AND released_at IS NOT NULL) OR (status <> 'released' AND released_at IS NULL))
);
ALTER TABLE artifacts ADD CONSTRAINT artifact_integrity CHECK (bytes BETWEEN 1 AND 8388608 AND digest ~ '^[0-9a-f]{64}$' AND status IN ('staged','verified','deleting','deleted'));
