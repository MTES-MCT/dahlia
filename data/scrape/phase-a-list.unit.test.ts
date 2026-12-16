import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockDeep, type DeepMockProxy } from "vitest-mock-extended";
import type { PrismaClient } from "@prisma/client";
import { findAbsentFromPhaseAList, phaseA, reconcileAbsentWithAll } from "./phase-a-list";
import type { Args, ScrapeDeps } from "./pipeline";
import { fakeTelerecoursClient } from "../test-support/fake-client";
import { caseFileFixture, page } from "../test-support/fixtures";

const baseArgs: Args = {
  jurisdiction: "TA069",
  page: 0,
  size: 30,
  all: false,
  legalEntityDivisionIds: [2488],
  anonymize: true,
  enrich: "ongoing",
  updatePieceName: false,
  forceUpdatePieceName: false,
  force: false,
  classify: false,
  classifyOverwrite: false,
  documentIa: false,
  forceDocumentIa: false,
};

function makeDeps(
  prisma: DeepMockProxy<PrismaClient>,
  client = fakeTelerecoursClient(),
): ScrapeDeps {
  return { prisma, client, rateLimitMs: 0 };
}

describe("phaseA", () => {
  let prisma: DeepMockProxy<PrismaClient>;

  beforeEach(() => {
    prisma = mockDeep<PrismaClient>();
    prisma.jurisdiction.upsert.mockResolvedValue({
      id: 1,
      name: "",
      shortName: "TA069",
      jurisdictionCode: "TA069",
      courtName: "",
      courtPresidency: "",
      courtAddress: "",
    });
    // Silence the script's progress logs during tests.
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("upserts every listed case file and returns them as seen", async () => {
    const client = fakeTelerecoursClient({
      getCaseFiles: vi
        .fn()
        .mockResolvedValue(page([caseFileFixture({ caseFileNumber: "TA069-001" })])),
    });

    const res = await phaseA(baseArgs, makeDeps(prisma, client));

    expect(res).toMatchObject({ processed: 1, upserted: 1, seen: ["TA069-001"] });
    expect(prisma.caseFile.upsert).toHaveBeenCalledOnce();
    // Without --all, phase A restricts the list to the INPROGRESS status groups.
    expect(client.getInProgressStatusGroupIds).toHaveBeenCalledWith("TA069");
  });

  it("tags every upserted case file with the scraped jurisdiction", async () => {
    prisma.jurisdiction.upsert.mockResolvedValue({
      id: 42,
      name: "",
      shortName: "TA075",
      jurisdictionCode: "TA075",
      courtName: "",
      courtPresidency: "",
      courtAddress: "",
    });
    const client = fakeTelerecoursClient({
      getCaseFiles: vi
        .fn()
        .mockResolvedValue(page([caseFileFixture({ caseFileNumber: "TA075-001" })])),
    });

    await phaseA({ ...baseArgs, jurisdiction: "TA075" }, makeDeps(prisma, client));

    // The jurisdiction row is resolved once per run, keyed on its Dahlia
    // instance code, and left with an empty name (edited manually later).
    expect(prisma.jurisdiction.upsert).toHaveBeenCalledExactlyOnceWith({
      where: { shortName: "TA075" },
      update: {},
      create: { shortName: "TA075", jurisdictionCode: "TA075" },
    });
    expect(prisma.caseFile.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ jurisdictionId: 42, jurisdictionCode: "TA075" }),
        update: expect.objectContaining({ jurisdictionId: 42 }),
      }),
    );
  });

  it("skips a case file missing a required field without failing the run", async () => {
    const client = fakeTelerecoursClient({
      getCaseFiles: vi
        .fn()
        .mockResolvedValue(
          page([caseFileFixture({ caseFileNumber: "TA069-002", mainClaimant: undefined })]),
        ),
    });

    const res = await phaseA(baseArgs, makeDeps(prisma, client));

    // Still "seen" (it exists in Telerecours) but not upserted.
    expect(res).toMatchObject({ processed: 1, upserted: 0, seen: ["TA069-002"] });
    expect(prisma.caseFile.upsert).not.toHaveBeenCalled();
  });

  it("walks every page until totalPages is reached", async () => {
    const getCaseFiles = vi
      .fn()
      .mockResolvedValueOnce(page([caseFileFixture({ caseFileNumber: "A" })], 2, 0))
      .mockResolvedValueOnce(page([caseFileFixture({ caseFileNumber: "B" })], 2, 1));
    const client = fakeTelerecoursClient({ getCaseFiles });

    const res = await phaseA(baseArgs, makeDeps(prisma, client));

    expect(getCaseFiles).toHaveBeenCalledTimes(2);
    expect(res.seen.sort()).toEqual(["A", "B"]);
  });

  it("skips a list page that still fails after retries and continues", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const getCaseFiles = vi
      .fn()
      .mockResolvedValueOnce(page([caseFileFixture({ caseFileNumber: "A" })], 3, 0))
      .mockRejectedValueOnce(
        new Error(
          "GET https://administrations.telerecours.fr/api/case-file?page=1&size=30 → 500 Internal Server Error",
        ),
      )
      .mockResolvedValueOnce(page([caseFileFixture({ caseFileNumber: "C" })], 3, 2));
    const client = fakeTelerecoursClient({ getCaseFiles });

    const res = await phaseA(baseArgs, makeDeps(prisma, client));

    expect(getCaseFiles).toHaveBeenCalledTimes(3);
    expect(getCaseFiles).toHaveBeenNthCalledWith(
      2,
      "TA069",
      1,
      30,
      undefined,
      expect.anything(),
      [2488],
    );
    expect(getCaseFiles).toHaveBeenNthCalledWith(
      3,
      "TA069",
      2,
      30,
      undefined,
      expect.anything(),
      [2488],
    );
    expect(res.failedPages).toEqual([1]);
    expect(res.seen.sort()).toEqual(["A", "C"]);
    expect(res.processed).toBe(2);
  });

  it("still aborts the run on a non-retriable list error", async () => {
    const getCaseFiles = vi
      .fn()
      .mockResolvedValueOnce(page([caseFileFixture({ caseFileNumber: "A" })], 3, 0))
      .mockRejectedValueOnce(
        new Error(
          "GET https://administrations.telerecours.fr/api/case-file?page=1&size=30 failed: 400 Bad Request",
        ),
      );
    const client = fakeTelerecoursClient({ getCaseFiles });

    await expect(phaseA(baseArgs, makeDeps(prisma, client))).rejects.toThrow(/400 Bad Request/);
    expect(getCaseFiles).toHaveBeenCalledTimes(2);
  });

  it("passes --all by skipping the INPROGRESS status filter", async () => {
    const client = fakeTelerecoursClient({
      getCaseFiles: vi.fn().mockResolvedValue(page([caseFileFixture()])),
    });

    await phaseA({ ...baseArgs, all: true }, makeDeps(prisma, client));

    expect(client.getInProgressStatusGroupIds).not.toHaveBeenCalled();
    // statusGroupIds argument (5th) must be undefined when --all.
    expect(client.getCaseFiles).toHaveBeenCalledWith("TA069", 0, 30, undefined, undefined, [2488]);
  });
});

