import type { ComedDecisionSens } from "@prisma/client";

// Pure helpers on COMED decisions interpreted by DocumentIA: parsing of the
// extracted values and chronological order. Shared by the webapp read layer
// and the data/comed import pipeline.

// Same limit as the "Numéro ComDalo" input of the qualification block.
const COM_DALO_NUMBER_MAX_LENGTH = 64;

// One confirmed COMED decision of a case file.
export interface ComedDecisionValues {
  encodedFileId: string;
  eventCreationDate: Date;
  numeroRecours: string | null;
  dateDecision: Date | null;
  sensDecision: ComedDecisionSens | null;
}
// yyyy-mm-dd or dd/mm/yyyy, as a UTC midnight (the column is a @db.Date).
export function parseComedDate(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  const fr = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw);
  const parts = iso ? [iso[1], iso[2], iso[3]] : fr ? [fr[3], fr[2], fr[1]] : null;
  if (!parts) return null;
  const [year, month, day] = parts.map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

export function parseNumeroRecours(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const raw = String(value).trim();
  return raw && raw.length <= COM_DALO_NUMBER_MAX_LENGTH ? raw : null;
}

// DocumentIA "sens_decision" codes (as observed in the extractions). Unknown
// codes are ignored: the agent fills the field by hand.
const SENS_DECISION_BY_CODE: Record<string, ComedDecisionSens> = {
  prioritaire_urgent: "PRIORITAIRE_URGENT",
  non_prioritaire: "NON_PRIORITAIRE",
  rejet: "REJET",
  irrecevable: "IRRECEVABLE",
  reorientation: "REORIENTATION_HEBERGEMENT",
  sans_objet: "SANS_OBJET",
};

export function parseComedDecisionSens(value: unknown): ComedDecisionSens | null {
  if (typeof value !== "string") return null;
  return SENS_DECISION_BY_CODE[value.trim().toLowerCase()] ?? null;
}

export function comedDecisionValuesOf(
  encodedFileId: string,
  eventCreationDate: Date,
  metadata: unknown,
): ComedDecisionValues {
  const values = (metadata ?? {}) as Record<string, unknown>;
  return {
    encodedFileId,
    eventCreationDate,
    numeroRecours: parseNumeroRecours(values.numero_recours),
    dateDecision: parseComedDate(values.date_decision),
    sensDecision: parseComedDecisionSens(values.sens_decision),
  };
}

// Most recent decision: latest extracted decision date first (undated last),
// then latest pièce deposit date.
export function mostRecentComedDecision<T extends ComedDecisionValues>(
  decisions: readonly T[],
): T | null {
  return decisions.reduce<T | null>(
    (latest, decision) =>
      !latest || compareComedDecisions(decision, latest) > 0 ? decision : latest,
    null,
  );
}

// Chronological order (oldest first), same criteria as mostRecentComedDecision.
export function compareComedDecisions(a: ComedDecisionValues, b: ComedDecisionValues): number {
  const time = (date: Date | null) => date?.getTime() ?? Number.NEGATIVE_INFINITY;
  return (
    time(a.dateDecision) - time(b.dateDecision) ||
    a.eventCreationDate.getTime() - b.eventCreationDate.getTime()
  );
}
