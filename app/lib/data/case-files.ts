import { Prisma, type LitigationType, type RightType } from "@prisma/client";
import { cache } from "react";
import { CASE_FILE_ACTOR_INCLUDE, buildMainActorSearchFilter } from "@/app/lib/case-file-actors";
import {
  LITIGATION_TYPE_LABELS,
  LITIGATION_TYPE_SHORT_LABELS,
  RIGHT_TYPE_LABELS,
  RIGHT_TYPE_UNDEFINED_LABEL,
} from "@/app/lib/case-file-enums";
import {
  CASE_FILES_DASHBOARD_COLUMNS,
  CASE_FILES_DASHBOARD_INCLUDE,
  type CaseFileDashboardRow,
} from "@/app/lib/case-files-dashboard-columns";
import { parisDayStart } from "@/app/lib/case-file-format";
import type { CaseFileKey } from "@/app/lib/case-file-key";
import {
  CLASSIFIER_QUALIFICATION_FIELDS,
  type ClassifierFieldChange,
} from "@/app/lib/case-file-qualification";
import { fieldChangeTargetCaseFile } from "@/app/lib/field-change";
import { prisma } from "@/app/lib/prisma";
import {
  caseFileScopeWhere,
  currentUserIsAdmin,
  logCaseFileScopeMiss,
} from "@/app/lib/case-file-scope";
import {
  EMPTY_FACET_VALUE,
  normalizeForSearch,
  parseSearchQuery,
  type FacetKey,
} from "@/app/lib/case-file-search";
import { buildWordAndFilter, combineAnd, facetSearchWords } from "@/app/lib/search-where";
import {
  STATUS_GROUPS,
  TERMINATED_STATUS_LABELS,
  type StatusGroup,
} from "@/app/lib/dashboard-filter";

export { HEARING_CONVOCATION_SORT_KEY } from "@/app/lib/case-files-dashboard-columns";

type CaseFileWithRelations = CaseFileDashboardRow;

export type CaseFilesTableData = {
  rows: CaseFileWithRelations[];
  totalPages: number;
  totalCount: number;
};

function defaultCaseFileOrderBy(
  direction: Prisma.SortOrder,
): Prisma.CaseFileOrderByWithRelationInput {
  return { memoryDeadlineDate: { sort: direction, nulls: "last" } };
}

// `sortBy` comes from the query string (dashboard and export). Only columns
// flagged sortable on the dashboard may become an orderBy field; every other
// value falls back to the default column.
function buildOrderBy(
  sortBy: string,
  direction: Prisma.SortOrder,
): Prisma.CaseFileOrderByWithRelationInput {
  const column = CASE_FILES_DASHBOARD_COLUMNS.find(
    (candidate) => candidate.sortable === true && candidate.key === sortBy,
  );

  switch (column?.key) {
    case "caseFileNumber":
      return { caseFileNumber: direction };
    case "depositDate":
      return { depositDate: direction };
    case "lastProducer":
      return { lastProducer: { displayName: { sort: direction, nulls: "last" } } };
    // `convocationDate` and any key outside the sortable whitelist.
    default:
      return defaultCaseFileOrderBy(direction);
  }
}

function matchingLitigationTypesForSearchWord(word: string): LitigationType[] {
  return (Object.keys(LITIGATION_TYPE_SHORT_LABELS) as LitigationType[]).filter((type) => {
    const shortLabel = normalizeForSearch(LITIGATION_TYPE_SHORT_LABELS[type]);
    const fullLabel = normalizeForSearch(LITIGATION_TYPE_LABELS[type]);
    return shortLabel.includes(word) || fullLabel.includes(word);
  });
}

// Prefix match (not `includes`): "dalo" must find DALO case files, not the
// "Ni DALO ni DAHO" ones whose label also contains the acronym.
function matchingRightTypesForSearchWord(word: string): RightType[] {
  return (Object.keys(RIGHT_TYPE_LABELS) as RightType[]).filter((type) => {
    const fullLabel = normalizeForSearch(RIGHT_TYPE_LABELS[type]);
    return fullLabel.startsWith(word);
  });
}

// `recours:` facet: exact (accent/case-insensitive) match on the full or short label.
function buildLitigationTypeFacetFilter(normalized: string): Prisma.CaseFileWhereInput {
  const value = normalized.trim();
  const types = (Object.keys(LITIGATION_TYPE_LABELS) as LitigationType[]).filter(
    (type) =>
      normalizeForSearch(LITIGATION_TYPE_LABELS[type]) === value ||
      normalizeForSearch(LITIGATION_TYPE_SHORT_LABELS[type]) === value,
  );
  return { litigationType: { in: types } };
}

