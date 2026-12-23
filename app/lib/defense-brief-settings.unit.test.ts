import { describe, it, expect } from "vitest";
import {
  designationLines,
  hasUnsavedDefenseBriefSettings,
  parseDefenseBriefSettings,
} from "./defense-brief-settings";

const VALID_FIELDS: Record<string, string> = {
  departmentCode: "69",
  prefectCivility: "MONSIEUR",
  prefectDesignation: "  Préfet du Rhône  ",
  issuingDirection: "DDETS",
  issuingDirectionOther: "",
  directionAddress: "8-10 rue du Nord\n69625 Villeurbanne cedex",
  directionEmail: "ddets-contentieux@rhone.gouv.fr",
  directionPhone: "04 87 76 73 73",
};

function validForm(overrides: Record<string, string | null> = {}): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries({ ...VALID_FIELDS, ...overrides })) {
    if (value !== null) formData.set(key, value);
  }
  return formData;
}

describe("parseDefenseBriefSettings", () => {
  it("accepte un formulaire complet et nettoie les espaces", () => {
    const result = parseDefenseBriefSettings(validForm());

    expect(result).toEqual({
      ok: true,
      value: {
        departmentCode: "69",
        prefectCivility: "MONSIEUR",
        prefectDesignation: "Préfet du Rhône",
        issuingDirection: "DDETS",
        issuingDirectionOther: "",
        directionAddress: "8-10 rue du Nord\n69625 Villeurbanne cedex",
        directionEmail: "ddets-contentieux@rhone.gouv.fr",
        directionPhone: "04 87 76 73 73",
      },
    });
  });

  it("normalise les sauts de ligne de la désignation", () => {
    const result = parseDefenseBriefSettings(
      validForm({ prefectDesignation: "Préfet\r\ndu Rhône" }),
    );

    expect(result.ok && result.value.prefectDesignation).toBe("Préfet\ndu Rhône");
  });

  it("compte un saut de ligne \\r\\n comme un seul caractère pour la limite de 500", () => {
    const atLimit = `${"a".repeat(249)}\r\n${"b".repeat(250)}`;
    const overLimit = `${"a".repeat(250)}\r\n${"b".repeat(250)}`;

    expect(parseDefenseBriefSettings(validForm({ prefectDesignation: atLimit })).ok).toBe(true);
    expect(parseDefenseBriefSettings(validForm({ prefectDesignation: overLimit })).ok).toBe(false);
  });

  it("exige la désignation du préfet", () => {
    expect(parseDefenseBriefSettings(validForm({ prefectDesignation: "   " }))).toEqual({
      ok: false,
      error: "La désignation du préfet ou de la préfète est obligatoire.",
    });
  });

  it("refuse une civilité ou une direction inconnue", () => {
    expect(parseDefenseBriefSettings(validForm({ prefectCivility: "X" })).ok).toBe(false);
    expect(parseDefenseBriefSettings(validForm({ issuingDirection: "X" })).ok).toBe(false);
  });

  it("exige le libellé quand la direction est Autre", () => {
    expect(
      parseDefenseBriefSettings(
        validForm({ issuingDirection: "OTHER", issuingDirectionOther: " " }),
      ),
    ).toEqual({ ok: false, error: "La désignation de la direction est obligatoire." });
  });

  it("garde le libellé quand la direction est Autre", () => {
    const result = parseDefenseBriefSettings(
      validForm({ issuingDirection: "OTHER", issuingDirectionOther: " DREETS " }),
    );

    expect(result.ok && result.value.issuingDirectionOther).toBe("DREETS");
  });

  it("vide le libellé Autre quand une autre direction est choisie", () => {
    const result = parseDefenseBriefSettings(
      validForm({ issuingDirection: "DDETS", issuingDirectionOther: "Foo" }),
    );

    expect(result.ok && result.value.issuingDirectionOther).toBe("");
  });

  it("accepte un courriel vide", () => {
    expect(parseDefenseBriefSettings(validForm({ directionEmail: "" })).ok).toBe(true);
  });

  it("refuse un courriel mal formé", () => {
    expect(parseDefenseBriefSettings(validForm({ directionEmail: "pas-un-mail" }))).toEqual({
      ok: false,
      error: "Le courriel n'est pas valide.",
    });
  });

  it("refuse un téléphone trop long", () => {
    expect(parseDefenseBriefSettings(validForm({ directionPhone: "1".repeat(31) })).ok).toBe(false);
  });

  it("exige le département", () => {
    expect(parseDefenseBriefSettings(validForm({ departmentCode: null })).ok).toBe(false);
  });
});

describe("designationLines", () => {
  it("découpe sur les sauts de ligne et retire les lignes vides", () => {
    expect(designationLines("Préfet\n\ndu Rhône ")).toEqual(["Préfet", "du Rhône"]);
  });
});

describe("hasUnsavedDefenseBriefSettings", () => {
  const parsed = parseDefenseBriefSettings(validForm());
  if (!parsed.ok) throw new Error(parsed.error);
  const saved = parsed.value;

  it("ignore les espaces que le serveur retire à l'enregistrement", () => {
    expect(hasUnsavedDefenseBriefSettings(validForm(), saved)).toBe(false);
  });

  it("détecte un champ modifié", () => {
    const form = validForm({ directionPhone: "01 00 00 00 00" });
    expect(hasUnsavedDefenseBriefSettings(form, saved)).toBe(true);
  });

  it("ignore l'absence du champ Autre quand il n'est pas affiché", () => {
    const form = validForm({ issuingDirectionOther: null });
    expect(hasUnsavedDefenseBriefSettings(form, saved)).toBe(false);
  });

  it("compare à un formulaire vide quand rien n'a été enregistré", () => {
    expect(hasUnsavedDefenseBriefSettings(new FormData(), null)).toBe(false);
    expect(hasUnsavedDefenseBriefSettings(validForm(), null)).toBe(true);
  });
});
