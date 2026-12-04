import type {
  ComedDecisionSens,
  LitigationType,
  ProductionDeadlineType,
  RightType,
} from "@prisma/client";

export type { ProductionDeadlineType };

// French labels for the user-managed classification enums of a case file.
// The option arrays keep the display order chosen for the edit form.
// Enum values are inlined here (not imported from @prisma/client) so this module
// stays safe to import from Client Components.

export const LITIGATION_TYPE_LABELS: Record<LitigationType, string> = {
  LIQUIDATION_ASTREINTE: "Liquidation d'astreinte",
  INJONCTION: "Recours injonction",
  INDEMNITAIRE: "Recours indemnitaire",
  EXCES_DE_POUVOIR: "Recours en excès de pouvoir (REP)",
  REFERE: "Référé",
};

// Short labels for compact case-file display names (dashboard column, page header).
export const LITIGATION_TYPE_SHORT_LABELS: Record<LitigationType, string> = {
  LIQUIDATION_ASTREINTE: "Liquidation d'astreinte",
  INJONCTION: "Injonction",
  INDEMNITAIRE: "Indemnitaire",
  EXCES_DE_POUVOIR: "REP",
  REFERE: "Référé",
};

export const RIGHT_TYPE_LABELS: Record<RightType, string> = {
  DALO: "DALO",
  DAHO: "DAHO",
  NI_DALO_NI_DAHO: "Ni DALO ni DAHO",
};

// Empty string is the form value for an unset right type (stored as null in the database).
export const RIGHT_TYPE_UNDEFINED_VALUE = "" as const;
export const RIGHT_TYPE_UNDEFINED_LABEL = "Non défini";

export type RightTypeFormValue = RightType | typeof RIGHT_TYPE_UNDEFINED_VALUE;

const LITIGATION_TYPE_ORDER = [
  "LIQUIDATION_ASTREINTE",
  "INJONCTION",
  "INDEMNITAIRE",
  "EXCES_DE_POUVOIR",
  "REFERE",
] as const satisfies readonly LitigationType[];

const RIGHT_TYPE_ORDER = [
  RIGHT_TYPE_UNDEFINED_VALUE,
  "DALO",
  "DAHO",
  "NI_DALO_NI_DAHO",
] as const satisfies readonly RightTypeFormValue[];

export const LITIGATION_TYPE_OPTIONS: { value: LitigationType; label: string }[] =
  LITIGATION_TYPE_ORDER.map((value) => ({ value, label: LITIGATION_TYPE_LABELS[value] }));

export const RIGHT_TYPE_OPTIONS: { value: RightTypeFormValue; label: string }[] =
  RIGHT_TYPE_ORDER.map((value) => ({
    value,
    label:
      value === RIGHT_TYPE_UNDEFINED_VALUE ? RIGHT_TYPE_UNDEFINED_LABEL : RIGHT_TYPE_LABELS[value],
  }));

export function litigationTypeLabel(value: LitigationType | null | undefined): string | undefined {
  return value ? LITIGATION_TYPE_LABELS[value] : undefined;
}

export function litigationTypeShortLabel(
  value: LitigationType | null | undefined,
): string | undefined {
  return value ? LITIGATION_TYPE_SHORT_LABELS[value] : undefined;
}

export function rightTypeLabel(value: RightType | null | undefined): string | undefined {
  return value ? RIGHT_TYPE_LABELS[value] : undefined;
}

// Display order of the "Sens de la décision COMED" select.
export const COMED_DECISION_SENS_LABELS: Record<ComedDecisionSens, string> = {
  PRIORITAIRE_URGENT: "Prioritaire et urgent",
  NON_PRIORITAIRE: "Non prioritaire",
  REJET: "Rejet",
  IRRECEVABLE: "Irrecevable",
  REORIENTATION_HEBERGEMENT: "Réorientation vers un hébergement",
  SANS_OBJET: "Sans objet",
};

export const COMED_DECISION_SENS_OPTIONS = (
  Object.entries(COMED_DECISION_SENS_LABELS) as [ComedDecisionSens, string][]
).map(([value, label]) => ({ value, label }));

export function comedDecisionSensLabel(
  value: ComedDecisionSens | null | undefined,
): string | undefined {
  return value ? COMED_DECISION_SENS_LABELS[value] : undefined;
}

export const PRODUCTION_DEADLINE_TYPE_LABELS: Record<ProductionDeadlineType, string> = {
  MISE_EN_DEMEURE_DE_PRODUIRE: "Mise en demeure",
  CLOTURE_INSTRUCTION: "Clôture d'instruction",
};

// Empty string is the form value for no production deadline (stored as null in the database).
export const PRODUCTION_DEADLINE_TYPE_UNDEFINED_VALUE = "" as const;
export const PRODUCTION_DEADLINE_TYPE_UNDEFINED_LABEL = "Aucun";

export type ProductionDeadlineTypeFormValue =
  ProductionDeadlineType | typeof PRODUCTION_DEADLINE_TYPE_UNDEFINED_VALUE;

export const PRODUCTION_DEADLINE_TYPE_VALUES = [
  "MISE_EN_DEMEURE_DE_PRODUIRE",
  "CLOTURE_INSTRUCTION",
] as const satisfies readonly ProductionDeadlineType[];

const PRODUCTION_DEADLINE_TYPE_ORDER = [
  PRODUCTION_DEADLINE_TYPE_UNDEFINED_VALUE,
  "MISE_EN_DEMEURE_DE_PRODUIRE",
  "CLOTURE_INSTRUCTION",
] as const satisfies readonly ProductionDeadlineTypeFormValue[];

export const PRODUCTION_DEADLINE_TYPE_OPTIONS: {
  value: ProductionDeadlineTypeFormValue;
  label: string;
}[] = PRODUCTION_DEADLINE_TYPE_ORDER.map((value) => ({
  value,
  label:
    value === PRODUCTION_DEADLINE_TYPE_UNDEFINED_VALUE
      ? PRODUCTION_DEADLINE_TYPE_UNDEFINED_LABEL
      : PRODUCTION_DEADLINE_TYPE_LABELS[value],
}));

export const UNDER_INSTRUCTION_STATUS_LABEL = "En cours d'instruction";
