"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import clsx from "clsx";
import { fr } from "@codegouvfr/react-dsfr";
import { Button } from "@codegouvfr/react-dsfr/Button";
import { Input } from "@codegouvfr/react-dsfr/Input";
import { Alert } from "@codegouvfr/react-dsfr/Alert";
import { Checkbox } from "@codegouvfr/react-dsfr/Checkbox";
import { createModal } from "@codegouvfr/react-dsfr/Modal";
import { caseFileHref, type CaseFileKey } from "@/app/lib/case-file-key";
import {
  pieceDisplayLabel,
  pieceDownloadFileName,
  shouldShowPieceTypeTagInSidebar,
} from "@/app/lib/piece-display";
import {
  reinterpretPieceAction,
  savePieceMetadataAction,
  setPieceFavoriteAction,
} from "@/app/(protected)/case_files/[jurisdictionCode]/[caseFileNumber]/pieces/[encodedFileId]/actions";
import { PieceViewer } from "@/app/ui/piece-viewer";
import { CaseFileTelerecoursTitle } from "@/app/ui/case-file/case-file-telerecours-title";
import { ExpandableText } from "@/app/ui/text/expandable-text";
import { PIECE_COMMENT_MAX_LENGTH } from "@/app/lib/piece-comment";
import type { PieceDahliaBadge } from "@/app/lib/piece-interpretation";

const pieceEditModal = createModal({
  isOpenedByDefault: false,
  id: "piece-edit-modal",
});

const pieceInterpretationModal = createModal({
  isOpenedByDefault: false,
  id: "piece-interpretation-modal",
});

// One pièce as needed by the workspace. Raw editable fields are kept so labels
// can be recomputed client-side after an inline edit; `dataUrl`/`viewerMimeType`
// are precomputed on the server (the viewer only needs a URL).
export type WorkspacePiece = {
  encodedFileId: string;
  fileName: string;
  dahliaName: string | null;
  comment: string | null;
  isFavorite: boolean;
  typeLabel: string | null;
  fileFamilyTypeCode: string | null;
  // Event creation date, formatted on the server (dd/mm/yyyy, empty when absent).
  eventDate: string;
  dataUrl: string;
  viewerMimeType: string;
  // Admin only: set when DAHLIA typed the pièce (dahliaType), null otherwise.
  dahliaBadge?: PieceDahliaBadge | null;
};

type EditableFields = {
  dahliaName: string | null;
  comment: string | null;
  isFavorite: boolean;
};

type Override = Partial<EditableFields>;

type Props = {
  caseFileKey: CaseFileKey;
  pieces: WorkspacePiece[];
  // Pièce shown first (e.g. from "Voir la pièce" on the synthèse tab); falls
  // back to the first pièce when unknown.
  initialPieceId?: string;
};

// Arrow keys switching the shown pièce: up/left → previous, down/right → next.
const PIECE_NAVIGATION_KEYS: Record<string, "previous" | "next"> = {
  ArrowUp: "previous",
  ArrowLeft: "previous",
  ArrowDown: "next",
  ArrowRight: "next",
};

// Keyboard targets where the arrow keys keep their native meaning (text
// editing, select, the edit modal) instead of switching pièce.
const ARROW_KEYS_IGNORED_TARGETS = "input, textarea, select, dialog, [contenteditable]";

const PIECES_LIST_SCROLL_ID = "pieces-list-scroll";

// Scroll the sidebar list (and only it, unlike scrollIntoView which may also
// scroll the page) so the row of the given pièce is visible.
function revealPieceInList(id: string, align: "nearest" | "center") {
  const list = document.getElementById(PIECES_LIST_SCROLL_ID);
  const row = document.getElementById(`piece-select-${id}`)?.closest("li");
  if (!list || !row) return;
  const listRect = list.getBoundingClientRect();
  const rowRect = row.getBoundingClientRect();
  if (rowRect.top >= listRect.top && rowRect.bottom <= listRect.bottom) return;
  if (align === "center") {
    const rowCenter = rowRect.top + rowRect.height / 2;
    list.scrollTop += rowCenter - (listRect.top + listRect.height / 2);
  } else if (rowRect.top < listRect.top) {
    list.scrollTop += rowRect.top - listRect.top;
  } else if (rowRect.bottom > listRect.bottom) {
    list.scrollTop += rowRect.bottom - listRect.bottom;
  }
}

