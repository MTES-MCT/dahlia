import type { Metadata } from "next";
import { fr } from "@codegouvfr/react-dsfr";
import {
  fetchDefenseBriefDepartmentDetail,
  fetchDefenseBriefDepartmentOptions,
} from "@/app/lib/data/defense-brief-settings";
import { DefenseBriefDepartmentSelect } from "@/app/ui/admin/defense-brief-department-select";
import { DefenseBriefSettingsForm } from "@/app/ui/admin/defense-brief-settings-form";

export const metadata: Metadata = {
  title: "Configuration des mémoires - Administration",
};

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function AdminDefenseBriefsPage({ searchParams }: Props) {
  const { department: rawDepartment } = await searchParams;
  const departmentCode = typeof rawDepartment === "string" ? rawDepartment : "";
  const [departments, department] = await Promise.all([
    fetchDefenseBriefDepartmentOptions(),
    departmentCode ? fetchDefenseBriefDepartmentDetail(departmentCode) : null,
  ]);

  return (
    <>
      <h1 className={fr.cx("fr-h2", "fr-mb-2w")}>Configuration des mémoires</h1>

      <DefenseBriefDepartmentSelect departments={departments} department={department} />

      {department ? (
        <DefenseBriefSettingsForm key={department.code} department={department} />
      ) : (
        <p>Sélectionnez un département pour afficher sa configuration.</p>
      )}
    </>
  );
}
