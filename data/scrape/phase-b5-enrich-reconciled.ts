import { describeError, isTelerecoursHttp4xxError, sleep } from "../telerecours/http";
import { enrichCaseFile } from "../persistence/enrich-case-file";
import type { Args, ScrapeDeps } from "./pipeline";
import { softDeleteCaseFiles } from "./phase-a-list";

const DEFAULT_RATE_LIMIT_MS = 150;

// ───── Phase B.5: enrich dossiers absent from the in-progress list ─────
//
// Without --all, a missing row is often closed ("Terminé") in Telerecours.
// Enrich updates status and content; successful rows stay visible (isDeleted
// false). Telerecours 4xx → soft-delete; 5xx / network → leave row unchanged.

export async function phaseB5(
  args: Args,
  absentCaseFileNumbers: string[],
  deps: ScrapeDeps,
): Promise<{ enriched: number; failed: number; softDeleted: number }> {
  if (absentCaseFileNumbers.length === 0) {
    return { enriched: 0, failed: 0, softDeleted: 0 };
  }

  const { prisma, client } = deps;
  const rateLimitMs = deps.rateLimitMs ?? DEFAULT_RATE_LIMIT_MS;
  console.log(`\n══ Phase B.5 — enrichissement des dossiers absents de la liste en cours ══`);
  console.log(`→ ${absentCaseFileNumbers.length} dossier(s) à enrichir.`);

  let enriched = 0;
  let failed = 0;
  let softDeleted = 0;
  for (const caseFileNumber of absentCaseFileNumbers) {
    try {
      console.log(`→ Enrichissement ${caseFileNumber}…`);
      await enrichCaseFile(
        prisma,
        client,
        caseFileNumber,
        args.jurisdiction,
        args.anonymize,
        args.force,
        args.updatePieceName,
        args.forceUpdatePieceName,
      );
      enriched++;
    } catch (error) {
      console.error(`✗ Phase B.5 failed for ${caseFileNumber}: ${describeError(error)}`);
      failed++;
      if (isTelerecoursHttp4xxError(error)) {
        await softDeleteCaseFiles(args, [caseFileNumber], deps);
        softDeleted++;
      }
    }
    await sleep(rateLimitMs);
  }

  console.log(
    `✓ Phase B.5 : ${enriched} enrichi(s), ${softDeleted} soft-deleté(s) (échec enrich), ` +
      `${failed} échec(s) sur ${absentCaseFileNumbers.length}.`,
  );
  return { enriched, failed, softDeleted };
}