describe("findAbsentFromPhaseAList", () => {
  it("lists case files in perimeter but absent from the seen list", async () => {
    const prisma = mockDeep<PrismaClient>();
    prisma.caseFile.findMany.mockResolvedValue([
      { caseFileNumber: "X" },
      { caseFileNumber: "Y" },
    ] as never);

    const absent = await findAbsentFromPhaseAList(baseArgs, ["A", "B"], makeDeps(prisma));

    expect(absent).toEqual(["X", "Y"]);
    const findWhere = prisma.caseFile.findMany.mock.calls[0]![0]!.where!;
    expect(findWhere).toMatchObject({
      caseFileNumber: { notIn: ["A", "B"] },
      assignedToLegalEntityDivisionId: { in: [2488] },
      jurisdiction: { shortName: "TA069" },
      isDeleted: false,
    });
  });

  it("still excludes closed dossiers when not using --all", async () => {
    const prisma = mockDeep<PrismaClient>();
    prisma.caseFile.findMany.mockResolvedValue([]);

    await findAbsentFromPhaseAList({ ...baseArgs, enrich: "all" }, ["A"], makeDeps(prisma));

    const findWhere = prisma.caseFile.findMany.mock.calls[0]![0]!.where!;
    expect(findWhere).toMatchObject({
      lastStatus: { label: { notIn: ["Terminé"] } },
      jurisdiction: { shortName: "TA069" },
      isDeleted: false,
    });
  });
});

describe("reconcileAbsentWithAll", () => {
  it("soft-deletes absent case files when --all", async () => {
    const prisma = mockDeep<PrismaClient>();
    vi.spyOn(console, "log").mockImplementation(() => {});
    prisma.caseFile.findMany.mockResolvedValue([{ caseFileNumber: "B" }] as never);
    prisma.caseFile.updateMany.mockResolvedValue({ count: 1 });

    const count = await reconcileAbsentWithAll(
      { ...baseArgs, all: true, jurisdiction: "TA069bis", legalEntityDivisionIds: [] },
      ["A"],
      makeDeps(prisma),
    );

    expect(count).toBe(1);
    const where = prisma.caseFile.updateMany.mock.calls[0]![0]!.where!;
    expect(where).toEqual({
      caseFileNumber: { in: ["B"] },
      jurisdiction: { shortName: "TA069bis" },
      isDeleted: false,
    });
  });
});
