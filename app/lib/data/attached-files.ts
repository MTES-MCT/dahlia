import { Prisma } from "@prisma/client";
import type { CaseFileKey } from "@/app/lib/case-file-key";
import { prisma } from "@/app/lib/prisma";
import { FAVORITE_ON_CREATE_FAMILY_TYPE } from "@/data/persistence/enrich-case-file";
import { caseFileRelationScopeWhere, logCaseFileScopeMiss } from "@/app/lib/case-file-scope";
import { normalizeForSearch, parseSearchQuery } from "@/app/lib/case-file-search";
import {
  PIECES_DEFAULT_ORDER,
  PIECES_DEFAULT_SORT_BY,
  PIECES_FACET_KEYS,
  type PiecesFacetKey,
} from "@/app/lib/pieces-table";
import { buildWordAndFilter, combineAnd, facetSearchWords } from "@/app/lib/search-where";
import { type SortOrder } from "@/app/lib/table-sort";
import { comedDecisionValuesOf, compareComedDecisions } from "@/app/lib/comed-decision";

const PIECES_LIST_SELECT = {
  encodedFileId: true,
  fileName: true,
  dahliaName: true,
  comment: true,
  isFavorite: true,
  mimeType: true,
  fileTypeLabel: true,
  fileFamilyTypeCode: true,
  fileFamilyTypeLabel: true,
  fileFamilyType: { select: { label: true } },
  eventCreationDate: true,
  dahliaType: true,
} satisfies Prisma.AttachedFileSelect;

// Admin view: also the DocumentIA extracted metadata, shown behind the
// dahliaType badge. Never loaded for other users.
const PIECES_LIST_ADMIN_SELECT = {
  ...PIECES_LIST_SELECT,
  interpretation: { select: { metadata: true } },
} satisfies Prisma.AttachedFileSelect;

type AttachedFileListRow = Prisma.AttachedFileGetPayload<{ select: typeof PIECES_LIST_SELECT }> &
  Partial<
    Pick<
      Prisma.AttachedFileGetPayload<{ select: typeof PIECES_LIST_ADMIN_SELECT }>,
      "interpretation"
    >
  >;

function pieceNameSearchWordFilter(word: string): Prisma.AttachedFileWhereInput {
  return {
    OR: [{ dahliaNameNormalized: { contains: word } }, { fileNameNormalized: { contains: word } }],
  };
}

function pieceTypeSearchWordFilter(word: string): Prisma.AttachedFileWhereInput {
  return {
    OR: [
      { fileTypeLabelNormalized: { contains: word } },
      { fileFamilyTypeLabelNormalized: { contains: word } },
    ],
  };
}

function buildPiecesOrderBy(
  sortBy: string,
  direction: Prisma.SortOrder,
): Prisma.AttachedFileOrderByWithRelationInput {
  switch (sortBy) {
    case "nom":
      return { fileName: direction };
    case "type":
      return { fileTypeLabel: direction };
    case "date":
    default:
      return { eventCreationDate: direction };
  }
}

function buildPiecesWhere(key: CaseFileKey, query: string | null): Prisma.AttachedFileWhereInput {
  const conditions: Prisma.AttachedFileWhereInput[] = [
    { jurisdictionCode: key.jurisdictionCode, caseFileNumber: key.caseFileNumber },
  ];

  if (query) {
    const { freeText, facets } = parseSearchQuery(query, PIECES_FACET_KEYS);

    if (freeText) {
      const normalized = normalizeForSearch(freeText);
      conditions.push({
        OR: [
          { dahliaNameNormalized: { contains: normalized } },
          { fileNameNormalized: { contains: normalized } },
          { fileTypeLabelNormalized: { contains: normalized } },
          { fileFamilyTypeLabelNormalized: { contains: normalized } },
        ],
      });
    }

    for (const facet of facets) {
      switch (facet.key as PiecesFacetKey) {
        case "nom":
          conditions.push(
            buildWordAndFilter(
              facetSearchWords(normalizeForSearch(facet.value)),
              pieceNameSearchWordFilter,
            ),
          );
          break;
        case "type":
          conditions.push(
            buildWordAndFilter(
              facetSearchWords(normalizeForSearch(facet.value)),
              pieceTypeSearchWordFilter,
            ),
          );
          break;
      }
    }
  }

  return combineAnd(conditions);
}

