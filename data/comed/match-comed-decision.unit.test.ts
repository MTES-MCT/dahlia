import { describe, expect, it } from "vitest";
import {
  classifyComedDecision,
  countComedDossiers,
  isMinimalDaloName,
  normalizeComedSearchName,
  residualWords,
  selectComedDecisions,
  type AttachedFileComedSource,
  type ComedNameSource,
} from "./match-comed-decision";

// Inputs mimic the stored normalized columns: lowercase, unaccented, separators kept.
function source(
  fileNameNormalized: string,
  overrides: Partial<ComedNameSource> = {},
): ComedNameSource {
  return {
    dahliaNameNormalized: "",
    fileNameNormalized,
    fileTypeLabel: "Requête",
    ...overrides,
  };
}

function file(overrides: Partial<AttachedFileComedSource> = {}): AttachedFileComedSource {
  return {
    encodedFileId: "enc-1",
    jurisdictionCode: "TA069",
    caseFileNumber: "2400001",
    fileName: "3_COMED_23.12.25.pdf",
    fileTypeLabel: "Notification",
    eventCreationDate: new Date("2025-12-23T00:00:00.000Z"),
    dahliaNameNormalized: "",
    fileNameNormalized: "3_comed_23.12.25.pdf",
    caseFile: { title: "DALO" },
    ...overrides,
  };
}

describe("normalizeComedSearchName", () => {
  it("joins the two normalized names and collapses separators, keeping the leading space", () => {
    expect(normalizeComedSearchName("", "3_comed_23.12.25.pdf")).toBe(" 3 comed 23 12 25 pdf");
    expect(normalizeComedSearchName("decision comed", "scan.pdf")).toBe("decision comed scan pdf");
  });
});