// Parse the RFC 6266 filename out of a Content-Disposition header, if any.
function filenameFromDisposition(header: string | null): string | undefined {
  return header?.match(/filename="([^"]+)"/)?.[1];
}

export function PiecesWorkspace({ caseFileKey, pieces, initialPieceId }: Props) {
  const [overrides, setOverrides] = useState<Record<string, Override>>({});
  // Default pièce: the requested one, else the first favorite (listed first),
  // else the first pièce.
  const firstId =
    (initialPieceId && pieces.some((piece) => piece.encodedFileId === initialPieceId)
      ? initialPieceId
      : (pieces.find((piece) => piece.isFavorite) ?? pieces[0])?.encodedFileId) ?? null;
  const [currentId, setCurrentId] = useState<string | null>(firstId);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(firstId ? [firstId] : []),
  );
  // On arrival, scroll the sidebar so the pièce shown first (possibly far down
  // the list, e.g. opened from the synthèse tab) is visible.
  const [initialId] = useState(firstId);
  useEffect(() => {
    if (initialId) revealPieceInList(initialId, "center");
  }, [initialId]);
  // Bumped on each "Modifier" click so the modal form remounts with fresh values.
  const [editGeneration, setEditGeneration] = useState(0);
  // Pièce whose DocumentIA metadata is shown in the interpretation modal, and a
  // counter remounting its content (fresh status) on each badge click.
  const [interpretationPieceId, setInterpretationPieceId] = useState<string | null>(null);
  const [interpretationGeneration, setInterpretationGeneration] = useState(0);
  const [favoriteError, setFavoriteError] = useState<string | null>(null);
  // Star toggled last: its button moves to the other group (remount), so focus
  // is restored on it after the render.
  const focusFavoriteId = useRef<string | null>(null);

  // Merge the server pièce with any in-memory edit so the sidebar label and the
  // detail panel reflect a save without waiting for a full page revalidation.
  // Favorites come first, each group keeping the server order.
  const merged = useMemo(() => {
    const all = pieces.map((piece) => ({ ...piece, ...overrides[piece.encodedFileId] }));
    return [
      ...all.filter((piece) => piece.isFavorite),
      ...all.filter((piece) => !piece.isFavorite),
    ];
  }, [pieces, overrides]);

  const currentIndex = merged.findIndex((piece) => piece.encodedFileId === currentId);
  const current = currentIndex >= 0 ? merged[currentIndex] : null;
  const previous = currentIndex > 0 ? merged[currentIndex - 1] : null;
  const next = currentIndex >= 0 ? (merged[currentIndex + 1] ?? null) : null;

  const allSelected = pieces.length > 0 && selectedIds.size === pieces.length;
  const someSelected = selectedIds.size > 0 && !allSelected;

  function toggleOne(id: string) {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function toggleAll() {
    setSelectedIds(allSelected ? new Set() : new Set(pieces.map((p) => p.encodedFileId)));
  }

  // Clicking a pièce shows it on the right and makes its checkbox the only one selected.
  function selectPiece(id: string) {
    setCurrentId(id);
    setSelectedIds(new Set([id]));
  }

  function applyOverride(id: string, values: Override) {
    setOverrides((overridden) => ({ ...overridden, [id]: { ...overridden[id], ...values } }));
  }

  // Optimistic star toggle, rolled back when the server refuses it.
  async function toggleFavorite(id: string) {
    const piece = merged.find((candidate) => candidate.encodedFileId === id);
    if (!piece) return;
    const isFavorite = !piece.isFavorite;
    setFavoriteError(null);
    focusFavoriteId.current = id;
    applyOverride(id, { isFavorite });
    const result = await setPieceFavoriteAction(caseFileKey, id, isFavorite);
    if (!result.ok) {
      focusFavoriteId.current = id;
      applyOverride(id, { isFavorite: !isFavorite });
      setFavoriteError(result.error);
    }
  }

  useEffect(() => {
    if (!focusFavoriteId.current) return;
    document.getElementById(`piece-favorite-${focusFavoriteId.current}`)?.focus();
    focusFavoriteId.current = null;
  }, [overrides]);

  function openInterpretation(id: string) {
    setInterpretationPieceId(id);
    setInterpretationGeneration((generation) => generation + 1);
  }

  const interpretationPiece =
    merged.find((piece) => piece.encodedFileId === interpretationPieceId) ?? null;

  function openEdit() {
    setEditGeneration((generation) => generation + 1);
    pieceEditModal.open();
  }

  // Arrow keys show the previous / next pièce.
  const previousId = previous?.encodedFileId ?? null;
  const nextId = next?.encodedFileId ?? null;
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const direction = PIECE_NAVIGATION_KEYS[event.key];
      if (!direction) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.target instanceof Element && event.target.closest(ARROW_KEYS_IGNORED_TARGETS)) {
        return;
      }
      const targetId = direction === "previous" ? previousId : nextId;
      if (!targetId) return;
      event.preventDefault();
      setCurrentId(targetId);
      setSelectedIds(new Set([targetId]));
      // Keep the newly shown pièce visible in the sidebar list.
      revealPieceInList(targetId, "nearest");
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [previousId, nextId]);

  return (
    <div className={clsx("flex", "min-h-100", "flex-1", "flex-col", "md:flex-row")}>
      <PiecesSidebar
        caseFileKey={caseFileKey}
        pieces={merged}
        currentId={currentId}
        selectedIds={selectedIds}
        allSelected={allSelected}
        someSelected={someSelected}
        onSelectPiece={selectPiece}
        onToggleOne={toggleOne}
        onToggleAll={toggleAll}
        onToggleFavorite={toggleFavorite}
        onOpenInterpretation={openInterpretation}
        favoriteError={favoriteError}
      />

      <PieceDetailPane piece={current} onEdit={openEdit} />

      <pieceEditModal.Component title="Modifier la pièce">
        {/* Mounted on the first "Modifier" click only, so the hidden modal does not
            duplicate the pièce fields in the page. */}
        {current && editGeneration > 0 && (
          <PieceEditForm
            key={`${current.encodedFileId}-${editGeneration}`}
            caseFileKey={caseFileKey}
            piece={current}
            onSaved={(id, values) => {
              applyOverride(id, values);
              pieceEditModal.close();
            }}
          />
        )}
      </pieceEditModal.Component>

      <pieceInterpretationModal.Component title="Interprétation DocumentIA" size="large">
        {interpretationPiece && (
          <PieceInterpretationDetails
            key={`${interpretationPiece.encodedFileId}-${interpretationGeneration}`}
            caseFileKey={caseFileKey}
            piece={interpretationPiece}
          />
        )}
      </pieceInterpretationModal.Component>
    </div>
  );
}

