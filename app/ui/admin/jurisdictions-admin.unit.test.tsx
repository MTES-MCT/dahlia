import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, within, fireEvent } from "@testing-library/react";
import { JurisdictionRowActions, JurisdictionsActionsProvider } from "./jurisdictions-actions";
import type { DepartmentOption, JurisdictionAdminRow } from "@/app/lib/data/jurisdictions";

vi.mock("@/app/(protected)/admin/jurisdiction/actions", () => ({
  updateJurisdictionFormAction: vi.fn(async () => ({ ok: true })),
}));

const sampleJurisdiction: JurisdictionAdminRow = {
  id: 1,
  name: "Tribunal administratif de Lyon",
  shortName: "TA069",
  courtName: "",
  courtPresidency: "",
  courtAddress: "",
  departmentCodes: ["69"],
};

const sampleDepartments: DepartmentOption[] = [
  { code: "01", name: "Ain", jurisdictionShortNames: ["TA069bis"] },
  { code: "69", name: "Rhône", jurisdictionShortNames: ["TA069", "TA069bis"] },
];

function mockDsfrModalApi() {
  (
    window as unknown as {
      dsfr: (element: HTMLElement) => { modal: { disclose: () => void; conceal: () => void } };
    }
  ).dsfr = (element: HTMLElement) => ({
    modal: {
      disclose: () => {
        element.setAttribute("open", "");
        element.setAttribute("aria-modal", "true");
        element.classList.add("fr-modal--opened");
      },
      conceal: () => {
        element.removeAttribute("open");
        element.removeAttribute("aria-modal");
        element.classList.remove("fr-modal--opened");
      },
    },
  });
}

describe("JurisdictionRowActions", () => {
  beforeEach(() => {
    mockDsfrModalApi();
  });

  afterEach(() => {
    cleanup();
  });

  it("ouvre la modale d'édition pré-remplie sans suppression", () => {
    render(
      <JurisdictionsActionsProvider departments={sampleDepartments}>
        <JurisdictionRowActions jurisdiction={sampleJurisdiction} />
      </JurisdictionsActionsProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Modifier TA069/ }));

    const dialog = document.getElementById("admin-edit-jurisdiction-modal");
    expect(dialog?.classList.contains("fr-modal--opened")).toBe(true);
    expect(within(dialog as HTMLElement).getByDisplayValue("TA069")).toBeTruthy();
    expect(
      within(dialog as HTMLElement).getByDisplayValue("Tribunal administratif de Lyon"),
    ).toBeTruthy();
    expect(within(dialog as HTMLElement).getByRole("button", { name: /Enregistrer/ })).toBeTruthy();
    expect(within(dialog as HTMLElement).queryByRole("button", { name: /Supprimer/ })).toBeNull();
  });

  it("présélectionne les départements et signale les autres juridictions qui les couvrent", () => {
    render(
      <JurisdictionsActionsProvider departments={sampleDepartments}>
        <JurisdictionRowActions jurisdiction={sampleJurisdiction} />
      </JurisdictionsActionsProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Modifier TA069/ }));

    const dialog = within(document.getElementById("admin-edit-jurisdiction-modal") as HTMLElement);
    const rhone = dialog.getByRole("option", {
      name: "69 — Rhône (TA069bis)",
    }) as HTMLOptionElement;
    const ain = dialog.getByRole("option", { name: "01 — Ain (TA069bis)" }) as HTMLOptionElement;
    expect(rhone.selected).toBe(true);
    expect(ain.selected).toBe(false);
    expect(dialog.getByLabelText(/Adresse du tribunal administratif/)).toBeTruthy();
  });
});
