import { buildBackParams, type CarriedSearchParams } from "@/app/lib/carried-search-params";
import { isTerminatedStatusLabel } from "@/app/lib/dashboard-filter";

export type CaseFileTabId = "synthese" | "historique" | "pieces" | "defense" | "debug";

const CASE_FILE_TAB_IDS: CaseFileTabId[] = ["synthese", "historique", "pieces", "defense", "debug"];

export const DEFAULT_CASE_FILE_TAB: CaseFileTabId = "synthese";

// Query param selecting the pièce shown first in the pièces tab.
export const PIECE_PARAM = "piece";

// URL suffix opening the pièces tab on a given pièce. The current query params
// (dashboard search context carried by the breadcrumb) are kept.
export function pieceTabSuffix(
  encodedFileId: string,
  carriedSearchParams: CarriedSearchParams = {},
): string {
  const params = buildBackParams(carriedSearchParams);
  params.set("tab", "pieces");
  params.set(PIECE_PARAM, encodedFileId);
  return `?${params}`;
}

export type CaseFileSearchParams = Record<string, string | string[] | undefined>;

// Diagnostic dump of a case file. The query param only opts in; the caller must
// also be a validated administrator. Missing the role fails closed.
export function isDebugTabEnabled(searchParams: CaseFileSearchParams, isAdmin: boolean): boolean {
  return isAdmin && searchParams.debug !== undefined;
}

// A closed case file no longer needs a defense brief.
export function isDefenseTabEnabled(statusLabel: string): boolean {
  return !isTerminatedStatusLabel(statusLabel);
}

export function parseCaseFileTab(
  tabParam: string | string[] | undefined,
  searchParams?: CaseFileSearchParams,
  isAdmin = false,
  defenseEnabled = false,
): CaseFileTabId {
  const tab = typeof tabParam === "string" ? tabParam : undefined;
  const debugEnabled = searchParams ? isDebugTabEnabled(searchParams, isAdmin) : false;

  if (tab === "debug" && !debugEnabled) {
    return DEFAULT_CASE_FILE_TAB;
  }

  if (tab === "defense" && !defenseEnabled) {
    return DEFAULT_CASE_FILE_TAB;
  }

  return CASE_FILE_TAB_IDS.includes(tab as CaseFileTabId)
    ? (tab as CaseFileTabId)
    : DEFAULT_CASE_FILE_TAB;
}
