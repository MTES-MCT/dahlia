import { describe, expect, it } from "vitest";
import { interpretationMetadataFields, pieceDahliaBadgeKind } from "@/app/lib/piece-interpretation";

describe("pieceDahliaBadgeKind", () => {
  it("renvoie comed pour une décision COMED", () => {
    expect(pieceDahliaBadgeKind("DECISION_COMED")).toBe("comed");
  });

  it("renvoie autre pour un autre dahliaType", () => {
    expect(pieceDahliaBadgeKind("REQUETE")).toBe("autre");
  });

  it("ne renvoie rien sans dahliaType", () => {
    expect(pieceDahliaBadgeKind(null)).toBeNull();
    expect(pieceDahliaBadgeKind(undefined)).toBeNull();
  });
});

describe("interpretationMetadataFields", () => {
  it("formate chaque champ en valeur lisible", () => {
    expect(
      interpretationMetadataFields({
        numero_recours: "75-2025-0001",
        sens_decision: "favorable",
        nombre: 3,
        urgent: true,
        vide: "",
        absent: null,
        liste: ["a", "b"],
      }),
    ).toEqual([
      { field: "numero_recours", value: "75-2025-0001" },
      { field: "sens_decision", value: "favorable" },
      { field: "nombre", value: "3" },
      { field: "urgent", value: "true" },
      { field: "vide", value: "—" },
      { field: "absent", value: "—" },
      { field: "liste", value: '["a","b"]' },
    ]);
  });

  it("ne renvoie aucun champ hors objet JSON", () => {
    expect(interpretationMetadataFields(null)).toEqual([]);
    expect(interpretationMetadataFields(undefined)).toEqual([]);
    expect(interpretationMetadataFields("texte")).toEqual([]);
    expect(interpretationMetadataFields([1, 2])).toEqual([]);
  });
});