// `droit:` facet: exact (accent/case-insensitive) match on the label; the
// « Non défini » label matches case files without right type.
function buildRightTypeFacetFilter(normalized: string): Prisma.CaseFileWhereInput {
  const value = normalized.trim();
  if (value === normalizeForSearch(RIGHT_TYPE_UNDEFINED_LABEL)) {
    return { rightType: null };
  }
  const types = (Object.keys(RIGHT_TYPE_LABELS) as RightType[]).filter(
    (type) => normalizeForSearch(RIGHT_TYPE_LABELS[type]) === value,
  );
  return { rightType: { in: types } };
}

// `comdalo:` facet: partial, case-insensitive match on the ComDalo number;
// `comdalo:vide` matches case files without one (null or blank).
function buildComDaloFacetFilter(normalized: string, raw: string): Prisma.CaseFileWhereInput {
  if (normalized.trim() === EMPTY_FACET_VALUE) {
    return { OR: [{ comDaloNumber: null }, { comDaloNumber: "" }] };
  }
  return { comDaloNumber: { contains: raw.trim(), mode: "insensitive" } };
}

// `recu-depuis:` / `recu-jusqua:` facets: case files received from / until the
// given day (yyyy-mm-dd), that day included.
function buildDepositDateFacetFilter(
  bound: "from" | "until",
  rawDay: string,
): Prisma.CaseFileWhereInput {
  // "until" stops right before the next day, so the whole given day is included.
  const limit = parisDayStart(rawDay.trim(), bound === "until" ? 1 : 0);
  // An invalid date matches nothing: ignoring it would silently skew the counts.
  if (!limit) return { caseFileNumber: { in: [] } };
  return { depositDate: bound === "from" ? { gte: limit } : { lt: limit } };
}

function buildTitreWordFilter(rawWord: string): Prisma.CaseFileWhereInput {
  const normalized = normalizeForSearch(rawWord);
  const litigationTypes = matchingLitigationTypesForSearchWord(normalized);
  const rightTypes = matchingRightTypesForSearchWord(normalized);

  const orConditions: Prisma.CaseFileWhereInput[] = [
    { caseFileNumber: { contains: rawWord, mode: "insensitive" } },
    { title: { contains: rawWord, mode: "insensitive" } },
    buildMainActorSearchFilter("isMainClaimant", normalized),
    buildMainActorSearchFilter("isMainDefender", normalized),
  ];

  if (litigationTypes.length > 0) {
    orConditions.push({ litigationType: { in: litigationTypes } });
  }
  if (rightTypes.length > 0) {
    orConditions.push({ rightType: { in: rightTypes } });
  }

  return { OR: orConditions };
}

// Case files carrying a tag whose label contains `value`. Matched as a whole
// rather than word by word: splitting would let each word match a *different*
// tag of the same case file, which is never what the user means.
function buildTagFilter(value: string): Prisma.CaseFileWhereInput {
  return { caseFileTags: { some: { tag: { label: { contains: value, mode: "insensitive" } } } } };
}

function buildFreeTextFilter(freeText: string): Prisma.CaseFileWhereInput {
  const normalized = normalizeForSearch(freeText);
  const titreFilter = buildTitreWordFilter(freeText);

  return {
    OR: [
      ...(titreFilter.OR ?? []),
      { lastProducer: { displayNameNormalized: { contains: normalized } } },
      // Kept out of `buildTitreWordFilter`: tags are matched as a whole, not
      // word by word.
      buildTagFilter(freeText),
    ],
  };
}

const FACET_BUILDERS: Record<
  FacetKey,
  (normalizedValue: string, rawValue: string) => Prisma.CaseFileWhereInput
> = {
  dossier: (_normalized, raw) =>
    buildWordAndFilter(facetSearchWords(raw), (word) => ({
      caseFileNumber: { contains: word, mode: "insensitive" },
    })),
  requerant: (normalized) =>
    buildWordAndFilter(facetSearchWords(normalized), (word) =>
      buildMainActorSearchFilter("isMainClaimant", word),
    ),
  defendeur: (normalized) =>
    buildWordAndFilter(facetSearchWords(normalized), (word) =>
      buildMainActorSearchFilter("isMainDefender", word),
    ),
  producteur: (normalized) =>
    buildWordAndFilter(facetSearchWords(normalized), (word) => ({
      lastProducer: { displayNameNormalized: { contains: word } },
    })),
  mc: (_normalized, raw) => buildTagFilter(raw.trim()),
  statut: (normalized) => ({ lastStatus: { labelNormalized: normalized.trim() } }),
  droit: (normalized) => buildRightTypeFacetFilter(normalized),
  recours: (normalized) => buildLitigationTypeFacetFilter(normalized),
  comdalo: (normalized, raw) => buildComDaloFacetFilter(normalized, raw),
  "recu-depuis": (_normalized, raw) => buildDepositDateFacetFilter("from", raw),
  "recu-jusqua": (_normalized, raw) => buildDepositDateFacetFilter("until", raw),
};