describe("classifyComedDecision", () => {
  it("marks a COMED-only name as certain (rule D)", () => {
    expect(classifyComedDecision(source("3_comed_23.12.25.pdf"))).toBe("certain");
    expect(classifyComedDecision(source("comed.pdf"))).toBe("certain");
    expect(classifyComedDecision(source("comed_12_janvier_2024.pdf"))).toBe("certain");
  });

  it("marks a rejection that only names the COMED as certain", () => {
    expect(classifyComedDecision(source("1_rejet_comed_17.12.24.pdf"))).toBe("certain");
  });

  it("marks broken or typo decision spellings on DALO pièces as probable", () => {
    expect(
      classifyComedDecision(
        source("32_de_cision_dalo_du_18_septembre_2024.pdf", {
          dahliaNameNormalized: "032 de cision dalo du 18 septembre 2024",
        }),
      ),
    ).toBe("probable");
    expect(
      classifyComedDecision(
        source("036_suite_descision_mediation_dalo_defavorable.pdf", {
          dahliaNameNormalized: "036 suite descision mediation dalo defavorable",
        }),
      ),
    ).toBe("probable");
  });

  it("marks DALO plus outcome vocabulary without the word decision as probable", () => {
    expect(classifyComedDecision(source("piece_rejet_dalo_2024.pdf"))).toBe("probable");
    expect(classifyComedDecision(source("communication_requete_dalo_rejet.pdf"))).toBeNull();
    expect(classifyComedDecision(source("recours_gracieux_rejet_dalo.pdf"))).toBeNull();
  });

  it("marks minimal DALO names only with a decision family label", () => {
    const minimal = "3_dalo_1150109352.pdf";
    expect(
      classifyComedDecision(
        source(minimal, { dahliaNameNormalized: "003 dalo", fileTypeLabel: "Requête" }),
      ),
    ).toBeNull();
    expect(
      classifyComedDecision(
        source(minimal, {
          dahliaNameNormalized: "003 dalo",
          fileTypeLabel: "Décision de la juridiction",
        }),
      ),
    ).toBe("probable");
    expect(isMinimalDaloName(normalizeComedSearchName("003 dalo", minimal))).toBe(true);
  });

  it("marks commission de médiation plus avis as probable when not anti-patterns", () => {
    expect(
      classifyComedDecision(
        source("04_avis_de_la_commission_de_mediation_du_25_mai_2025_1174581269.pdf"),
      ),
    ).toBe("probable");
    expect(
      classifyComedDecision(
        source("avis_commission_de_mediation.pdf", { fileTypeLabel: "Requête" }),
      ),
    ).toBe("probable");
    expect(
      classifyComedDecision(
        source("avis_d_audience_commission_de_mediation.pdf", { fileTypeLabel: "Notification" }),
      ),
    ).toBeNull();
  });

  it("marks commission de médiation plus DALO as probable when not a recours or saisine", () => {
    expect(
      classifyComedDecision(
        source("scan.pdf", {
          dahliaNameNormalized: "avis commission de mediation dalo du 12 mars 2024",
        }),
      ),
    ).toBe("probable");
    expect(classifyComedDecision(source("saisine_commission_dalo.pdf"))).toBeNull();
  });

  it("marks short Decision DALO names as probable, including in PRQ", () => {
    expect(
      classifyComedDecision(
        source("1141365975_7_decision_dalo_du_24_mars_2023.pdf", {
          dahliaNameNormalized: "007 decision dalo du 24 mars 2023",
          fileTypeLabel: "Pièce jointe requête",
        }),
      ),
    ).toBe("probable");
    expect(
      classifyComedDecision(
        source("decision_dalo_du_12_octobre_2022.pdf", { fileTypeLabel: "Décision attaquée" }),
      ),
    ).toBe("probable");
  });

  it("marks an explicit COMED decision as certain, including the decicsion typo", () => {
    expect(classifyComedDecision(source("decision_comed.pdf"))).toBe("certain");
    expect(classifyComedDecision(source("decicsion_commission_de_mediation.pdf"))).toBe("certain");
    expect(
      classifyComedDecision(
        source("notification_de_la_decision_commission_departementale_de_mediation.pdf"),
      ),
    ).toBe("certain");
    expect(
      classifyComedDecision(source("decision_commission_du_droit_au_logement_opposable.pdf")),
    ).toBe("certain");
  });

  it("reads the author from the dahlia name as well as the file name", () => {
    expect(
      classifyComedDecision(source("scan.pdf", { dahliaNameNormalized: "decision de la comed" })),
    ).toBe("certain");
  });

  it("marks a decision or attacked act as probable, with or without family label Décision", () => {
    expect(classifyComedDecision(source("acte_attaque_12.pdf"))).toBe("probable");
    expect(
      classifyComedDecision(source("acte_attaque_12.pdf", { fileTypeLabel: "Décision" })),
    ).toBe("probable");
    expect(classifyComedDecision(source("actes_attaques.pdf", { fileTypeLabel: "Décision" }))).toBe(
      "probable",
    );
    expect(
      classifyComedDecision(source("14_decision_litigieuse_3.pdf", { fileTypeLabel: "Décision" })),
    ).toBe("probable");
    expect(classifyComedDecision(source("decision.pdf", { fileTypeLabel: "Décision" }))).toBe(
      "probable",
    );
  });

  it("prefers certain over probable when the name also states the COMED", () => {
    expect(classifyComedDecision(source("decision_comed.pdf", { fileTypeLabel: "Décision" }))).toBe(
      "certain",
    );
  });

  it("treats decision contestee as a COMED decision candidate", () => {
    expect(classifyComedDecision(source("decision_contestee_dalo.pdf"))).toBe("probable");
    expect(classifyComedDecision(source("decisions_contestees_12.pdf"))).toBe("probable");
    expect(
      classifyComedDecision(
        source("14_decisions_contestees_commission_dalo.pdf", {
          fileTypeLabel: "Décision attaquée",
        }),
      ),
    ).toBe("certain");
  });

  it("drops doctrine and preuve de silence labels", () => {
    expect(classifyComedDecision(source("doctrine_dalo_mediation.pdf"))).toBeNull();
    expect(classifyComedDecision(source("preuve_de_silence_commission_dalo.pdf"))).toBeNull();
    expect(
      classifyComedDecision(
        source("decision_comed.pdf", { dahliaNameNormalized: "preuve de silence dalo" }),
      ),
    ).toBeNull();
  });

  it("drops anti-patterns, including through the DEC branch", () => {
    expect(classifyComedDecision(source("recours_comed.pdf"))).toBeNull();
    expect(classifyComedDecision(source("saisine_commission_dalo.pdf"))).toBeNull();
    expect(classifyComedDecision(source("courrier_comed.pdf"))).toBeNull();
    expect(classifyComedDecision(source("reglement_interieur_comed.pdf"))).toBeNull();
    expect(classifyComedDecision(source("jugement_annulant_la_decision_comed.pdf"))).toBeNull();
    expect(
      classifyComedDecision(source("decision_de_la_prefecture.pdf", { fileTypeLabel: "Décision" })),
    ).toBeNull();
    expect(
      classifyComedDecision(source("decision_recours.pdf", { fileTypeLabel: "Décision" })),
    ).toBeNull();
  });

  it("ignores names that do not suggest a decision or the Décision family", () => {
    expect(classifyComedDecision(source("decision.pdf"))).toBe("probable");
    expect(classifyComedDecision(source("decision.pdf", { fileTypeLabel: null }))).toBe("probable");
    expect(classifyComedDecision(source("comed_convocation.pdf"))).toBeNull();
    expect(classifyComedDecision(source("comedie.pdf"))).toBeNull();
    expect(classifyComedDecision(source("preference.pdf", { fileTypeLabel: "Décision" }))).toBe(
      "probable",
    );
  });
});

describe("residualWords", () => {
  it("drops the COMED mention, digits, the extension and function words", () => {
    const name = normalizeComedSearchName("", "1_rejet_comed_17.12.24.pdf");
    expect(residualWords(name)).toEqual(["rejet"]);
  });
});

describe("selectComedDecisions", () => {
  it("keeps matching pièces with their case file and counts distinct dossiers", () => {
    const decisions = selectComedDecisions([
      file(),
      file({
        encodedFileId: "enc-2",
        caseFileNumber: "2400001",
        fileName: "acte_attaque.pdf",
        fileNameNormalized: "acte_attaque.pdf",
        fileTypeLabel: "Décision",
        caseFile: { title: "DALO" },
      }),
      file({
        encodedFileId: "enc-3",
        caseFileNumber: "2400002",
        fileName: "recours_comed.pdf",
        fileNameNormalized: "recours_comed.pdf",
        caseFile: { title: "Rejeté" },
      }),
    ]);

    expect(decisions.map((decision) => decision.encodedFileId)).toEqual(["enc-1", "enc-2"]);
    expect(decisions[0]).toMatchObject({
      caseFileNumber: "2400001",
      caseFileTitle: "DALO",
      fileTypeLabel: "Notification",
      verdict: "certain",
    });
    expect(decisions[1].verdict).toBe("probable");
    expect(countComedDossiers(decisions)).toBe(1);
  });

  it("counts the same case-file number in two courts as two dossiers", () => {
    const decisions = selectComedDecisions([
      file(),
      file({ encodedFileId: "enc-2", jurisdictionCode: "TA034" }),
    ]);

    expect(countComedDossiers(decisions)).toBe(2);
  });
});
