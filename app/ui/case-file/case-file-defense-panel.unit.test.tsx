import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { FULL_INPUT } from "@/app/lib/defense-brief/test-input.fixture";
import { caseFileWithActor } from "@/app/lib/test-support/case-file-actors.fixture";
import { CaseFileDefensePanel } from "./case-file-defense-panel";

const settings = FULL_INPUT.department!.settings;
const RHONE = { code: "69", name: "Rhône", settings };
const AIN = { code: "01", name: "Ain", settings: null };

function renderPanel(overrides: Partial<ComponentProps<typeof CaseFileDefensePanel>> = {}) {
  return render(
    <CaseFileDefensePanel
      downloadPath="/case_files/TA069/2600001/defense/download"
      litigationType="INJONCTION"
      caseFile={{ ...caseFileWithActor(), ...FULL_INPUT.caseFile }}
      config={{ court: FULL_INPUT.court, departments: [RHONE] }}
      {...overrides}
    />,
  );
}

const choose = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const downloadHref = () =>
  screen.getByRole("link", { name: /télécharger/i, hidden: true }).getAttribute("href");

describe("CaseFileDefensePanel", () => {
  afterEach(cleanup);

  it("préremplit le type de contentieux du dossier et propose ses motifs", () => {
    renderPanel();
    expect(screen.getByLabelText<HTMLSelectElement>("Type de contentieux").value).toBe(
      "INJONCTION",
    );
    expect(screen.getByRole("option", { name: "Tardiveté" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Télécharger le projet de mémoire" })).toBeNull();
  });

  it("annonce les modèles à venir pour un type sans modèle", () => {
    renderPanel({ litigationType: "INDEMNITAIRE" });
    expect(screen.getByText(/prochainement disponible dans DAHLIA/)).toBeTruthy();
    expect(screen.getByLabelText<HTMLSelectElement>("Motif").disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Télécharger le projet de mémoire" })).toBeNull();
  });

  it("utilise l'unique département sans demander de choix", () => {
    renderPanel();
    choose("Motif", "tardivete");
    expect(screen.queryByLabelText("Département")).toBeNull();
    expect(screen.getByText(/Rhône/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Télécharger le projet de mémoire" })).toBeTruthy();
    expect(downloadHref()).toBe(
      "/case_files/TA069/2600001/defense/download?type=INJONCTION&motif=tardivete&departement=69",
    );
  });

  it("reste téléchargeable sans département choisi, avec un avertissement", () => {
    renderPanel({ config: { court: FULL_INPUT.court, departments: [AIN, RHONE] } });
    choose("Motif", "tardivete");
    expect(screen.getByText(/Aucun département n’est retenu/)).toBeTruthy();
    expect(downloadHref()).toBe(
      "/case_files/TA069/2600001/defense/download?type=INJONCTION&motif=tardivete",
    );

    choose("Département", "01");
    expect(screen.getByText(/ne sont pas configurés pour ce département \(Ain\)/)).toBeTruthy();
    choose("Département", "69");
    expect(screen.queryByText("Points à vérifier")).toBeNull();
    expect(downloadHref()).toContain("&departement=69");
  });

  it("affiche les avertissements du modèle", () => {
    renderPanel({
      caseFile: { ...caseFileWithActor(), ...FULL_INPUT.caseFile, comedDecisionDate: null },
    });
    choose("Motif", "tardivete");
    expect(screen.getByText(/décision COMED ou celle de la requête est inconnue/)).toBeTruthy();
  });

  it("réinitialise le motif quand le type change", () => {
    renderPanel();
    choose("Motif", "tardivete");
    choose("Type de contentieux", "REFERE");
    choose("Type de contentieux", "INJONCTION");
    expect(screen.getByLabelText<HTMLSelectElement>("Motif").value).toBe("");
  });
});
