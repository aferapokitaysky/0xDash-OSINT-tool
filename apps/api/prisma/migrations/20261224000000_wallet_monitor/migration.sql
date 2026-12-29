CREATE TABLE "WalletMonitor" (
  "id" TEXT NOT NULL, "investigationId" TEXT NOT NULL, "entityId" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL, "address" TEXT NOT NULL, "chain" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true, "status" TEXT NOT NULL DEFAULT 'PENDING',
  "error" TEXT, "cursor" TEXT, "stream" TEXT NOT NULL DEFAULT 'native',
  "backfillDone" BOOLEAN NOT NULL DEFAULT false, "scanSince" TIMESTAMP(3), "scanUntil" TIMESTAMP(3), "lastCheckedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WalletMonitor_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "WalletMonitor_investigationId_entityId_chain_key" ON "WalletMonitor"("investigationId", "entityId", "chain");
CREATE INDEX "WalletMonitor_ownerId_active_idx" ON "WalletMonitor"("ownerId", "active");
ALTER TABLE "WalletMonitor" ADD CONSTRAINT "WalletMonitor_investigationId_fkey" FOREIGN KEY ("investigationId") REFERENCES "Investigation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WalletMonitor" ADD CONSTRAINT "WalletMonitor_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WalletMonitor" ADD CONSTRAINT "WalletMonitor_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE TABLE "WalletTransfer" (
  "id" TEXT NOT NULL, "monitorId" TEXT NOT NULL, "source" TEXT NOT NULL, "externalId" TEXT NOT NULL,
  "occurredAt" TIMESTAMP(3) NOT NULL, "data" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WalletTransfer_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WalletTransfer_monitorId_fkey" FOREIGN KEY ("monitorId") REFERENCES "WalletMonitor"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "WalletTransfer_monitorId_source_externalId_key" ON "WalletTransfer"("monitorId", "source", "externalId");
CREATE INDEX "WalletTransfer_monitorId_occurredAt_idx" ON "WalletTransfer"("monitorId", "occurredAt");
