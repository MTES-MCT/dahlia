"use server";

import { revalidatePath } from "next/cache";
import { type AdminMutationResult, withAdminAction } from "@/app/lib/admin-actions";
import { logAdminAudit } from "@/app/lib/audit-log";
import {
  describePrismaError,
  parsePositiveIntField,
  parseRequiredText,
} from "@/app/lib/form-actions";
import { prisma } from "@/app/lib/prisma";

export type JurisdictionMutationResult = AdminMutationResult;

const ADMIN_JURISDICTION_PATH = "/admin/jurisdiction";

function optionalText(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

// Department codes picked in the multiple select, deduplicated.
function parseDepartmentCodes(formData: FormData): string[] {
  return [...new Set(formData.getAll("departmentCodes").map((raw) => String(raw).trim()))];
}

type SelectedDepartment = { code: string; jurisdictionId: number | null };

// Decides what happens when a selected department is already linked to
// another jurisdiction. Returns an error message to reject the update, or
// null to let `set` move the department to this jurisdiction.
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

    const data = {
      name: parsedName.value,
      courtName: optionalText(formData, "courtName"),
      courtPresidency: optionalText(formData, "courtPresidency"),
      courtAddress: optionalText(formData, "courtAddress"),
    };

    try {
      await prisma.jurisdiction.update({
        where: { id: parsedId.value },
        data: { ...data, departments: { set: departmentCodes.map((code) => ({ code })) } },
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
