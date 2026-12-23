import { caseFileKeyFromParams } from "@/app/lib/case-file-key";
import { isDefenseTabEnabled } from "@/app/lib/case-file-tabs";
import { fetchCaseFileDetail } from "@/app/lib/data/case-files";
import { fetchDefenseBriefConfig } from "@/app/lib/data/defense-brief-settings";
import { renderBrandBlock } from "@/app/lib/defense-brief/brand-block";
import { buildDefenseBriefDocx } from "@/app/lib/defense-brief/docx";
import { buildDefenseBriefInput } from "@/app/lib/defense-brief/fields";
import { findDefenseBriefTemplate } from "@/app/lib/defense-brief/templates";

// Per-user content built with Node.js APIs (font files read from disk).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ jurisdictionCode: string; caseFileNumber: string }>;
};

// Generate the defense brief of a case file. Nothing is stored; unknown values
// are printed as "XXX" and never prevent the download.
export async function GET(request: Request, { params }: RouteContext) {
  const key = caseFileKeyFromParams(await params);
  const query = new URL(request.url).searchParams;

  // Scoped read: null when unknown or outside the caller's jurisdictions.
  const caseFile = await fetchCaseFileDetail(key.jurisdictionCode, key.caseFileNumber);
  if (!caseFile) {
    return new Response("Dossier introuvable", { status: 404 });
  }
  if (!isDefenseTabEnabled(caseFile.lastStatus.label)) {
    return new Response("Ce dossier est terminé", { status: 400 });
  }

  const template = findDefenseBriefTemplate(query.get("type") ?? "", query.get("motif") ?? "");
  if (!template) {
    return new Response("Modèle de mémoire introuvable", { status: 400 });
  }

  const config = await fetchDefenseBriefConfig(caseFile.jurisdictionId);
  const departmentCode = query.get("departement");
  if (departmentCode && !config.departments.some(({ code }) => code === departmentCode)) {
    return new Response("Département non couvert par la juridiction du dossier", { status: 400 });
  }

  const input = buildDefenseBriefInput(caseFile, config, departmentCode);
  const docx = buildDefenseBriefDocx({
    blocks: template.build(input).blocks,
    input,
    now: new Date(),
    brandBlock: await renderBrandBlock(input.department?.settings?.prefectDesignation ?? ""),
  });

  const fileName = `Memoire_defense_${caseFile.caseFileNumber.replace(/[^\w-]/g, "_")}.docx`;
  return new Response(new Uint8Array(docx), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
