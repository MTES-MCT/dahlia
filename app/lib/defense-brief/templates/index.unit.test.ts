import { describe, expect, it } from "vitest";
import { resolveFields, splitFields } from "@/app/lib/defense-brief/fields";
import { DEFENSE_BRIEF_TEMPLATES, findDefenseBriefTemplate } from "./index";
import { EMPTY_INPUT, FULL_INPUT } from "../test-input.fixture";

describe("contrat commun des modèles de mémoire", () => {
  it("donne une clé unique à chaque modèle", () => {
    const keys = DEFENSE_BRIEF_TEMPLATES.map((t) => `${t.litigationType}|${t.motive}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it.each(DEFENSE_BRIEF_TEMPLATES.map((template) => [template.motive, template] as const))(
    "%s : se construit avec une entrée pleine ou vide et n'utilise que des champs connus",
    (_, template) => {
      for (const input of [FULL_INPUT, EMPTY_INPUT]) {
        const { blocks } = template.build(input);
        expect(blocks.length).toBeGreaterThan(0);
        const known = resolveFields(input, new Date());
        const texts = blocks.flatMap((block) =>
          block.kind === "titleBox" ? block.lines : block.runs.map((run) => run.text),
        );
        for (const part of texts.flatMap(splitFields)) {
          if (typeof part !== "string") expect(known).toHaveProperty(part.field);
          else expect(part).not.toMatch(/\{\{|\}\}/);
        }
      }
    },
  );
});

describe("findDefenseBriefTemplate", () => {
  it("retrouve le modèle Injonction – Tardiveté", () => {
    expect(findDefenseBriefTemplate("INJONCTION", "tardivete")?.motiveLabel).toBe("Tardiveté");
  });

  it("renvoie null sans modèle correspondant", () => {
    expect(findDefenseBriefTemplate("INDEMNITAIRE", "tardivete")).toBeNull();
    expect(findDefenseBriefTemplate("INJONCTION", "toString")).toBeNull();
  });
});

describe("modèle Tardiveté", () => {
  const template = findDefenseBriefTemplate("INJONCTION", "tardivete")!;

  it("signale une date manquante", () => {
    expect(template.build(EMPTY_INPUT).warnings).toEqual([
      expect.stringContaining("décision COMED ou celle de la requête est inconnue"),
    ]);
    expect(template.build(FULL_INPUT).warnings).toEqual([]);
  });

  it("ne contient ni pièces jointes ni nom de préfet ou de tribunal en dur", () => {
    const text = JSON.stringify(template.build(FULL_INPUT).blocks);
    expect(text).not.toMatch(/PI[EÈ]CES? JOINTE|Lyon|Rhône|Montreuil|Seine-Saint-Denis/i);
  });
});
