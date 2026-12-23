import type { LitigationType } from "@prisma/client";
import type { DefenseBriefSettingsInput } from "@/app/lib/defense-brief-settings";

// Text run of a paragraph. `text` may contain `{{field}}` placeholders, see
// DefenseBriefField in ../fields.ts.
export type Run = { text: string; bold?: boolean; italic?: boolean; underline?: boolean };

export type Block =
  | { kind: "paragraph"; runs: Run[]; align?: "center" | "right" }
  // Bordered box holding the title of the brief, one centered bold line per entry.
  | { kind: "titleBox"; lines: string[] };

export type DefenseBriefDepartment = {
  name: string;
  // Null until an administrator saves the department settings.
  settings: Omit<DefenseBriefSettingsInput, "departmentCode"> | null;
};

// Same data for every template. Null (or blank) means unknown, rendered as "XXX".
export type DefenseBriefInput = {
  caseFile: {
    caseFileNumber: string;
    claimantName: string | null;
    comedDecisionDate: Date | null;
    depositDate: Date | null;
  };
  court: { name: string | null; presidency: string | null; addressLines: string[] };
  // Null when no department is covered by the jurisdiction, or none is chosen.
  department: DefenseBriefDepartment | null;
};

export type DefenseBriefOutput = {
  // Body only: the header and footer are common to every brief.
  blocks: Block[];
  // Points specific to this template that the agent must check.
  warnings: string[];
};

export type DefenseBriefTemplate = {
  litigationType: LitigationType;
  // Stable key used in the download URL.
  motive: string;
  motiveLabel: string;
  build(input: DefenseBriefInput): DefenseBriefOutput;
};
