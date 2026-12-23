"use client";

import { useId, useState } from "react";
import clsx from "clsx";
import type { LitigationType } from "@prisma/client";
import { fr } from "@codegouvfr/react-dsfr";
import { Alert } from "@codegouvfr/react-dsfr/Alert";
import { Button } from "@codegouvfr/react-dsfr/Button";
import { createModal } from "@codegouvfr/react-dsfr/Modal";
import { Select } from "@codegouvfr/react-dsfr/Select";
import { LITIGATION_TYPE_OPTIONS } from "@/app/lib/case-file-enums";
import {
  buildDefenseBriefInput,
  configWarnings,
  type DefenseBriefConfig,
} from "@/app/lib/defense-brief/fields";
import {
  DEFENSE_BRIEF_TEMPLATES,
  findDefenseBriefTemplate,
} from "@/app/lib/defense-brief/templates";
import { PANEL_FRAME_CLASSNAME } from "@/app/ui/panel/panel-frame";

const downloadModal = createModal({
  isOpenedByDefault: false,
  id: "defense-brief-download-modal",
});

type Props = {
  downloadPath: string;
  litigationType: LitigationType | null;
  caseFile: Parameters<typeof buildDefenseBriefInput>[0];
  config: DefenseBriefConfig;
};

// "Défense" tab: choose a template, then download the pre-filled brief. The
// choices only drive the download, nothing is saved on the case file.
export function CaseFileDefensePanel({ downloadPath, litigationType, caseFile, config }: Props) {
  const titleId = useId();
  const [type, setType] = useState<string>(litigationType ?? "");
  const [motive, setMotive] = useState("");
  const [chosenDepartment, setChosenDepartment] = useState("");

  const { departments } = config;
  const departmentCode = departments.length === 1 ? departments[0].code : chosenDepartment;
  const motives = DEFENSE_BRIEF_TEMPLATES.filter((template) => template.litigationType === type);
  const template = findDefenseBriefTemplate(type, motive);

  const input = buildDefenseBriefInput(caseFile, config, departmentCode);
  const warnings = template ? [...configWarnings(input), ...template.build(input).warnings] : [];

  const downloadParams = new URLSearchParams({ type, motif: motive });
  if (departmentCode) downloadParams.set("departement", departmentCode);

  return (
    <section
      aria-labelledby={titleId}
      className={clsx(fr.cx("fr-p-3w", "fr-mb-3w"), PANEL_FRAME_CLASSNAME)}
    >
      <h2 id={titleId} className={fr.cx("fr-h6", "fr-mb-0")}>
        Proposition de mémoire en défense
      </h2>
      <p className={fr.cx("fr-hint-text", "fr-mb-3w")}>
        Sélectionnez un type de contentieux et un motif pour télécharger un projet de mémoire.
      </p>

      <Select
        label="Type de contentieux"
        className="max-w-md"
        nativeSelectProps={{
          value: type,
          onChange: (event) => {
            setType(event.target.value);
            setMotive("");
          },
        }}
      >
        <option value="" disabled>
          Sélectionner une option
        </option>
        {LITIGATION_TYPE_OPTIONS.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </Select>

      <Select
        label="Motif"
        className="max-w-md"
        disabled={motives.length === 0}
        nativeSelectProps={{ value: motive, onChange: (event) => setMotive(event.target.value) }}
      >
        <option value="" disabled>
          Sélectionner une option
        </option>
        {motives.map((option) => (
          <option key={option.motive} value={option.motive}>
            {option.motiveLabel}
          </option>
        ))}
      </Select>

      {type && motives.length === 0 && (
        <p className={fr.cx("fr-mb-0")} role="status">
          Modèle de mémoire prochainement disponible dans DAHLIA.
        </p>
      )}

      {template && (
        <>
          {departments.length === 1 && (
            <p>
              Département : <strong>{departments[0].name}</strong>
            </p>
          )}
          {departments.length > 1 && (
            <Select
              label="Département"
              className="max-w-md"
              nativeSelectProps={{
                value: chosenDepartment,
                onChange: (event) => setChosenDepartment(event.target.value),
              }}
            >
              <option value="">Sélectionner un département</option>
              {departments.map(({ code, name }) => (
                <option key={code} value={code}>
                  {code} – {name}
                </option>
              ))}
            </Select>
          )}

          {warnings.length > 0 && (
            <Alert
              severity="warning"
              title="Points à vérifier"
              className={fr.cx("fr-mb-3w")}
              description={
                <ul>
                  {warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              }
            />
          )}

          <Button
            iconId="fr-icon-download-line"
            nativeButtonProps={{ ...downloadModal.buttonProps, type: "button" }}
          >
            Télécharger le projet de mémoire
          </Button>
        </>
      )}

      <downloadModal.Component
        title="Attention : mémoire à vérifier avant dépôt"
        iconId="fr-icon-warning-fill"
      >
        <ul>
          <li>
            Merci de vérifier l’exactitude des <strong>passages surlignés en jaune</strong>, car ils
            ont été préremplis par DAHLIA à partir du dossier.
          </li>
          <li>
            Merci de compléter les <strong>passages surlignés en rouge</strong> : les mentions « XXX
            » et la civilité « Mme/M. ».
          </li>
        </ul>
        <p>
          Une fois le mémoire vérifié et complété, supprimez les surlignages et déposez le mémoire
          sur Télérecours.
        </p>
        {/* Plain anchor: a real navigation to the route handler triggers the download. */}
        {template && (
          <a
            className={fr.cx("fr-btn", "fr-btn--icon-left", "fr-icon-download-line")}
            href={`${downloadPath}?${downloadParams}`}
            download
            onClick={() => downloadModal.close()}
          >
            J’ai compris, télécharger
          </a>
        )}
      </downloadModal.Component>
    </section>
  );
}
