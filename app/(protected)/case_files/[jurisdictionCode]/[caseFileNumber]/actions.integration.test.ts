import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";

const mockGetSession = vi.fn();

vi.mock("@/app/lib/prisma", async () => {
  const { testPrisma } = await import("@/data/test-support/integration-db");
  return { prisma: testPrisma };
});

vi.mock("@/app/lib/auth", () => ({
  auth: {
    api: {
      getSession: (...args: unknown[]) => mockGetSession(...args),
    },
  },
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

import { revalidatePath } from "next/cache";
import {
  updateCaseFileDefensePreparationFormAction,
  validateCaseFileQualificationFormAction,
} from "./actions";
import {
  setupTestDatabase,
  resetTestDatabase,
  testPrisma,
} from "@/data/test-support/integration-db";

const CASE_FILE_NUMBER = "TA069-001";
const CASE_FILE_WHERE = {
  jurisdictionCode_caseFileNumber: { jurisdictionCode: "TA069", caseFileNumber: CASE_FILE_NUMBER },
};

function buildFormData(fields: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

async function seedCaseFile(overrides?: {
  litigationType?: "REFERE" | null;
  rightType?: "DALO" | null;
  summary?: string | null;
  productionDeadlineType?: "MISE_EN_DEMEURE_DE_PRODUIRE" | null;
  productionDeadlineDate?: Date | null;
}): Promise<void> {
  await testPrisma.quality.create({ data: { code: "R", name: "Requérant" } });
  await testPrisma.legalEntityDivision.create({
    data: { id: 2488, name: "DDETS du Rhône", shortName: "DDETS69" },
  });
  await testPrisma.status.create({
    data: { id: 5, label: "En cours", category: "INSTRUCTION", groupId: 2 },
  });
  await testPrisma.actor.create({
    data: {
      jurisdictionCode: "TA069",
      id: 1001,
      actorType: "NATURAL_PERSON",
      firstName: "Jean",
      lastName: "Dupont",
    },
  });
  await testPrisma.caseFile.create({
    data: {
      jurisdictionCode: "TA069",
      caseFileNumber: CASE_FILE_NUMBER,
      title: "Recours DALO",
      type: "DALO",
      depositDate: new Date("2025-12-02T00:00:00Z"),
      assignedToLegalEntityDivisionId: 2488,
      lastStatusId: 5,
      lastStatusDate: new Date("2026-01-10T00:00:00Z"),
      litigationType: overrides?.litigationType ?? null,
      rightType: overrides?.rightType ?? null,
      summary: overrides?.summary ?? null,
      productionDeadlineType: overrides?.productionDeadlineType ?? null,
      productionDeadlineDate: overrides?.productionDeadlineDate ?? null,
    },
  });
  await testPrisma.caseFileActor.create({
    data: {
      jurisdictionCode: "TA069",
      caseFileNumber: CASE_FILE_NUMBER,
      actorId: 1001,
      qualityCode: "R",
      isMainClaimant: true,
      isMainDefender: false,
    },
  });
}

// Classification fields shared by every qualification save: type de contentieux,
// droit, échéance à produire, and the permission scope. Tags are saved by the
// comment action ("Préparation de la défense"), tested in the "tags" block.
describe("validateCaseFileQualificationFormAction — champs de classification (integration)", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  beforeEach(async () => {
    vi.mocked(revalidatePath).mockClear();
    mockGetSession.mockReset();
    // Administrator by default: the tests below are about the form itself, not
    // about the permission scope (which has its own tests at the end).
    mockGetSession.mockResolvedValue({
      user: { id: "admin-integration", isValidated: true, isAdmin: true },
    });
    await resetTestDatabase();
    await seedCaseFile();
  });

  it("persiste les champs de classification en base", async () => {
    const result = await validateCaseFileQualificationFormAction(
      null,
      buildFormData({
        jurisdictionCode: "TA069",
        caseFileNumber: CASE_FILE_NUMBER,
        litigationType: "REFERE",
        rightType: "DALO",
      }),
    );

    expect(result).toEqual({ ok: true });

    const updated = await testPrisma.caseFile.findUniqueOrThrow({
      where: CASE_FILE_WHERE,
    });
    expect(updated.litigationType).toBe("REFERE");
    expect(updated.rightType).toBe("DALO");
    expect(revalidatePath).toHaveBeenCalledWith(`/case_files/TA069/${CASE_FILE_NUMBER}`);
  });

  it("efface les champs optionnels lorsque le formulaire les laisse vides", async () => {
    await testPrisma.caseFile.update({
      where: CASE_FILE_WHERE,
      data: {
        litigationType: "INJONCTION",
        rightType: "DAHO",
        summary: "Ancienne raison",
      },
    });

    const result = await validateCaseFileQualificationFormAction(
      null,
      buildFormData({
        jurisdictionCode: "TA069",
        caseFileNumber: CASE_FILE_NUMBER,
        litigationType: "",
        rightType: "",
      }),
    );

    expect(result).toEqual({ ok: true });

    const updated = await testPrisma.caseFile.findUniqueOrThrow({
      where: CASE_FILE_WHERE,
    });
    expect(updated.litigationType).toBeNull();
    expect(updated.rightType).toBeNull();
    // `summary` is deprecated and no longer edited from the form.
    expect(updated.summary).toBe("Ancienne raison");
  });

  it("ne touche pas au summary existant, même si le formulaire en envoie un", async () => {
    await testPrisma.caseFile.update({
      where: CASE_FILE_WHERE,
      data: { summary: "Ancienne raison" },
    });

    const result = await validateCaseFileQualificationFormAction(
      null,
      buildFormData({
        jurisdictionCode: "TA069",
        caseFileNumber: CASE_FILE_NUMBER,
        litigationType: "REFERE",
        rightType: "DALO",
        summary: "Nouvelle raison",
      }),
    );

    expect(result).toEqual({ ok: true });

    const updated = await testPrisma.caseFile.findUniqueOrThrow({
      where: CASE_FILE_WHERE,
    });
    expect(updated.summary).toBe("Ancienne raison");
  });

  it("persiste l'échéance à produire lorsque les champs dédiés sont envoyés", async () => {
    const result = await validateCaseFileQualificationFormAction(
      null,
      buildFormData({
        jurisdictionCode: "TA069",
        caseFileNumber: CASE_FILE_NUMBER,
        litigationType: "INDEMNITAIRE",
        rightType: "DALO",
        hasProductionDeadlineFields: "true",
        productionDeadlineType: "MISE_EN_DEMEURE_DE_PRODUIRE",
        productionDeadlineDate: "2026-03-15",
      }),
    );

    expect(result).toEqual({ ok: true });

    const updated = await testPrisma.caseFile.findUniqueOrThrow({
      where: CASE_FILE_WHERE,
    });
    expect(updated.productionDeadlineType).toBe("MISE_EN_DEMEURE_DE_PRODUIRE");
    expect(updated.productionDeadlineDate).toEqual(new Date("2026-03-15T00:00:00.000Z"));
  });

  it("efface l'échéance à produire lorsque le type est laissé vide", async () => {
    await testPrisma.caseFile.update({
      where: CASE_FILE_WHERE,
      data: {
        productionDeadlineType: "CLOTURE_INSTRUCTION",
        productionDeadlineDate: new Date("2026-02-01T00:00:00Z"),
      },
    });

    const result = await validateCaseFileQualificationFormAction(
      null,
      buildFormData({
        jurisdictionCode: "TA069",
        caseFileNumber: CASE_FILE_NUMBER,
        litigationType: "",
        rightType: "",
        hasProductionDeadlineFields: "true",
        productionDeadlineType: "",
        productionDeadlineDate: "",
      }),
    );

    expect(result).toEqual({ ok: true });

    const updated = await testPrisma.caseFile.findUniqueOrThrow({
      where: CASE_FILE_WHERE,
    });
    expect(updated.productionDeadlineType).toBeNull();
    expect(updated.productionDeadlineDate).toBeNull();
  });

  it("ne modifie pas l'échéance à produire lorsque les champs dédiés sont absents", async () => {
    await testPrisma.caseFile.update({
      where: CASE_FILE_WHERE,
      data: {
        productionDeadlineType: "CLOTURE_INSTRUCTION",
        productionDeadlineDate: new Date("2026-02-01T00:00:00Z"),
      },
    });

    const result = await validateCaseFileQualificationFormAction(
      null,
      buildFormData({
        jurisdictionCode: "TA069",
        caseFileNumber: CASE_FILE_NUMBER,
        litigationType: "REFERE",
        rightType: "DALO",
      }),
    );

    expect(result).toEqual({ ok: true });

    const updated = await testPrisma.caseFile.findUniqueOrThrow({
      where: CASE_FILE_WHERE,
    });
    expect(updated.litigationType).toBe("REFERE");
    expect(updated.productionDeadlineType).toBe("CLOTURE_INSTRUCTION");
    expect(updated.productionDeadlineDate).toEqual(new Date("2026-02-01T00:00:00Z"));
  });

  it("refuse un numéro de dossier manquant", async () => {
    const result = await validateCaseFileQualificationFormAction(
      null,
      buildFormData({
        litigationType: "REFERE",
        rightType: "DALO",
      }),
    );

    expect(result).toEqual({ ok: false, error: "Numéro de dossier manquant." });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("refuse un type de contentieux invalide", async () => {
    const result = await validateCaseFileQualificationFormAction(
      null,
      buildFormData({
        jurisdictionCode: "TA069",
        caseFileNumber: CASE_FILE_NUMBER,
        litigationType: "INVALID",
        rightType: "DALO",
      }),
    );

    expect(result).toEqual({ ok: false, error: "Type de contentieux invalide." });

    const unchanged = await testPrisma.caseFile.findUniqueOrThrow({
      where: CASE_FILE_WHERE,
    });
    expect(unchanged.litigationType).toBeNull();
  });

  it("refuse une date limite de production manquante lorsque le type est renseigné", async () => {
    const result = await validateCaseFileQualificationFormAction(
      null,
      buildFormData({
        jurisdictionCode: "TA069",
        caseFileNumber: CASE_FILE_NUMBER,
        litigationType: "",
        rightType: "",
        hasProductionDeadlineFields: "true",
        productionDeadlineType: "CLOTURE_INSTRUCTION",
        productionDeadlineDate: "",
      }),
    );

    expect(result).toEqual({ ok: false, error: "Date limite de production requise." });
  });

  it("retourne une erreur lorsque le dossier n'existe pas", async () => {
    const result = await validateCaseFileQualificationFormAction(
      null,
      buildFormData({
        caseFileNumber: "INEXISTANT",
        litigationType: "REFERE",
        rightType: "DALO",
      }),
    );

    expect(result).toEqual({ ok: false, error: expect.any(String) });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  describe("tags", () => {
    async function seedTags(): Promise<{ urgent: number; relancer: number }> {
      const urgent = await testPrisma.tag.create({
        data: { label: "Urgent", color: "pink-tuile" },
      });
      const relancer = await testPrisma.tag.create({
        data: { label: "À relancer", color: "green-menthe" },
      });
      return { urgent: urgent.id, relancer: relancer.id };
    }

    // `buildFormData` uses `set`; tag ids are repeated fields, so they append.
    function buildTagsFormData(tagIds: number[], extra: Record<string, string> = {}): FormData {
      const formData = buildFormData({
        jurisdictionCode: "TA069",
        caseFileNumber: CASE_FILE_NUMBER,
        hasTagsField: "true",
        ...extra,
      });
      for (const tagId of tagIds) {
        formData.append("tagIds", String(tagId));
      }
      return formData;
    }

    async function currentTagIds(): Promise<number[]> {
      const rows = await testPrisma.caseFileTag.findMany({
        where: { jurisdictionCode: "TA069", caseFileNumber: CASE_FILE_NUMBER },
        select: { tagId: true },
        orderBy: { tagId: "asc" },
      });
      return rows.map((row) => row.tagId);
    }

    it("attache les tags sélectionnés au dossier", async () => {
      const { urgent, relancer } = await seedTags();

      const result = await updateCaseFileDefensePreparationFormAction(
        null,
        buildTagsFormData([urgent, relancer]),
      );

      expect(result).toEqual({ ok: true });
      expect(await currentTagIds()).toEqual([urgent, relancer].sort((a, b) => a - b));
      // The dashboard rows display tags too, so the list is revalidated.
      expect(revalidatePath).toHaveBeenCalledWith("/case_files");
    });

    it("remplace intégralement le jeu de tags", async () => {
      const { urgent, relancer } = await seedTags();
      await updateCaseFileDefensePreparationFormAction(null, buildTagsFormData([urgent, relancer]));

      await updateCaseFileDefensePreparationFormAction(null, buildTagsFormData([relancer]));

      expect(await currentTagIds()).toEqual([relancer]);
    });

    it("retire tous les tags quand la sélection est vide", async () => {
      const { urgent } = await seedTags();
      await updateCaseFileDefensePreparationFormAction(null, buildTagsFormData([urgent]));

      await updateCaseFileDefensePreparationFormAction(null, buildTagsFormData([]));

      expect(await currentTagIds()).toEqual([]);
    });

    it("dédoublonne les identifiants envoyés deux fois", async () => {
      const { urgent } = await seedTags();

      const result = await updateCaseFileDefensePreparationFormAction(
        null,
        buildTagsFormData([urgent, urgent]),
      );

      expect(result).toEqual({ ok: true });
      expect(await currentTagIds()).toEqual([urgent]);
    });

    // The ids travel in hidden inputs, so they are forgeable.
    it("refuse un identifiant de tag inexistant", async () => {
      const { urgent } = await seedTags();
      await updateCaseFileDefensePreparationFormAction(null, buildTagsFormData([urgent]));
      vi.mocked(revalidatePath).mockClear();

      const result = await updateCaseFileDefensePreparationFormAction(
        null,
        buildTagsFormData([999999]),
      );

      expect(result).toEqual({ ok: false, error: "Tag introuvable." });
      expect(await currentTagIds()).toEqual([urgent]);
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it("refuse un identifiant de tag non numérique", async () => {
      const formData = buildFormData({
        jurisdictionCode: "TA069",
        caseFileNumber: CASE_FILE_NUMBER,
        hasTagsField: "true",
      });
      formData.append("tagIds", "abc");

      expect(await updateCaseFileDefensePreparationFormAction(null, formData)).toEqual({
        ok: false,
        error: "Tag invalide.",
      });
    });

    // Mirrors `hasProductionDeadlineFields`: a form rendered without the picker
    // must never clear the tags it did not show.
    it("ne touche pas aux tags quand le champ n'a pas été rendu", async () => {
      const { urgent } = await seedTags();
      await updateCaseFileDefensePreparationFormAction(null, buildTagsFormData([urgent]));

      const result = await updateCaseFileDefensePreparationFormAction(
        null,
        buildFormData({
          jurisdictionCode: "TA069",
          caseFileNumber: CASE_FILE_NUMBER,
          comment: "Sans picker",
        }),
      );

      expect(result).toEqual({ ok: true });

      expect(await currentTagIds()).toEqual([urgent]);
    });

    it("interdit la suppression d'un tag encore utilisé", async () => {
      const { urgent } = await seedTags();
      await updateCaseFileDefensePreparationFormAction(null, buildTagsFormData([urgent]));

      // The `Restrict` foreign key is the last-resort guard behind the count
      // check performed by the admin delete action.
      await expect(testPrisma.tag.delete({ where: { id: urgent } })).rejects.toThrow();
    });

    it("détache les tags quand le dossier est supprimé", async () => {
      const { urgent } = await seedTags();
      await updateCaseFileDefensePreparationFormAction(null, buildTagsFormData([urgent]));

      await testPrisma.caseFile.delete({ where: CASE_FILE_WHERE });

      expect(await testPrisma.caseFileTag.count()).toBe(0);
      expect(await testPrisma.tag.count()).toBe(2);
    });
  });

  describe("périmètre de droit", () => {
    // Attach the seeded case file to a jurisdiction, and connect as a
    // non-administrator whose scope holds `scopedTo`.
    async function seedScopedUser(options: {
      caseFileJurisdiction: string | null;
      scopedTo: string;
    }): Promise<void> {
      const scoped = await testPrisma.jurisdiction.create({
        data: { name: "", shortName: options.scopedTo, jurisdictionCode: options.scopedTo },
      });
      if (options.caseFileJurisdiction) {
        const jurisdiction =
          options.caseFileJurisdiction === options.scopedTo
            ? scoped
            : await testPrisma.jurisdiction.create({
                data: {
                  name: "",
                  shortName: options.caseFileJurisdiction,
                  jurisdictionCode: options.caseFileJurisdiction,
                },
              });
        await testPrisma.caseFile.update({
          where: CASE_FILE_WHERE,
          data: { jurisdictionId: jurisdiction.id },
        });
      }

      await testPrisma.user.create({
        data: {
          id: "scoped-user",
          email: "scoped@example.gouv.fr",
          emailVerified: true,
          name: "Scoped User",
          isValidated: true,
          isAdmin: false,
          jurisdictionScopes: { create: [{ jurisdictionId: scoped.id }] },
        },
      });
      mockGetSession.mockResolvedValue({
        user: { id: "scoped-user", isValidated: true, isAdmin: false },
      });
    }

    async function editDetails() {
      return validateCaseFileQualificationFormAction(
        null,
        buildFormData({
          jurisdictionCode: "TA069",
          caseFileNumber: CASE_FILE_NUMBER,
          litigationType: "REFERE",
          rightType: "DALO",
        }),
      );
    }

    it("autorise la modification d'un dossier du périmètre", async () => {
      await seedScopedUser({ caseFileJurisdiction: "TA069", scopedTo: "TA069" });

      expect(await editDetails()).toEqual({ ok: true });

      const updated = await testPrisma.caseFile.findUniqueOrThrow({
        where: CASE_FILE_WHERE,
      });
      expect(updated.litigationType).toBe("REFERE");
    });

    it("refuse la modification d'un dossier d'une autre juridiction", async () => {
      await seedScopedUser({ caseFileJurisdiction: "TA075", scopedTo: "TA069" });

      expect(await editDetails()).toEqual({ ok: false, error: "Dossier introuvable." });

      const unchanged = await testPrisma.caseFile.findUniqueOrThrow({
        where: CASE_FILE_WHERE,
      });
      expect(unchanged.litigationType).toBeNull();
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it("refuse la modification d'un dossier sans juridiction", async () => {
      // Case files imported before the Jurisdiction model carry no jurisdiction:
      // they are reachable by administrators only.
      await seedScopedUser({ caseFileJurisdiction: null, scopedTo: "TA069" });

      expect(await editDetails()).toEqual({ ok: false, error: "Dossier introuvable." });

      const unchanged = await testPrisma.caseFile.findUniqueOrThrow({
        where: CASE_FILE_WHERE,
      });
      expect(unchanged.litigationType).toBeNull();
    });
  });
});

describe("validateCaseFileQualificationFormAction (integration)", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  beforeEach(async () => {
    vi.mocked(revalidatePath).mockClear();
    mockGetSession.mockReset();
    mockGetSession.mockResolvedValue({
      user: { id: "admin-integration", isValidated: true, isAdmin: true },
    });
    await resetTestDatabase();
    await seedCaseFile();
  });

  function qualificationForm(fields: Record<string, string> = {}): FormData {
    return buildFormData({
      jurisdictionCode: "TA069",
      caseFileNumber: CASE_FILE_NUMBER,
      litigationType: "INJONCTION",
      rightType: "DALO",
      comDaloNumber: " 69-2026-0042 ",
      comedDecisionDate: "2026-03-12",
      ...fields,
    });
  }

  async function seedClassifierChange(changedAt: Date): Promise<void> {
    await testPrisma.fieldChange.create({
      data: {
        jurisdictionCode: "TA069",
        model: "CaseFile",
        modelId: CASE_FILE_NUMBER,
        field: "litigationType",
        newValue: "INJONCTION",
        origin: "test",
        changedAt,
      },
    });
  }

  it("persiste la qualification et horodate la validation quand une revue est en attente", async () => {
    await seedClassifierChange(new Date("2026-10-01T10:00:00Z"));
    const before = new Date();

    const result = await validateCaseFileQualificationFormAction(null, qualificationForm());

    expect(result).toEqual({ ok: true });
    const updated = await testPrisma.caseFile.findUniqueOrThrow({ where: CASE_FILE_WHERE });
    expect(updated.litigationType).toBe("INJONCTION");
    expect(updated.rightType).toBe("DALO");
    expect(updated.comDaloNumber).toBe("69-2026-0042");
    expect(updated.comedDecisionDate?.toISOString()).toBe("2026-03-12T00:00:00.000Z");
    expect(updated.qualificationValidatedAt!.getTime()).toBeGreaterThanOrEqual(
      before.getTime() - 1000,
    );
    expect(revalidatePath).toHaveBeenCalledWith(`/case_files/TA069/${CASE_FILE_NUMBER}`);
  });

  it("n'horodate pas la validation d'un dossier jamais classifié", async () => {
    const result = await validateCaseFileQualificationFormAction(null, qualificationForm());

    expect(result).toEqual({ ok: true });
    const updated = await testPrisma.caseFile.findUniqueOrThrow({ where: CASE_FILE_WHERE });
    expect(updated.litigationType).toBe("INJONCTION");
    expect(updated.comDaloNumber).toBe("69-2026-0042");
    expect(updated.qualificationValidatedAt).toBeNull();
  });

  it("garde la date de validation quand aucun passage du classifier ne l'a suivie", async () => {
    const validatedAt = new Date("2026-10-05T08:00:00Z");
    await seedClassifierChange(new Date("2026-10-01T10:00:00Z"));
    await testPrisma.caseFile.update({
      where: CASE_FILE_WHERE,
      data: { qualificationValidatedAt: validatedAt },
    });

    const result = await validateCaseFileQualificationFormAction(
      null,
      qualificationForm({ rightType: "DAHO" }),
    );

    expect(result).toEqual({ ok: true });
    const updated = await testPrisma.caseFile.findUniqueOrThrow({ where: CASE_FILE_WHERE });
    expect(updated.rightType).toBe("DAHO");
    expect(updated.qualificationValidatedAt).toEqual(validatedAt);
  });

  it("efface ComDalo et COMED lorsqu'ils sont laissés vides", async () => {
    await validateCaseFileQualificationFormAction(null, qualificationForm());

    const result = await validateCaseFileQualificationFormAction(
      null,
      qualificationForm({ comDaloNumber: "", comedDecisionDate: "" }),
    );

    expect(result).toEqual({ ok: true });
    const updated = await testPrisma.caseFile.findUniqueOrThrow({ where: CASE_FILE_WHERE });
    expect(updated.comDaloNumber).toBeNull();
    expect(updated.comedDecisionDate).toBeNull();
  });

  it("refuse une date COMED invalide sans rien enregistrer", async () => {
    const result = await validateCaseFileQualificationFormAction(
      null,
      qualificationForm({ comedDecisionDate: "2026-02-31" }),
    );

    expect(result).toEqual({ ok: false, error: "Date de la décision de la COMED invalide." });
    const unchanged = await testPrisma.caseFile.findUniqueOrThrow({ where: CASE_FILE_WHERE });
    expect(unchanged.qualificationValidatedAt).toBeNull();
    expect(unchanged.litigationType).toBeNull();
  });

  it("refuse un numéro ComDalo trop long", async () => {
    const result = await validateCaseFileQualificationFormAction(
      null,
      qualificationForm({ comDaloNumber: "x".repeat(65) }),
    );

    expect(result).toEqual({ ok: false, error: "Numéro ComDalo trop long." });
  });

  it("refuse un dossier hors périmètre", async () => {
    mockGetSession.mockResolvedValue({
      user: { id: "no-scope", isValidated: true, isAdmin: false },
    });

    const result = await validateCaseFileQualificationFormAction(null, qualificationForm());

    expect(result).toEqual({ ok: false, error: "Dossier introuvable." });
    const unchanged = await testPrisma.caseFile.findUniqueOrThrow({ where: CASE_FILE_WHERE });
    expect(unchanged.qualificationValidatedAt).toBeNull();
  });
});

describe("updateCaseFileDefensePreparationFormAction (integration)", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  beforeEach(async () => {
    vi.mocked(revalidatePath).mockClear();
    mockGetSession.mockReset();
    mockGetSession.mockResolvedValue({
      user: { id: "admin-integration", isValidated: true, isAdmin: true },
    });
    await resetTestDatabase();
    await seedCaseFile();
  });

  function commentForm(comment: string): FormData {
    return buildFormData({ jurisdictionCode: "TA069", caseFileNumber: CASE_FILE_NUMBER, comment });
  }

  it("enregistre le commentaire général sans espaces superflus", async () => {
    const result = await updateCaseFileDefensePreparationFormAction(
      null,
      commentForm("  À relancer\n"),
    );

    expect(result).toEqual({ ok: true });
    const updated = await testPrisma.caseFile.findUniqueOrThrow({ where: CASE_FILE_WHERE });
    expect(updated.comment).toBe("À relancer");
    expect(revalidatePath).toHaveBeenCalledWith(`/case_files/TA069/${CASE_FILE_NUMBER}`);
  });

  it("efface le commentaire lorsqu'il est vidé", async () => {
    await updateCaseFileDefensePreparationFormAction(null, commentForm("À relancer"));

    expect(await updateCaseFileDefensePreparationFormAction(null, commentForm("   "))).toEqual({
      ok: true,
    });

    const updated = await testPrisma.caseFile.findUniqueOrThrow({ where: CASE_FILE_WHERE });
    expect(updated.comment).toBeNull();
  });

  it("refuse un commentaire trop long", async () => {
    const result = await updateCaseFileDefensePreparationFormAction(
      null,
      commentForm("x".repeat(10001)),
    );

    expect(result).toEqual({ ok: false, error: "Commentaire trop long." });
  });

  it("refuse un dossier hors périmètre", async () => {
    mockGetSession.mockResolvedValue({
      user: { id: "no-scope", isValidated: true, isAdmin: false },
    });

    const result = await updateCaseFileDefensePreparationFormAction(
      null,
      commentForm("À relancer"),
    );

    expect(result).toEqual({ ok: false, error: "Dossier introuvable." });
    const unchanged = await testPrisma.caseFile.findUniqueOrThrow({ where: CASE_FILE_WHERE });
    expect(unchanged.comment).toBeNull();
  });

  it("ne touche pas à la qualification", async () => {
    await updateCaseFileDefensePreparationFormAction(null, commentForm("À relancer"));

    const updated = await testPrisma.caseFile.findUniqueOrThrow({ where: CASE_FILE_WHERE });
    expect(updated.qualificationValidatedAt).toBeNull();
    expect(updated.litigationType).toBeNull();
  });
});
