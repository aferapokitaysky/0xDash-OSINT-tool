-- CreateTable
CREATE TABLE IF NOT EXISTS "SystemSetting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SystemSetting_pkey" PRIMARY KEY ("key")
);

-- Align updatedAt column when table was previously bootstrapped lazily with DEFAULT CURRENT_TIMESTAMP
ALTER TABLE "SystemSetting" ALTER COLUMN "updatedAt" DROP DEFAULT;
