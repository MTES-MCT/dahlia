"use client";

import { Fragment, useActionState, useId } from "react";
import clsx from "clsx";
import { fr } from "@codegouvfr/react-dsfr";
import { Accordion } from "@codegouvfr/react-dsfr/Accordion";
import { Alert } from "@codegouvfr/react-dsfr/Alert";
import { Button } from "@codegouvfr/react-dsfr/Button";
import { Input } from "@codegouvfr/react-dsfr/Input";
import { Select } from "@codegouvfr/react-dsfr/Select";
import type { ComedDecisionSens, LitigationType, RightType } from "@prisma/client";
import {
  COMED_DECISION_SENS_OPTIONS,
  LITIGATION_TYPE_OPTIONS,
  PRODUCTION_DEADLINE_TYPE_LABELS,
  RIGHT_TYPE_OPTIONS,
  RIGHT_TYPE_UNDEFINED_VALUE,
  UNDER_INSTRUCTION_STATUS_LABEL,
  litigationTypeLabel,
  comedDecisionSensLabel,
  rightTypeLabel,
  type ProductionDeadlineType,
} from "@/app/lib/case-file-enums";
import { formatDateFr, formatDateInputValue } from "@/app/lib/case-file-format";
import type { ComedDecisionValues } from "@/app/lib/comed-decision";
import {
  type ClassifierQualificationField,
  type QualificationReviewState,
} from "@/app/lib/case-file-qualification";
import { type CaseFileTagView } from "@/app/lib/case-file-tags";
import { CaseFileTagList } from "@/app/ui/case-file/case-file-identity";
import { CollapsiblePanel } from "@/app/ui/panel/collapsible-panel";
import { ProductionDeadlineFields } from "@/app/ui/form/production-deadline-fields";
import { validateCaseFileQualificationFormAction } from "@/app/(protected)/case_files/[jurisdictionCode]/[caseFileNumber]/actions";

export type CaseFileQualificationPanelProps = {
  jurisdictionCode: string;
  caseFileNumber: string;
  statusLabel: string;
  litigationType: LitigationType | null;
  rightType: RightType | null;
  comDaloNumber: string | null;
  comedDecisionDate: Date | null;
  comedDecisionSens: ComedDecisionSens | null;
  productionDeadlineType: ProductionDeadlineType | null;
  productionDeadlineDate: Date | null;
  tags: CaseFileTagView[];
  reviewState: QualificationReviewState;
  // Fields whose automated value awaits review (shown with a warning notice).
  fieldsToReview?: ClassifierQualificationField[];
  // Formatted on the server, in the court's time zone.
  validatedAtLabel: string;
  // Inline PDF route for the dossier's requête pièce, when present.
  requetePieceDataUrl?: string | null;
  // Inline PDF route for the dossier's latest COMED decision pièce, when present.
  latestComedDecisionPieceDataUrl?: string | null;
  // Earlier COMED decisions of the dossier, most recent first (latest excluded).
  previousComedDecisions?: ComedDecisionHistoryItem[];
};

// A COMED decision plus the inline route of its pièce.
export type ComedDecisionHistoryItem = ComedDecisionValues & { dataUrl: string };

const NOT_PROVIDED = "Non renseigné";

