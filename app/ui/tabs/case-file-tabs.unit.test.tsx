import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { CaseFileTabs } from "./case-file-tabs";
import {
  fetchCaseFilePiecesFiltered,
  fetchComedDecisions,
  fetchCommentedPieces,
  fetchRequetePiece,
} from "@/app/lib/data/attached-files";
import { fetchCaseFileEventsTableData } from "@/app/lib/data/case-file-events";
import { fetchDefenseBriefConfig } from "@/app/lib/data/defense-brief-settings";
import { fetchRelatedCaseFiles } from "@/app/lib/data/related-case-files";
import { fetchCaseFileDebugSnapshot, type CaseFileDetail } from "@/app/lib/data/case-files";
import type { CaseFilePiece } from "@/app/lib/data/attached-files";
import type { CaseFileEventsTableData } from "@/app/lib/data/case-file-events";
import type { CaseFileTabId } from "@/app/lib/case-file-tabs";

vi.mock("@/app/lib/prisma", () => ({ prisma: {} }));

vi.mock("@/app/lib/data/attached-files", () => ({
  fetchCaseFilePiecesFiltered: vi.fn(),
  fetchCommentedPieces: vi.fn(),
  fetchRequetePiece: vi.fn(),
  fetchComedDecisions: vi.fn(async () => []),
}));

vi.mock(
  "@/app/(protected)/case_files/[jurisdictionCode]/[caseFileNumber]/pieces/[encodedFileId]/actions",
  () => ({
    savePieceMetadataAction: vi.fn(),
  }),
);

vi.mock("@/app/lib/data/related-case-files", () => ({
  fetchRelatedCaseFiles: vi.fn(),
}));

vi.mock("@/app/lib/data/defense-brief-settings", () => ({
  fetchDefenseBriefConfig: vi.fn(async () => ({
    court: { name: null, presidency: null, addressLines: [] },
    departments: [],
  })),
}));

vi.mock("@/app/lib/data/case-file-events", () => ({
  fetchCaseFileEventsTableData: vi.fn(),
}));

vi.mock("@/app/lib/data/case-files", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/app/lib/data/case-files")>();
  return {
    ...actual,
    fetchCaseFileDebugSnapshot: vi.fn(),
  };
});

vi.mock("@/app/ui/button/refresh-case-file-button", () => ({
  RefreshCaseFileButton: () => null,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/case_files/TA069-2026-001",
  useSearchParams: () => new URLSearchParams(""),
}));

const pieces = [
  {
    encodedFileId: "f1",
    fileName: "requete.pdf",
    dahliaName: null,
    comment: null,
    isFavorite: false,
    mimeType: "application/pdf",
    fileTypeLabel: "Requête",
    fileFamilyTypeCode: "REQ",
    fileFamilyTypeLabel: "Requête",
    fileFamilyType: { label: "Requête" },
    eventCreationDate: new Date("2026-01-15T10:00:00"),
    dahliaType: null,
  },
] satisfies CaseFilePiece[];

const historiqueTable = {
  rows: [
    {
      jurisdictionCode: "TA069",
      id: 1,
      subEventId: 0,
      eventDate: new Date("2026-02-01T10:00:00"),
      deadlineLabel: null,
      receiptDate: null,
      instructionClosingDate: null,
      comment: "Commentaire de test",
      commentSearchNormalized: null,
      deadlineLabelSearchNormalized: null,
      hasAttachment: false,
      generateAR: false,
      nbEventFile: 0,
      piecesNonDownloadable: null,
      relatedEventCount: 0,
      caseFileNumber: "TA069-2026-001",
      measureCode: "REQ",
      actorId: null,
      measure: {
        code: "REQ",
        label: "Enregistrement de la requête",
        type: "T",
        isImportant: false,
        family: null,
        labelNormalized: null,
      },
      actor: null,
    },
  ],
  totalCount: 1,
  totalPages: 1,
  currentPage: 1,
  pageSize: 10,
} satisfies CaseFileEventsTableData;