function buildStatusGroupFilter(statusGroup: StatusGroup): Prisma.CaseFileWhereInput | null {
  if (statusGroup === "termine") {
    return { lastStatus: { label: { in: [...TERMINATED_STATUS_LABELS] } } };
  }
  if (statusGroup === "en_cours") {
    return { lastStatus: { label: { notIn: [...TERMINATED_STATUS_LABELS] } } };
  }
  return null;
}

function buildWhere(query: string | null, statusGroup: StatusGroup): Prisma.CaseFileWhereInput {
  const conditions: Prisma.CaseFileWhereInput[] = [
    { isDeleted: false } as Prisma.CaseFileWhereInput,
  ];

  if (query) {
    const { freeText, facets } = parseSearchQuery(query);

    if (freeText) {
      conditions.push(buildFreeTextFilter(freeText));
    }

    for (const facet of facets) {
      conditions.push(
        FACET_BUILDERS[facet.key as FacetKey](normalizeForSearch(facet.value), facet.value),
      );
    }
  }

  const statusGroupFilter = buildStatusGroupFilter(statusGroup);
  if (statusGroupFilter) {
    conditions.push(statusGroupFilter);
  }

  return combineAnd(conditions);
}

// Search filter narrowed to the current user's permission scope. Every listing
// query goes through it so the rows and their count can never disagree. The
// scope is merged rather than AND-wrapped: its `jurisdictionId` key cannot
// collide with the search conditions, and an administrator's empty fragment
// leaves the filter strictly unchanged.
async function buildScopedWhere(
  query: string | null,
  statusGroup: StatusGroup,
): Promise<Prisma.CaseFileWhereInput> {
  return { ...buildWhere(query, statusGroup), ...(await caseFileScopeWhere()) };
}

async function fetchCaseFiles(
  page: number,
  numberOfCaseFiles: number,
  sortBy: string | null,
  sortOrder: string | null = null,
  query: string | null = null,
  statusGroup: StatusGroup = "tous",
): Promise<CaseFileWithRelations[]> {
  const direction: Prisma.SortOrder = sortOrder === "ascending" ? "asc" : "desc";
  const where = await buildScopedWhere(query, statusGroup);
  const orderBy = sortBy ? buildOrderBy(sortBy, direction) : undefined;

  return prisma.caseFile.findMany({
    include: CASE_FILES_DASHBOARD_INCLUDE,
    where,
    ...(orderBy ? { orderBy } : {}),
    skip: (page - 1) * numberOfCaseFiles,
    take: numberOfCaseFiles,
  });
}

async function fetchCaseFilesCount(
  query: string | null = null,
  statusGroup: StatusGroup = "tous",
): Promise<number> {
  const where = await buildScopedWhere(query, statusGroup);
  return prisma.caseFile.count({ where });
}

export type StatusGroupCounts = Record<StatusGroup, number>;

// Dashboard tab counters: number of accessible case files in each status group,
// independent of the current search so the tabs stay a stable overview.
export async function fetchCaseFilesStatusGroupCounts(): Promise<StatusGroupCounts> {
  const [enCours, termine, tous] = await Promise.all(
    STATUS_GROUPS.map((group) => fetchCaseFilesCount(null, group)),
  );
  return { en_cours: enCours, termine, tous };
}

const CASE_FILE_DETAIL_INCLUDE = {
  caseFileActors: { include: CASE_FILE_ACTOR_INCLUDE },
  caseFileTags: { include: { tag: true }, orderBy: { tag: { label: "asc" as const } } },
  actorRepresentations: {
    include: {
      representedActor: true,
      representativeActor: true,
    },
  },
  urgency: true,
  lastStatus: true,
  chamber: true,
  assignedToLegalEntityDivision: true,
  lastDecisionReading: true,
  lastHearing: { include: { lastConclusion: { include: { conclusionOperativePart: true } } } },
  caseFileHearings: {
    include: {
      hearing: { include: { lastConclusion: { include: { conclusionOperativePart: true } } } },
    },
  },
  events: {
    include: { measure: true, actor: true, attachedFiles: true },
    orderBy: { eventDate: "desc" as const },
  },
  // Tab counters. Events and pièces are only filtered by case file, so these
  // totals match the unfiltered historique and pièces tabs.
  _count: { select: { events: true, attachedFiles: true } },
} satisfies Prisma.CaseFileInclude;

