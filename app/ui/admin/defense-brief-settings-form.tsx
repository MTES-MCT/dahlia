"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import type { IssuingDirection } from "@prisma/client";
import { fr } from "@codegouvfr/react-dsfr";
import { Alert } from "@codegouvfr/react-dsfr/Alert";
import { Button } from "@codegouvfr/react-dsfr/Button";
import { Input } from "@codegouvfr/react-dsfr/Input";
import { RadioButtons } from "@codegouvfr/react-dsfr/RadioButtons";
import { saveDefenseBriefSettingsFormAction } from "@/app/(protected)/admin/defense-briefs/actions";
import type { DefenseBriefDepartmentDetail } from "@/app/lib/data/defense-brief-settings";
import {
  DEFENSE_BRIEF_FIELD_MAX_LENGTH,
  DEFENSE_BRIEF_FORM_ID,
  ISSUING_DIRECTION_LABELS,
  PREFECT_CIVILITY_LABELS,
} from "@/app/lib/defense-brief-settings";
import { JURISDICTIONS_PARAMS } from "@/app/lib/jurisdictions-table";
import { PrefectureBrandBlock } from "@/app/ui/admin/prefecture-brand-block";

const SECTION_CLASS = clsx(
  fr.cx("fr-p-3w", "fr-mb-3w"),
  "border border-[var(--border-default-grey)]",
);

function formatUpdatedAt(date: Date): string {
  return date.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Paris",
  });
}

// Jurisdiction admin table filtered on one jurisdiction.
function jurisdictionAdminHref(shortName: string): string {
  return `/admin/jurisdiction?${new URLSearchParams({ [JURISDICTIONS_PARAMS.query]: `code:${shortName}` })}`;
}