type MergedPiece = WorkspacePiece;

type SidebarProps = {
  className?: string;
  caseFileKey: CaseFileKey;
  pieces: MergedPiece[];
  currentId: string | null;
  selectedIds: Set<string>;
  allSelected: boolean;
  someSelected: boolean;
  onSelectPiece: (id: string) => void;
  onToggleOne: (id: string) => void;
  onToggleAll: () => void;
  onToggleFavorite: (id: string) => void;
  onOpenInterpretation: (id: string) => void;
  favoriteError: string | null;
};

function PiecesSidebar({
  className,
  caseFileKey,
  pieces,
  currentId,
  selectedIds,
  allSelected,
  someSelected,
  onSelectPiece,
  onToggleOne,
  onToggleAll,
  onToggleFavorite,
  onOpenInterpretation,
  favoriteError,
}: SidebarProps) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const count = selectedIds.size;

  function handleDownload() {
    setError(null);
    startTransition(async () => {
      try {
        const selected = pieces.filter((piece) => selectedIds.has(piece.encodedFileId));
        if (selected.length === 0) return;

        const ids = selected.map((piece) => piece.encodedFileId);
        const base = caseFileHref(caseFileKey, "/pieces");
        const url =
          selected.length === 1
            ? `${base}/${encodeURIComponent(ids[0])}/data`
            : `${base}/download?${ids.map((id) => `id=${encodeURIComponent(id)}`).join("&")}`;

        const response = await fetch(url);
        if (!response.ok) {
          setError(await response.text());
          return;
        }

        const blob = await response.blob();
        const objectUrl = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = objectUrl;
        // Single-file name comes from the (possibly just-edited) pièce, not the
        // cached Content-Disposition on GET …/data.
        anchor.download =
          selected.length === 1
            ? pieceDownloadFileName(selected[0])
            : (filenameFromDisposition(response.headers.get("Content-Disposition")) ??
              "pieces.zip");
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(objectUrl);
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Erreur inconnue");
      }
    });
  }

  // Mockup grouping: "Favoris" then "Autres pièces", empty groups hidden.
  const groups = [
    { id: "favoris", label: "Favoris", pieces: pieces.filter((piece) => piece.isFavorite) },
    { id: "autres", label: "Autres pièces", pieces: pieces.filter((piece) => !piece.isFavorite) },
  ].filter((group) => group.pieces.length > 0);

  function renderRow(piece: MergedPiece) {
    const id = piece.encodedFileId;
    const isCurrent = id === currentId;
    const label = pieceDisplayLabel(piece);
    const showTypeTag = shouldShowPieceTypeTagInSidebar(piece);
    return (
      <li key={id}>
        {/* Mockup highlight: blue tint + 3px left bar on the shown pièce,
            grey tint on hover for the others. */}
        <div
          className={clsx(
            "flex",
            "items-start",
            "gap-2",
            fr.cx("fr-px-1w", "fr-py-1w"),
            "rounded",
            "border-0",
            "border-l-3",
            "border-solid",
            isCurrent
              ? clsx("bg-(--background-alt-blue-france)", "border-(--border-active-blue-france)")
              : clsx("border-transparent", "hover:bg-(--background-alt-grey)"),
          )}
        >
          <div className="fr-checkbox-group fr-checkbox-group--sm">
            <input
              type="checkbox"
              id={`piece-select-${id}`}
              checked={selectedIds.has(id)}
              onChange={() => onToggleOne(id)}
            />
            <label className="fr-label" htmlFor={`piece-select-${id}`}>
              <span className="fr-sr-only">Sélectionner {label}</span>
            </label>
          </div>
          {/* The select button stretches over the whole column (::after), so the
              type tag row below stays clickable without nesting the admin badge
              button inside it. */}
          <div className={clsx("relative", "flex-1", "min-w-0")}>
            <button
              type="button"
              onClick={() => onSelectPiece(id)}
              aria-current={isCurrent ? "true" : undefined}
              className={clsx(
                "block",
                "w-full",
                "border-none",
                "p-0",
                "cursor-pointer",
                "bg-transparent",
                "text-inherit",
                "text-left",
                "after:absolute",
                "after:inset-0",
                "after:content-['']",
              )}
            >
              <span
                className={clsx(
                  fr.cx("fr-text--sm", "fr-mb-0"),
                  "block",
                  "wrap-anywhere",
                  "font-medium",
                )}
              >
                {label}
              </span>
              {piece.eventDate && (
                <span
                  className={clsx(
                    fr.cx("fr-text--xs", "fr-mb-0"),
                    "block",
                    "text-(--text-mention-grey)",
                  )}
                >
                  {piece.eventDate}
                </span>
              )}
            </button>
            {(showTypeTag || piece.dahliaBadge) && (
              // Above the stretched button; clicks outside the badge fall through to it.
              <div
                className={clsx(
                  "pointer-events-none",
                  "relative",
                  "z-1",
                  "flex",
                  "flex-wrap",
                  "items-center",
                  "gap-1",
                  fr.cx("fr-mt-1v"),
                )}
              >
                {showTypeTag && (
                  <span className={fr.cx("fr-tag", "fr-tag--sm", "fr-mb-0")}>
                    {piece.typeLabel}
                  </span>
                )}
                {piece.dahliaBadge && (
                  <DahliaBadgeButton
                    badge={piece.dahliaBadge}
                    label={label}
                    onOpen={() => onOpenInterpretation(id)}
                  />
                )}
              </div>
            )}
          </div>
          <FavoriteButton piece={piece} label={label} onToggle={() => onToggleFavorite(id)} />
        </div>
      </li>
    );
  }

  return (
    <div
      className={clsx(
        "flex",
        "w-full",
        "min-h-0",
        "flex-col",
        "border-r",
        "border-(--border-default-grey)",
        "md:w-1/4",
        className,
      )}
    >
      <nav
        aria-label="Liste des pièces"
        className={clsx("flex", "h-full", "min-h-0", "flex-col", "overflow-hidden")}
      >
        <div
          className={clsx(
            "flex",
            "shrink-0",
            "items-center",
            "justify-between",
            fr.cx("fr-px-2w", "fr-pt-2w", "fr-pb-1w"),
            "border-b",
            "border-(--border-default-grey)",
          )}
        >
          <div className="fr-checkbox-group fr-checkbox-group--sm">
            <input
              type="checkbox"
              id="pieces-select-all"
              checked={allSelected}
              ref={(node) => {
                if (node) node.indeterminate = someSelected;
              }}
              onChange={onToggleAll}
            />
            <label className="fr-label" htmlFor="pieces-select-all">
              Tout sélectionner
            </label>
          </div>
          <span className={clsx(fr.cx("fr-text--sm", "fr-mb-0"), "text-grey")}>
            {pieces.length} pièce{pieces.length > 1 ? "s" : ""}
          </span>
        </div>

        <div
          id={PIECES_LIST_SCROLL_ID}
          className={clsx("min-h-0", "flex-1", "overflow-y-auto", fr.cx("fr-p-1w"))}
        >
          {favoriteError && (
            <Alert
              className={fr.cx("fr-mb-1w")}
              severity="error"
              small
              description={`Échec de la mise à jour du favori : ${favoriteError}`}
            />
          )}
          {groups.map((group, index) => (
            <section key={group.id} aria-labelledby={`pieces-group-${group.id}`}>
              <p
                id={`pieces-group-${group.id}`}
                className={clsx(
                  fr.cx(
                    "fr-text--xs",
                    "fr-mb-1v",
                    "fr-ml-3v",
                    index === 0 ? "fr-mt-0" : "fr-mt-3v",
                  ),
                  "font-bold",
                  "uppercase",
                  "tracking-wider",
                  "text-(--text-mention-grey)",
                )}
              >
                {group.label} · {group.pieces.length}
              </p>
              <ul className={clsx(fr.cx("fr-raw-list"), "m-0", "flex", "flex-col", "gap-1")}>
                {group.pieces.map((piece) => renderRow(piece))}
              </ul>
            </section>
          ))}
        </div>

        <div className={clsx("shrink-0", fr.cx("fr-px-2w", "fr-py-2w"))}>
          <Button
            iconId="fr-icon-download-line"
            priority="secondary"
            onClick={handleDownload}
            disabled={count === 0 || isPending}
            className={fr.cx("fr-btn--sm")}
          >
            {isPending ? "Préparation…" : "Télécharger"}
          </Button>
          {error && (
            <Alert
              className={fr.cx("fr-mt-1w")}
              severity="error"
              small
              description={`Échec du téléchargement : ${error}`}
            />
          )}
        </div>
      </nav>
    </div>
  );
}

