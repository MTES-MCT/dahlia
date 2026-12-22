import { LitigationType } from "@prisma/client";
import type { ClassifyCaseFilesOptions } from "../classification/classify-case-files";
import type { Reclassification } from "../classification/reclassify-case-files";
import { parseDivisionIds } from "./parse-args";

export const CLASSIFY_USAGE = `Usage: pnpm classify:case-files -- --jurisdiction <code> [options]

  --jurisdiction <code>            Code juridiction (ex. TA069). Obligatoire sauf --all-jurisdictions.
  --all-jurisdictions              Traite tous les dossiers, toutes juridictions confondues.
  --legalEntityDivisionIds <ids>   Filtre de divisions, séparées par des virgules.
  --overwrite                      Réécrit aussi les caractéristiques déjà renseignées.
  --reclassify <ancien>:<nouveau>  Corrige seulement les dossiers classés <ancien> par une règle et que les
                                   règles actuelles classent <nouveau> (ex. INJONCTION:REFERE).
  --dry-run                        Affiche ce qui serait écrit, sans rien modifier.
  --verbose                        Affiche une ligne par dossier modifié.
  --export-csv <fichier>           Écrit le résultat (un dossier par ligne) dans un fichier CSV.
`;

export interface ClassifyCliArgs extends ClassifyCaseFilesOptions {
  // Path of the CSV report to write; undefined when --export-csv is absent.
  exportCsv?: string;
  // Targeted correction run instead of the usual classification.
  reclassify?: Reclassification;
  // True when --help was asked, or when neither --jurisdiction nor
  // --all-jurisdictions was given (guard against classifying every
  // jurisdiction by accident).
  help: boolean;
}

function isLitigationType(value: string | undefined): value is LitigationType {
  return value !== undefined && Object.hasOwn(LitigationType, value);
}

// Throws rather than falling back: ignoring a mistyped value would launch the
// usual classification, which writes to other case files.
function parseReclassification(value: string | undefined): Reclassification {
  const [from, to, ...rest] = (value ?? "").split(":");
  if (!isLitigationType(from) || !isLitigationType(to) || from === to || rest.length > 0) {
    throw new Error(
      `--reclassify attend <ancien>:<nouveau>, parmi ${Object.keys(LitigationType).join(", ")}`,
    );
  }
  return { from, to };
}

// Parse process.argv for the standalone classification CLI. Pure function: no
// environment access, no I/O.
export function parseClassifyArgs(argv: string[] = process.argv): ClassifyCliArgs {
  const args: ClassifyCliArgs = {
    jurisdiction: undefined,
    legalEntityDivisionIds: [],
    overwrite: false,
    dryRun: false,
    verbose: false,
    exportCsv: undefined,
    help: false,
  };
  let allJurisdictions = false;

  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--jurisdiction" && i + 1 < argv.length) {
      args.jurisdiction = argv[++i];
    } else if (arg === "--all-jurisdictions") {
      allJurisdictions = true;
    } else if (arg === "--legalEntityDivisionIds" && i + 1 < argv.length) {
      args.legalEntityDivisionIds = parseDivisionIds(argv[++i]);
    } else if (arg === "--overwrite") {
      args.overwrite = true;
    } else if (arg === "--reclassify") {
      args.reclassify = parseReclassification(argv[++i]);
    } else if (arg === "--dry-run") {
      args.dryRun = true;
    } else if (arg === "--verbose") {
      args.verbose = true;
    } else if (arg === "--export-csv" && i + 1 < argv.length) {
      args.exportCsv = argv[++i];
    } else if (arg === "--help" || arg === "-h") {
      args.help = true;
    }
  }

  if (args.reclassify && args.overwrite) {
    throw new Error("--reclassify et --overwrite sont incompatibles");
  }
  if (allJurisdictions) args.jurisdiction = undefined;
  if (!allJurisdictions && !args.jurisdiction) args.help = true;

  return args;
}
