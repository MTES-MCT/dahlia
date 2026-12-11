import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { updateJurisdictionFormAction } from "./actions";

const mockGetSession = vi.fn();
const mockRevalidatePath = vi.fn();
const mockJurisdictionUpdate = vi.fn();
const mockDepartmentFindMany = vi.fn();
const mockDepartmentUpdateMany = vi.fn();
const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

vi.mock("@/app/lib/auth", () => ({
  auth: {
    api: {
      getSession: (...args: unknown[]) => mockGetSession(...args),
    },
  },
}));

vi.mock("@/app/lib/prisma", () => ({
  prisma: {
    jurisdiction: {
      update: (...args: unknown[]) => mockJurisdictionUpdate(...args),
    },
    department: {
      findMany: (...args: unknown[]) => mockDepartmentFindMany(...args),
    },
    // Interactive transaction: run the callback against the same mocks.
    $transaction: (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        jurisdiction: { update: (...args: unknown[]) => mockJurisdictionUpdate(...args) },
        department: { updateMany: (...args: unknown[]) => mockDepartmentUpdateMany(...args) },
      }),
  },
}));

vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

function buildFormData(fields: Record<string, string>, departmentCodes: string[] = []): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  for (const code of departmentCodes) {
    formData.append("departmentCodes", code);
  }
  return formData;
}

function mockAdminSession(userId = "admin-1") {
  mockGetSession.mockResolvedValue({
    user: { id: userId, isAdmin: true, isValidated: true },
  });
}

function auditEvents(): Array<{
  action: string;
  actorId: string;
  target: Record<string, unknown>;
}> {
  return infoSpy.mock.calls
    .map((call) => call[0])
    .filter((line): line is string => typeof line === "string")
    .map((line) => JSON.parse(line));
}

