"use server";

import { revalidatePath } from "next/cache";
import { type AdminMutationResult, withAdminAction } from "@/app/lib/admin-actions";
import { logAdminAudit } from "@/app/lib/audit-log";
import { parseDefenseBriefSettings } from "@/app/lib/defense-brief-settings";
import { describePrismaError } from "@/app/lib/form-actions";
import { prisma } from "@/app/lib/prisma";

const ADMIN_DEFENSE_BRIEFS_PATH = "/admin/defense-briefs";

// Creates or updates the defense brief settings of one department. Only
// departments covered by at least one jurisdiction can be configured, since the
// brief recipient court comes from a jurisdiction.
export const saveDefenseBriefSettingsFormAction = withAdminAction(
  async (admin, _prevState: AdminMutationResult | null, formData: FormData) => {
    const parsed = parseDefenseBriefSettings(formData);
    if (!parsed.ok) return parsed;

    const { departmentCode, ...settings } = parsed.value;
    const department = await prisma.department.findUnique({
      where: { code: departmentCode },
      select: { _count: { select: { jurisdictions: true } } },
    });
    if (!department) return { ok: false, error: "Département introuvable." };
    if (department._count.jurisdictions === 0) {
      return { ok: false, error: "Ce département n'est rattaché à aucune juridiction." };
    }

    const data = { ...settings, updatedById: admin.userId };
    try {
      await prisma.defenseBriefSettings.upsert({
        where: { departmentCode },
        create: { departmentCode, ...data },
        update: data,
      });
    } catch (error) {
      return { ok: false, error: describePrismaError(error) };
    }

    logAdminAudit({
      actorId: admin.userId,
      action: "defenseBriefSettings.upsert",
      target: { departmentCode, ...settings },
    });
    revalidatePath(ADMIN_DEFENSE_BRIEFS_PATH);
    return { ok: true };
  },
);
