-- CreateEnum
CREATE TYPE "ComedDecisionSens" AS ENUM ('PRIORITAIRE_URGENT', 'REJET', 'IRRECEVABLE', 'REORIENTATION', 'SANS_OBJET');

-- AlterTable
ALTER TABLE "case_files" ADD COLUMN     "comedDecisionSens" "ComedDecisionSens";