// Memoized per request so `generateMetadata` and the page body share a single
// query. `findFirst` rather than `findUnique`, because the permission scope adds
// a non-unique condition: out of scope reads as "not found" (404).
// `cache` compares arguments by identity, hence the two scalar parameters
// rather than a CaseFileKey object.
export const fetchCaseFileDetail = cache(
  async (jurisdictionCode: string, caseFileNumber: string) => {
    const caseFile = await prisma.caseFile.findFirst({
      where: { jurisdictionCode, caseFileNumber, ...(await caseFileScopeWhere()) },
      include: CASE_FILE_DETAIL_INCLUDE,
    });
    if (!caseFile) {
      await logCaseFileScopeMiss({ resource: "case_file", jurisdictionCode, caseFileNumber });
      return null;
    }
    return {
      ...caseFile,
      fieldChanges: await fetchClassifierFieldChanges({ jurisdictionCode, caseFileNumber }),
    };
  },
);

// Most recent classifier change of each qualification field: drives the review
// warning of the "Qualification du dossier" block and its per-field status
// (`distinct` keeps the first row of each field in this order). Only case-file
// rows of the polymorphic history are read, never pièce renames.
async function fetchClassifierFieldChanges(key: CaseFileKey): Promise<ClassifierFieldChange[]> {
  return prisma.fieldChange.findMany({
    where: {
      ...fieldChangeTargetCaseFile(key),
      field: { in: [...CLASSIFIER_QUALIFICATION_FIELDS] },
    },
    orderBy: [{ field: "asc" }, { changedAt: "desc" }],
    distinct: ["field"],
    select: { field: true, changedAt: true },
  });
}

export type CaseFileDetail = Prisma.PromiseReturnType<typeof fetchCaseFileDetail>;

export async function fetchCaseFileDebugSnapshot(key: CaseFileKey) {
  // The dump includes actors, events, pièces and internal ids. Jurisdiction
  // scope is not enough: only a validated administrator may read it.
  if (!(await currentUserIsAdmin())) {
    return null;
  }

  const caseFile = await prisma.caseFile.findFirst({
    where: {
      jurisdictionCode: key.jurisdictionCode,
      caseFileNumber: key.caseFileNumber,
      ...(await caseFileScopeWhere()),
    },
    include: {
      ...CASE_FILE_DETAIL_INCLUDE,
      attachedFiles: { include: { fileFamilyType: true } },
      // Unscoped on purpose: admin-only dump. The page goes through
      // `fetchRelatedCaseFiles`, which hides out-of-scope display names.
      relatedSources: { include: { relatedCaseFile: true } },
      relatedTargets: { include: { caseFile: true } },
    },
  });
  if (!caseFile) {
    await logCaseFileScopeMiss({ resource: "case_file", ...key });
  }
  return caseFile;
}

// Accessible case files carrying `caseFileNumber`, whatever their court: used
// to redirect the former /case_files/<caseFileNumber> URLs.
export async function fetchCaseFileKeysByNumber(caseFileNumber: string): Promise<CaseFileKey[]> {
  return prisma.caseFile.findMany({
    where: { caseFileNumber, isDeleted: false, ...(await caseFileScopeWhere()) },
    select: { jurisdictionCode: true, caseFileNumber: true },
    take: 2,
  });
}

export async function fetchAllCaseFilesForExport(
  sortBy: string | null,
  sortOrder: string,
  query: string | null = null,
  statusGroup: StatusGroup = "tous",
): Promise<CaseFileWithRelations[]> {
  const direction: Prisma.SortOrder = sortOrder === "ascending" ? "asc" : "desc";
  const where = await buildScopedWhere(query, statusGroup);
  const orderBy = sortBy ? buildOrderBy(sortBy, direction) : undefined;

  return prisma.caseFile.findMany({
    include: CASE_FILES_DASHBOARD_INCLUDE,
    where,
    ...(orderBy ? { orderBy } : {}),
  });
}

export async function fetchCaseFilesTableData(
  page: number,
  numberOfCaseFiles: number,
  sortBy: string | null,
  sortOrder: string,
  query: string | null = null,
  statusGroup: StatusGroup = "tous",
): Promise<CaseFilesTableData> {
  const [caseFiles, totalCount] = await Promise.all([
    fetchCaseFiles(page, numberOfCaseFiles, sortBy, sortOrder, query, statusGroup),
    fetchCaseFilesCount(query, statusGroup),
  ]);
  return {
    rows: caseFiles,
    totalPages: Math.ceil(totalCount / numberOfCaseFiles),
    totalCount: totalCount,
  };
}
