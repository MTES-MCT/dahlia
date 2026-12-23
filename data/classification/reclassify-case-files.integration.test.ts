import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { LitigationType, PrismaClient } from "@prisma/client";
import {
  resetTestDatabase,
  setupTestDatabase,
  testPrisma,
} from "@/data/test-support/integration-db";
import { reclassifyCaseFiles, toReclassificationCsv } from "./reclassify-case-files";

const prisma = testPrisma as unknown as PrismaClient;
const OPTIONS = { jurisdiction: "TA034", from: "INJONCTION", to: "REFERE" } as const;
const REFERE_TITLE = "REFERE SUSPENSION DALO - Suspension de l'exécution de la décision";
const CLASSIFIED_AT = new Date("2026-11-01T00:00:00Z");

async function seedCaseFile(
  caseFileNumber: string,
  {
    title = REFERE_TITLE,
    litigationType = "INJONCTION",
    validatedAt = null,
    tracked = true,
  }: {
    title?: string;
    litigationType?: LitigationType;
    validatedAt?: Date | null;
    tracked?: boolean;
  } = {},
): Promise<void> {
  await testPrisma.caseFile.create({
    data: {
      jurisdictionCode: "TA034",
      caseFileNumber,
      title,
      litigationType,
      qualificationValidatedAt: validatedAt,
      jurisdictionId: 1,
      lastStatusId: 9,
      lastStatusDate: CLASSIFIED_AT,
    },
  });
  if (!tracked) return;
  await testPrisma.fieldChange.create({
    data: {
      jurisdictionCode: "TA034",
      model: "CaseFile",
      modelId: caseFileNumber,
      field: "litigationType",
      newValue: "INJONCTION",
      origin: "situation-execution-jugement",
      changedAt: CLASSIFIED_AT,
    },
  });
}

async function litigationTypes(): Promise<Record<string, LitigationType | null>> {
  const rows = await testPrisma.caseFile.findMany();
  return Object.fromEntries(rows.map((row) => [row.caseFileNumber, row.litigationType]));
}

describe("reclassifyCaseFiles (integration)", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  beforeEach(async () => {
    await resetTestDatabase();
    await testPrisma.status.create({
      data: { id: 9, label: "Terminé", category: "CLOSED", groupId: 3 },
    });
    await testPrisma.jurisdiction.create({
      data: { id: 1, shortName: "TA034", name: "Montpellier", jurisdictionCode: "TA034" },
    });
  });

  it("corrects a case file only a rule has written, and records the change", async () => {
    await seedCaseFile("1");

    await reclassifyCaseFiles(prisma, OPTIONS);

    expect(await litigationTypes()).toEqual({ "1": "REFERE" });
    expect(
      await testPrisma.fieldChange.findFirst({ where: { modelId: "1" }, orderBy: { id: "desc" } }),
    ).toMatchObject({
      field: "litigationType",
      previousValue: "INJONCTION",
      newValue: "REFERE",
      origin: "litigation-refere",
    });
  });

  it("reports the correction without writing it in dry-run", async () => {
    await seedCaseFile("1");

    const stats = await reclassifyCaseFiles(prisma, { ...OPTIONS, dryRun: true });

    expect(stats.caseFiles).toMatchObject([{ caseFileNumber: "1", heldBack: null }]);
    expect(await litigationTypes()).toEqual({ "1": "INJONCTION" });
    expect(await testPrisma.fieldChange.count()).toBe(1);
  });

  it("holds back a case file whose value no rule is known to have written", async () => {
    await seedCaseFile("1", { tracked: false });

    const stats = await reclassifyCaseFiles(prisma, OPTIONS);

    expect(stats.caseFiles).toMatchObject([{ caseFileNumber: "1", heldBack: "untracked" }]);
    expect(await litigationTypes()).toEqual({ "1": "INJONCTION" });
    expect(toReclassificationCsv(stats)).toContain("INJONCTION,REFERE,origine inconnue");
  });

  it("holds back a case file an agent validated after the rule", async () => {
    await seedCaseFile("1", { validatedAt: new Date("2026-11-02T00:00:00Z") });
    await seedCaseFile("2", { validatedAt: CLASSIFIED_AT });

    const stats = await reclassifyCaseFiles(prisma, OPTIONS);

    expect(stats.caseFiles).toMatchObject([
      { caseFileNumber: "1", heldBack: "validated" },
      { caseFileNumber: "2", heldBack: "validated" },
    ]);
    expect(await litigationTypes()).toEqual({ "1": "INJONCTION", "2": "INJONCTION" });
  });

  it("corrects a case file validated before the rule wrote the value", async () => {
    await seedCaseFile("1", { validatedAt: new Date("2026-10-20T00:00:00Z") });

    await reclassifyCaseFiles(prisma, OPTIONS);

    expect(await litigationTypes()).toEqual({ "1": "REFERE" });
  });

  it("holds back a value that differs from the last one a rule wrote", async () => {
    await seedCaseFile("1");
    await testPrisma.fieldChange.updateMany({ data: { newValue: "INDEMNITAIRE" } });

    const stats = await reclassifyCaseFiles(prisma, OPTIONS);

    expect(stats.caseFiles).toMatchObject([{ caseFileNumber: "1", heldBack: "untracked" }]);
    expect(await litigationTypes()).toEqual({ "1": "INJONCTION" });
  });

  it("finds nothing left to correct on a second run", async () => {
    await seedCaseFile("1");

    await reclassifyCaseFiles(prisma, OPTIONS);
    const stats = await reclassifyCaseFiles(prisma, OPTIONS);

    expect(stats).toMatchObject({ scanned: 0, caseFiles: [] });
  });

  it("ignores real injonctions and case files of another type", async () => {
    await seedCaseFile("1", { title: "DALO - Demande d'exécution du jugement" });
    await seedCaseFile("2", { litigationType: "INDEMNITAIRE" });

    const stats = await reclassifyCaseFiles(prisma, OPTIONS);

    expect(stats).toMatchObject({ scanned: 1, caseFiles: [] });
    expect(await litigationTypes()).toEqual({ "1": "INJONCTION", "2": "INDEMNITAIRE" });
  });
});
