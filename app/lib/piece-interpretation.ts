import type { AttachedFileDahliaType, Prisma } from "@prisma/client";

// Admin badge shown next to the pièce type tag when DAHLIA established its
// nature: "comed" for a COMED decision, "autre" for any other dahliaType
// (AUTRE: not a COMED decision for DocumentIA; REQUETE).
export type PieceDahliaBadgeKind = "comed" | "autre";

export type PieceInterpretationField = { field: string; value: string };

export type PieceDahliaBadge = {
  kind: PieceDahliaBadgeKind;
  // DocumentIA extracted metadata, one entry per field, in stored order.
  fields: PieceInterpretationField[];
};

export function pieceDahliaBadgeKind(
  dahliaType: AttachedFileDahliaType | null | undefined,
): PieceDahliaBadgeKind | null {
  if (!dahliaType) return null;
  return dahliaType === "DECISION_COMED" ? "comed" : "autre";
}

function formatMetadataValue(value: Prisma.JsonValue): string {
  if (value === null) return "—";
  if (typeof value === "string") return value.trim() === "" ? "—" : value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

// Flattened DocumentIA metadata ({ name: value }) as displayable field/value
// pairs. Anything that is not a JSON object yields no field.
export function interpretationMetadataFields(
  metadata: Prisma.JsonValue | null | undefined,
): PieceInterpretationField[] {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return [];
  return Object.entries(metadata).map(([field, value]) => ({
    field,
    value: formatMetadataValue(value ?? null),
  }));
}
