import { Fragment } from "react";
import { fr } from "@codegouvfr/react-dsfr";
import { designationLines } from "@/app/lib/defense-brief-settings";

// Read-only preview of the DSFR brand block ("bloc marque") printed on the
// defense briefs: the Marianne never changes, only the lines below it.
export function PrefectureBrandBlock({ designation }: { designation: string }) {
  const lines = designationLines(designation);

  return (
    <div className={fr.cx("fr-mb-3w")}>
      <p className={fr.cx("fr-text--sm", "fr-mb-1w")}>Aperçu du bloc marque des mémoires</p>
      {lines.length > 0 ? (
        <p className={fr.cx("fr-logo")}>
          {lines.map((line, index) => (
            <Fragment key={index}>
              {index > 0 && <br />}
              {line}
            </Fragment>
          ))}
        </p>
      ) : (
        <p className={fr.cx("fr-text--sm", "fr-hint-text")}>
          Saisissez la désignation pour afficher l’aperçu.
        </p>
      )}
    </div>
  );
}
