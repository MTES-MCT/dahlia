import type { IssuingDirection, PrefectCivility } from "@prisma/client";
import type { ParseResult } from "@/app/lib/form-actions";

// Enum values come from the label maps (type-only Prisma import) so this module
// stays safe to import from Client Components.

// Lets the department select find the settings form to check for unsaved changes.
export const DEFENSE_BRIEF_FORM_ID = "defense-brief-settings-form";

// Max lengths shared by the admin form (`maxLength`) and the Server Action.
export const DEFENSE_BRIEF_FIELD_MAX_LENGTH = {
  prefectDesignation: 500,
  issuingDirectionOther: 200,
  directionAddress: 500,
  directionEmail: 254,
  directionPhone: 30,
} as const;

type LimitedField = keyof typeof DEFENSE_BRIEF_FIELD_MAX_LENGTH;

const FIELD_LABELS: Record<LimitedField, string> = {
  prefectDesignation: "Désignation du préfet ou de la préfète",
  issuingDirectionOther: "Désignation de la direction",
  directionAddress: "Adresse",
  directionEmail: "Courriel",
  directionPhone: "Téléphone du standard",
};

export const PREFECT_CIVILITY_LABELS: Record<PrefectCivility, string> = {
  MONSIEUR: "Monsieur",
  MADAME: "Madame",
};

export const ISSUING_DIRECTION_LABELS: Record<IssuingDirection, { short: string; long: string }> = {
  DDETS: {
    short: "DDETS",
    long: "Direction départementale de l’emploi, du travail et des solidarités",
  },
  DDETSPP: {
    short: "DDETSPP",
    long: "Direction départementale de l’emploi, du travail, des solidarités et de la protection des populations",
  },
  OTHER: { short: "Autre", long: "Saisissez la désignation complète" },
};

export type DefenseBriefSettingsInput = {
  departmentCode: string;
  prefectCivility: PrefectCivility;
  prefectDesignation: string;
  issuingDirection: IssuingDirection;
  issuingDirectionOther: string;
  directionAddress: string;
  directionEmail: string;
  directionPhone: string;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Textareas post "\r\n"; store "\n" so limits and line splitting are stable.
function readText(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "")
    .replace(/\r\n?/g, "\n")
    .trim();
}

function isKeyOf<T extends string>(labels: Record<T, unknown>, raw: string): raw is T {
  return Object.hasOwn(labels, raw);
}

export function parseDefenseBriefSettings(
  formData: FormData,
): ParseResult<{ value: DefenseBriefSettingsInput }> {
  const departmentCode = readText(formData, "departmentCode");
  if (!departmentCode) return { ok: false, error: "Département manquant." };

  const civility = readText(formData, "prefectCivility");
  if (!isKeyOf(PREFECT_CIVILITY_LABELS, civility)) {
    return { ok: false, error: "Civilité invalide." };
  }

  const direction = readText(formData, "issuingDirection");
  if (!isKeyOf(ISSUING_DIRECTION_LABELS, direction)) {
    return { ok: false, error: "Direction invalide." };
  }

  const texts = {} as Record<LimitedField, string>;
  for (const [field, maxLength] of Object.entries(DEFENSE_BRIEF_FIELD_MAX_LENGTH)) {
    const value = readText(formData, field);
    if (value.length > maxLength) {
      return {
        ok: false,
        error: `Le champ « ${FIELD_LABELS[field as LimitedField]} » dépasse ${maxLength} caractères.`,
      };
    }
    texts[field as LimitedField] = value;
  }

  if (!texts.prefectDesignation) {
    return { ok: false, error: "La désignation du préfet ou de la préfète est obligatoire." };
  }
  // The "other" label input stays filled when hidden: drop it unless used.
  if (direction !== "OTHER") {
    texts.issuingDirectionOther = "";
  } else if (!texts.issuingDirectionOther) {
    return { ok: false, error: "La désignation de la direction est obligatoire." };
  }
  if (texts.directionEmail && !EMAIL_PATTERN.test(texts.directionEmail)) {
    return { ok: false, error: "Le courriel n'est pas valide." };
  }

  return {
    ok: true,
    value: {
      departmentCode,
      prefectCivility: civility,
      issuingDirection: direction,
      ...texts,
    },
  };
}

// Whether the form differs from the saved settings (null: never saved), once
// cleaned up the way the Server Action does.
export function hasUnsavedDefenseBriefSettings(
  formData: FormData,
  saved: Omit<DefenseBriefSettingsInput, "departmentCode"> | null,
): boolean {
  const fields = [
    "prefectCivility",
    "issuingDirection",
    ...(Object.keys(DEFENSE_BRIEF_FIELD_MAX_LENGTH) as LimitedField[]),
  ] as const;
  return fields.some((field) => readText(formData, field) !== (saved?.[field] ?? ""));
}

// Lines of the prefect designation, as shown under the Marianne in the DSFR
// brand block.
export function designationLines(designation: string): string[] {
  return designation
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}
