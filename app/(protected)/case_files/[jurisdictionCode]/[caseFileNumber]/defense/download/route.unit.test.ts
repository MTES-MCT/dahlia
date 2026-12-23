// @vitest-environment node
import { strFromU8, unzipSync } from "fflate";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/lib/data/case-files", () => ({ fetchCaseFileDetail: vi.fn() }));
vi.mock("@/app/lib/data/defense-brief-settings", () => ({ fetchDefenseBriefConfig: vi.fn() }));

import { fetchCaseFileDetail } from "@/app/lib/data/case-files";
import { fetchDefenseBriefConfig } from "@/app/lib/data/defense-brief-settings";
import { FULL_INPUT } from "@/app/lib/defense-brief/test-input.fixture";
import { caseFileWithActor } from "@/app/lib/test-support/case-file-actors.fixture";
import { GET } from "./route";

const CASE_FILE = {
  ...caseFileWithActor({ caseFileNumber: "2600001" }),
  jurisdictionId: 7,
  comedDecisionDate: null,
  depositDate: null,
  lastStatus: { label: "En cours d'instruction" },
};
const settings = FULL_INPUT.department!.settings;
const DEPARTMENTS = [
  { code: "01", name: "Ain", settings: null },
  { code: "69", name: "Rhône", settings },
];

function get(query: Record<string, string>) {
  return GET(new Request(`https://dahlia.example/defense/download?${new URLSearchParams(query)}`), {
    params: Promise.resolve({ jurisdictionCode: "TA069", caseFileNumber: "2600001" }),
  });
}
const TARDIVETE = { type: "INJONCTION", motif: "tardivete" };

describe("GET defense/download", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(fetchCaseFileDetail).mockResolvedValue(CASE_FILE as never);
    vi.mocked(fetchDefenseBriefConfig).mockResolvedValue({
      court: FULL_INPUT.court,
      departments: DEPARTMENTS,
    });
  });

  it("répond 404 hors périmètre, sans lire la configuration", async () => {
    vi.mocked(fetchCaseFileDetail).mockResolvedValue(null);
    expect((await get(TARDIVETE)).status).toBe(404);
    expect(fetchDefenseBriefConfig).not.toHaveBeenCalled();
  });

  it("répond 400 pour un dossier terminé", async () => {
    vi.mocked(fetchCaseFileDetail).mockResolvedValue({
      ...CASE_FILE,
      lastStatus: { label: "Terminé" },
    } as never);
    expect((await get(TARDIVETE)).status).toBe(400);
  });

  it("répond 400 pour un modèle inconnu ou absent", async () => {
    expect((await get({ type: "INJONCTION", motif: "autre" })).status).toBe(400);
    expect((await get({})).status).toBe(400);
  });

  it("répond 400 pour un département d'une autre juridiction", async () => {
    expect((await get({ ...TARDIVETE, departement: "93" })).status).toBe(400);
  });

  it("génère le mémoire du département choisi", async () => {
    const response = await get({ ...TARDIVETE, departement: "69" });
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(response.headers.get("Content-Disposition")).toBe(
      'attachment; filename="Memoire_defense_2600001.docx"',
    );
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
    expect(strFromU8(files["word/document.xml"])).toContain("la Préfète du Rhône");
    expect(fetchDefenseBriefConfig).toHaveBeenCalledWith(7);
  });

  it("reste générable sans département choisi", async () => {
    const response = await get(TARDIVETE);
    expect(response.status).toBe(200);
    const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
    expect(strFromU8(files["word/document.xml"])).not.toContain("Rhône");
  });
});
