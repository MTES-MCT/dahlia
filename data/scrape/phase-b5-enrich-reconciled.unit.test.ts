import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockDeep, type DeepMockProxy } from "vitest-mock-extended";
import type { PrismaClient } from "@prisma/client";
import { phaseB5 } from "./phase-b5-enrich-reconciled";
import type { Args, ScrapeDeps } from "./pipeline";
import { fakeTelerecoursClient } from "../test-support/fake-client";

const baseArgs: Args = {
  jurisdiction: "TA069",
  page: 0,
  size: 30,
  all: false,
  legalEntityDivisionIds: [],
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

vi.mock("../persistence/enrich-case-file", () => ({
  enrichCaseFile: vi.fn().mockResolvedValue(undefined),
}));

import { enrichCaseFile } from "../persistence/enrich-case-file";

function makeDeps(
  prisma: DeepMockProxy<PrismaClient>,
  client = fakeTelerecoursClient(),
): ScrapeDeps {
  return { prisma, client, rateLimitMs: 0 };
}

describe("phaseB5", () => {
  let prisma: DeepMockProxy<PrismaClient>;

  beforeEach(() => {
    prisma = mockDeep<PrismaClient>();
    prisma.caseFile.updateMany.mockResolvedValue({ count: 1 });
    vi.mocked(enrichCaseFile).mockClear();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("does nothing when the absent list is empty", async () => {
    const result = await phaseB5(baseArgs, [], makeDeps(prisma));

    expect(result).toEqual({ enriched: 0, failed: 0, softDeleted: 0 });
    expect(enrichCaseFile).not.toHaveBeenCalled();
  });

  it("enriches absent case files and leaves them visible on success", async () => {
    const result = await phaseB5(baseArgs, ["TA069-001"], makeDeps(prisma));

    expect(result).toEqual({ enriched: 1, failed: 0, softDeleted: 0 });
    expect(enrichCaseFile).toHaveBeenCalledOnce();
    expect(prisma.caseFile.updateMany).not.toHaveBeenCalled();
    expect(prisma.caseFile.update).not.toHaveBeenCalled();
  });

  it("soft-deletes when enrichment fails with a Telerecours 4xx", async () => {
    vi.mocked(enrichCaseFile).mockRejectedValueOnce(
      new Error(
        "GET https://administrations.telerecours.fr/api/case-file/TA069-404 failed: 404 Not Found",
      ),
    );

    const result = await phaseB5(baseArgs, ["TA069-404"], makeDeps(prisma));

    expect(result).toEqual({ enriched: 0, failed: 1, softDeleted: 1 });
    expect(prisma.caseFile.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          caseFileNumber: { in: ["TA069-404"] },
        }),
        data: expect.objectContaining({ isDeleted: true }),
      }),
    );
  });

  it("does not soft-delete when enrichment fails with a 5xx", async () => {
    vi.mocked(enrichCaseFile).mockRejectedValueOnce(
      new Error("GET https://administrations.telerecours.fr/api/case-file/TA069-001 → 503"),
    );

    const result = await phaseB5(baseArgs, ["TA069-001"], makeDeps(prisma));

    expect(result).toEqual({ enriched: 0, failed: 1, softDeleted: 0 });
    expect(prisma.caseFile.updateMany).not.toHaveBeenCalled();
  });
});
