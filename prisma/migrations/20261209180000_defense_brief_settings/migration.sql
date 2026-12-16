-- CreateEnum
CREATE TYPE "PrefectCivility" AS ENUM ('MONSIEUR', 'MADAME');

-- CreateEnum
CREATE TYPE "IssuingDirection" AS ENUM ('DDETS', 'DDETSPP', 'OTHER');

-- CreateTable
CREATE TABLE "defense_brief_settings" (
    "departmentCode" TEXT NOT NULL,
    "prefectCivility" "PrefectCivility" NOT NULL,
    "prefectDesignation" TEXT NOT NULL,
    "issuingDirection" "IssuingDirection" NOT NULL,
    "issuingDirectionOther" TEXT NOT NULL DEFAULT '',
    "directionAddress" TEXT NOT NULL DEFAULT '',
    "directionEmail" TEXT NOT NULL DEFAULT '',
    "directionPhone" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "defense_brief_settings_pkey" PRIMARY KEY ("departmentCode")
);

-- CreateIndex
CREATE INDEX "defense_brief_settings_updatedById_idx" ON "defense_brief_settings"("updatedById");

-- AddForeignKey
ALTER TABLE "defense_brief_settings" ADD CONSTRAINT "defense_brief_settings_departmentCode_fkey" FOREIGN KEY ("departmentCode") REFERENCES "departments"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "defense_brief_settings" ADD CONSTRAINT "defense_brief_settings_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