// Defense brief settings of one department (admin). The recipient courts
// are shown read-only: they are edited on the jurisdiction admin page.
export function DefenseBriefSettingsForm({
  department,
}: {
  department: DefenseBriefDepartmentDetail;
}) {
  const { settings, courts } = department;
  const [result, formAction, isPending] = useActionState(saveDefenseBriefSettingsFormAction, null);
  const [designation, setDesignation] = useState(settings?.prefectDesignation ?? "");
  const [direction, setDirection] = useState<IssuingDirection | null>(
    settings?.issuingDirection ?? null,
  );
  // Result whose success message no longer holds because a field changed since.
  const [outdatedResult, setOutdatedResult] = useState(result);
  const alertRef = useRef<HTMLDivElement>(null);

  // The submit button sits far below the alert: bring the admin to the message.
  useEffect(() => {
    if (result) alertRef.current?.focus();
  }, [result]);

  return (
    // Submitted via onSubmit rather than `action`: React resets a form after a
    // function action, which would wipe the admin's input on a server error.
    <form
      id={DEFENSE_BRIEF_FORM_ID}
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => formAction(formData));
      }}
      onChange={() => setOutdatedResult(result)}
    >
      <input type="hidden" name="departmentCode" value={department.code} />

      {/* An error stays while the admin fixes it; a success goes on the next edit. */}
      {result && !(result.ok && result === outdatedResult) && (
        <div ref={alertRef} tabIndex={-1} className={fr.cx("fr-mb-3w")}>
          {result.ok ? (
            <Alert severity="success" small description="Configuration enregistrée." />
          ) : (
            <Alert severity="error" small description={result.error} />
          )}
        </div>
      )}

      <section className={SECTION_CLASS} aria-labelledby="h-brief-department">
        <h2 id="h-brief-department" className={fr.cx("fr-h5")}>
          Département
        </h2>
        <PrefectureBrandBlock designation={designation} />
        <RadioButtons
          legend="Civilité du préfet ou de la préfète"
          hintText="Obligatoire"
          name="prefectCivility"
          orientation="horizontal"
          options={Object.entries(PREFECT_CIVILITY_LABELS).map(([value, label]) => ({
            label,
            nativeInputProps: {
              value,
              required: true,
              defaultChecked: settings?.prefectCivility === value,
            },
          }))}
        />
        <Input
          label="Désignation du préfet ou de la préfète"
          hintText="Obligatoire. Une ligne par ligne du titre. Ex. : Préfet du Rhône"
          className="max-w-md"
          textArea
          nativeTextAreaProps={{
            name: "prefectDesignation",
            required: true,
            rows: 3,
            maxLength: DEFENSE_BRIEF_FIELD_MAX_LENGTH.prefectDesignation,
            value: designation,
            onChange: (event) => setDesignation(event.target.value),
          }}
        />
      </section>

      <section className={SECTION_CLASS} aria-labelledby="h-brief-direction">
        <h2 id="h-brief-direction" className={fr.cx("fr-h5")}>
          Direction émettrice des mémoires
        </h2>
        <RadioButtons
          legend="Désignation"
          hintText="Obligatoire"
          name="issuingDirection"
          options={Object.entries(ISSUING_DIRECTION_LABELS).map(([value, label]) => ({
            label: label.short,
            hintText: label.long,
            nativeInputProps: {
              value,
              required: true,
              defaultChecked: settings?.issuingDirection === value,
              onChange: () => setDirection(value as IssuingDirection),
            },
          }))}
        />
        {direction === "OTHER" && (
          <Input
            label="Désignation de la direction"
            hintText="Obligatoire"
            className="max-w-md"
            nativeInputProps={{
              name: "issuingDirectionOther",
              required: true,
              autoComplete: "off",
              maxLength: DEFENSE_BRIEF_FIELD_MAX_LENGTH.issuingDirectionOther,
              defaultValue: settings?.issuingDirectionOther,
            }}
          />
        )}
        <Input
          label="Adresse"
          hintText="Une ligne par ligne d’adresse"
          className="max-w-md"
          textArea
          nativeTextAreaProps={{
            name: "directionAddress",
            rows: 3,
            autoComplete: "off",
            maxLength: DEFENSE_BRIEF_FIELD_MAX_LENGTH.directionAddress,
            defaultValue: settings?.directionAddress,
          }}
        />
        <div className={fr.cx("fr-grid-row", "fr-grid-row--gutters", "fr-grid-row--bottom")}>
          <div className={fr.cx("fr-col-12", "fr-col-md-6")}>
            <Input
              label="Courriel"
              hintText="Format attendu : nom@domaine.fr"
              nativeInputProps={{
                name: "directionEmail",
                type: "email",
                autoComplete: "off",
                maxLength: DEFENSE_BRIEF_FIELD_MAX_LENGTH.directionEmail,
                defaultValue: settings?.directionEmail,
              }}
            />
          </div>
          <div className={fr.cx("fr-col-12", "fr-col-md-4")}>
            <Input
              label="Téléphone du standard"
              nativeInputProps={{
                name: "directionPhone",
                type: "tel",
                autoComplete: "off",
                maxLength: DEFENSE_BRIEF_FIELD_MAX_LENGTH.directionPhone,
                defaultValue: settings?.directionPhone,
              }}
            />
          </div>
        </div>
      </section>

      <section className={SECTION_CLASS} aria-labelledby="h-brief-court">
        <h2 id="h-brief-court" className={fr.cx("fr-h5")}>
          Juridiction destinataire des mémoires
        </h2>
        <p className={fr.cx("fr-text--sm")}>
          Informations des juridictions couvrant le département.
        </p>
        {courts.map((court) => (
          // Not a <fieldset>: a link next to a <legend> would join the group name.
          <div
            key={court.shortName}
            role="group"
            aria-labelledby={`h-brief-court-${court.shortName}`}
            className={fr.cx("fr-mb-4w")}
          >
            <div
              className={clsx(fr.cx("fr-mb-2w"), "flex flex-wrap items-baseline gap-x-4 gap-y-1")}
            >
              <h3
                id={`h-brief-court-${court.shortName}`}
                className={fr.cx("fr-text--md", "fr-mb-0")}
              >
                Juridiction {court.shortName}
              </h3>
              {/* New window, so that unsaved settings are not lost. */}
              <Link
                href={jurisdictionAdminHref(court.shortName)}
                target="_blank"
                rel="noopener noreferrer"
                title={`Modifier la juridiction ${court.shortName} - nouvelle fenêtre`}
                className={fr.cx("fr-link")}
              >
                Modifier la juridiction{" "}
                <span className={fr.cx("fr-sr-only")}>{court.shortName}</span>
              </Link>
            </div>
            <Input
              label="Désignation du tribunal"
              className="max-w-md"
              disabled
              nativeInputProps={{ value: court.courtName, readOnly: true }}
            />
            <Input
              label="Désignation de la présidence du tribunal"
              className="max-w-md"
              disabled
              nativeInputProps={{ value: court.courtPresidency, readOnly: true }}
            />
            <Input
              label="Adresse du tribunal administratif"
              className="max-w-md"
              disabled
              textArea
              nativeTextAreaProps={{ value: court.courtAddress, readOnly: true, rows: 3 }}
            />
          </div>
        ))}
      </section>

      <Button type="submit" disabled={isPending} iconId="fr-icon-save-line">
        {isPending ? "Enregistrement…" : "Enregistrer la configuration"}
      </Button>

      {settings && (
        <p className={fr.cx("fr-text--sm", "fr-mt-2w")}>
          Dernière modification le {formatUpdatedAt(settings.updatedAt)}
          {settings.updatedByName ? ` par ${settings.updatedByName}` : ""}.
        </p>
      )}
    </form>
  );
}
