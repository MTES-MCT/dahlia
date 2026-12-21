import { describe, it, expect, beforeEach, vi } from "vitest";
import { fetchDefenseBriefDepartmentDetail } from "./defense-brief-settings";
import { prisma } from "@/app/lib/prisma";

vi.mock("@/app/lib/prisma", () => ({
  prisma: {
    department: {
      findUnique: vi.fn(),
    },
  },
}));

const mockedFindUnique = vi.mocked(prisma.department.findUnique);

const COURT = {
  shortName: "TA069",
  courtName: "Tribunal administratif de Lyon",
  courtPresidency: "Madame la Présidente du tribunal",
  courtAddress: "184 rue Duguesclin\n69433 Lyon Cedex 03",
};

const SETTINGS = {
  prefectCivility: "MADAME" as const,
  prefectDesignation: "Préfète\ndu Rhône",
  issuingDirection: "DDETS" as const,
  issuingDirectionOther: "",
  directionAddress: "8-10 rue du Nord",
  directionEmail: "ddets@rhone.gouv.fr",
  directionPhone: "04 87 76 73 73",
  updatedAt: new Date("2026-12-09T10:00:00Z"),
};

describe("fetchDefenseBriefDepartmentDetail", () => {
  beforeEach(() => vi.clearAllMocks());

  it("renvoie le tribunal et la configuration avec le nom de son auteur", async () => {
    mockedFindUnique.mockResolvedValue({
      code: "69",
      name: "Rhône",
      jurisdictions: [{ jurisdiction: COURT }],
      defenseBriefSettings: { ...SETTINGS, updatedBy: { name: "Admin" } },
    } as never);

    const { updatedAt, ...settings } = SETTINGS;
    expect(await fetchDefenseBriefDepartmentDetail("69")).toEqual({
      code: "69",
      name: "Rhône",
      courts: [COURT],
      settings: { ...settings, updatedAt, updatedByName: "Admin" },
    });
  });

  it("renvoie null pour un département sans juridiction", async () => {
    mockedFindUnique.mockResolvedValue({
      code: "01",
      name: "Ain",
      jurisdictions: [],
      defenseBriefSettings: null,
    } as never);

    expect(await fetchDefenseBriefDepartmentDetail("01")).toBeNull();
  });

  it("renvoie null pour un département inconnu", async () => {
    mockedFindUnique.mockResolvedValue(null);

    expect(await fetchDefenseBriefDepartmentDetail("zz")).toBeNull();
  });
});
