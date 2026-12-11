import { describeError, sleep } from "../telerecours/http";
import { upsertCaseFile } from "../persistence/upsert-case-file";
import { upsertJurisdiction } from "../persistence/upsert-jurisdiction";
import { scrapedPerimeterWhere } from "./where";
import type { Args, ScrapeDeps } from "./pipeline";

const DEFAULT_RATE_LIMIT_MS = 100;

// ───── Phase A: scrape the /api/case-file list and upsert each item ─────

export async function phaseA(
  args: Args,
  deps: ScrapeDeps,
): Promise<{ processed: number; upserted: number; seen: string[]; failedPages: number[] }> {
  const { prisma, client } = deps;
  const rateLimitMs = deps.rateLimitMs ?? DEFAULT_RATE_LIMIT_MS;
  console.log(`\n══ Phase A — scrape liste /api/case-file (${args.jurisdiction}) ══`);

  // Resolved once for the whole run: every case file upserted below is tagged
  // with the jurisdiction the scrape was run against, and keyed by its court.
  const jurisdiction = await upsertJurisdiction(prisma, args.jurisdiction);

  const statusGroupIds = args.all
    ? undefined
    : await client.getInProgressStatusGroupIds(args.jurisdiction);

  let pageIndex = args.page;
  let totalPages: number | null = null;
  let totalElements: number | null = null;
  let totalProcessed = 0;
  let upsertCount = 0;
  const skippedCaseFileNumbers: string[] = [];
  const failedCaseFileNumbers: string[] = [];
  // API page indexes (0-based, same as the `page=` query param) whose list
  // request still failed after the HTTP retry budget. The run continues so a
  // single bad page does not hide whether later pages fail too.
  const failedPages: number[] = [];
  // Every case file number returned by the list, regardless of upsert outcome:
  // these still exist in Telerecours and must NOT be marked deleted (phase A.5).
  const seen = new Set<string>();

  while (true) {
    console.log(
      `→ Calling /api/case-file (jurisdiction=${args.jurisdiction}, ` +
        `page=${pageIndex}, size=${args.size})…`,
    );

    let response;
    try {
      response = await client.getCaseFiles(
        args.jurisdiction,
        pageIndex,
        args.size,
        args.sort,
        statusGroupIds,
        args.legalEntityDivisionIds,
      );
    } catch (error) {
      if (!isExhaustedListPageRetry(error)) throw error;

      failedPages.push(pageIndex);

      // Without a known page count (failure on the first response), there is
      // no safe bound for the rest of the walk.
      if (totalPages === null) {
        console.error(
          `✗ Page ${pageIndex} still failing after retries, and the total page count is unknown — aborting.\n` +
            describeError(error),
        );
        throw error;
      }

      console.error(
        `✗ Page ${pageIndex} still failing after retries — skipping this page.\n` +
          describeError(error),
      );
      if (pageIndex + 1 >= totalPages) break;
      pageIndex += 1;
      continue;
    }

    const content = response.content;
    if (!Array.isArray(content)) {
      console.error("⚠ Unexpected response — no usable 'content' key found.");
      throw new Error("missing content");
    }

    const pageInfo = response.page;
    if (pageInfo) {
      totalPages = pageInfo.totalPages ?? totalPages;
      totalElements = pageInfo.totalElements ?? totalElements;
      const current = pageInfo.number ?? pageIndex;
      console.log(
        `  page ${current + 1}/${totalPages} — ${content.length} items ` +
          `(processed so far ${totalProcessed + content.length}/${totalElements})`,
      );
    } else {
      totalPages = content.length > 0 ? null : pageIndex + 1;
    }

    console.log(`→ Upserting page ${pageIndex + 1} in database…`);
    for (const item of content) {
      totalProcessed++;
      if (!item.caseFileNumber) {
        console.warn("⚠ Skipping item without case file number");
        skippedCaseFileNumbers.push("(unknown)");
        continue;
      }
      seen.add(item.caseFileNumber);

      try {
        const upserted = await upsertCaseFile(prisma, item, args.anonymize, jurisdiction);
        if (upserted) upsertCount++;
        else skippedCaseFileNumbers.push(item.caseFileNumber);
      } catch (error) {
        console.error(
          `✗ Failed to upsert case file ${item.caseFileNumber}: ${describeError(error)}`,
        );
        failedCaseFileNumbers.push(item.caseFileNumber);
      }

      await sleep(rateLimitMs);
    }

    if (totalPages === null || pageIndex + 1 >= totalPages) break;
    pageIndex += 1;
  }

  console.log(
    `✓ Phase A : ${upsertCount}/${totalProcessed} dossiers upsertés ` +
      `(${skippedCaseFileNumbers.length} skipped, ${failedCaseFileNumbers.length} failed, ` +
      `${failedPages.length} page(s) en erreur).`,
  );
  return {
    processed: totalProcessed,
    upserted: upsertCount,
    seen: [...seen],
    failedPages,
  };
}

// True when fetchWithRetry already spent its budget on a transient list-page
// failure (5xx or network). Other errors (auth, 4xx) must still abort the run.
function isExhaustedListPageRetry(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  if (/→\s*5\d\d\b/.test(message)) return true;
  return message.includes("failed after") && message.includes("attempts");
}

// ───── Absent from phase A list / reconciliation ─────

// DB rows in the scraped perimeter that phase A did not return in its list.
export function absentFromPhaseAListWhere(args: Args, seen: string[]) {
  return {
    ...scrapedPerimeterWhere(args, !args.all),
    caseFileNumber: { notIn: seen },
  };
}

export async function findAbsentFromPhaseAList(
  args: Args,
  seen: string[],
  deps: ScrapeDeps,
): Promise<string[]> {
  const targets = await deps.prisma.caseFile.findMany({
    where: absentFromPhaseAListWhere(args, seen),
    select: { caseFileNumber: true },
  });
  return targets.map(({ caseFileNumber }) => caseFileNumber);
}

export async function softDeleteCaseFiles(
  args: Args,
  caseFileNumbers: string[],
  deps: ScrapeDeps,
): Promise<void> {
  if (caseFileNumbers.length === 0) return;
  await deps.prisma.caseFile.updateMany({
    where: {
      ...scrapedPerimeterWhere(args, false),
      caseFileNumber: { in: caseFileNumbers },
    },
    data: { isDeleted: true, deletedAt: new Date() },
  });
}

// Phase A.5 with --all: dossiers absent from the full Telerecours list are
// soft-deleted (they no longer exist in the court system for this perimeter).
export async function reconcileAbsentWithAll(
  args: Args,
  seen: string[],
  deps: ScrapeDeps,
): Promise<number> {
  console.log(`\n══ Phase A.5 — réconciliation (dossiers absents marqués supprimés) ══`);
  const absent = await findAbsentFromPhaseAList(args, seen, deps);
  await softDeleteCaseFiles(args, absent, deps);
  console.log(`✓ Phase A.5 : ${absent.length} dossier(s) marqué(s) supprimé(s).`);
  return absent.length;
}
