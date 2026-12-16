"use client";

import { startTransition, useOptimistic } from "react";
import { useRouter } from "next/navigation";
import { Select } from "@codegouvfr/react-dsfr/Select";
import type {
  DefenseBriefDepartmentDetail,
  DefenseBriefDepartmentOption,
} from "@/app/lib/data/defense-brief-settings";
import {
  DEFENSE_BRIEF_FORM_ID,
  hasUnsavedDefenseBriefSettings,
} from "@/app/lib/defense-brief-settings";

const DISCARD_MESSAGE =
  "Les modifications de ce département ne sont pas enregistrées. Voulez-vous les abandonner et changer de département ?";

// Opens the settings of the chosen department right away, unless the settings
// form holds unsaved changes that the admin wants to keep.
export function DefenseBriefDepartmentSelect({
  departments,
  department,
}: {
  departments: DefenseBriefDepartmentOption[];
  department: DefenseBriefDepartmentDetail | null;
}) {
  const router = useRouter();
  // Shows the chosen department while its page loads; otherwise follows the URL.
  const [selectedCode, setSelectedCode] = useOptimistic(department?.code ?? "");

  function handleChange(code: string) {
    const form = document.getElementById(DEFENSE_BRIEF_FORM_ID);
    const hasUnsavedChanges =
      form instanceof HTMLFormElement &&
      hasUnsavedDefenseBriefSettings(new FormData(form), department?.settings ?? null);
    // When declined, React puts the controlled select back on the current department.
    if (hasUnsavedChanges && !window.confirm(DISCARD_MESSAGE)) return;

    startTransition(() => {
      setSelectedCode(code);
      router.push(`?${new URLSearchParams({ department: code })}`);
    });
  }

  return (
    <Select
      label="Département"
      hint="Seuls les départements rattachés à au moins une juridiction sont proposés. La configuration s’affiche dès la sélection."
      className="max-w-md"
      nativeSelectProps={{
        value: selectedCode,
        onChange: (event) => handleChange(event.target.value),
      }}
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
  );
}