type DahliaBadgeButtonProps = {
  badge: PieceDahliaBadge;
  label: string;
  onOpen: () => void;
};

// Admin badge of a pièce typed by DAHLIA: green "comed" for a COMED decision,
// orange "autre" otherwise. Opens the DocumentIA interpretation modal (DSFR
// buttonProps, so focus returns here when the modal closes).
function DahliaBadgeButton({ badge, label, onOpen }: DahliaBadgeButtonProps) {
  return (
    <button
      type="button"
      {...pieceInterpretationModal.buttonProps}
      onClick={onOpen}
      className={clsx(
        fr.cx(
          "fr-badge",
          "fr-badge--sm",
          "fr-badge--no-icon",
          badge.kind === "comed" ? "fr-badge--green-emeraude" : "fr-badge--orange-terre-battue",
        ),
        "pointer-events-auto",
        "cursor-pointer",
        "border-0",
        "hover:underline",
      )}
    >
      {badge.kind}
      <span className="fr-sr-only"> : voir l&apos;interprétation DocumentIA de {label}</span>
    </button>
  );
}

type FavoriteButtonProps = {
  piece: MergedPiece;
  label: string;
  onToggle: () => void;
};

// Sidebar star: outlined when off, filled warning-orange when on.
function FavoriteButton({ piece, label, onToggle }: FavoriteButtonProps) {
  const action = piece.isFavorite ? "Retirer des favoris" : "Marquer comme favori";
  return (
    <button
      type="button"
      id={`piece-favorite-${piece.encodedFileId}`}
      onClick={onToggle}
      aria-pressed={piece.isFavorite}
      title={action}
      className={clsx(
        fr.cx(piece.isFavorite ? "fr-icon-star-fill" : "fr-icon-star-line", "fr-icon--sm"),
        "inline-flex",
        "size-8",
        "flex-none",
        "items-center",
        "justify-center",
        "rounded",
        "border-0",
        "bg-transparent",
        "cursor-pointer",
        "hover:bg-(--background-alt-grey)",
        piece.isFavorite ? "text-(--text-default-warning)" : "text-(--text-mention-grey)",
      )}
    >
      <span className="fr-sr-only">
        {action} : {label}
      </span>
    </button>
  );
}

