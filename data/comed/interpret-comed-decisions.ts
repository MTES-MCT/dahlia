import type { Prisma, PrismaClient } from "@prisma/client";
import { anonymizeDocumentIaResult } from "../anonymize";
import {
  COMED_DOCUMENT_TYPE,
  COMED_DOCUMENT_TYPES,
  DOCUMENT_IA_MAX_FILE_BYTES,
  DOCUMENT_IA_SUPPORTED_MIME_TYPES,
  flattenProperties,
  type DocumentIaClient,
  type DocumentIaExecution,
} from "../document-ia/client";
import type { TelerecoursClient } from "../telerecours/client.interface";
import { describeError, sleep } from "../telerecours/http";
import { syncAnonymizeByDefault } from "../sync-anonymize-default";
import {
  addApplyComedStats,
  applyComedDecisions,
  emptyApplyComedStats,
  type ApplyComedStats,
} from "./apply-comed-decisions";
import { caseFileKey, loadJurisdictionShortNames } from "./export-comed-files";
import { findComedDecisions, type ComedJurisdictionFilter } from "./find-comed-decisions";
import type { ComedDecision } from "./match-comed-decision";

const INTERPRETATION_LOOKUP_BATCH = 10_000;
const DEFAULT_RATE_LIMIT_MS = 150;

// Fields without which a COMED decision cannot be used (likely a verso, a
// partial scan or a cover letter): reported for manual review.
export const REQUIRED_COMED_FIELDS = ["numero_recours", "date_decision", "sens_decision"] as const;

export interface InterpretComedOptions {
  filter: ComedJurisdictionFilter;
  // Re-run DocumentIA even when the pièce already has a stored interpretation.
  force: boolean;
  documentIa: DocumentIaClient;
  // Télérecours client for a Dahlia jurisdiction short name (TA069, TA069bis…).
  getTelerecoursClient: (shortName: string) => TelerecoursClient;
  rateLimitMs?: number;
  // When set, copy each case file's confirmed decisions onto it right after its
  // pièces are interpreted (see apply-comed-decisions).
  apply?: { dryRun: boolean; overwrite: boolean };
}

export interface InterpretComedStats {
  candidates: number;
  alreadyInterpreted: number;
  confirmed: number;
  notComed: number;
  incomplete: number;
  skipped: number;
  failed: number;
  // Case files with several confirmed COMED decisions (recto/verso, duplicates,
  // successive decisions): to be reviewed.
  multipleDecisionCaseFiles: number;
  // Totals of the per-case-file reports, when `apply` is set.
  applied?: ApplyComedStats;
}

type InterpretationOutcome = Omit<
  Prisma.AttachedFileInterpretationUncheckedCreateInput,
  "jurisdictionCode" | "encodedFileId" | "workflowId"
>;

// Identify the file format from its first bytes: the Télérecours content-type
// header is not reliable enough (often application/octet-stream).
export function detectMimeType(data: Buffer, fallback?: string): string | undefined {
  if (data.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "image/jpeg";
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "image/png";
  }
  return fallback?.split(";")[0]?.trim() || undefined;
}

// Reason why a file cannot be sent to DocumentIA, or null when it can.
export function unsupportedFileReason(data: Buffer, mimeType: string | undefined): string | null {
  if (!mimeType || !DOCUMENT_IA_SUPPORTED_MIME_TYPES.has(mimeType)) {
    return `Format non supporté par DocumentIA : ${mimeType ?? "inconnu"}`;
  }
  if (data.byteLength > DOCUMENT_IA_MAX_FILE_BYTES) {
    return `Fichier trop volumineux pour DocumentIA : ${data.byteLength} octets`;
  }
  return null;
}

// Map a DocumentIA execution to the stored row. workflow_metadata is dropped:
// in debug mode it holds the full OCR text and prompts (personal data).
export function interpretationFromExecution(execution: DocumentIaExecution): InterpretationOutcome {
  if (execution.status === "FAILED") {
    return {
      status: "FAILED",
      documentType: null,
      confidence: null,
      metadata: undefined,
      rawResult: undefined,
      errorMessage: execution.errorMessage,
      executionId: execution.executionId,
    };
  }
  const rawResult: Record<string, unknown> = { ...execution.result };
  delete rawResult.workflow_metadata;
  const classification = execution.result.classification ?? null;
  return {
    status: "SUCCESS",
    documentType: classification?.document_type ?? execution.result.extraction?.type ?? null,
    confidence: classification?.confidence ?? null,
    metadata: flattenProperties(execution.result.extraction?.properties) as Prisma.InputJsonObject,
    rawResult: rawResult as Prisma.InputJsonObject,
    errorMessage: null,
    executionId: execution.executionId,
  };
}