// "Décisions de COMED liées" accordion under the COMED qualification fields.
// Always shown, with an empty state, so every dossier's COMED block looks alike.
function ComedDecisionHistory({ decisions }: { decisions: ComedDecisionHistoryItem[] }) {
  const title = decisions.length === 1 ? "Décision de COMED liée" : "Décisions de COMED liées";
  return (
    <Accordion
      titleAs="h4"
      className={fr.cx("fr-mb-3w")}
      label={
        <span className={clsx("inline-flex", "items-center", "gap-2")}>
          {title}
          <span
            className={fr.cx("fr-badge", "fr-badge--sm", "fr-badge--info", "fr-badge--no-icon")}
          >
            {decisions.length}
          </span>
        </span>
      }
    >
      {decisions.length === 0 ? (
        <p className={fr.cx("fr-mb-0")}>Aucune décision de COMED liée.</p>
      ) : (
        <div className={fr.cx("fr-table", "fr-table--no-caption", "fr-mb-0")}>
          <table>
            <caption>{title}</caption>
            <thead>
              <tr>
                <th scope="col">Date de la décision</th>
                <th scope="col">Numéro ComDalo</th>
                <th scope="col">Sens de la décision</th>
                <th scope="col">
                  <span className={fr.cx("fr-sr-only")}>Lien</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {decisions.map((decision) => {
                const date = formatDateFr(decision.dateDecision);
                // Makes each link name unique out of context (RGAA 6.1).
                const linkSuffix = date
                  ? ` du ${date}`
                  : decision.numeroRecours
                    ? ` n° ${decision.numeroRecours}`
                    : " non datée";
                return (
                  <tr key={decision.encodedFileId}>
                    <td>{date || NOT_PROVIDED}</td>
                    <td>{decision.numeroRecours ?? NOT_PROVIDED}</td>
                    <td>{comedDecisionSensLabel(decision.sensDecision) ?? NOT_PROVIDED}</td>
                    <td>
                      <a
                        href={decision.dataUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={fr.cx("fr-link", "fr-link--sm")}
                        title={`Voir la décision COMED${linkSuffix} - nouvelle fenêtre`}
                      >
                        Voir la décision COMED
                        <span className={fr.cx("fr-sr-only")}>{linkSuffix}</span>
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Accordion>
  );
}

const REVIEW_MESSAGE = "Qualification automatique à valider";

// Notice under a field whose classifier value awaits review. It is a warning,
// not a validation error: the field keeps its default state (react-dsfr's
// Select has no "warning" state), and the DSFR warning message adds the icon.
function ReviewWarning({ id }: { id: string }) {
  return (
    <p id={id} className={fr.cx("fr-message", "fr-message--warning", "fr-mt-1v", "fr-mb-0")}>
      {REVIEW_MESSAGE}
    </p>
  );
}

// DSFR `.fr-select` forces `width: 100%`; size selects to their longest option.
const SELECT_WIDTH_CLASSNAME = clsx("w-max!");

const SAVE_HINT =
  "En enregistrant, vous confirmez avoir vérifié les informations proposées automatiquement.";

function QualificationPanelTitle({
  showValidatedStatus,
  validatedAtLabel,
}: {
  showValidatedStatus: boolean;
  validatedAtLabel: string;
}) {
  const validatedTitle = `Qualification revue et validée le ${validatedAtLabel}`;

  return (
    <span className={clsx("inline-flex", "flex-wrap", "items-center", "gap-1")}>
      <span>Qualification du dossier</span>
      {showValidatedStatus && (
        <span
          role="img"
          className={clsx(
            fr.cx("fr-icon-checkbox-circle-line", "fr-icon--sm"),
            "text-(--text-default-success)",
          )}
          title={validatedTitle}
          aria-label={validatedTitle}
        />
      )}
    </span>
  );
}

function QualificationSummary({
  litigationType,
  rightType,
  comDaloNumber,
  comedDecisionDate,
  comedDecisionSens,
  productionDeadlineType,
  productionDeadlineDate,
  tags,
}: Pick<
  CaseFileQualificationPanelProps,
  | "litigationType"
  | "rightType"
  | "comDaloNumber"
  | "comedDecisionDate"
  | "comedDecisionSens"
  | "productionDeadlineType"
  | "productionDeadlineDate"
  | "tags"
>) {
  const litigation = litigationTypeLabel(litigationType);
  const right = rightTypeLabel(rightType);
  const parts: { key: string; content: React.ReactNode }[] = [];
  if (litigation) {
    parts.push({
      key: "litigation",
      content: <b className={clsx("text-(--text-title-grey)")}>{litigation}</b>,
    });
  }
  if (right) parts.push({ key: "right", content: right });
  if (comDaloNumber) parts.push({ key: "comdalo", content: `ComDalo n° ${comDaloNumber}` });
  const comedSens = comedDecisionSensLabel(comedDecisionSens);
  if (comedDecisionDate || comedSens) {
    parts.push({
      key: "comed",
      content: [comedDecisionDate && `COMED du ${formatDateFr(comedDecisionDate)}`, comedSens]
        .filter(Boolean)
        .join(" · "),
    });
  }
  if (productionDeadlineType) {
    const deadlineDate = formatDateFr(productionDeadlineDate);
    parts.push({
      key: "deadline",
      content: [PRODUCTION_DEADLINE_TYPE_LABELS[productionDeadlineType], deadlineDate]
        .filter(Boolean)
        .join(" : "),
    });
  }

  return (
    <>
      {parts.length > 0 && (
        <p className={fr.cx("fr-mb-0")}>
          {parts.map((part, index) => (
            <Fragment key={part.key}>
              {index > 0 && " · "}
              <span>{part.content}</span>
            </Fragment>
          ))}
        </p>
      )}
      <CaseFileTagList tags={tags} />
    </>
  );
}

// "Qualification du dossier" block of the synthèse tab. Saving while a review is
// pending stamps the validation date (see validateCaseFileQualificationFormAction),
// which clears the classifier warning; otherwise it only saves the fields.
export function CaseFileQualificationPanel(props: CaseFileQualificationPanelProps) {
  const {
    jurisdictionCode,
    caseFileNumber,
    statusLabel,
    litigationType,
    rightType,
    comDaloNumber,
    comedDecisionDate,
    comedDecisionSens,
    productionDeadlineType,
    productionDeadlineDate,
    reviewState,
    validatedAtLabel,
    fieldsToReview = [],
    requetePieceDataUrl = null,
    latestComedDecisionPieceDataUrl = null,
    previousComedDecisions = [],
  } = props;
  const [result, formAction, isPending] = useActionState(
    validateCaseFileQualificationFormAction,
    null,
  );
  const formId = useId();
  const isToReview = reviewState === "toReview";
  const litigationTypeToReview = fieldsToReview.includes("litigationType");
  const rightTypeToReview = fieldsToReview.includes("rightType");
  const litigationTypeReviewId = `${formId}-litigation-type-review`;
  const rightTypeReviewId = `${formId}-right-type-review`;
  const comDaloNumberToReview = fieldsToReview.includes("comDaloNumber");
  const comedDecisionDateToReview = fieldsToReview.includes("comedDecisionDate");
  const comDaloNumberReviewId = `${formId}-com-dalo-number-review`;
  const comedDecisionDateReviewId = `${formId}-comed-decision-date-review`;
  const comedDecisionSensToReview = fieldsToReview.includes("comedDecisionSens");
  const comedDecisionSensReviewId = `${formId}-comed-decision-sens-review`;
  // Saving also validates the classifier values when at least one field awaits review.
  const submitLabel = fieldsToReview.length > 0 ? "Valider et enregistrer" : "Enregistrer";
  const showValidatedStatus =
    reviewState === "validated" && fieldsToReview.length === 0 && validatedAtLabel.length > 0;

  // Remount the form when the saved values change, so uncontrolled fields show
  // what is now stored.
  const formKey = [
    litigationType ?? "",
    rightType ?? RIGHT_TYPE_UNDEFINED_VALUE,
    comDaloNumber ?? "",
    formatDateInputValue(comedDecisionDate),
    comedDecisionSens ?? "",
    productionDeadlineType ?? "",
    formatDateInputValue(productionDeadlineDate),
  ].join("\0");

  const banner =
    reviewState === "toReview" ? (
      <Alert
        severity="warning"
        small
        description="Données générées automatiquement : vérification par un agent de l’État indispensable"
      />
    ) : null;

  return (
    <CollapsiblePanel
      title={
        <QualificationPanelTitle
          showValidatedStatus={showValidatedStatus}
          validatedAtLabel={validatedAtLabel}
        />
      }
      openLabel="Afficher et éditer"
      defaultOpen={isToReview}
      banner={banner}
      summary={<QualificationSummary {...props} />}
    >
      <form key={formKey} id={formId} action={formAction}>
        {/* autoComplete="off" on every control: Firefox otherwise restores, on
            reload, the values fields had before, matched by position, over the
            server-rendered ones (uncontrolled fields, variable hidden inputs). */}
        <input type="hidden" name="jurisdictionCode" value={jurisdictionCode} autoComplete="off" />
        <input type="hidden" name="caseFileNumber" value={caseFileNumber} autoComplete="off" />

        <div className="flex gap-2 pb-4">
          <h3 className="m-0! text-base! leading-6!">Catégorisation du contentieux</h3>
          {requetePieceDataUrl && (
            <a
              href={requetePieceDataUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={fr.cx("fr-link")}
              title="Voir la requête - nouvelle fenêtre"
            >
              Voir la requête
            </a>
          )}
        </div>
        <div className={fr.cx("fr-grid-row")}>
          <div className={fr.cx("fr-col-12", "fr-col-md-6", "fr-mb-3w")}>
            <Select
              label="Type de contentieux"
              className={fr.cx("fr-mb-0")}
              nativeSelectProps={{
                autoComplete: "off",
                name: "litigationType",
                defaultValue: litigationType ?? "",
                className: SELECT_WIDTH_CLASSNAME,
                "aria-describedby": litigationTypeToReview ? litigationTypeReviewId : undefined,
              }}
            >
              <option value=""></option>
              {LITIGATION_TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
            {litigationTypeToReview && <ReviewWarning id={litigationTypeReviewId} />}
          </div>

          <div className={fr.cx("fr-col-12", "fr-col-md-6", "fr-mb-3w")}>
            <Select
              label="Droit opposable"
              className={fr.cx("fr-mb-0")}
              nativeSelectProps={{
                autoComplete: "off",
                name: "rightType",
                defaultValue: rightType ?? RIGHT_TYPE_UNDEFINED_VALUE,
                className: SELECT_WIDTH_CLASSNAME,
                "aria-describedby": rightTypeToReview ? rightTypeReviewId : undefined,
              }}
            >
              {/* "Non défini" is the empty option. */}
              <option value={RIGHT_TYPE_UNDEFINED_VALUE}></option>
              {RIGHT_TYPE_OPTIONS.filter(
                (option) => option.value !== RIGHT_TYPE_UNDEFINED_VALUE,
              ).map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
            {rightTypeToReview && <ReviewWarning id={rightTypeReviewId} />}
          </div>
        </div>

        <hr className={fr.cx("fr-hr", "fr-mt-2w")} />

        <div className="flex gap-2 pb-4">
          <h3 className="m-0! text-base! leading-6!">Qualification COMED</h3>
          {latestComedDecisionPieceDataUrl && (
            <a
              href={latestComedDecisionPieceDataUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={fr.cx("fr-link")}
              title="Voir la dernière décision COMED - nouvelle fenêtre"
            >
              Voir la dernière décision COMED
            </a>
          )}
        </div>
        <div className={fr.cx("fr-grid-row")}>
          <div className={fr.cx("fr-col-12", "fr-col-md-6", "fr-mb-3w")}>
            <Input
              label="Numéro ComDalo"
              className={fr.cx("fr-mb-0")}
              nativeInputProps={{
                autoComplete: "off",
                name: "comDaloNumber",
                defaultValue: comDaloNumber ?? "",
                maxLength: 64,
                "aria-describedby": comDaloNumberToReview ? comDaloNumberReviewId : undefined,
              }}
              // `nativeInputProps.className` is overridden by react-dsfr's Input.
              classes={{ nativeInputOrTextArea: clsx("max-w-64") }}
            />
            {comDaloNumberToReview && <ReviewWarning id={comDaloNumberReviewId} />}
          </div>

          <div className={fr.cx("fr-col-12", "fr-col-md-6", "fr-mb-3w")}>
            <Input
              label="Date de la décision de la COMED"
              className={fr.cx("fr-mb-0")}
              nativeInputProps={{
                autoComplete: "off",
                type: "date",
                name: "comedDecisionDate",
                defaultValue: formatDateInputValue(comedDecisionDate),
                "aria-describedby": comedDecisionDateToReview
                  ? comedDecisionDateReviewId
                  : undefined,
              }}
              classes={{ nativeInputOrTextArea: clsx("max-w-48") }}
            />
            {comedDecisionDateToReview && <ReviewWarning id={comedDecisionDateReviewId} />}
          </div>
        </div>
        <div className={fr.cx("fr-grid-row")}>
          <div className={fr.cx("fr-col-12", "fr-col-md-6", "fr-mb-3w")}>
            <Select
              label="Sens de la décision COMED"
              className={fr.cx("fr-mb-0")}
              nativeSelectProps={{
                autoComplete: "off",
                name: "comedDecisionSens",
                defaultValue: comedDecisionSens ?? "",
                className: SELECT_WIDTH_CLASSNAME,
                "aria-describedby": comedDecisionSensToReview
                  ? comedDecisionSensReviewId
                  : undefined,
              }}
            >
              <option value=""></option>
              {COMED_DECISION_SENS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
            {comedDecisionSensToReview && <ReviewWarning id={comedDecisionSensReviewId} />}
          </div>
        </div>
        <ComedDecisionHistory decisions={previousComedDecisions} />

        {statusLabel === UNDER_INSTRUCTION_STATUS_LABEL && (
          <>
            <hr className={fr.cx("fr-hr", "fr-mt-2w")} />
            <div className="pb-4">
              <h3 className="m-0! text-base! leading-6!">Prochaines échéances</h3>
            </div>
            <ProductionDeadlineFields
              productionDeadlineType={productionDeadlineType}
              productionDeadlineDate={productionDeadlineDate}
            />
          </>
        )}

        <div className={fr.cx("fr-mt-2w")}>
          <div className={clsx("flex", "flex-wrap", "items-center", "gap-2")}>
            <Button type="submit" disabled={isPending} iconId="fr-icon-save-line">
              {isPending ? "Enregistrement…" : submitLabel}
            </Button>
          </div>
          {isToReview && (
            <p className={fr.cx("fr-hint-text", "fr-mt-1w", "fr-mb-0")}>{SAVE_HINT}</p>
          )}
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
