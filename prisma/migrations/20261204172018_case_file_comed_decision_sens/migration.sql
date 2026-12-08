-- CreateEnum
CREATE TYPE "ComedDecisionSens" AS ENUM ('PRIORITAIRE_URGENT', 'NON_PRIORITAIRE', 'REJET', 'IRRECEVABLE', 'REORIENTATION_HEBERGEMENT', 'SANS_OBJET');

-- AlterTable
ALTER TABLE "case_files" ADD COLUMN     "comedDecisionSens" "ComedDecisionSens";
