import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import {
  CaseFileQualificationPanel,
  type CaseFileQualificationPanelProps,
} from "./case-file-qualification-panel";

vi.mock("@/app/(protected)/case_files/[jurisdictionCode]/[caseFileNumber]/actions", () => ({
  validateCaseFileQualificationFormAction: vi.fn(async () => ({ ok: true })),
}));

function renderPanel(overrides: Partial<CaseFileQualificationPanelProps> = {}) {
  render(
    <CaseFileQualificationPanel
      jurisdictionCode="TA069"
      caseFileNumber="2600001"
      statusLabel="Jugé"
      litigationType="INJONCTION"
      rightType="DALO"
      comDaloNumber="69-0042"
      comedDecisionDate={new Date("2026-03-12T00:00:00Z")}
      comedDecisionSens="REJET"
      productionDeadlineType={null}
      productionDeadlineDate={null}
      tags={[{ id: 1, label: "Urgent", color: "pink-tuile" }]}
      reviewState="toReview"
      validatedAtLabel=""
      {...overrides}
    />,
  );
}

const SAVE_HINT =
  "En enregistrant, vous confirmez avoir vérifié les informations proposées automatiquement.";

describe("CaseFileQualificationPanel", () => {
  afterEach(() => {
    cleanup();
  });

  describe("à revoir après un passage du classifier", () => {
    it("est déplié avec l'avertissement et le texte d'aide", () => {
      renderPanel();

      expect(screen.getByRole("button", { name: "Replier" })).toBeTruthy();
      expect(screen.getByText(/Données générées automatiquement/)).toBeTruthy();
      expect(screen.getByText(SAVE_HINT)).toBeTruthy();
      expect(screen.getByRole("button", { name: "Enregistrer" })).toBeTruthy();
    });

    it("libelle le bouton « Valider et enregistrer » quand un champ est à valider", () => {
      renderPanel({ fieldsToReview: ["litigationType"] });

      const submit = screen.getByRole("button", {
        name: "Valider et enregistrer",
      }) as HTMLButtonElement;
      expect(submit.type).toBe("submit");
      expect(screen.queryByRole("button", { name: "Enregistrer" })).toBeNull();
      // The warning banner no longer carries its own validation button.
      expect(
        screen.queryByRole("button", { name: "Valider la qualification du dossier" }),
      ).toBeNull();
    });

    it("affiche « Voir la requête » à côté du bouton quand une requête est disponible", () => {
      renderPanel({
        fieldsToReview: ["litigationType"],
        requetePieceDataUrl: "/case_files/TA069/2600001/pieces/enc-req/data",
      });

      const link = screen.getByRole("link", { name: "Voir la requête" });
      expect(link.getAttribute("href")).toBe("/case_files/TA069/2600001/pieces/enc-req/data");
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    });

    it("masque « Voir la requête » sans pièce requête, l'affiche sinon même sans champ à valider", () => {
      renderPanel({
        fieldsToReview: ["litigationType"],
        requetePieceDataUrl: null,
      });
      expect(screen.queryByRole("link", { name: "Voir la requête" })).toBeNull();

      cleanup();
      renderPanel({
        fieldsToReview: [],
        requetePieceDataUrl: "/case_files/TA069/2600001/pieces/enc-req/data",
      });
      expect(screen.getByRole("link", { name: "Voir la requête" }).getAttribute("href")).toBe(
        "/case_files/TA069/2600001/pieces/enc-req/data",
      );
    });

    it("garde le libellé « Enregistrer » quand aucun champ n'est à valider", () => {
      renderPanel({ fieldsToReview: [] });

      expect(screen.getByRole("button", { name: "Enregistrer" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Valider et enregistrer" })).toBeNull();
    });
  });

  describe("validé", () => {
    it("est replié avec le résumé et le statut validé dans l'en-tête", () => {
      renderPanel({ reviewState: "validated", validatedAtLabel: "14/10/2026 à 09h30" });

      expect(screen.getByRole("button", { name: "Afficher et éditer" })).toBeTruthy();
      expect(
        screen.getByTitle("Qualification revue et validée le 14/10/2026 à 09h30"),
      ).toBeTruthy();
      expect(screen.queryByText(/Qualification revue et validée/)).toBeNull();
      expect(screen.queryByText(/Données générées automatiquement/)).toBeNull();
      expect(screen.getByText("Recours injonction", { selector: "b" })).toBeTruthy();
      expect(screen.getByText("ComDalo n° 69-0042")).toBeTruthy();
      expect(screen.getByText("COMED du 12/03/2026 · Rejet")).toBeTruthy();
    });

    it("n'affiche ni texte d'aide ni bouton « Fermer sans valider » une fois déplié", () => {
      renderPanel({ reviewState: "validated", validatedAtLabel: "14/10/2026 à 09h30" });

      fireEvent.click(screen.getByRole("button", { name: "Afficher et éditer" }));

      expect(screen.getByRole("button", { name: "Enregistrer" })).toBeTruthy();
      expect(screen.queryByText(SAVE_HINT)).toBeNull();
      expect(screen.queryByRole("button", { name: "Fermer sans valider" })).toBeNull();
    });
  });

  it("jamais classifié ni validé : replié, sans alerte", () => {
    renderPanel({ reviewState: "notReviewed", litigationType: null, rightType: null });

    expect(screen.getByRole("button", { name: "Afficher et éditer" })).toBeTruthy();
    expect(screen.queryByText(/Données générées automatiquement/)).toBeNull();
    expect(screen.queryByText(/Qualification revue et validée/)).toBeNull();
    expect(screen.queryByText(/Type de contentieux non renseigné/)).toBeNull();
    expect(screen.queryByText(/Droit opposable non renseigné/)).toBeNull();
  });

  it("n'affiche l'échéance à produire que pour un dossier en cours d'instruction", () => {
    renderPanel({ statusLabel: "En cours d'instruction" });
    expect(screen.getByText("Échéance à produire")).toBeTruthy();

    cleanup();
    renderPanel();
    expect(screen.queryByText("Échéance à produire")).toBeNull();
  });

  it("propose le droit opposable dans un select dont l'option vide vaut « Non défini »", () => {
    renderPanel({ rightType: null });

    const select = screen.getByRole("combobox", { name: "Droit opposable" }) as HTMLSelectElement;
    expect(select.name).toBe("rightType");
    expect(select.value).toBe("");
    expect([...select.options].map((option) => [option.value, option.text])).toEqual([
      ["", ""],
      ["DALO", "DALO"],
      ["DAHO", "DAHO"],
      ["NI_DALO_NI_DAHO", expect.any(String)],
    ]);
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("affiche les mots-clés en badges dans le résumé", () => {
    renderPanel({ reviewState: "validated", validatedAtLabel: "14/10/2026 à 09h30" });

    const tagList = screen.getByRole("list", { name: "Tags du dossier" });
    expect(tagList.textContent).toBe("Urgent");
    expect(tagList.querySelector(".fr-badge")).toBeTruthy();
  });

  it("affiche l'échéance à produire et sa date dans le résumé", () => {
    renderPanel({
      reviewState: "validated",
      validatedAtLabel: "14/10/2026 à 09h30",
      productionDeadlineType: "MISE_EN_DEMEURE_DE_PRODUIRE",
      productionDeadlineDate: new Date("2026-11-12T00:00:00Z"),
    });

    expect(screen.getByText("Mise en demeure : 12/11/2026")).toBeTruthy();
  });

  it("laisse vide le libellé de l'option vide du type de contentieux", () => {
    renderPanel({ litigationType: null });

    const select = screen.getByRole("combobox", {
      name: "Type de contentieux",
    }) as HTMLSelectElement;
    expect(select.value).toBe("");
    expect([select.options[0].value, select.options[0].text]).toEqual(["", ""]);
  });

  describe("statut « Qualification revue et validée » dans l'en-tête", () => {
    function panel(overrides: Partial<CaseFileQualificationPanelProps>) {
      return (
        <CaseFileQualificationPanel
          jurisdictionCode="TA069"
          caseFileNumber="2600001"
          statusLabel="Jugé"
          litigationType="INJONCTION"
          rightType="DALO"
          comDaloNumber={null}
          comedDecisionDate={null}
          comedDecisionSens={null}
          productionDeadlineType={null}
          productionDeadlineDate={null}
          tags={[]}
          reviewState="toReview"
          validatedAtLabel=""
          {...overrides}
        />
      );
    }

    it("apparaît quand le dossier est validé sans champ à revoir", () => {
      render(panel({ reviewState: "validated", validatedAtLabel: "16/10/2026 à 15h12" }));

      expect(
        screen.getByTitle("Qualification revue et validée le 16/10/2026 à 15h12"),
      ).toBeTruthy();
      expect(screen.queryByText(/Qualification revue et validée/)).toBeNull();
      expect(screen.queryByText(/Données générées automatiquement/)).toBeNull();
    });

    it("reste masqué tant qu'un champ est à revoir", () => {
      render(
        panel({
          reviewState: "toReview",
          fieldsToReview: ["litigationType"],
          validatedAtLabel: "14/10/2026 à 09h30",
        }),
      );

      expect(screen.queryByText(/Qualification revue et validée/)).toBeNull();
    });
  });

  it("dimensionne les champs à leur contenu plutôt qu'à toute la largeur", () => {
    renderPanel();

    expect(screen.getByRole("combobox", { name: "Type de contentieux" }).className).toContain(
      "w-max!",
    );
    expect(screen.getByRole("combobox", { name: "Droit opposable" }).className).toContain("w-max!");
    expect(screen.getByRole("textbox", { name: "Numéro ComDalo" }).className).toContain("max-w-64");
    expect(screen.getByLabelText("Date de la décision de la COMED").className).toContain(
      "max-w-48",
    );
  });

  it("signale « Qualification automatique à valider » sur les seuls champs à revoir", () => {
    renderPanel({ fieldsToReview: ["litigationType"] });

    const litigationGroup = screen
      .getByRole("combobox", { name: /Type de contentieux/ })
      .closest(".fr-select-group") as HTMLElement;
    const rightGroup = screen
      .getByRole("combobox", { name: /Droit opposable/ })
      .closest(".fr-select-group") as HTMLElement;

    // A warning notice, not a validation error: no field is in error state.
    expect(litigationGroup.className).not.toContain("fr-select-group--error");
    expect(rightGroup.className).not.toContain("fr-select-group--error");

    const [warning, ...others] = screen.getAllByText("Qualification automatique à valider");
    expect(others).toHaveLength(0);
    expect(warning.className).toContain("fr-message--warning");
    // Shown under the litigation type field and announced with it.
    expect(
      litigationGroup.compareDocumentPosition(warning) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      screen
        .getByRole("combobox", { name: /Type de contentieux/ })
        .getAttribute("aria-describedby"),
    ).toContain(warning.id);
    expect(
      screen.getByRole("combobox", { name: /Droit opposable/ }).getAttribute("aria-describedby"),
    ).toBeFalsy();
  });

  it("n'affiche aucun statut de champ quand rien n'est à revoir", () => {
    renderPanel({ reviewState: "validated", fieldsToReview: [] });

    expect(screen.queryByText("Qualification automatique à valider")).toBeNull();
  });

  it("désactive l'autocomplétion sur tous les champs, pour que Firefox ne restaure pas d'anciennes valeurs au rechargement", () => {
    // Under instruction and with a tag: renders the deadline fields and the
    // tag hidden inputs too.
    renderPanel({ statusLabel: "En cours d'instruction" });

    const form = document.querySelector("form") as HTMLFormElement;
    const controls = [...form.querySelectorAll("input, select, textarea")];
    expect(controls.length).toBeGreaterThan(8);
    const missing = controls
      .filter((control) => control.getAttribute("autocomplete") !== "off")
      .map((control) => control.getAttribute("name") ?? control.outerHTML);
    expect(missing).toEqual([]);
  });

  describe("décisions de COMED liées", () => {
    it("affiche un état vide sans décision antérieure", () => {
      renderPanel();
      expect(screen.getByRole("button", { name: /Décisions de COMED liées\s*0/ })).toBeTruthy();
      expect(screen.getByText("Aucune décision de COMED liée.")).toBeTruthy();
      expect(screen.queryByRole("table")).toBeNull();
    });

    it("accorde le titre au singulier pour une seule décision", () => {
      renderPanel({
        previousComedDecisions: [
          {
            encodedFileId: "A1",
            eventCreationDate: new Date("2024-03-20T00:00:00Z"),
            dateDecision: new Date("2024-03-14T00:00:00Z"),
            numeroRecours: "69-2024-00377",
            sensDecision: "REJET",
            dataUrl: "/case_files/TA069/2600001/pieces/A1/data",
          },
        ],
      });
      expect(screen.getByRole("button", { name: /Décision de COMED liée\s*1/ })).toBeTruthy();
      expect(screen.getAllByRole("row")).toHaveLength(2);
    });

    it("liste les décisions antérieures avec un lien vers chaque pièce", () => {
      renderPanel({
        previousComedDecisions: [
          {
            encodedFileId: "A1",
            eventCreationDate: new Date("2024-03-20T00:00:00Z"),
            dateDecision: new Date("2024-03-14T00:00:00Z"),
            numeroRecours: "69-2024-00377",
            sensDecision: "REJET",
            dataUrl: "/case_files/TA069/2600001/pieces/A1/data",
          },
          {
            encodedFileId: "A2",
            eventCreationDate: new Date("2025-01-01T00:00:00Z"),
            dateDecision: null,
            numeroRecours: null,
            sensDecision: null,
            dataUrl: "/case_files/TA069/2600001/pieces/A2/data",
          },
        ],
      });

      expect(screen.getByRole("button", { name: /Décisions de COMED liées\s*2/ })).toBeTruthy();
      const rows = screen.getAllByRole("row").slice(1);
      expect(rows.map((row) => row.textContent)).toEqual([
        "14/03/202469-2024-00377RejetVoir la décision COMED du 14/03/2024",
        "Non renseignéNon renseignéNon renseignéVoir la décision COMED non datée",
      ]);
      const links = screen.getAllByRole("link", { name: /^Voir la décision COMED/ });
      expect(links.map((link) => link.getAttribute("href"))).toEqual([
        "/case_files/TA069/2600001/pieces/A1/data",
        "/case_files/TA069/2600001/pieces/A2/data",
      ]);
    });
  });
});
