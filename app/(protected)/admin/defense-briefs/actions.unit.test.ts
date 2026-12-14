import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import { saveDefenseBriefSettingsFormAction } from "./actions";

const mockGetSession = vi.fn();
const mockRevalidatePath = vi.fn();
const mockDepartmentFindUnique = vi.fn();
const mockSettingsUpsert = vi.fn();
const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

vi.mock("@/app/lib/auth", () => ({
  auth: { api: { getSession: (...args: unknown[]) => mockGetSession(...args) } },
}));

vi.mock("@/app/lib/prisma", () => ({
  prisma: {
    department: { findUnique: (...args: unknown[]) => mockDepartmentFindUnique(...args) },
    defenseBriefSettings: { upsert: (...args: unknown[]) => mockSettingsUpsert(...args) },
  },
}));

vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

const SETTINGS = {
  prefectCivility: "MADAME",
  prefectDesignation: "Préfète\ndu Rhône",
  issuingDirection: "DDETS",
  issuingDirectionOther: "",
  directionAddress: "8-10 rue du Nord",
  directionEmail: "ddets@rhone.gouv.fr",
  directionPhone: "04 87 76 73 73",
};

function buildFormData(overrides: Record<string, string> = {}): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries({ departmentCode: "69", ...SETTINGS, ...overrides })) {
    formData.set(key, value);
  }
  return formData;
}

function mockAdminSession(userId = "admin-1") {
  mockGetSession.mockResolvedValue({ user: { id: userId, isAdmin: true, isValidated: true } });
}

describe("saveDefenseBriefSettingsFormAction", () => {
  afterAll(() => {
    infoSpy.mockRestore();
    errorSpy.mockRestore();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockDepartmentFindUnique.mockResolvedValue({ _count: { jurisdictions: 2 } });
    mockSettingsUpsert.mockResolvedValue({ departmentCode: "69" });
  });

  it("refuse les non-administrateurs", async () => {
    mockGetSession.mockResolvedValue({ user: { id: "u1", isAdmin: false, isValidated: true } });

    expect(await saveDefenseBriefSettingsFormAction(null, buildFormData())).toEqual({
      ok: false,
      error: "Accès réservé aux administrateurs.",
    });
    expect(mockSettingsUpsert).not.toHaveBeenCalled();
  });

  it("renvoie l'erreur du parseur sans lire la base", async () => {
    mockAdminSession();

    expect(
      await saveDefenseBriefSettingsFormAction(null, buildFormData({ prefectDesignation: "" })),
    ).toEqual({ ok: false, error: "La désignation du préfet ou de la préfète est obligatoire." });
    expect(mockDepartmentFindUnique).not.toHaveBeenCalled();
  });

  it("refuse un département inexistant", async () => {
    mockAdminSession();
    mockDepartmentFindUnique.mockResolvedValue(null);

    expect(await saveDefenseBriefSettingsFormAction(null, buildFormData())).toEqual({
      ok: false,
      error: "Département introuvable.",
    });
    expect(mockSettingsUpsert).not.toHaveBeenCalled();
  });

  it("refuse un département non rattaché à une juridiction", async () => {
    mockAdminSession();
    mockDepartmentFindUnique.mockResolvedValue({ _count: { jurisdictions: 0 } });

    expect(await saveDefenseBriefSettingsFormAction(null, buildFormData())).toEqual({
      ok: false,
      error: "Ce département n'est rattaché à aucune juridiction.",
    });
    expect(mockSettingsUpsert).not.toHaveBeenCalled();
  });

  it("enregistre la configuration avec l'auteur, journalise et revalide", async () => {
    mockAdminSession("admin-1");

    expect(await saveDefenseBriefSettingsFormAction(null, buildFormData())).toEqual({ ok: true });

    expect(mockDepartmentFindUnique).toHaveBeenCalledWith({
      where: { code: "69" },
      select: { _count: { select: { jurisdictions: true } } },
    });
    const data = { ...SETTINGS, updatedById: "admin-1" };
    expect(mockSettingsUpsert).toHaveBeenCalledWith({
      where: { departmentCode: "69" },
      create: { departmentCode: "69", ...data },
      update: data,
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/defense-briefs");
    const audit = JSON.parse(infoSpy.mock.calls.at(-1)?.[0] as string);
    expect(audit).toMatchObject({
      actorId: "admin-1",
      action: "defenseBriefSettings.upsert",
      target: { departmentCode: "69" },
    });
  });

  it("renvoie une erreur générique si l'écriture échoue", async () => {
    mockAdminSession();
    mockSettingsUpsert.mockRejectedValue(new Error("db down"));

    const result = await saveDefenseBriefSettingsFormAction(null, buildFormData());

    expect(result.ok).toBe(false);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});
