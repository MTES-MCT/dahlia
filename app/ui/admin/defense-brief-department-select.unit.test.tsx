import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";
import { DefenseBriefDepartmentSelect } from "./defense-brief-department-select";
import { DefenseBriefSettingsForm } from "./defense-brief-settings-form";
import type { DefenseBriefDepartmentDetail } from "@/app/lib/data/defense-brief-settings";

const mockPush = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mockPush }) }));

vi.mock("@/app/(protected)/admin/defense-briefs/actions", () => ({
  saveDefenseBriefSettingsFormAction: vi.fn(),
}));

const DEPARTMENTS = [
  { code: "03", name: "Allier" },
  { code: "69", name: "Rhône" },
];

const DEPARTMENT: DefenseBriefDepartmentDetail = {
  code: "69",
  name: "Rhône",
  courts: [],
  settings: {
    prefectCivility: "MADAME",
    prefectDesignation: "Préfète\ndu Rhône",
    issuingDirection: "DDETS",
    issuingDirectionOther: "",
    directionAddress: "8-10 rue du Nord",
    directionEmail: "ddets@rhone.gouv.fr",
    directionPhone: "04 87 76 73 73",
    updatedAt: new Date("2026-12-09T10:00:00Z"),
    updatedByName: null,
  },
};

function renderPage(department: DefenseBriefDepartmentDetail | null = DEPARTMENT) {
  return render(
    <>
      <DefenseBriefDepartmentSelect departments={DEPARTMENTS} department={department} />
      {department && <DefenseBriefSettingsForm department={department} />}
    </>,
  );
}

function select(): HTMLSelectElement {
  return screen.getByRole("combobox", { name: /^Département/ });
}

describe("DefenseBriefDepartmentSelect", () => {
  const confirmSpy = vi.spyOn(window, "confirm");

  beforeEach(() => {
    vi.clearAllMocks();
    confirmSpy.mockReturnValue(false);
  });
  afterEach(cleanup);

  it("affiche la page du département choisi quand aucun n'est affiché", () => {
    renderPage(null);

    fireEvent.change(select(), { target: { value: "03" } });

    expect(mockPush).toHaveBeenCalledWith("?department=03");
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it("redirige sans confirmation quand le formulaire n'est pas modifié", () => {
    renderPage();

    fireEvent.change(select(), { target: { value: "03" } });

    expect(mockPush).toHaveBeenCalledWith("?department=03");
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it("reste sur le département quand l'utilisateur garde ses modifications", () => {
    const { container } = renderPage();
    const address = container.querySelector<HTMLTextAreaElement>('[name="directionAddress"]')!;
    fireEvent.change(address, { target: { value: "1 rue Neuve" } });

    fireEvent.change(select(), { target: { value: "03" } });

    expect(confirmSpy).toHaveBeenCalledOnce();
    expect(mockPush).not.toHaveBeenCalled();
    expect(select().value).toBe("69");
    expect(address.value).toBe("1 rue Neuve");
  });

  it("redirige quand l'utilisateur accepte de perdre ses modifications", () => {
    confirmSpy.mockReturnValue(true);
    renderPage();
    fireEvent.click(screen.getByLabelText("Monsieur"));

    fireEvent.change(select(), { target: { value: "03" } });

    expect(mockPush).toHaveBeenCalledWith("?department=03");
  });
});
