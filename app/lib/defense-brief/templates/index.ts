import type { DefenseBriefTemplate } from "./types";
import { tardiveteTemplate } from "./tardivete/template";

export const DEFENSE_BRIEF_TEMPLATES: readonly DefenseBriefTemplate[] = [tardiveteTemplate];

export function findDefenseBriefTemplate(
  litigationType: string,
  motive: string,
): DefenseBriefTemplate | null {
  return (
    DEFENSE_BRIEF_TEMPLATES.find(
      (template) => template.litigationType === litigationType && template.motive === motive,
    ) ?? null
  );
}