describe("admin jurisdiction actions", () => {
  afterAll(() => {
    infoSpy.mockRestore();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockDepartmentFindMany.mockResolvedValue([]);
    mockDepartmentUpdateMany.mockResolvedValue({ count: 0 });
  });

  describe("updateJurisdictionFormAction", () => {
    it("refuse les non-administrateurs", async () => {
      mockGetSession.mockResolvedValue({ user: { id: "u1", isAdmin: false } });

      const result = await updateJurisdictionFormAction(
        null,
        buildFormData({ id: "1", name: "Tribunal administratif de Lyon" }),
      );

      expect(result).toEqual({ ok: false, error: "Accès réservé aux administrateurs." });
      expect(mockJurisdictionUpdate).not.toHaveBeenCalled();
    });

    it("exige un identifiant valide", async () => {
      mockAdminSession();

      expect(await updateJurisdictionFormAction(null, buildFormData({ name: "Lyon" }))).toEqual({
        ok: false,
        error: "Identifiant de juridiction manquant.",
      });
      expect(
        await updateJurisdictionFormAction(null, buildFormData({ id: "abc", name: "Lyon" })),
      ).toEqual({
        ok: false,
        error: "Identifiant de juridiction manquant.",
      });
    });

    it("exige un nom non vide", async () => {
      mockAdminSession();

      expect(
        await updateJurisdictionFormAction(null, buildFormData({ id: "1", name: "  " })),
      ).toEqual({
        ok: false,
        error: "Le nom est obligatoire.",
      });
      expect(mockJurisdictionUpdate).not.toHaveBeenCalled();
    });

    it("met à jour le nom sans tribunal destinataire ni département", async () => {
      mockAdminSession();
      mockJurisdictionUpdate.mockResolvedValue({ id: 1 });

      const result = await updateJurisdictionFormAction(
        null,
        buildFormData({ id: "1", name: "  Tribunal administratif de Lyon  " }),
      );

      expect(result).toEqual({ ok: true });
      expect(mockJurisdictionUpdate).toHaveBeenCalledWith({
        where: { id: 1 },
        data: {
          name: "Tribunal administratif de Lyon",
          courtName: "",
          courtPresidency: "",
          courtAddress: "",
        },
      });
      expect(mockDepartmentUpdateMany).toHaveBeenLastCalledWith({
        where: { jurisdictionId: 1, code: { notIn: [] } },
        data: { jurisdictionId: null },
      });
      expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/jurisdiction");
      expect(auditEvents()).toEqual([
        expect.objectContaining({
          actorId: "admin-1",
          action: "jurisdiction.update",
          target: expect.objectContaining({ id: 1, name: "Tribunal administratif de Lyon" }),
        }),
      ]);
    });

    it("enregistre le tribunal destinataire et les départements", async () => {
      mockAdminSession();
      mockJurisdictionUpdate.mockResolvedValue({ id: 1 });
      mockDepartmentFindMany.mockResolvedValue([
        { code: "69", jurisdictionId: 1 },
        { code: "01", jurisdictionId: null },
      ]);
      mockDepartmentUpdateMany.mockResolvedValueOnce({ count: 2 });

      const result = await updateJurisdictionFormAction(
        null,
        buildFormData(
          {
            id: "1",
            name: "Lyon",
            courtName: " Tribunal administratif de Lyon ",
            courtPresidency: "Madame la Présidente du tribunal",
            courtAddress: "184 rue Duguesclin\n69433 Lyon Cedex 03",
          },
          ["69", "01", "69"],
        ),
      );

      expect(result).toEqual({ ok: true });
      expect(mockJurisdictionUpdate).toHaveBeenCalledWith({
        where: { id: 1 },
        data: {
          name: "Lyon",
          courtName: "Tribunal administratif de Lyon",
          courtPresidency: "Madame la Présidente du tribunal",
          courtAddress: "184 rue Duguesclin\n69433 Lyon Cedex 03",
        },
      });
      expect(mockDepartmentUpdateMany).toHaveBeenNthCalledWith(1, {
        where: {
          code: { in: ["69", "01"] },
          OR: [{ jurisdictionId: null }, { jurisdictionId: 1 }],
        },
        data: { jurisdictionId: 1 },
      });
      expect(mockDepartmentUpdateMany).toHaveBeenNthCalledWith(2, {
        where: { jurisdictionId: 1, code: { notIn: ["69", "01"] } },
        data: { jurisdictionId: null },
      });
    });

    it("annule si un département est rattaché ailleurs entre contrôle et écriture", async () => {
      mockAdminSession();
      mockJurisdictionUpdate.mockResolvedValue({ id: 1 });
      mockDepartmentFindMany.mockResolvedValue([{ code: "69", jurisdictionId: null }]);
      // Claimed concurrently: the guarded update matches no row.
      mockDepartmentUpdateMany.mockResolvedValueOnce({ count: 0 });

      const result = await updateJurisdictionFormAction(
        null,
        buildFormData({ id: "1", name: "Lyon" }, ["69"]),
      );

      expect(result).toEqual({
        ok: false,
        error:
          "Un département sélectionné vient d'être rattaché à une autre juridiction. Rechargez la page.",
      });
      expect(mockDepartmentUpdateMany).toHaveBeenCalledTimes(1);
      expect(auditEvents()).toEqual([]);
    });

    it("refuse un champ du tribunal destinataire trop long", async () => {
      mockAdminSession();

      const result = await updateJurisdictionFormAction(
        null,
        buildFormData({ id: "1", name: "Lyon", courtAddress: "a".repeat(501) }),
      );

      expect(result).toEqual({
        ok: false,
        error: "Un champ du tribunal destinataire dépasse 500 caractères.",
      });
      expect(mockJurisdictionUpdate).not.toHaveBeenCalled();
    });

    it("refuse un code de département inconnu", async () => {
      mockAdminSession();
      mockDepartmentFindMany.mockResolvedValue([{ code: "69", jurisdictionId: null }]);

      const result = await updateJurisdictionFormAction(
        null,
        buildFormData({ id: "1", name: "Lyon" }, ["69", "999"]),
      );

      expect(result).toEqual({ ok: false, error: "Département invalide." });
      expect(mockJurisdictionUpdate).not.toHaveBeenCalled();
    });

    it("refuse un département déjà rattaché à une autre juridiction", async () => {
      mockAdminSession();
      mockDepartmentFindMany.mockResolvedValue([
        { code: "69", jurisdictionId: 2 },
        { code: "01", jurisdictionId: 1 },
      ]);

      const result = await updateJurisdictionFormAction(
        null,
        buildFormData({ id: "1", name: "Lyon" }, ["69", "01"]),
      );

      expect(result).toEqual({ ok: false, error: expect.stringContaining("69") });
      expect(result).toEqual({ ok: false, error: expect.not.stringContaining("01") });
      expect(mockJurisdictionUpdate).not.toHaveBeenCalled();
      expect(auditEvents()).toEqual([]);
    });

    it("signale une juridiction introuvable", async () => {
      mockAdminSession();
      mockJurisdictionUpdate.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError("Not found", {
          code: "P2025",
          clientVersion: "test",
        }),
      );

      const result = await updateJurisdictionFormAction(
        null,
        buildFormData({ id: "99", name: "Inconnue" }),
      );

      expect(result).toEqual({ ok: false, error: "Juridiction introuvable." });
      expect(auditEvents()).toEqual([]);
    });
  });
});
