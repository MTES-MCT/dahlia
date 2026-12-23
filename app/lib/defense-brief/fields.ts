import { getMainClaimantActor, type CaseFileWithActors } from "@/app/lib/case-file-actors";
import { getActorDisplayName } from "@/app/lib/case-file-format";
import { designationLines, ISSUING_DIRECTION_LABELS } from "@/app/lib/defense-brief-settings";
import type { DefenseBriefDepartment, DefenseBriefInput } from "./templates/types";

// Pure module shared by the defense tab (client) and the download route.

export const MISSING_TEXT = "XXX";

export type FieldValue = {
  text: string;
  // prefilled: case file data to check; missing: to complete by the agent;
  // config: administrator settings, printed as plain text.
  status: "prefilled" | "missing" | "config";
};

// Settings available to a brief, for the jurisdiction of the case file.
export type DefenseBriefConfig = {
  court: DefenseBriefInput["court"];
  departments: (DefenseBriefDepartment & { code: string })[];
};

type CaseFileSource = CaseFileWithActors &
  Pick<DefenseBriefInput["caseFile"], "caseFileNumber" | "comedDecisionDate" | "depositDate">;

// `departmentCode` is the choice of the agent. A single covered department is
// used without asking; several are never guessed.
export function buildDefenseBriefInput(
  caseFile: CaseFileSource,
  config: DefenseBriefConfig,
  departmentCode: string | null,
): DefenseBriefInput {
  const claimant = getMainClaimantActor(caseFile);
  const claimantName = getActorDisplayName(claimant);
  const department =
    config.departments.length === 1
      ? config.departments[0]
      : config.departments.find(({ code }) => code === departmentCode);

  return {
    caseFile: {
      caseFileNumber: caseFile.caseFileNumber,
      claimantName: claimantName === "-" ? null : claimantName,
      comedDecisionDate: caseFile.comedDecisionDate,
      depositDate: caseFile.depositDate,
    },
    court: config.court,
    department: department ? { name: department.name, settings: department.settings } : null,
  };
}

function field(
  text: string | null | undefined,
  status: "prefilled" | "config" = "config",
): FieldValue {
  const trimmed = text?.trim();
  return trimmed ? { text: trimmed, status } : { text: MISSING_TEXT, status: "missing" };
}

function dateField(date: Date | null, month: "2-digit" | "long" = "2-digit"): FieldValue {
  const text =
    date &&
    new Intl.DateTimeFormat("fr-FR", {
      day: month === "long" ? "numeric" : "2-digit",
      month,
      year: "numeric",
      timeZone: "Europe/Paris",
    }).format(date);
  return field(text, "prefilled");
}

export function resolveFields(input: DefenseBriefInput, now: Date) {
  const { caseFile, court, department } = input;
  const settings = department?.settings;

  const designation = designationLines(settings?.prefectDesignation ?? "").join(" ");
  const article = /^préfète/i.test(designation)
    ? "la"
    : settings?.prefectCivility === "MADAME"
      ? "Madame le"
      : "le";
  const prefect = designation && `${article} ${designation}`;
  const direction =
    settings?.issuingDirection === "OTHER"
      ? settings.issuingDirectionOther
      : settings && ISSUING_DIRECTION_LABELS[settings.issuingDirection].long;

  return {
    caseFileNumber: field(caseFile.caseFileNumber, "prefilled"),
    claimant: field(caseFile.claimantName, "prefilled"),
    // Unknown to DAHLIA: the agent keeps one of the two.
    civility: { text: "Mme/M.", status: "missing" },
    comedDecisionDate: dateField(caseFile.comedDecisionDate),
    depositDate: dateField(caseFile.depositDate),
    today: dateField(now, "long"),
    department: field(department?.name),
    prefect: field(prefect),
    prefectCapitalized: field(prefect && prefect[0].toUpperCase() + prefect.slice(1)),
    prefectDelegation: field(
      designation && `Pour ${article} ${designation.split(" ")[0]} et par délégation`,
    ),
    directionName: field(direction),
    directionAddress: field(settings?.directionAddress),
    directionEmail: field(settings?.directionEmail),
    directionPhone: field(settings?.directionPhone),
    court: field(court.name),
    // "Madame la Présidente du tribunal" → "Madame la Présidente"
    courtSalutation: field(court.presidency?.split(/\s+du\s+/i)[0]),
    courtAddress: field(court.addressLines.join("\n")),
    handledBy: field(null),
    signatory: field(null),
  } satisfies Record<string, FieldValue>;
}

export type DefenseBriefField = keyof ReturnType<typeof resolveFields>;

export function splitFields(text: string): (string | { field: string })[] {
  return text
    .split(/(\{\{\w+\}\})/)
    .filter(Boolean)
    .map((part) => {
      const name = /^\{\{(\w+)\}\}$/.exec(part)?.[1];
      return name ? { field: name } : part;
    });
}

// Settings issues common to every template. Never blocking: the values are
// printed as "XXX".
export function configWarnings({ court, department }: DefenseBriefInput): string[] {
  const warnings: string[] = [];
  if (!department) {
    warnings.push(
      "Aucun département n’est retenu : les informations du préfet et de la direction seront remplacées par « XXX ».",
    );
  } else if (!department.settings) {
    warnings.push(
      `Les mémoires ne sont pas configurés pour ce département (${department.name}) : les informations du préfet et de la direction seront remplacées par « XXX ».`,
    );
  }
  if (!court.name || !court.presidency || court.addressLines.length === 0) {
    warnings.push(
      "Les informations du tribunal destinataire sont incomplètes : elles seront remplacées par « XXX ».",
    );
  }
  return warnings;
}
