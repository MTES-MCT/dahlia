"use server";

import { revalidatePath } from "next/cache";
import { type AdminMutationResult, withAdminAction } from "@/app/lib/admin-actions";
import { logAdminAudit } from "@/app/lib/audit-log";
import {
  describePrismaError,
  parsePositiveIntField,
  parseRequiredText,
  type ParseResult,
} from "@/app/lib/form-actions";
import { COURT_FIELD_MAX_LENGTH, type CourtField } from "@/app/lib/jurisdiction-court";
import { prisma } from "@/app/lib/prisma";

export type JurisdictionMutationResult = AdminMutationResult;

const ADMIN_JURISDICTION_PATH = "/admin/jurisdiction";

// Optional memo recipient court fields, trimmed and length-checked.
function parseCourtFields(formData: FormData): ParseResult<{ value: Record<CourtField, string> }> {
  const value = {} as Record<CourtField, string>;
  for (const [field, maxLength] of Object.entries(COURT_FIELD_MAX_LENGTH)) {
    const text = String(formData.get(field) ?? "").trim();
    if (text.length > maxLength) {
      return {
        ok: false,
        error: `Un champ du tribunal destinataire dépasse ${maxLength} caractères.`,
      };
    }
    value[field as CourtField] = text;
  }
  return { ok: true, value };
}

// Department codes picked in the multiple select, deduplicated.
function parseDepartmentCodes(formData: FormData): string[] {
  return [...new Set(formData.getAll("departmentCodes").map((raw) => String(raw).trim()))];
}

// Admins may edit the display name, the memo recipient court and the covered
// departments. shortName is the Telerecours code and must never be changed
// from the UI.
export const updateJurisdictionFormAction = withAdminAction(
  async (admin, _prevState: JurisdictionMutationResult | null, formData: FormData) => {
    const parsedId = parsePositiveIntField(formData, "id", "Identifiant de juridiction manquant.");
    if (!parsedId.ok) return parsedId;

    const parsedName = parseRequiredText(formData, "name", "Le nom est obligatoire.");
    if (!parsedName.ok) return parsedName;

    const parsedCourt = parseCourtFields(formData);
    if (!parsedCourt.ok) return parsedCourt;

    const departmentCodes = parseDepartmentCodes(formData);
    const knownCount = await prisma.department.count({ where: { code: { in: departmentCodes } } });
    if (knownCount !== departmentCodes.length) {
      return { ok: false, error: "Département invalide." };
    }

    const data = { name: parsedName.value, ...parsedCourt.value };

    try {
      // Nested writes run in a single transaction: the links are fully replaced
      // or left untouched.
      await prisma.jurisdiction.update({
        where: { id: parsedId.value },
        data: {
          ...data,
          departments: {
            deleteMany: {},
            create: departmentCodes.map((departmentCode) => ({ departmentCode })),
          },
        },
      });
      logAdminAudit({
        actorId: admin.userId,
        action: "jurisdiction.update",
        target: { id: parsedId.value, ...data, departmentCodes },
      });
      revalidatePath(ADMIN_JURISDICTION_PATH);
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: describePrismaError(error, { P2025: "Juridiction introuvable." }),
      };
    }
  },
);