export type CaseFilePiece = AttachedFileListRow;

function toSortOrder(sortOrder: SortOrder): Prisma.SortOrder {
  return sortOrder === "ascending" ? "asc" : "desc";
}

// Full filtered/sorted list for the pièces workspace sidebar.
export async function fetchCaseFilePiecesFiltered(
  key: CaseFileKey,
  sortBy: string,
  sortOrder: SortOrder,
  query: string | null,
  options: { withInterpretation?: boolean } = {},
): Promise<CaseFilePiece[]> {
  const where = {
    ...buildPiecesWhere(key, query),
    ...(await caseFileRelationScopeWhere()),
  };
  return prisma.attachedFile.findMany({
    where,
    select: options.withInterpretation ? PIECES_LIST_ADMIN_SELECT : PIECES_LIST_SELECT,
    orderBy: buildPiecesOrderBy(sortBy, toSortOrder(sortOrder)),
  });
}

// Most recent pièce of family "Requête" (REQ), for the qualification block link.
export async function fetchRequetePiece(key: CaseFileKey) {
  return prisma.attachedFile.findFirst({
    where: {
      jurisdictionCode: key.jurisdictionCode,
      caseFileNumber: key.caseFileNumber,
      fileFamilyTypeCode: FAVORITE_ON_CREATE_FAMILY_TYPE,
      ...(await caseFileRelationScopeWhere()),
    },
    select: { encodedFileId: true },
    orderBy: { eventCreationDate: "desc" },
  });
}

// COMED decision pièces of a case file with their DocumentIA values, oldest
// first: the last one feeds the qualification block, the others the
// "Décisions de COMED liées" block.
export async function fetchComedDecisions(key: CaseFileKey) {
  const files = await prisma.attachedFile.findMany({
    where: {
      jurisdictionCode: key.jurisdictionCode,
      caseFileNumber: key.caseFileNumber,
      dahliaType: "DECISION_COMED",
      ...(await caseFileRelationScopeWhere()),
    },
    select: {
      encodedFileId: true,
      eventCreationDate: true,
      interpretation: { select: { metadata: true } },
    },
  });
  return files
    .map((f) =>
      comedDecisionValuesOf(f.encodedFileId, f.eventCreationDate, f.interpretation?.metadata),
    )
    .toSorted(compareComedDecisions);
}

export type ComedDecision = Awaited<ReturnType<typeof fetchComedDecisions>>[number];

// Pièces carrying a comment, for the "Commentaires" block of the synthèse tab.
// Same order as the pièces workspace, so both lists read alike.
export async function fetchCommentedPieces(key: CaseFileKey) {
  return prisma.attachedFile.findMany({
    where: {
      jurisdictionCode: key.jurisdictionCode,
      caseFileNumber: key.caseFileNumber,
      comment: { not: null },
      NOT: { comment: "" },
      ...(await caseFileRelationScopeWhere()),
    },
    select: { encodedFileId: true, fileName: true, dahliaName: true, comment: true },
    orderBy: buildPiecesOrderBy(PIECES_DEFAULT_SORT_BY, toSortOrder(PIECES_DEFAULT_ORDER)),
  });
}

export type CommentedPiece = Awaited<ReturnType<typeof fetchCommentedPieces>>[number];

// Fetch a single attached file (pièce) of a case file. `encodedFileId` is only
// unique within a court, hence the case-file key. Returns null when unknown,
// attached to another case file, *or* when its case file lies outside the
// current user's permission scope — which is what makes the pièce routes
// (viewer and zip download) answer 404 in that case.
export async function fetchAttachedFile(key: CaseFileKey, encodedFileId: string) {
  const file = await prisma.attachedFile.findFirst({
    where: {
      jurisdictionCode: key.jurisdictionCode,
      caseFileNumber: key.caseFileNumber,
      encodedFileId,
      ...(await caseFileRelationScopeWhere()),
    },
  });
  if (!file) {
    await logCaseFileScopeMiss({ resource: "attached_file", ...key, encodedFileId });
  }
  return file;
}

export type AttachedFileDetail = Prisma.PromiseReturnType<typeof fetchAttachedFile>;

// Exported for unit tests asserting the generated WHERE clause.
export const piecesSearchForTests = {
  buildPiecesWhere,
  buildPiecesOrderBy,
};
