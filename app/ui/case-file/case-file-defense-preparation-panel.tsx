"use client";

import { useActionState, useState } from "react";
import clsx from "clsx";
import { fr } from "@codegouvfr/react-dsfr";
import { Alert } from "@codegouvfr/react-dsfr/Alert";
import { Button } from "@codegouvfr/react-dsfr/Button";
import { ButtonsGroup } from "@codegouvfr/react-dsfr/ButtonsGroup";
import { Input } from "@codegouvfr/react-dsfr/Input";
import { CASE_FILE_COMMENT_MAX_LENGTH } from "@/app/lib/case-file-comment";
import { CollapsiblePanel } from "@/app/ui/panel/collapsible-panel";
import { updateCaseFileDefensePreparationFormAction } from "@/app/(protected)/case_files/[jurisdictionCode]/[caseFileNumber]/actions";
import { TagPicker } from "@/app/ui/form/tag-picker";
import { type CaseFileTagView } from "@/app/lib/case-file-tags";

export type PieceCommentView = {
  encodedFileId: string;
  name: string;
  comment: string;
  // Opens the pièces tab on this pièce.
  href: string;
};

type Props = {
  jurisdictionCode: string;
  caseFileNumber: string;
  comment: string | null;
  pieceComments: PieceCommentView[];
  availableTags: CaseFileTagView[];
  tags: CaseFileTagView[];
};

// True when the picked tags differ from the saved ones. Order-insensitive:
// removing then re-adding a tag is not a change. Ids are unique on both sides.
function areTagIdsChanged(savedTagIds: readonly number[], tagIds: readonly number[]): boolean {
  return tagIds.length !== savedTagIds.length || tagIds.some((id) => !savedTagIds.includes(id));
}

// Local time of a successful save, e.g. "14h05".
function formatSaveTime(date: Date): string {
  return new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" })
    .format(date)
    .replace(":", "h");
}

function PieceComments({ pieceComments }: { pieceComments: PieceCommentView[] }) {
  return (
    <div
      className={clsx(
        fr.cx("fr-mb-4w", "fr-pb-3w"),
        "border-0",
        "border-b",
        "border-solid",
        "border-(--border-default-grey)",
      )}
    >
      <p className={fr.cx("fr-label", "fr-mb-2w")}>Commentaires des pièces</p>
      <ul className={clsx(fr.cx("fr-raw-list", "fr-m-0"), "flex", "flex-col", "gap-3")}>
        {pieceComments.map((piece) => (
          <li
            key={piece.encodedFileId}
            className={clsx(
              fr.cx("fr-m-0", "fr-pt-3v", "fr-pb-1w", "fr-px-2w"),
              "bg-(--background-alt-grey)",
              "border-0",
              "border-l-3",
              "border-solid",
              "border-l-(--border-active-blue-france)",
            )}
          >
            <p className={fr.cx("fr-text--sm", "fr-text--bold", "fr-mb-1v")}>
              Commentaire sur « {piece.name} »
            </p>
            <p className={clsx(fr.cx("fr-text--sm", "fr-mb-1v"), "whitespace-pre-line")}>
              {piece.comment}
            </p>
            <Button
              priority="tertiary no outline"
              size="small"
              iconId="fr-icon-eye-line"
              // Same page, other tab: keep the page scroll like the tab nav does.
              linkProps={{ href: piece.href, scroll: false }}
            >
              Voir la pièce
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// "Préparation de la défense" block of the synthèse tab: tags, read-only pièce comments (edited
// from the pièces tab) and the editable general comment of the case file.
export function CaseFileDefensePreparationPanel({
  jurisdictionCode,
  caseFileNumber,
  comment,
  pieceComments,
  availableTags,
  tags,
}: Props) {
  const savedValue = comment ?? "";
  const [value, setValue] = useState(savedValue);
  const savedTagIds = tags.map((tag) => tag.id);
  const [tagIds, setTagIds] = useState<number[]>(savedTagIds);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [result, formAction, isPending] = useActionState(
    updateCaseFileDefensePreparationFormAction,
    null,
  );
  const isDirty = value !== savedValue || areTagIdsChanged(savedTagIds, tagIds);

  // React to a new action result during render (guarded against re-runs). The
  // server trims the comment, so align the field with what was stored.
  const [handledResult, setHandledResult] = useState(result);
  if (result !== handledResult) {
    setHandledResult(result);
    if (result?.ok) {
      setValue((current) => current.trim());
      setSavedAt(formatSaveTime(new Date()));
    }
  }

  return (
    <CollapsiblePanel
      title="Préparation de la défense"
      hint="Visible par les agents en charge du dossier"
      defaultOpen
    >
      {pieceComments.length > 0 && <PieceComments pieceComments={pieceComments} />}

      <form action={formAction}>
        <input type="hidden" name="jurisdictionCode" value={jurisdictionCode} />
        <input type="hidden" name="caseFileNumber" value={caseFileNumber} />

        <TagPicker
          availableTags={availableTags}
          selectedIds={tagIds}
          onChange={setTagIds}
          className={clsx(fr.cx("fr-mb-3w"), "max-w-120")}
          label="Mots clés : identification du type de défense"
        />

        <Input
          label="Commentaire général"
          textArea
          nativeTextAreaProps={{
            name: "comment",
            rows: 4,
            maxLength: CASE_FILE_COMMENT_MAX_LENGTH,
            value,
            onChange: (event) => setValue(event.currentTarget.value),
          }}
        />

        <div className={clsx("flex", "flex-wrap", "items-center", "gap-x-6", "gap-y-2")}>
          <ButtonsGroup
            inlineLayoutWhen="md and up"
            buttonsSize="small"
            className={fr.cx("fr-mb-0")}
            buttons={[
              {
                children: isPending ? "Enregistrement…" : "Enregistrer",
                type: "submit",
                disabled: !isDirty || isPending,
              },
              {
                children: "Annuler",
                priority: "secondary",
                type: "button",
                disabled: !isDirty || isPending,
                onClick: () => {
                  setValue(savedValue);
                  setTagIds(savedTagIds);
                },
              },
            ]}
          />
          <p
            role="status"
            className={clsx(fr.cx("fr-text--sm", "fr-mb-0"), "text-(--text-mention-grey)")}
          >
            {isDirty ? (
              "Modifications non enregistrées."
            ) : savedAt ? (
              <>
                <span className={fr.cx("fr-icon-check-line", "fr-icon--sm")} aria-hidden="true" />{" "}
                Enregistré à {savedAt}.
              </>
            ) : null}
          </p>
        </div>

        {result && !result.ok && (
          <div className={fr.cx("fr-mt-2w")}>
            <Alert
              severity="error"
              small
              description={`Échec de l'enregistrement : ${result.error}`}
            />
          </div>
        )}
      </form>
    </CollapsiblePanel>
  );
}
