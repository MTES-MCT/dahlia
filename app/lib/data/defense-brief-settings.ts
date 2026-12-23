import type { Department, Jurisdiction } from "@prisma/client";
import type { DefenseBriefSettingsInput } from "@/app/lib/defense-brief-settings";
import type { DefenseBriefConfig } from "@/app/lib/defense-brief/fields";
import { prisma } from "@/app/lib/prisma";

export type DefenseBriefDepartmentOption = Pick<Department, "code" | "name">;

export type DefenseBriefDepartmentDetail = {
  code: string;
  name: string;
  // Possible brief recipient courts, one per jurisdiction covering the department.
  courts: Pick<Jurisdiction, "shortName" | "courtName" | "courtPresidency" | "courtAddress">[];
  // Null until the department settings are saved once.
  settings:
    | (Omit<DefenseBriefSettingsInput, "departmentCode"> & {
        updatedAt: Date;
        updatedByName: string | null;
      })
    | null;
};

// Departments that can be configured: only those covered by at least one jurisdiction.
export async function fetchDefenseBriefDepartmentOptions(): Promise<
  DefenseBriefDepartmentOption[]
> {
  return prisma.department.findMany({
    where: { jurisdictions: { some: {} } },
    select: { code: true, name: true },
    orderBy: { code: "asc" },
  });
}

// Settings page data for one department, or null when the department is
// unknown or not covered by a jurisdiction.
export async function fetchDefenseBriefDepartmentDetail(
  code: string,
): Promise<DefenseBriefDepartmentDetail | null> {
  const department = await prisma.department.findUnique({
    where: { code },
    select: {
      code: true,
      name: true,
      jurisdictions: {
        select: {
          jurisdiction: {
            select: { shortName: true, courtName: true, courtPresidency: true, courtAddress: true },
          },
        },
        orderBy: { jurisdiction: { shortName: "asc" } },
      },
      defenseBriefSettings: {
        select: {
          prefectCivility: true,
          prefectDesignation: true,
          issuingDirection: true,
          issuingDirectionOther: true,
          directionAddress: true,
          directionEmail: true,
          directionPhone: true,
          updatedAt: true,
          updatedBy: { select: { name: true } },
        },
      },
    },
  });
  if (!department || department.jurisdictions.length === 0) return null;

  const { jurisdictions, defenseBriefSettings } = department;
  let settings: DefenseBriefDepartmentDetail["settings"] = null;
  if (defenseBriefSettings) {
    const { updatedBy, ...fields } = defenseBriefSettings;
    settings = { ...fields, updatedByName: updatedBy?.name ?? null };
  }
  return {
    code: department.code,
    name: department.name,
    courts: jurisdictions.map((link) => link.jurisdiction),
    settings,
  };
}

// Court and department settings available to the briefs of a case file, from its
// jurisdiction. The caller must have loaded the case file within the user's scope.
export async function fetchDefenseBriefConfig(
  jurisdictionId: number | null,
): Promise<DefenseBriefConfig> {
  const jurisdiction =
    jurisdictionId === null
      ? null
      : await prisma.jurisdiction.findUnique({
          where: { id: jurisdictionId },
          select: {
            courtName: true,
            courtPresidency: true,
            courtAddress: true,
            departments: {
              select: {
                department: {
                  select: {
                    code: true,
                    name: true,
                    defenseBriefSettings: {
                      select: {
                        prefectCivility: true,
                        prefectDesignation: true,
                        issuingDirection: true,
                        issuingDirectionOther: true,
                        directionAddress: true,
                        directionEmail: true,
                        directionPhone: true,
                      },
                    },
                  },
                },
              },
              orderBy: { departmentCode: "asc" },
            },
          },
        });

  return {
    court: {
      name: jurisdiction?.courtName || null,
      presidency: jurisdiction?.courtPresidency || null,
      addressLines: (jurisdiction?.courtAddress ?? "").split("\n").filter((line) => line.trim()),
    },
    departments: (jurisdiction?.departments ?? []).map(({ department }) => ({
      code: department.code,
      name: department.name,
      settings: department.defenseBriefSettings,
    })),
  };
}
