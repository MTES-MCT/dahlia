import type { DefenseBriefInput } from "@/app/lib/defense-brief/templates/types";

// Fictional data only.
export const FULL_INPUT: DefenseBriefInput = {
  caseFile: {
    caseFileNumber: "2600001",
    claimantName: "Dupont Jeanne",
    comedDecisionDate: new Date("2022-07-06T00:00:00Z"),
    // 00:30 on 3 August in Paris.
    depositDate: new Date("2026-08-02T22:30:00Z"),
  },
  court: {
    name: "Tribunal administratif de Lyon",
    presidency: "Madame la Présidente du tribunal",
    addressLines: ["184 rue Duguesclin", "69433 Lyon Cedex 03"],
  },
  department: {
    name: "Rhône",
    settings: {
      prefectCivility: "MADAME",
      prefectDesignation: "Préfète\ndu Rhône",
      issuingDirection: "DDETS",
      issuingDirectionOther: "",
      directionAddress: "8-10 rue du Nord\n69625 Villeurbanne cedex",
      directionEmail: "contact@example.fr",
      directionPhone: "04 00 00 00 00",
    },
  },
};

export const EMPTY_INPUT: DefenseBriefInput = {
  caseFile: {
    caseFileNumber: "2600002",
    claimantName: null,
    comedDecisionDate: null,
    depositDate: null,
  },
  court: { name: null, presidency: null, addressLines: [] },
  department: null,
};