type CaseFileDebugSnapshot = NonNullable<Awaited<ReturnType<typeof fetchCaseFileDebugSnapshot>>>;

const debugSnapshot = {
  caseFileNumber: "TA069-2026-001",
  title: "Dossier de test",
} as CaseFileDebugSnapshot;

const mockCaseFile = {
  caseFileNumber: "TA069-2026-001",
  updatedAt: new Date("2026-01-01T12:00:00"),
  caseFileActors: [],
  lastStatus: { label: "Jugé" },
  caseFileTags: [],
  fieldChanges: [],
  qualificationValidatedAt: null,
  comment: null,
  _count: { events: 4, attachedFiles: 2 },
} as unknown as NonNullable<CaseFileDetail>;

const baseProps = {
  caseFile: mockCaseFile,
  searchParams: {},
};

async function renderCaseFileTabs(
  props: typeof baseProps & { tab: CaseFileTabId; isAdmin?: boolean; defenseEnabled?: boolean },
) {
  render(await CaseFileTabs(props));
}

describe("CaseFileTabs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchCaseFilePiecesFiltered).mockResolvedValue(pieces);
    vi.mocked(fetchRelatedCaseFiles).mockResolvedValue([]);
    vi.mocked(fetchCommentedPieces).mockResolvedValue([]);
    vi.mocked(fetchRequetePiece).mockResolvedValue(null);
    vi.mocked(fetchCaseFileEventsTableData).mockResolvedValue(historiqueTable);
    vi.mocked(fetchCaseFileDebugSnapshot).mockResolvedValue(debugSnapshot);
  });

  afterEach(() => {
    cleanup();
  });

  it("affiche le type de pièce dans le badge", async () => {
    vi.mocked(fetchCaseFilePiecesFiltered).mockResolvedValue([
      { ...pieces[0], fileFamilyTypeLabel: "Mémoire", fileTypeLabel: "Document annexe" },
    ]);

    await renderCaseFileTabs({ ...baseProps, tab: "pieces" });

    expect(screen.getByText("Document annexe")).toBeTruthy();
    expect(screen.queryByText("Mémoire")).toBeNull();
  });

  it("n'affiche pas de badge quand le type de pièce est vide", async () => {
    vi.mocked(fetchCaseFilePiecesFiltered).mockResolvedValue([
      {
        ...pieces[0],
        fileFamilyTypeLabel: "Mémoire",
        fileTypeLabel: "",
      },
    ]);

    await renderCaseFileTabs({ ...baseProps, tab: "pieces" });

    expect(screen.queryByText("Mémoire")).toBeNull();
  });

  it("affiche les onglets dans l'ordre Synthèse, Historique, Pièces avec leurs compteurs", async () => {
    await renderCaseFileTabs({ ...baseProps, tab: "synthese" });

    const tabs = screen.getAllByRole("tab").map((tab) => tab.textContent);
    expect(tabs).toEqual(["Synthèse", "Historique (4)", "Pièces (2)"]);
    expect(screen.getByRole("tab", { name: "Synthèse" }).getAttribute("aria-selected")).toBe(
      "true",
    );
  });

  it("affiche l'onglet Défense quand il est ouvert et charge sa configuration", async () => {
    await renderCaseFileTabs({ ...baseProps, tab: "defense", defenseEnabled: true });

    expect(screen.getByRole("tab", { name: "Défense" }).getAttribute("aria-selected")).toBe("true");
    expect(fetchDefenseBriefConfig).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { name: "Proposition de mémoire en défense" })).toBeTruthy();
  });

  it("charge les dossiers liés et les pièces commentées sur la synthèse", async () => {
    await renderCaseFileTabs({ ...baseProps, tab: "synthese" });

    expect(fetchRelatedCaseFiles).toHaveBeenCalledTimes(1);
    expect(fetchCommentedPieces).toHaveBeenCalledTimes(1);
    expect(fetchRequetePiece).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { name: "Informations du dossier" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Qualification du dossier" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Préparation de la défense" })).toBeTruthy();
    expect(fetchCaseFilePiecesFiltered).not.toHaveBeenCalled();
    expect(fetchCaseFileEventsTableData).not.toHaveBeenCalled();
    expect(fetchCaseFileDebugSnapshot).not.toHaveBeenCalled();
  });

  it("liste les décisions COMED antérieures de la plus récente à la plus ancienne", async () => {
    const decision = (encodedFileId: string, date: string) => ({
      encodedFileId,
      eventCreationDate: new Date(date),
      dateDecision: new Date(date),
      numeroRecours: `N-${encodedFileId}`,
      sensDecision: null,
    });
    // fetchComedDecisions returns them oldest first.
    vi.mocked(fetchComedDecisions).mockResolvedValueOnce([
      decision("C1", "2024-01-10"),
      decision("C2", "2025-02-06"),
      decision("C3", "2026-01-12"),
    ]);
    await renderCaseFileTabs({ ...baseProps, tab: "synthese" });

    const numbers = screen
      .getAllByRole("row", { hidden: true })
      .slice(1)
      .map((row) => row.querySelectorAll("td")[1]?.textContent);
    expect(numbers).toEqual(["N-C2", "N-C1"]);
  });

  it("affiche les pièces quand tab=pieces", async () => {
    await renderCaseFileTabs({ ...baseProps, tab: "pieces" });

    // Le nom apparaît dans la sidebar et dans le panneau de détail.
    expect(screen.getAllByText("requete.pdf").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Télécharger" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Modifier/ })).toBeTruthy();
  });

  it("affiche l'historique des événements quand tab=historique", async () => {
    await renderCaseFileTabs({ ...baseProps, tab: "historique" });

    expect(screen.getByText("Enregistrement de la requête")).toBeTruthy();
    expect(screen.getByText("Commentaire de test")).toBeTruthy();
  });

  it("affiche le JSON brut pour un administrateur quand tab=debug et le paramètre debug est présent", async () => {
    await renderCaseFileTabs({
      ...baseProps,
      tab: "debug",
      searchParams: { debug: "1" },
      isAdmin: true,
    });

    expect(screen.getByText(/"caseFileNumber": "TA069-2026-001"/)).toBeTruthy();
    expect(fetchCaseFileDebugSnapshot).toHaveBeenCalledTimes(1);
  });

  it("ne charge pas le dump debug pour un non-administrateur", async () => {
    await renderCaseFileTabs({
      ...baseProps,
      tab: "debug",
      searchParams: { debug: "1" },
      isAdmin: false,
    });

    expect(screen.queryByText(/"caseFileNumber": "TA069-2026-001"/)).toBeNull();
    expect(screen.queryByRole("tab", { name: "Debug" })).toBeNull();
    expect(fetchCaseFileDebugSnapshot).not.toHaveBeenCalled();
  });

  it("n'affiche pas l'onglet Debug sans le paramètre debug dans l'URL", async () => {
    await renderCaseFileTabs({ ...baseProps, tab: "pieces" });

    expect(screen.queryByRole("tab", { name: "Debug" })).toBeNull();
  });

  it("ne charge que les données de l'onglet actif", async () => {
    await renderCaseFileTabs({ ...baseProps, tab: "pieces" });

    expect(fetchCaseFilePiecesFiltered).toHaveBeenCalledTimes(1);
    expect(fetchRelatedCaseFiles).not.toHaveBeenCalled();
    expect(fetchCommentedPieces).not.toHaveBeenCalled();
    expect(fetchRequetePiece).not.toHaveBeenCalled();
    expect(fetchCaseFileEventsTableData).not.toHaveBeenCalled();
    expect(fetchCaseFileDebugSnapshot).not.toHaveBeenCalled();
  });
});
