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

type SelectedDepartment = { code: string; jurisdictionId: number | null };

// Thrown inside the transaction when a selected department was claimed by
// another jurisdiction after the pre-check, to roll the whole update back.
class DepartmentClaimedError extends Error {}

// Decides what happens when a selected department is already linked to
// another jurisdiction. Returns an error message to reject the update, or
// null to let the update link the departments to this jurisdiction.
function findDepartmentConflict(
  jurisdictionId: number,
  selected: SelectedDepartment[],
): string | null {
  const departmentsInAnotherJurisdiction = selected.filter((department) => {
    if (department.jurisdictionId !== null && department.jurisdictionId !== jurisdictionId) {
      return true;
    }
    return false;
  });

  if (departmentsInAnotherJurisdiction.length === 0) return null;
  if (departmentsInAnotherJurisdiction.length === 1) {
    return `Le département ${departmentsInAnotherJurisdiction[0].code} est déjà assigné à une autre juridiction.`;
  }
  return `Les départements ${departmentsInAnotherJurisdiction.map((department) => department.code).join(", ")} sont déjà assignés à une autre juridiction.`;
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
    const selected = await prisma.department.findMany({
      where: { code: { in: departmentCodes } },
      select: { code: true, jurisdictionId: true },
    });
    if (selected.length !== departmentCodes.length) {
      return { ok: false, error: "Département invalide." };
    }
    const conflict = findDepartmentConflict(parsedId.value, selected);
    if (conflict) return { ok: false, error: conflict };

    const data = { name: parsedName.value, ...parsedCourt.value };

    try {
      const jurisdictionId = parsedId.value;
      await prisma.$transaction(async (tx) => {
        await tx.jurisdiction.update({ where: { id: jurisdictionId }, data });
        // The ownership filter is re-evaluated under the row lock, so a
        // department claimed concurrently by another jurisdiction is not
        // counted and the transaction rolls back.
        const claimed = await tx.department.updateMany({
          where: {
            code: { in: departmentCodes },
            OR: [{ jurisdictionId: null }, { jurisdictionId }],
          },
          data: { jurisdictionId },
        });
        if (claimed.count !== departmentCodes.length) throw new DepartmentClaimedError();
        await tx.department.updateMany({
          where: { jurisdictionId, code: { notIn: departmentCodes } },
          data: { jurisdictionId: null },
        });
      });
      logAdminAudit({
        actorId: admin.userId,
        action: "jurisdiction.update",
        target: { id: parsedId.value, ...data, departmentCodes },
      });
      revalidatePath(ADMIN_JURISDICTION_PATH);
      return { ok: true };
    } catch (error) {
      if (error instanceof DepartmentClaimedError) {
        return {
          ok: false,
          error:
            "Un département sélectionné vient d'être rattaché à une autre juridiction. Rechargez la page.",
        };
      }
      return {
        ok: false,
        error: describePrismaError(error, { P2025: "Juridiction introuvable." }),
      };
    }
  },
);
