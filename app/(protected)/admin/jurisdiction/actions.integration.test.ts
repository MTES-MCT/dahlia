import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";

vi.mock("@/app/lib/prisma", async () => {
  const { testPrisma } = await import("@/data/test-support/integration-db");
  return { prisma: testPrisma };
});

vi.mock("@/app/lib/auth", () => ({
  auth: {
    api: {
      getSession: vi.fn(async () => ({
        user: { id: "admin-integration", isAdmin: true, isValidated: true },
      })),
    },
  },
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

import { updateJurisdictionFormAction } from "./actions";
import { fetchDepartmentOptions } from "@/app/lib/data/jurisdictions";
import {
  setupTestDatabase,
  resetTestDatabase,
  testPrisma,
} from "@/data/test-support/integration-db";

async function createJurisdiction(shortName: string): Promise<number> {
  const { id } = await testPrisma.jurisdiction.create({
    data: { name: shortName, shortName, jurisdictionCode: "TA069" },
  });
  return id;
}

function saveDepartments(id: number, departmentCodes: string[]) {
  const formData = new FormData();
  formData.set("id", String(id));
  formData.set("name", "Lyon");
  for (const code of departmentCodes) formData.append("departmentCodes", code);
  return updateJurisdictionFormAction(null, formData);
}

async function coveringJurisdictions(code: string): Promise<string[] | undefined> {
  const options = await fetchDepartmentOptions();
  return options.find((option) => option.code === code)?.jurisdictionShortNames;
}

describe("jurisdiction departments (integration)", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  beforeEach(async () => {
    await resetTestDatabase();
    // Seeded by migration, but a test database may have been truncated since.
    await testPrisma.department.createMany({
      data: [
        { code: "01", name: "Ain" },
        { code: "69", name: "Rhône" },
      ],
      skipDuplicates: true,
    });
  });

  it("accepte un département déjà couvert par une autre juridiction", async () => {
    const lyon = await createJurisdiction("TA069");
    const lyonBis = await createJurisdiction("TA069bis");

    expect(await saveDepartments(lyon, ["01", "69"])).toEqual({ ok: true });
    expect(await saveDepartments(lyonBis, ["69"])).toEqual({ ok: true });
    expect(await coveringJurisdictions("69")).toEqual(["TA069", "TA069bis"]);

    // Keeping "01" and removing "69" only affects the edited jurisdiction.
    expect(await saveDepartments(lyon, ["01"])).toEqual({ ok: true });
    expect(await coveringJurisdictions("01")).toEqual(["TA069"]);
    expect(await coveringJurisdictions("69")).toEqual(["TA069bis"]);
  });
});
