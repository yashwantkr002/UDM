-- Disposable compatibility fixture only. Never apply to an application database.
CREATE TABLE "ProbeReceipt" (
  "id" UUID PRIMARY KEY,
  "generation" BIGINT NOT NULL CHECK ("generation" > 0),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

GRANT SELECT, INSERT ON TABLE "ProbeReceipt" TO probe_runtime;