// Case-file scope of the standalone CLI: soft-deleted dossiers are always left
// out (their pièces can no longer be downloaded); "ongoing" also leaves out
// closed ones, like the scraper's --enrich ongoing.
export function comedCaseFileScope(
  enrich: "all" | "ongoing",
  closedStatusLabels: readonly string[],
): Prisma.CaseFileWhereInput {
  return {
    isDeleted: false,
    ...(enrich === "ongoing" ? { lastStatus: { label: { notIn: [...closedStatusLabels] } } } : {}),
  };
}

export function missingComedFields(metadata: unknown): string[] {
  const values = (metadata ?? {}) as Record<string, unknown>;
  return REQUIRED_COMED_FIELDS.filter((field) => values[field] == null || values[field] === "");
}

function interpretationKey(jurisdictionCode: string, encodedFileId: string): string {
  return `${jurisdictionCode}\0${encodedFileId}`;
}

// Pièces whose interpretation is final: SUCCESS (whatever the classification)
// or SKIPPED (the file will not change). FAILED rows are retried.
async function loadDoneInterpretations(
  prisma: PrismaClient,
  decisions: readonly ComedDecision[],
): Promise<Set<string>> {
  const idsByCourt = new Map<string, string[]>();
  for (const decision of decisions) {
    const ids = idsByCourt.get(decision.jurisdictionCode) ?? [];
    ids.push(decision.encodedFileId);
    idsByCourt.set(decision.jurisdictionCode, ids);
  }

  const done = new Set<string>();
  for (const [jurisdictionCode, ids] of idsByCourt) {
    for (let offset = 0; offset < ids.length; offset += INTERPRETATION_LOOKUP_BATCH) {
      const rows = await prisma.attachedFileInterpretation.findMany({
        where: {
          jurisdictionCode,
          encodedFileId: { in: ids.slice(offset, offset + INTERPRETATION_LOOKUP_BATCH) },
          status: { in: ["SUCCESS", "SKIPPED"] },
        },
        select: { jurisdictionCode: true, encodedFileId: true },
      });
      for (const row of rows) done.add(interpretationKey(row.jurisdictionCode, row.encodedFileId));
    }
  }
  return done;
}

// Fields of a pièce needed to download it and store its interpretation.
type InterpretedPiece = Pick<
  ComedDecision,
  "jurisdictionCode" | "caseFileNumber" | "encodedFileId" | "fileName"
>;

async function saveInterpretation(
  prisma: PrismaClient,
  decision: InterpretedPiece,
  workflowId: string,
  outcome: InterpretationOutcome,
): Promise<void> {
  const key = {
    jurisdictionCode: decision.jurisdictionCode,
    encodedFileId: decision.encodedFileId,
  };
  const data = { ...outcome, workflowId };
  await prisma.attachedFileInterpretation.upsert({
    where: { jurisdictionCode_encodedFileId: key },
    create: { ...key, ...data },
    update: data,
  });
}

function failedOutcome(error: unknown): InterpretationOutcome {
  return { status: "FAILED", errorMessage: describeError(error) };
}

// Download the pièce (awaited, so Télérecours downloads stay sequential), then
// start its DocumentIA execution without waiting for it: the returned promise
// settles with the outcome and never rejects.
async function startInterpretation(
  decision: InterpretedPiece,
  telerecours: TelerecoursClient,
  shortName: string,
  documentIa: DocumentIaClient,
): Promise<{ outcome: Promise<InterpretationOutcome> }> {
  try {
    const file = await telerecours.downloadFile(decision.encodedFileId, shortName);
    const mimeType = detectMimeType(file.data, file.mimeType);
    const reason = unsupportedFileReason(file.data, mimeType);
    if (reason) {
      return { outcome: Promise.resolve({ status: "SKIPPED", errorMessage: reason }) };
    }
    return {
      outcome: interpretFile(decision, file.data, file.fileName, mimeType!, documentIa).catch(
        failedOutcome,
      ),
    };
  } catch (error) {
    return { outcome: Promise.resolve(failedOutcome(error)) };
  }
}

async function interpretOne(
  decision: InterpretedPiece,
  telerecours: TelerecoursClient,
  shortName: string,
  documentIa: DocumentIaClient,
): Promise<InterpretationOutcome> {
  const { outcome } = await startInterpretation(decision, telerecours, shortName, documentIa);
  return outcome;
}