type DetailPaneProps = {
  piece: MergedPiece | null;
  onEdit: () => void;
};

function PieceDetailPane({ piece, onEdit }: DetailPaneProps) {
  if (!piece) {
    return (
      <div className={clsx(fr.cx("fr-p-3w"), "flex-1")}>
        <p className={fr.cx("fr-text--sm")}>Aucune pièce sélectionnée.</p>
      </div>
    );
  }

  return (
    <div className={clsx("flex", "min-h-0", "min-w-0", "flex-1", "flex-col")}>
      <PieceHeader piece={piece} onEdit={onEdit} />

      <div className={clsx(fr.cx("fr-p-3w"), "flex", "min-h-0", "flex-1", "flex-col")}>
        <PieceViewer
          key={piece.encodedFileId}
          dataUrl={piece.dataUrl}
          mimeType={piece.viewerMimeType}
          fileName={pieceDownloadFileName(piece)}
        />
      </div>
    </div>
  );
}

type HeaderProps = {
  piece: MergedPiece;
  onEdit: () => void;
};

// Viewed pièce header: DAHLIA name (Télérecours file name and comment underneath),
// favorite badge, edit and new-tab actions. The comment lives in the title column,
// so the stacked action buttons on the right never push it down.
function PieceHeader({ piece, onEdit }: HeaderProps) {
  const label = pieceDisplayLabel(piece);
  const comment = piece.comment?.trim();

  return (
    <div
      className={clsx(
        "shrink-0",
        fr.cx("fr-px-2w", "fr-py-2w"),
        "bg-(--background-alt-blue-france)",
        "border-0",
        "border-b-2",
        "border-solid",
        "border-(--border-active-blue-france)",
      )}
    >
      <div className={clsx("flex", "items-start", "gap-3")}>
        <div className={clsx("min-w-0", "flex-1")}>
          <h2 className={clsx(fr.cx("fr-h6", "fr-mb-0"), "wrap-anywhere")}>{label}</h2>
          <CaseFileTelerecoursTitle title={piece.fileName} displayName={label} singleLine />
          <PieceComment comment={comment} />
        </div>

        {piece.isFavorite && (
          <span
            className={clsx(
              fr.cx("fr-badge", "fr-badge--sm", "fr-badge--yellow-tournesol", "fr-badge--no-icon"),
              "shrink-0",
              "gap-1",
            )}
          >
            <span className={fr.cx("fr-icon-star-fill", "fr-icon--xs")} aria-hidden="true" />
            Favori
          </span>
        )}

        <div className={clsx("flex", "shrink-0", "flex-col", "items-end", "gap-2")}>
          <Button size="small" iconId="fr-icon-edit-line" onClick={onEdit}>
            Modifier
          </Button>
          {/* Plain DSFR link (not a button). DSFR appends the external-link icon
              to target="_blank" links. */}
          <a
            href={piece.dataUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Plein écran - nouvelle fenêtre"
            className={fr.cx("fr-link", "fr-link--sm")}
          >
            Plein écran
          </a>
        </div>
      </div>
    </div>
  );
}

// Comment of the viewed pièce, clamped to two lines with a "Voir plus" toggle.
function PieceComment({ comment }: { comment: string | undefined }) {
  return (
    <div
      className={clsx(
        "flex",
        "items-start",
        "gap-2",
        fr.cx("fr-mt-1v"),
        comment
          ? "text-(--text-title-grey)"
          : clsx(fr.cx("fr-text--sm", "fr-mb-0"), "text-(--text-mention-grey)"),
      )}
    >
      <span
        className={clsx(
          fr.cx("fr-icon-message-2-line", "fr-icon--sm"),
          "shrink-0",
          comment && "text-(--text-action-high-blue-france)",
        )}
        aria-hidden="true"
      />
      {comment ? (
        <div className={clsx("min-w-0", "flex-1")}>
          <ExpandableText
            text={comment}
            prefix={
              <>
                <b>Commentaire :</b>{" "}
              </>
            }
            // About 10 lines (DSFR body line-height: 1.5rem), then a vertical scrollbar.
            expandedClassName={clsx("max-h-60", "overflow-y-auto")}
          />
        </div>
      ) : (
        <p className={fr.cx("fr-mb-0")}>Aucun commentaire</p>
      )}
    </div>
  );
}

type InterpretationDetailsProps = {
  caseFileKey: CaseFileKey;
  piece: MergedPiece;
};

type ReinterpretStatus =
  | { kind: "idle" }
  | { kind: "success"; documentType: string | null }
  | { kind: "error"; error: string };

// Content of the interpretation modal: DocumentIA extracted metadata as
// "champ = valeur" lines, and a button re-running the interpretation. The
// action revalidates the page, so the fields refresh in place.
function PieceInterpretationDetails({ caseFileKey, piece }: InterpretationDetailsProps) {
  const [isPending, startTransition] = useTransition();
  const [status, setStatus] = useState<ReinterpretStatus>({ kind: "idle" });
  const fields = piece.dahliaBadge?.fields ?? [];

  function handleReinterpret() {
    setStatus({ kind: "idle" });
    startTransition(async () => {
      const result = await reinterpretPieceAction(caseFileKey, piece.encodedFileId);
      setStatus(
        result.ok
          ? { kind: "success", documentType: result.documentType }
          : { kind: "error", error: result.error },
      );
    });
  }

  return (
    <>
      <p className={clsx(fr.cx("fr-text--sm"), "wrap-anywhere")}>
        Pièce : <b>{pieceDisplayLabel(piece)}</b>
      </p>

      {!piece.dahliaBadge ? (
        <p className={fr.cx("fr-text--sm")}>La pièce n&apos;est plus typée par DAHLIA.</p>
      ) : fields.length === 0 ? (
        <p className={fr.cx("fr-text--sm")}>Aucune métadonnée extraite par DocumentIA.</p>
      ) : (
        <ul className={clsx(fr.cx("fr-raw-list"), "flex", "flex-col", "gap-1")}>
          {fields.map(({ field, value }) => (
            <li key={field} className="wrap-anywhere">
              <code>{field}</code> = {value}
            </li>
          ))}
        </ul>
      )}

      <div className={clsx("flex", "justify-end", fr.cx("fr-mt-3w"))}>
        <Button
          type="button"
          priority="secondary"
          iconId="fr-icon-refresh-line"
          onClick={handleReinterpret}
          disabled={isPending}
        >
          {isPending ? "Interprétation en cours…" : "Relancer l'interprétation DocumentIA"}
        </Button>
      </div>

      <div role="status" className={fr.cx("fr-mt-2w")}>
        {status.kind === "success" && (
          <Alert
            severity="success"
            small
            description={`Interprétation relancée${
              status.documentType ? ` : type « ${status.documentType} »` : ""
            }.`}
          />
        )}
      </div>
      {status.kind === "error" && (
        <Alert
          className={fr.cx("fr-mt-2w")}
          severity="error"
          small
          description={`Échec de la relance : ${status.error}`}
        />
      )}
    </>
  );
}

type FormProps = {
  caseFileKey: CaseFileKey;
  piece: MergedPiece;
  onSaved: (id: string, values: EditableFields) => void;
};

function PieceEditForm({ caseFileKey, piece, onSaved }: FormProps) {
  const [dahliaName, setDahliaName] = useState(piece.dahliaName ?? piece.fileName);
  const [comment, setComment] = useState(piece.comment ?? "");
  const [isFavorite, setIsFavorite] = useState(piece.isFavorite);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const trimmedDahliaName = dahliaName.trim();
      const dahliaNameToSave = trimmedDahliaName !== piece.fileName.trim() ? trimmedDahliaName : "";

      const result = await savePieceMetadataAction(caseFileKey, piece.encodedFileId, {
        dahliaName: dahliaNameToSave,
        comment,
        isFavorite,
      });
      if (result.ok) {
        onSaved(piece.encodedFileId, {
          dahliaName: dahliaNameToSave || null,
          comment: comment.trim() || null,
          isFavorite,
        });
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <form onSubmit={handleSubmit}>
      <Input
        label="Nom sur DAHLIA"
        nativeInputProps={{
          value: dahliaName,
          onChange: (event) => setDahliaName(event.target.value),
        }}
      />
      <Input
        label="Commentaire"
        hintText="Visible par les agents en charge du dossier"
        textArea
        nativeTextAreaProps={{
          value: comment,
          onChange: (event) => setComment(event.target.value),
          rows: 4,
          maxLength: PIECE_COMMENT_MAX_LENGTH,
        }}
      />
      <Checkbox
        options={[
          {
            label: "Favori",
            hintText: "La pièce remonte en tête de la liste, dans « Favoris »",
            nativeInputProps: {
              checked: isFavorite,
              onChange: (event) => setIsFavorite(event.target.checked),
            },
          },
        ]}
        classes={{ inputGroup: fr.cx("fr-mb-3w") }}
      />
      <div className={clsx("flex", "justify-end", "gap-2")}>
        <Button
          type="button"
          priority="secondary"
          onClick={() => pieceEditModal.close()}
          disabled={isPending}
        >
          Annuler
        </Button>
        <Button type="submit" disabled={isPending} iconId="fr-icon-save-line">
          {isPending ? "Enregistrement…" : "Enregistrer"}
        </Button>
      </div>
      {error && (
        <Alert
          className={fr.cx("fr-mt-2w")}
          severity="error"
          small
          description={`Échec de l'enregistrement : ${error}`}
        />
      )}
    </form>
  );
}
