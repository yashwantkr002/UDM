-- Additive bounded local crash-resume candidate. No existing lease or artifact is
-- automatically declared safe: only runs registered after this migration qualify.
CREATE TABLE "local_worker_runs" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "scope_key" CHAR(64) NOT NULL,
    "process_id" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "retired_at" TIMESTAMPTZ(3),
    CONSTRAINT "local_worker_runs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "local_worker_runs_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "owners"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "local_worker_runs_identity" CHECK ("process_id" > 0 AND "scope_key" ~ '^[0-9a-f]{64}$'),
    CONSTRAINT "local_worker_runs_time" CHECK ("retired_at" IS NULL OR "retired_at" >= "created_at")
);
CREATE INDEX "local_worker_runs_owner_id_retired_at_idx" ON "local_worker_runs"("owner_id", "retired_at");
CREATE UNIQUE INDEX "local_worker_runs_one_active_owner" ON "local_worker_runs"("owner_id") WHERE "retired_at" IS NULL;
ALTER TABLE "artifacts" ADD COLUMN "checkpoint_envelope" JSONB;