async function interpretFile(
  decision: InterpretedPiece,
  data: Buffer,
  fileName: string | undefined,
  mimeType: string,
  documentIa: DocumentIaClient,
): Promise<InterpretationOutcome> {
  const execution = await documentIa.interpret(
    { data, fileName: fileName ?? decision.fileName, mimeType },
    {
      documentTypes: COMED_DOCUMENT_TYPES,
      metadata: {
        source: "dahlia",
        jurisdictionCode: decision.jurisdictionCode,
        encodedFileId: decision.encodedFileId,
      },
    },
  );
  // The real pièce is sent to DocumentIA; its answer is anonymized before being
  // stored, under the same rule as the Télérecours sync.
  const outcome = interpretationFromExecution(execution);
  return syncAnonymizeByDefault() ? anonymizeDocumentIaResult(outcome) : outcome;
}

// Find the COMED-decision candidates (by name, see match-comed-decision), send
// each one not yet interpreted to DocumentIA, and store the result in
// attached_file_interpretations. Candidates are processed case file by case
// file: with `apply`, the confirmed decisions of a case file are copied onto it
// as soon as its pièces are interpreted, so an interrupted run keeps the
// dossiers already done. Case files whose pièces were all interpreted before
// are updated too (no DocumentIA call).
export async function interpretComedDecisions(
  prisma: PrismaClient,
  options: InterpretComedOptions,
): Promise<InterpretComedStats> {
  const rateLimitMs = options.rateLimitMs ?? DEFAULT_RATE_LIMIT_MS;
  const candidates = await findComedDecisions(prisma, options.filter);
  const done = options.force
    ? new Set<string>()
    : await loadDoneInterpretations(prisma, candidates);
  const isTodo = (decision: ComedDecision) =>
    !done.has(interpretationKey(decision.jurisdictionCode, decision.encodedFileId));
  const todo = candidates.filter(isTodo);

  const stats: InterpretComedStats = {
    candidates: candidates.length,
    alreadyInterpreted: candidates.length - todo.length,
    confirmed: 0,
    notComed: 0,
    incomplete: 0,
    skipped: 0,
    failed: 0,
    multipleDecisionCaseFiles: 0,
    ...(options.apply ? { applied: emptyApplyComedStats() } : {}),
  };
  console.log(
    `→ ${candidates.length} pièce(s) candidate(s), ${stats.alreadyInterpreted} déjà interprétée(s), ` +
      `${todo.length} à envoyer à DocumentIA${options.force ? " (--force-document-ia)" : ""}.`,
  );
  if (todo.length === 0 && !options.apply) return stats;

  const shortNames =
    todo.length > 0 ? await loadJurisdictionShortNames(prisma, todo) : new Map<string, string>();
  const confirmedByCaseFile = new Map<string, number>();

  // Candidates come sorted by case file (see findComedDecisions).
  const byCaseFile = new Map<string, ComedDecision[]>();
  for (const decision of options.apply ? candidates : todo) {
    const key = caseFileKey(decision.jurisdictionCode, decision.caseFileNumber);
    byCaseFile.set(key, [...(byCaseFile.get(key) ?? []), decision]);
  }

  let index = 0;
  for (const [key, group] of byCaseFile) {
    // Batch per case file: its pièces are downloaded one by one, but their
    // DocumentIA executions run concurrently (the API takes one file per
    // execution); results are saved once all of them have settled.
    // ponytail: concurrency capped by the pièces of one case file, add a pool
    // across case files if DocumentIA throughput allows it (300 req/min per key).
    const started: {
      decision: ComedDecision;
      label: string;
      outcome: Promise<InterpretationOutcome>;
    }[] = [];
    for (const decision of group.filter(isTodo)) {
      index++;
      const shortName = shortNames.get(key) ?? decision.jurisdictionCode;
      const label =
        `  [${index}/${todo.length}] ${decision.jurisdictionCode} ${decision.caseFileNumber} ` +
        `${decision.fileName}`;
      const { outcome } = await startInterpretation(
        decision,
        options.getTelerecoursClient(shortName),
        shortName,
        options.documentIa,
      );
      started.push({ decision, label, outcome });
      if (index < todo.length && rateLimitMs > 0) await sleep(rateLimitMs);
    }

    for (const { decision, label, outcome: pending } of started) {
      const outcome = await pending;
      try {
        await saveInterpretation(prisma, decision, options.documentIa.workflowId, outcome);
      } catch (error) {
        stats.failed++;
        console.error(`${label} → échec d'enregistrement : ${describeError(error)}`);
        continue;
      }

      if (outcome.status === "SKIPPED") {
        stats.skipped++;
        console.warn(`${label} → ignorée : ${outcome.errorMessage}`);
      } else if (outcome.status === "FAILED") {
        stats.failed++;
        console.error(`${label} → échec : ${outcome.errorMessage}`);
      } else if (outcome.documentType === COMED_DOCUMENT_TYPE) {
        stats.confirmed++;
        confirmedByCaseFile.set(key, (confirmedByCaseFile.get(key) ?? 0) + 1);
        const missing = missingComedFields(outcome.metadata);
        if (missing.length > 0) {
          stats.incomplete++;
          console.warn(`${label} → décision COMED incomplète (manque : ${missing.join(", ")})`);
        } else {
          console.log(`${label} → décision COMED (confiance ${outcome.confidence ?? "?"})`);
        }
      } else {
        stats.notComed++;
        console.log(`${label} → pas une décision COMED (${outcome.documentType ?? "inconnu"})`);
      }
    }

    if (options.apply && stats.applied) {
      const first = group[0]!;
      try {
        const applied = await applyComedDecisions(prisma, {
          filter: caseFileOnlyFilter(options.filter, first.jurisdictionCode, first.caseFileNumber),
          ...options.apply,
          verbose: true,
        });
        addApplyComedStats(stats.applied, applied);
      } catch (error) {
        stats.failed++;
        console.error(
          `  ${first.jurisdictionCode} ${first.caseFileNumber} → échec du report sur le dossier : ` +
            describeError(error),
        );
      }
    }
  }

  stats.multipleDecisionCaseFiles = [...confirmedByCaseFile.values()].filter((n) => n > 1).length;
  return stats;
}

