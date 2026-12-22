import type { LitigationType, PrismaClient } from "@prisma/client";
import { fieldChangeTargetCaseFile } from "../../app/lib/field-change";
import { csvDocument } from "./classification-csv";
import {
  caseFilesWhere,
  classificationInputOf,
  fieldChangesOf,
  type ClassifyCaseFilesOptions,
} from "./classify-case-files";
import { classify } from "./engine";

// Corrects the case files a former version of the rules put in the wrong
// litigation type. `classifyCaseFiles` cannot do it: it only fills empty fields,
// or overwrites everything (agents' choices included) with `overwrite`.

export type Reclassification = { from: LitigationType; to: LitigationType };

export type ReclassifyOptions = Pick<
  ClassifyCaseFilesOptions,
  "jurisdiction" | "legalEntityDivisionIds" | "dryRun"
> &
  Reclassification;

// Why a case file is reported but left untouched:
//   - untracked: nothing proves that a rule wrote the current value;
//   - validated: an agent saved the qualification block after the rule wrote it;
//   - changed: an agent saved the case file while the script was running.
export type HeldBackReason = "untracked" | "validated" | "changed";

const HELD_BACK_LABELS: Record<HeldBackReason, string> = {
  untracked: "origine inconnue",
  validated: "validé par un agent",
  changed: "modifié pendant le traitement",
};

export interface ReclassifiedCaseFile {
  jurisdictionCode: string;
  caseFileNumber: string;
  title: string | null;
  status: string | null;
  // Null when the case file is corrected (or would be, in dry-run).
  heldBack: HeldBackReason | null;
}

export interface ReclassifyStats extends Reclassification {
  scanned: number;
  caseFiles: ReclassifiedCaseFile[];
}

// Decide whether a candidate must be left to the agents (reason) or can be
// corrected (null). `lastRuleChange` is the latest litigation type written by a
// rule; agents' own changes are not in the history, only the date of their
// validation is known.
export function heldBackReason(
  caseFile: { litigationType: LitigationType | null; qualificationValidatedAt: Date | null },
  lastRuleChange: { newValue: string; changedAt: Date } | undefined,
): HeldBackReason | null {
  if (lastRuleChange?.newValue !== caseFile.litigationType) return "untracked";
  // An agent who validated afterwards may have meant this value: let them decide.
  // An earlier validation says nothing about it.
  const { qualificationValidatedAt } = caseFile;
  if (qualificationValidatedAt && qualificationValidatedAt >= lastRuleChange.changedAt) {
    return "validated";
  }
  return null;
}

export async function reclassifyCaseFiles(
  prisma: PrismaClient,
  options: ReclassifyOptions,
): Promise<ReclassifyStats> {
  const { from, to } = options;
  const scanned = await prisma.caseFile.findMany({
    where: { ...caseFilesWhere(options), litigationType: from },
    select: {
      jurisdictionCode: true,
      caseFileNumber: true,
      title: true,
      litigationType: true,
      rightType: true,
      summary: true,
      qualificationValidatedAt: true,
      lastStatus: { select: { label: true } },
      lastDecisionReading: { select: { nature: true, operativePart: true } },
    },
    orderBy: [{ caseFileNumber: "asc" }, { jurisdictionCode: "asc" }],
  });
  const stats: ReclassifyStats = { from, to, scanned: scanned.length, caseFiles: [] };

  for (const caseFile of scanned) {
    const result = classify(classificationInputOf(caseFile));
    if (result.litigationType !== to) continue;

    const { jurisdictionCode, caseFileNumber, qualificationValidatedAt } = caseFile;
    // ponytail: one query per candidate, batch them if a run ever has thousands.
    const lastRuleChange = await prisma.fieldChange.findFirst({
      where: { ...fieldChangeTargetCaseFile(caseFile), field: "litigationType" },
      orderBy: [{ changedAt: "desc" }, { id: "desc" }],
      select: { newValue: true, changedAt: true },
    });
    let heldBack = heldBackReason(caseFile, lastRuleChange ?? undefined);

    if (!heldBack && !options.dryRun) {
      const written = await prisma.$transaction(async (tx) => {
        // Matching the values read above leaves out a case file saved since.
        const { count } = await tx.caseFile.updateMany({
          where: {
            jurisdictionCode,
            caseFileNumber,
            litigationType: from,
            qualificationValidatedAt,
          },
          data: { litigationType: to },
        });
        if (count === 0) return false;
        await tx.fieldChange.createMany({
          data: fieldChangesOf(caseFile, { litigationType: to }, result),
        });
        return true;
      });
      if (!written) heldBack = "changed";
    }

    stats.caseFiles.push({
      jurisdictionCode,
      caseFileNumber,
      title: caseFile.title,
      status: caseFile.lastStatus.label,
      heldBack,
    });
  }

  return stats;
}

export function logReclassifyStats(stats: ReclassifyStats, dryRun = false): void {
  for (const { jurisdictionCode, caseFileNumber, title, heldBack } of stats.caseFiles) {
    const outcome = heldBack
      ? `non modifié (${HELD_BACK_LABELS[heldBack]})`
      : `${stats.from} → ${stats.to}`;
    console.log(
      `  ${dryRun ? "[dry-run] " : ""}${jurisdictionCode} ${caseFileNumber}: ${JSON.stringify(title)}, ${outcome}`,
    );
  }
  const heldBack = stats.caseFiles.filter((caseFile) => caseFile.heldBack).length;
  console.log(
    `✓ Reprise ${stats.from} → ${stats.to} : ${stats.scanned} dossiers analysés, ` +
      `${stats.caseFiles.length - heldBack} ${dryRun ? "à corriger" : "corrigés"}, ` +
      `${heldBack} laissés aux agents.`,
  );
}

export function toReclassificationCsv(stats: ReclassifyStats): string {
  return csvDocument([
    ["jurisdictionCode", "caseFileNumber", "title", "status", "from", "to", "heldBack"],
    ...stats.caseFiles.map((caseFile) => [
      caseFile.jurisdictionCode,
      caseFile.caseFileNumber,
      caseFile.title,
      caseFile.status,
      stats.from,
      stats.to,
      caseFile.heldBack && HELD_BACK_LABELS[caseFile.heldBack],
    ]),
  ]);
}
