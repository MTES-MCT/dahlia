"use client";

import {
  createContext,
  useActionState,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import clsx from "clsx";
import { fr } from "@codegouvfr/react-dsfr";
import { Alert } from "@codegouvfr/react-dsfr/Alert";
import { Button } from "@codegouvfr/react-dsfr/Button";
import { Input } from "@codegouvfr/react-dsfr/Input";
import { Select } from "@codegouvfr/react-dsfr/Select";
import { createModal } from "@codegouvfr/react-dsfr/Modal";
import { useIsModalOpen } from "@codegouvfr/react-dsfr/Modal/useIsModalOpen";
import { updateJurisdictionFormAction } from "@/app/(protected)/admin/jurisdiction/actions";
import { type DepartmentOption, type JurisdictionAdminRow } from "@/app/lib/data/jurisdictions";
import { COURT_FIELD_MAX_LENGTH } from "@/app/lib/jurisdiction-court";

const editJurisdictionModal = createModal({
  isOpenedByDefault: false,
  id: "admin-edit-jurisdiction-modal",
});

// Visible rows in the departments list box.
const DEPARTMENTS_ROWS = 8;

function departmentOptionLabel(department: DepartmentOption, jurisdictionId: number): string {
  const label = `${department.code} — ${department.name}`;
  // Flag departments currently linked to another jurisdiction.
  return department.jurisdictionShortName && department.jurisdictionId !== jurisdictionId
    ? `${label} (${department.jurisdictionShortName})`
    : label;
}

type JurisdictionsActionsContextValue = {
  openEdit: (jurisdiction: JurisdictionAdminRow) => void;
};

const JurisdictionsActionsContext = createContext<JurisdictionsActionsContextValue | null>(null);

function useJurisdictionsActions(): JurisdictionsActionsContextValue {
  const context = useContext(JurisdictionsActionsContext);
  if (!context) {
    throw new Error("JurisdictionRowActions must be used within JurisdictionsActionsProvider");
  }
  return context;
}

function EditJurisdictionForm({
  jurisdiction,
  departments,
}: {
  jurisdiction: JurisdictionAdminRow;
  departments: DepartmentOption[];
}) {
  const [result, formAction, isPending] = useActionState(updateJurisdictionFormAction, null);

  useEffect(() => {
    if (result?.ok) {
      editJurisdictionModal.close();
    }
  }, [result]);

  return (
    <form action={formAction} className={fr.cx("fr-mb-2w")}>
      <input type="hidden" name="id" value={jurisdiction.id} />

      <Input
        label="Code"
        className="max-w-md"
        hintText="Code Télérecours (non modifiable)"
        nativeInputProps={{
          name: "shortName",
          readOnly: true,
          defaultValue: jurisdiction.shortName,
        }}
      />

      <Input
        label="Nom"
        hintText="Obligatoire"
        className={clsx(fr.cx("fr-mt-2w"), "max-w-md")}
        nativeInputProps={{
          name: "name",
          required: true,
          autoComplete: "off",
          defaultValue: jurisdiction.name,
        }}
      />

      <Select
        label="Départements"
        hint="Départements couverts par la juridiction. Maintenez Ctrl (Cmd sur Mac) pour en sélectionner plusieurs. Entre parenthèses : juridiction à laquelle le département est déjà rattaché ; retirez-le d'abord de celle-ci."
        className={clsx(fr.cx("fr-mt-2w"), "max-w-md")}
        nativeSelectProps={{
          name: "departmentCodes",
          multiple: true,
          size: DEPARTMENTS_ROWS,
          defaultValue: jurisdiction.departmentCodes,
        }}
      >
        {departments.map((department) => (
          <option key={department.code} value={department.code}>
            {departmentOptionLabel(department, jurisdiction.id)}
          </option>
        ))}
      </Select>

      <fieldset className={fr.cx("fr-fieldset", "fr-mt-4w")}>
        <legend className={fr.cx("fr-fieldset__legend", "fr-h6")}>
          Destinataires des mémoires
        </legend>
        <div className={fr.cx("fr-fieldset__element")}>
          <Input
            label="Désignation du tribunal"
            className="max-w-md"
            hintText="Ex. : Tribunal administratif de Lyon"
            nativeInputProps={{
              name: "courtName",
              maxLength: COURT_FIELD_MAX_LENGTH.courtName,
              autoComplete: "off",
              defaultValue: jurisdiction.courtName,
            }}
          />
        </div>
        <div className={fr.cx("fr-fieldset__element")}>
          <Input
            label="Désignation de la présidence du tribunal"
            className="max-w-md"
            hintText="Ex. : Madame la Présidente du tribunal"
            nativeInputProps={{
              name: "courtPresidency",
              maxLength: COURT_FIELD_MAX_LENGTH.courtPresidency,
              autoComplete: "off",
              defaultValue: jurisdiction.courtPresidency,
            }}
          />
        </div>
        <div className={fr.cx("fr-fieldset__element")}>
          <Input
            label="Adresse du tribunal administratif"
            className="max-w-md"
            hintText="Une ligne par ligne d'adresse"
            textArea
            nativeTextAreaProps={{
              name: "courtAddress",
              maxLength: COURT_FIELD_MAX_LENGTH.courtAddress,
              rows: 3,
              autoComplete: "off",
              defaultValue: jurisdiction.courtAddress,
            }}
          />
        </div>
      </fieldset>

      <Button
        type="submit"
        disabled={isPending}
        iconId="fr-icon-save-line"
        className={fr.cx("fr-mt-2w")}
      >
        {isPending ? "Enregistrement…" : "Enregistrer"}
      </Button>

      {result && !result.ok && (
        <div className={fr.cx("fr-mt-2w")}>
          <Alert severity="error" small description={result.error} />
        </div>
      )}
    </form>
  );
}

function EditJurisdictionModal({
  jurisdiction,
  departments,
  formOpenGeneration,
}: {
  jurisdiction: JurisdictionAdminRow | null;
  departments: DepartmentOption[];
  formOpenGeneration: number;
}) {
  return (
    <editJurisdictionModal.Component title="Modifier la juridiction" iconId="fr-icon-edit-line">
      {jurisdiction ? (
        <EditJurisdictionForm
          key={`${formOpenGeneration}-${jurisdiction.id}`}
          jurisdiction={jurisdiction}
          departments={departments}
        />
      ) : (
        <p className={fr.cx("fr-text--sm")}>Aucune juridiction sélectionnée.</p>
      )}
    </editJurisdictionModal.Component>
  );
}

export function JurisdictionsActionsProvider({
  departments,
  children,
}: {
  departments: DepartmentOption[];
  children: ReactNode;
}) {
  const [editJurisdiction, setEditJurisdiction] = useState<JurisdictionAdminRow | null>(null);
  const [editOpenGeneration, setEditOpenGeneration] = useState(0);

  useIsModalOpen(editJurisdictionModal, {
    onDisclose: () => {
      setEditOpenGeneration((generation) => generation + 1);
    },
  });

  const openEdit = useCallback((jurisdiction: JurisdictionAdminRow) => {
    setEditJurisdiction(jurisdiction);
    editJurisdictionModal.open();
  }, []);

  const value = useMemo(() => ({ openEdit }), [openEdit]);

  return (
    <JurisdictionsActionsContext.Provider value={value}>
      {children}
      <EditJurisdictionModal
        jurisdiction={editJurisdiction}
        departments={departments}
        formOpenGeneration={editOpenGeneration}
      />
    </JurisdictionsActionsContext.Provider>
  );
}

export function JurisdictionRowActions({ jurisdiction }: { jurisdiction: JurisdictionAdminRow }) {
  const { openEdit } = useJurisdictionsActions();

  return (
    <Button
      type="button"
      priority="tertiary no outline"
      size="small"
      iconId="fr-icon-edit-line"
      title={`Modifier ${jurisdiction.shortName}`}
      onClick={() => openEdit(jurisdiction)}
      nativeButtonProps={{ "aria-label": `Modifier ${jurisdiction.shortName}` }}
    />
  );
}
