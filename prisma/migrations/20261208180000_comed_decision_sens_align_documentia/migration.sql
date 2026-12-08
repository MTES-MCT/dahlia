-- Align ComedDecisionSens with DocumentIA codes:
-- drop NON_PRIORITAIRE, rename REORIENTATION_HEBERGEMENT to REORIENTATION.
ALTER TABLE "case_files" ALTER COLUMN "comedDecisionSens" TYPE text;
DROP TYPE "ComedDecisionSens";

CREATE TYPE "ComedDecisionSens" AS ENUM ('PRIORITAIRE_URGENT', 'REJET', 'IRRECEVABLE', 'REORIENTATION', 'SANS_OBJET');

UPDATE "case_files" SET "comedDecisionSens" = 'REORIENTATION' WHERE "comedDecisionSens" = 'REORIENTATION_HEBERGEMENT';
UPDATE "case_files" SET "comedDecisionSens" = NULL WHERE "comedDecisionSens" = 'NON_PRIORITAIRE';

ALTER TABLE "case_files"
  ALTER COLUMN "comedDecisionSens" TYPE "ComedDecisionSens"
  USING "comedDecisionSens"::"ComedDecisionSens";
