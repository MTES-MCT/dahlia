import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { DefenseBriefSettingsForm } from "./defense-brief-settings-form";
import type { DefenseBriefDepartmentDetail } from "@/app/lib/data/defense-brief-settings";
import { saveDefenseBriefSettingsFormAction } from "@/app/(protected)/admin/defense-briefs/actions";

vi.mock("@/app/(protected)/admin/defense-briefs/actions", () => ({
  saveDefenseBriefSettingsFormAction: vi.fn(),
}));

const COURT = {
  shortName: "TA069",
  courtName: "Tribunal administratif de Lyon",
  courtPresidency: "Madame la Présidente du tribunal",
  courtAddress: "184 rue Duguesclin\n69433 Lyon Cedex 03",
};

const SETTINGS: NonNullable<DefenseBriefDepartmentDetail["settings"]> = {
  prefectCivility: "MADAME",
  prefectDesignation: "Préfète\ndu Rhône",
  issuingDirection: "DDETS",
  issuingDirectionOther: "",
  directionAddress: "8-10 rue du Nord",
  directionEmail: "ddets@rhone.gouv.fr",
  directionPhone: "04 87 76 73 73",
  updatedAt: new Date("2026-12-09T10:00:00Z"),
  updatedByName: "Camille Admin",
};

function department(
  settings: DefenseBriefDepartmentDetail["settings"] = SETTINGS,
): DefenseBriefDepartmentDetail {
  return { code: "69", name: "Rhône", courts: [COURT], settings };
}

describe("DefenseBriefSettingsForm", () => {
  afterEach(cleanup);

  it("affiche les trois sections de la maquette", () => {
    render(<DefenseBriefSettingsForm department={department()} />);

    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual([
      "Département",
      "Direction émettrice des mémoires",
      "Juridiction destinataire des mémoires",
    ]);
  });

  it("affiche la désignation ligne par ligne dans le bloc marque", () => {
    const { container } = render(<DefenseBriefSettingsForm department={department()} />);

    const logo = container.querySelector(".fr-logo");
    expect(logo?.innerHTML).toBe("Préfète<br>du Rhône");
  });

  it("met à jour le bloc marque pendant la saisie", () => {
    const { container } = render(<DefenseBriefSettingsForm department={department()} />);

    fireEvent.change(screen.getByLabelText(/Désignation du préfet ou de la préfète/), {
      target: { value: "Préfet\nde police" },
    });

    expect(container.querySelector(".fr-logo")?.innerHTML).toBe("Préfet<br>de police");
  });

  it("n'affiche le libellé Autre que pour la direction Autre", () => {
    const { container } = render(<DefenseBriefSettingsForm department={department()} />);
    expect(container.querySelector('[name="issuingDirectionOther"]')).toBeNull();

    fireEvent.click(screen.getByLabelText(/^Autre/));

    expect(container.querySelector('[name="issuingDirectionOther"]')).not.toBeNull();
  });

  it("affiche le tribunal destinataire en lecture seule", () => {
    render(<DefenseBriefSettingsForm department={department()} />);

    const courtName = screen.getByLabelText("Désignation du tribunal") as HTMLInputElement;
    expect(courtName.value).toBe("Tribunal administratif de Lyon");
    expect(courtName.disabled).toBe(true);
    expect(
      screen.getByRole("link", { name: /Modifier dans Juridiction/ }).getAttribute("href"),
    ).toBe("/admin/jurisdiction");
  });

  it("affiche un groupe par juridiction couvrant le département", () => {
    const otherCourt = { ...COURT, shortName: "TA069bis", courtName: "Autre tribunal" };
    render(
      <DefenseBriefSettingsForm department={{ ...department(), courts: [COURT, otherCourt] }} />,
    );

    const courtNameIn = (group: string) =>
      (
        within(screen.getByRole("group", { name: group })).getByLabelText(
          "Désignation du tribunal",
        ) as HTMLInputElement
      ).value;
    expect(courtNameIn("Juridiction TA069")).toBe("Tribunal administratif de Lyon");
    expect(courtNameIn("Juridiction TA069bis")).toBe("Autre tribunal");
  });

  it("indique la dernière modification quand la configuration existe", () => {
    render(<DefenseBriefSettingsForm department={department()} />);

    expect(
      screen.getByText(/Dernière modification le 9 décembre 2026 par Camille Admin/),
    ).toBeTruthy();
  });

  it("garde la saisie après une erreur serveur", async () => {
    vi.mocked(saveDefenseBriefSettingsFormAction).mockResolvedValue({
      ok: false,
      error: "Erreur serveur.",
    });
    const { container } = render(<DefenseBriefSettingsForm department={department()} />);

    fireEvent.click(screen.getByLabelText(/^Autre/));
    fireEvent.change(container.querySelector('[name="issuingDirectionOther"]')!, {
      target: { value: "DREETS" },
    });
    fireEvent.change(container.querySelector('[name="directionAddress"]')!, {
      target: { value: "1 rue Neuve" },
    });
    fireEvent.submit(container.querySelector("form")!);

    await waitFor(() => expect(screen.getByText("Erreur serveur.")).toBeTruthy());
    expect((screen.getByLabelText(/^Autre/) as HTMLInputElement).checked).toBe(true);
    expect(
      (container.querySelector('[name="issuingDirectionOther"]') as HTMLInputElement).value,
    ).toBe("DREETS");
    expect(
      (container.querySelector('[name="directionAddress"]') as HTMLTextAreaElement).value,
    ).toBe("1 rue Neuve");
  });

  it("place l'alerte en haut du formulaire et lui donne le focus", async () => {
    vi.mocked(saveDefenseBriefSettingsFormAction).mockResolvedValue({ ok: true });
    const { container } = render(<DefenseBriefSettingsForm department={department()} />);

    fireEvent.submit(container.querySelector("form")!);

    const alert = await screen.findByRole("status");
    expect(alert.textContent).toBe("Configuration enregistrée.");
    const firstSection = container.querySelector("section")!;
    expect(
      alert.compareDocumentPosition(firstSection) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(document.activeElement?.contains(alert)).toBe(true);
    expect(document.activeElement).not.toBe(document.body);
  });

  it("retire le succès à la modification suivante et le réaffiche après un nouvel enregistrement", async () => {
    vi.mocked(saveDefenseBriefSettingsFormAction).mockImplementation(async () => ({ ok: true }));
    const { container } = render(<DefenseBriefSettingsForm department={department()} />);
    const form = container.querySelector("form")!;

    fireEvent.submit(form);
    await screen.findByRole("status");
    fireEvent.change(container.querySelector('[name="directionPhone"]')!, {
      target: { value: "01 02 03 04 05" },
    });
    expect(screen.queryByRole("status")).toBeNull();

    fireEvent.submit(form);
    expect(await screen.findByRole("status")).toBeTruthy();
  });

  it("garde l'erreur affichée pendant la correction", async () => {
    vi.mocked(saveDefenseBriefSettingsFormAction).mockResolvedValue({
      ok: false,
      error: "Erreur serveur.",
    });
    const { container } = render(<DefenseBriefSettingsForm department={department()} />);

    fireEvent.submit(container.querySelector("form")!);
    await screen.findByRole("alert");
    fireEvent.change(container.querySelector('[name="directionPhone"]')!, {
      target: { value: "01 02 03 04 05" },
    });

    expect(screen.getByRole("alert").textContent).toBe("Erreur serveur.");
  });

  it("n'indique pas de dernière modification pour un département jamais configuré", () => {
    render(<DefenseBriefSettingsForm department={department(null)} />);

    expect(screen.queryByText(/Dernière modification/)).toBeNull();
  });
});
