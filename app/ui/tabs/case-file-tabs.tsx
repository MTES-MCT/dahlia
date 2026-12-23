import { fr } from "@codegouvfr/react-dsfr";
import clsx from "clsx";
import { caseFileHref } from "@/app/lib/case-file-key";
import { formatDateFr, formatDateTimeFr, getActorDisplayName } from "@/app/lib/case-file-format";
import { type CaseFileEventListRow } from "@/app/lib/data/case-file-events";
import { fetchCaseFileDebugSnapshot, type CaseFileDetail } from "@/app/lib/data/case-files";
import { fetchCaseFileEventsTableData } from "@/app/lib/data/case-file-events";
import {
  fetchCaseFilePiecesFiltered,
  fetchCommentedPieces,
  fetchComedDecisions,
  fetchRequetePiece,
} from "@/app/lib/data/attached-files";
import { fetchDefenseBriefConfig } from "@/app/lib/data/defense-brief-settings";
import { fetchRelatedCaseFiles } from "@/app/lib/data/related-case-files";
import { HISTORIQUE_FACET_KEYS, HISTORIQUE_PARAMS } from "@/app/lib/historique-table";
import { PIECES_DEFAULT_ORDER, PIECES_DEFAULT_SORT_BY } from "@/app/lib/pieces-table";
import { comparePiecesByDateDescThenName } from "@/app/lib/piece-display";
import {
  isDebugTabEnabled,
  PIECE_PARAM,
  pieceTabSuffix,
  type CaseFileTabId,
} from "@/app/lib/case-file-tabs";
import { type CarriedSearchParams } from "@/app/lib/carried-search-params";
import { buildTableSearchContext } from "@/app/lib/table-search-context";
import { CaseFileTabNav } from "@/app/ui/tabs/case-file-tab-nav";
import { RefreshCaseFileButton } from "@/app/ui/button/refresh-case-file-button";
import { DataTable, type DataTableColumn } from "@/app/ui/table/data-table";
import { PiecesWorkspace, type WorkspacePiece } from "@/app/ui/pieces/pieces-workspace";
import { CaseFileInfoPanel } from "@/app/ui/case-file/case-file-info-panel";
import { CaseFileDefensePanel } from "@/app/ui/case-file/case-file-defense-panel";
import { CaseFileDefensePreparationPanel } from "@/app/ui/case-file/case-file-defense-preparation-panel";
import { CaseFileQualificationPanel } from "@/app/ui/case-file/case-file-qualification-panel";
import {
  getFieldsToReview,
  getLastClassifierChangeAt,
  getQualificationReviewState,
} from "@/app/lib/case-file-qualification";
import { toCaseFileTagViews, type CaseFileTagView } from "@/app/lib/case-file-tags";
import {
  interpretationMetadataFields,
  pieceDahliaBadgeKind,
  type PieceDahliaBadge,
} from "@/app/lib/piece-interpretation";
import { type CaseFilePiece } from "@/app/lib/data/attached-files";

type Props = {
  caseFile: NonNullable<CaseFileDetail>;
  tab: CaseFileTabId;
  searchParams: CarriedSearchParams;
  // Full tag catalogue, for the qualification block of the synthèse tab.
  availableTags?: CaseFileTagView[];
  isAdmin?: boolean;
  // See isDefenseTabEnabled: computed by the page, which also resolves the tab.
  defenseEnabled?: boolean;
};

const HISTORIQUE_COLUMNS: DataTableColumn<CaseFileEventListRow>[] = [
  {
    key: "date",
    label: "Date",
    sortable: true,
    defaultOrder: "descending",
    render: (event) => formatDateFr(event.eventDate),
  },
  {
    key: "evenement",
    label: "Événement",
    sortable: true,
    facetFields: [{ key: "evenement", label: "Événement" }],
    render: (event) => event.measure.label,
  },
  {
    key: "producteur",
    label: "Producteur",
    sortable: true,
    facetFields: [{ key: "producteur", label: "Producteur" }],
    render: (event) => (event.actor ? getActorDisplayName(event.actor) : "—"),
  },
  {
    key: "commentaire",
    label: "Commentaire",
    sortable: true,
    facetFields: [{ key: "commentaire", label: "Commentaire" }],
    render: (event) => event.comment ?? "—",
  },
  {
    key: "echeance",
    label: "Échéance",
    sortable: true,
    facetFields: [{ key: "echeance", label: "Échéance" }],
    render: (event) => event.deadlineLabel ?? "—",
  },
];

