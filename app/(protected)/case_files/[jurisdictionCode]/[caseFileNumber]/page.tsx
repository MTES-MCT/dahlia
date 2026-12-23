import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { auth } from "@/app/lib/auth";
import { fetchCaseFileDetail } from "@/app/lib/data/case-files";
import { fetchTagOptions } from "@/app/lib/data/tags";
import { getCaseFileDisplayName } from "@/app/lib/case-file-format";
import { caseFileKeyFromParams } from "@/app/lib/case-file-key";
import { CaseFileBreadcrumb } from "@/app/ui/breadcrumb/case-file-breadcrumb";
import { CaseFileDetailsCard } from "@/app/ui/card/case-file-details-card";
import { CaseFileTabs } from "@/app/ui/tabs/case-file-tabs";
import { isDefenseTabEnabled, parseCaseFileTab } from "@/app/lib/case-file-tabs";
import clsx from "clsx";
type Props = {
  params: Promise<{ jurisdictionCode: string; caseFileNumber: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { jurisdictionCode, caseFileNumber } = caseFileKeyFromParams(await params);
  const caseFile = await fetchCaseFileDetail(jurisdictionCode, caseFileNumber);

  // Same label as the breadcrumb and the details card, so the tab title matches
  // what is displayed on the page.
  return {
    title: caseFile ? `Dossier ${getCaseFileDisplayName(caseFile)}` : "Dossier introuvable",
  };
}

export default async function Page({ params, searchParams }: Props) {
  const { jurisdictionCode, caseFileNumber } = caseFileKeyFromParams(await params);
  const resolvedSearchParams = await searchParams;
  const session = await auth.api.getSession({ headers: await headers() });
  const isAdmin = session?.user?.isValidated === true && session.user.isAdmin === true;
  const [caseFile, availableTags] = await Promise.all([
    fetchCaseFileDetail(jurisdictionCode, caseFileNumber),
    fetchTagOptions(),
  ]);

  if (!caseFile) {
    notFound();
  }

  const defenseEnabled = isDefenseTabEnabled(caseFile.lastStatus.label);
  const tab = parseCaseFileTab(
    resolvedSearchParams.tab,
    resolvedSearchParams,
    isAdmin,
    defenseEnabled,
  );

  // The pièces tab is a full-viewport workspace: the details card + tabs fill the
  // screen and the panel scrolls internally. Other tabs keep the natural page flow.
  const isPieces = tab === "pieces";

  return (
    <>
      <CaseFileBreadcrumb caseFile={caseFile} searchParams={resolvedSearchParams} />

      {/* Anchor target: navigating to this page with `#case-file-details` aligns
          the viewport to the top of this block (details card), scrolling the
          breadcrumb out of view. Kept off the sticky details card itself, since
          anchoring to a sticky element mis-computes the scroll target. */}
      <div
        id="case-file-details"
        className={clsx(
          "flex",
          "flex-col",
          isPieces ? clsx("h-screen", "min-h-0") : clsx("min-h-0", "flex-1"),
        )}
      >
        <CaseFileDetailsCard caseFile={caseFile} />

        <CaseFileTabs
          caseFile={caseFile}
          tab={tab}
          searchParams={resolvedSearchParams}
          availableTags={availableTags}
          isAdmin={isAdmin}
          defenseEnabled={defenseEnabled}
        />
      </div>
    </>
  );
}