export type ReinterpretPieceResult = {
  status: InterpretationOutcome["status"];
  documentType: string | null;
  errorMessage: string | null;
};

// Re-run DocumentIA on a single pièce, whatever its stored interpretation, then
// copy its case file's confirmed decisions onto it (overwrite, like
// --force-document-ia). Used by the admin button of the pièces workspace; the
// caller is responsible for the access checks.
export async function reinterpretPiece(
  prisma: PrismaClient,
  piece: InterpretedPiece,
  deps: { documentIa: DocumentIaClient; telerecours: TelerecoursClient; shortName: string },
): Promise<ReinterpretPieceResult> {
  let outcome: InterpretationOutcome;
  try {
    outcome = await interpretOne(piece, deps.telerecours, deps.shortName, deps.documentIa);
  } catch (error) {
    outcome = { status: "FAILED", errorMessage: describeError(error) };
  }
  await saveInterpretation(prisma, piece, deps.documentIa.workflowId, outcome);

  if (outcome.status === "SUCCESS") {
    await applyComedDecisions(prisma, {
      filter: {
        jurisdictionCode: piece.jurisdictionCode,
        caseFile: {
          jurisdictionCode: piece.jurisdictionCode,
          caseFileNumber: piece.caseFileNumber,
        },
      },
      overwrite: true,
    });
  }

  return {
    status: outcome.status,
    documentType: outcome.documentType ?? null,
    errorMessage: outcome.errorMessage ?? null,
  };
}

// The run's perimeter, narrowed to one case file.
function caseFileOnlyFilter(
  filter: ComedJurisdictionFilter,
  jurisdictionCode: string,
  caseFileNumber: string,
): ComedJurisdictionFilter {
  return {
    jurisdictionCode,
    caseFile: { AND: [filter.caseFile ?? {}, { jurisdictionCode, caseFileNumber }] },
  };
}

export function logInterpretComedStats(stats: InterpretComedStats): void {
  console.log("--------------------------------------------------");
  console.log("INTERPRÉTATION DOCUMENTIA DES DÉCISIONS COMED");
  console.log(
    `  - candidates : ${stats.candidates} (déjà interprétées : ${stats.alreadyInterpreted})`,
  );
  console.log(`  - confirmées : ${stats.confirmed} (dont incomplètes : ${stats.incomplete})`);
  console.log(`  - non COMED : ${stats.notComed}`);
  console.log(`  - ignorées (format/taille) : ${stats.skipped}`);
  console.log(`  - échecs (réessayées au prochain lancement) : ${stats.failed}`);
  console.log(
    `  - dossiers avec plusieurs décisions confirmées dans ce lancement : ${stats.multipleDecisionCaseFiles}`,
  );
  console.log("--------------------------------------------------");
}
