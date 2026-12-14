import type { Metadata } from "next";
import { fr } from "@codegouvfr/react-dsfr";
import { Button } from "@codegouvfr/react-dsfr/Button";
import { Select } from "@codegouvfr/react-dsfr/Select";
import {
  fetchDefenseBriefDepartmentDetail,
  fetchDefenseBriefDepartmentOptions,
} from "@/app/lib/data/defense-brief-settings";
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

      {/* Plain GET form: choosing a department only changes the page on submit. */}
      <form method="get" className={fr.cx("fr-mb-4w")}>
        <Select
          label="Département"
          hint="Seuls les départements rattachés à au moins une juridiction sont proposés."
          className="max-w-md"
          nativeSelectProps={{ name: "department", defaultValue: department?.code ?? "" }}
        >
          <option value="" disabled>
            Sélectionner un département
          </option>
          {departments.map((option) => (
            <option key={option.code} value={option.code}>
              {option.code} – {option.name}
            </option>
          ))}
        </Select>
        <Button type="submit" priority="secondary">
          Afficher la configuration
        </Button>
      </form>

      {department ? (
        <DefenseBriefSettingsForm key={department.code} department={department} />
      ) : (
        <p>Sélectionnez un département pour afficher sa configuration.</p>
      )}
    </>
  );
}
