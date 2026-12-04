import { describe, it, expect } from "vitest";
import { parseSensDecision } from "@/app/lib/data/attached-files";
import { compareComedDecisions } from "@/data/comed/apply-comed-decisions";

const decision = (encodedFileId: string, dateDecision: string | null, deposit: string) => ({
  encodedFileId,
  numeroRecours: null,
  dateDecision: dateDecision ? new Date(dateDecision) : null,
  eventCreationDate: new Date(deposit),
});

describe("parseSensDecision", () => {
  it("garde le texte extrait, sinon null", () => {
    expect(parseSensDecision({ sens_decision: "  Rejet " })).toBe("Rejet");
    expect(parseSensDecision({ sens_decision: "" })).toBeNull();
    expect(parseSensDecision({ sens_decision: 3 })).toBeNull();
    expect(parseSensDecision(null)).toBeNull();
  });
});

describe("compareComedDecisions", () => {
  it("trie de la plus ancienne à la plus récente, non datées en premier", () => {
    const sorted = [
      decision("A1", "2025-03-01", "2025-04-01"),
      decision("A2", null, "2026-01-01"),
      decision("A3", "2024-01-10", "2025-12-01"),
      decision("A4", "2025-03-01", "2025-05-01"),
      decision("A5", null, "2025-01-01"),
    ].toSorted(compareComedDecisions);
    expect(sorted.map((d) => d.encodedFileId)).toEqual(["A5", "A2", "A3", "A1", "A4"]);
  });
});