// Admin badge of a pièce typed by DAHLIA, with its DocumentIA metadata.
function pieceDahliaBadge(piece: CaseFilePiece): PieceDahliaBadge | null {
  const kind = pieceDahliaBadgeKind(piece.dahliaType);
  if (!kind) return null;
  return { kind, fields: interpretationMetadataFields(piece.interpretation?.metadata) };
}

export async function CaseFileTabs({
  caseFile,
  tab,
  searchParams,
  availableTags = [],
  isAdmin = false,
  defenseEnabled = false,
}: Props) {
  const caseFileKey = {
    jurisdictionCode: caseFile.jurisdictionCode,
    caseFileNumber: caseFile.caseFileNumber,
  };
  const showDebugTab = isDebugTabEnabled(searchParams, isAdmin);

  const [
    relatedCaseFiles,
    commentedPieces,
    requetePiece,
    comedDecisions,
    pieces,
    historiqueTable,
    defenseBriefConfig,
    debugSnapshot,
  ] = await Promise.all([
    tab === "synthese" ? fetchRelatedCaseFiles(caseFileKey) : null,
    tab === "synthese" ? fetchCommentedPieces(caseFileKey) : null,
    tab === "synthese" ? fetchRequetePiece(caseFileKey) : null,
    tab === "synthese" ? fetchComedDecisions(caseFileKey) : null,
    tab === "pieces"
      ? fetchCaseFilePiecesFiltered(
          caseFileKey,
          PIECES_DEFAULT_SORT_BY,
          PIECES_DEFAULT_ORDER,
          null,
          {
            withInterpretation: isAdmin,
          },
        )
      : null,
    tab === "historique" ? fetchCaseFileEventsTableData(caseFileKey, searchParams) : null,
    tab === "defense" && defenseEnabled ? fetchDefenseBriefConfig(caseFile.jurisdictionId) : null,
    tab === "debug" && showDebugTab ? fetchCaseFileDebugSnapshot(caseFileKey) : null,
  ]);

  const caseFilePath = caseFileHref(caseFileKey);
  const latestComedDecision = comedDecisions?.at(-1) ?? null;

  // Within the "Favoris" / "Autres pièces" groups (split client-side, order
  // kept): event date desc, then name asc.
  const workspacePieces: WorkspacePiece[] | null =
    pieces?.toSorted(comparePiecesByDateDescThenName).map((piece) => ({
      encodedFileId: piece.encodedFileId,
      fileName: piece.fileName,
      dahliaName: piece.dahliaName,
      comment: piece.comment,
      isFavorite: piece.isFavorite,
      typeLabel: piece.fileTypeLabel,
      fileFamilyTypeCode: piece.fileFamilyTypeCode,
      eventDate: formatDateFr(piece.eventCreationDate),
      dahliaBadge: isAdmin ? pieceDahliaBadge(piece) : null,
      dataUrl: `${caseFilePath}/pieces/${encodeURIComponent(piece.encodedFileId)}/data`,
      // Outside production the data route serves a mocked PDF regardless of the
      // real pièce type, so the viewer must render it as a PDF.
      viewerMimeType:
        process.env.ENVIRONMENT !== "production"
          ? "application/pdf"
          : (piece.mimeType ?? "application/octet-stream"),
    })) ?? null;

  return (
    <div
      className={clsx(
        "flex",
        "flex-1",
        "flex-col",
        tab === "pieces" && clsx("overflow-hidden", "pieces-fill"),
      )}
    >
      <CaseFileTabNav
        selectedTabId={tab}
        eventCount={caseFile._count.events}
        pieceCount={caseFile._count.attachedFiles}
        showDefenseTab={defenseEnabled}
        showDebugTab={showDebugTab}
      >
        {tab === "synthese" && relatedCaseFiles && (
          <>
            <CaseFileInfoPanel caseFile={caseFile} relatedCaseFiles={relatedCaseFiles} />
            <CaseFileQualificationPanel
              jurisdictionCode={caseFile.jurisdictionCode}
              caseFileNumber={caseFile.caseFileNumber}
              statusLabel={caseFile.lastStatus.label}
              litigationType={caseFile.litigationType}
              rightType={caseFile.rightType}
              comDaloNumber={caseFile.comDaloNumber}
              comedDecisionDate={caseFile.comedDecisionDate}
              comedDecisionSens={caseFile.comedDecisionSens}
              productionDeadlineType={caseFile.productionDeadlineType}
              productionDeadlineDate={caseFile.productionDeadlineDate}
              tags={toCaseFileTagViews(caseFile.caseFileTags)}
              reviewState={getQualificationReviewState(
                caseFile.qualificationValidatedAt,
                getLastClassifierChangeAt(caseFile.fieldChanges),
              )}
              fieldsToReview={getFieldsToReview(
                caseFile.qualificationValidatedAt,
                caseFile.fieldChanges,
              )}
              validatedAtLabel={formatDateTimeFr(caseFile.qualificationValidatedAt)}
              requetePieceDataUrl={
                requetePiece
                  ? `${caseFilePath}/pieces/${encodeURIComponent(requetePiece.encodedFileId)}/data`
                  : null
              }
              latestComedDecisionPieceDataUrl={
                latestComedDecision
                  ? `${caseFilePath}/pieces/${encodeURIComponent(latestComedDecision.encodedFileId)}/data`
                  : null
              }
              // Most recent first; the latest feeds the fields above, not the list.
              previousComedDecisions={(comedDecisions ?? [])
                .slice(0, -1)
                .toReversed()
                .map((decision) => ({
                  ...decision,
                  dataUrl: `${caseFilePath}/pieces/${encodeURIComponent(decision.encodedFileId)}/data`,
                }))}
            />
            <CaseFileDefensePreparationPanel
              availableTags={availableTags}
              tags={toCaseFileTagViews(caseFile.caseFileTags)}
              jurisdictionCode={caseFile.jurisdictionCode}
              caseFileNumber={caseFile.caseFileNumber}
              comment={caseFile.comment}
              pieceComments={(commentedPieces ?? []).map((piece) => ({
                encodedFileId: piece.encodedFileId,
                name: piece.dahliaName ?? piece.fileName,
                comment: piece.comment ?? "",
                href: caseFileHref(caseFileKey, pieceTabSuffix(piece.encodedFileId, searchParams)),
              }))}
            />
          </>
        )}

        {tab === "pieces" && workspacePieces && (
          <PiecesWorkspace
            caseFileKey={caseFileKey}
            pieces={workspacePieces}
            initialPieceId={
              typeof searchParams[PIECE_PARAM] === "string" ? searchParams[PIECE_PARAM] : undefined
            }
          />
        )}

        {tab === "historique" && historiqueTable && (
          <DataTable
            columns={HISTORIQUE_COLUMNS}
            rows={historiqueTable.rows}
            totalCount={historiqueTable.totalCount}
            totalPages={historiqueTable.totalPages}
            currentPage={historiqueTable.currentPage}
            pageSize={historiqueTable.pageSize}
            params={HISTORIQUE_PARAMS}
            tableId="historique"
            facetKeys={HISTORIQUE_FACET_KEYS}
            caption={(count) => `${count} événement${count > 1 ? "s" : ""}`}
            search={{
              ...buildTableSearchContext(searchParams, HISTORIQUE_PARAMS, caseFilePath),
              label: "Rechercher un événement",
              placeholder: "ex. « audience » ou « evenement:requête »",
            }}
          />
        )}

        {tab === "defense" && defenseBriefConfig && (
          <CaseFileDefensePanel
            downloadPath={`${caseFilePath}/defense/download`}
            litigationType={caseFile.litigationType}
            // Only what the brief needs crosses to the client.
            caseFile={{
              caseFileNumber: caseFile.caseFileNumber,
              caseFileActors: caseFile.caseFileActors.filter((link) => link.isMainClaimant),
              comedDecisionDate: caseFile.comedDecisionDate,
              depositDate: caseFile.depositDate,
            }}
            config={defenseBriefConfig}
          />
        )}

        {showDebugTab && tab === "debug" && debugSnapshot && (
          <>
            <RefreshCaseFileButton caseFile={caseFile} />
            <pre
              className={fr.cx("fr-p-2w")}
              style={{
                overflowX: "auto",
                backgroundColor: "var(--background-alt-grey)",
                borderRadius: "0.5rem",
              }}
            >
              {JSON.stringify(debugSnapshot, null, 2)}
            </pre>
          </>
        )}
      </CaseFileTabNav>
    </div>
  );
}
