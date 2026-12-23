import { describe, expect, it } from "vitest";
import { buildDefenseBriefInput, configWarnings, resolveFields, splitFields } from "./fields";
import { caseFileWithActor } from "@/app/lib/test-support/case-file-actors.fixture";
import { EMPTY_INPUT, FULL_INPUT } from "./test-input.fixture";

const NOW = new Date("2026-12-23T10:00:00Z");
const settings = FULL_INPUT.department!.settings!;

function withPrefect(overrides: Partial<typeof settings>) {
  return resolveFields(
    {
      ...FULL_INPUT,
      department: { name: "Rhône", settings: { ...settings, ...overrides } },
    },
    NOW,
  );
}

describe("resolveFields", () => {
  it("préremplit les données du dossier, dates au fuseau de Paris", () => {
    const fields = resolveFields(FULL_INPUT, NOW);
    expect(fields.caseFileNumber).toEqual({ text: "2600001", status: "prefilled" });
    expect(fields.comedDecisionDate.text).toBe("06/07/2022");
    expect(fields.depositDate).toEqual({ text: "03/08/2026", status: "prefilled" });
    expect(fields.today).toEqual({ text: "23 décembre 2026", status: "prefilled" });
  });

  it("reprend le tribunal et la direction de la configuration", () => {
    const fields = resolveFields(FULL_INPUT, NOW);
    expect(fields.courtSalutation).toEqual({ text: "Madame la Présidente", status: "config" });
    expect(fields.courtAddress.text).toBe("184 rue Duguesclin\n69433 Lyon Cedex 03");
    expect(fields.directionName.text).toContain("Direction départementale de l’emploi");
    expect(
      withPrefect({ issuingDirection: "OTHER", issuingDirectionOther: "Pôle X" }),
    ).toMatchObject({ directionName: { text: "Pôle X" } });
  });

  it("accorde la formule du préfet", () => {
    expect(resolveFields(FULL_INPUT, NOW)).toMatchObject({
      prefect: { text: "la Préfète du Rhône" },
      prefectCapitalized: { text: "La Préfète du Rhône" },
      prefectDelegation: { text: "Pour la Préfète et par délégation" },
    });
    expect(withPrefect({ prefectDesignation: "Préfet du Rhône" }).prefect.text).toBe(
      "Madame le Préfet du Rhône",
    );
    expect(
      withPrefect({ prefectDesignation: "Préfet du Rhône", prefectCivility: "MONSIEUR" }),
    ).toMatchObject({
      prefect: { text: "le Préfet du Rhône" },
      prefectDelegation: { text: "Pour le Préfet et par délégation" },
    });
  });

  it("remplace toute valeur inconnue ou vide par XXX", () => {
    const { caseFileNumber, today, civility, ...others } = resolveFields(EMPTY_INPUT, NOW);
    expect(caseFileNumber.status).toBe("prefilled");
    expect(today.status).toBe("prefilled");
    expect(civility).toEqual({ text: "Mme/M.", status: "missing" });
    for (const field of Object.values(others)) {
      expect(field).toEqual({ text: "XXX", status: "missing" });
    }
    expect(withPrefect({ directionEmail: "  " }).directionEmail.text).toBe("XXX");
  });
});

describe("splitFields", () => {
  it("sépare le texte et les champs", () => {
    expect(splitFields("Le {{today}}.")).toEqual(["Le ", { field: "today" }, "."]);
  });
});

describe("configWarnings", () => {
  it("n'avertit pas quand la configuration est complète", () => {
    expect(configWarnings(FULL_INPUT)).toEqual([]);
  });

  it("signale le département et le tribunal manquants", () => {
    const warnings = configWarnings(EMPTY_INPUT);
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toContain("département");
    expect(warnings[1]).toContain("tribunal");
  });

  it("signale un département sans configuration", () => {
    const input = { ...FULL_INPUT, department: { name: "Ain", settings: null } };
    expect(configWarnings(input)).toEqual([expect.stringContaining("(Ain)")]);
  });
});

describe("buildDefenseBriefInput", () => {
  const caseFile = { ...caseFileWithActor(), comedDecisionDate: null, depositDate: null };
  const court = FULL_INPUT.court;
  const rhone = { code: "69", name: "Rhône", settings };
  const ain = { code: "01", name: "Ain", settings: null };

  it("retient d'office l'unique département couvert", () => {
    const input = buildDefenseBriefInput(caseFile, { court, departments: [rhone] }, null);
    expect(input.department).toEqual({ name: "Rhône", settings });
    expect(input.caseFile.claimantName).toBe("Dupont Jean");
  });

  it("ne choisit pas à la place de l'agent entre plusieurs départements", () => {
    const config = { court, departments: [ain, rhone] };
    expect(buildDefenseBriefInput(caseFile, config, null).department).toBeNull();
    expect(buildDefenseBriefInput(caseFile, config, "01").department?.name).toBe("Ain");
  });

  it("traite un requérant absent comme inconnu", () => {
    const input = buildDefenseBriefInput(
      { ...caseFile, caseFileActors: [] },
      { court, departments: [] },
      null,
    );
    expect(input.caseFile.claimantName).toBeNull();
  });
});
