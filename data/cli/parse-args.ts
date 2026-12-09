import { isDocumentIaEnvConfigured } from "../document-ia/client";
import { ENRICH_MODES, type Args, type EnrichMode } from "../scrape/pipeline";
import { syncAnonymizeByDefault } from "../sync-anonymize-default";
import { telerecoursApiJurisdictionCode } from "../telerecours/http";

export function getEnv(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing environment variable: ${key}`);
  }
  return value;
}

export function parseDivisionIds(value: string): number[] {
  return value
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .map(Number);
}

export const SCRAPE_USAGE = `Usage: pnpm scrape:telerecours -- [options]

  --jurisdiction <code>            Juridiction Dahlia (défaut TA069) : préfixe des variables
                                   <code>_TELERECOURS_* et valeur stockée en base.
                                   L'en-tête X-Jurisdiction-Code reprend ce code, sauf si
                                   <code>_TELERECOURS_JURISDICTION le surcharge.
  --page <n>                       Page de départ (0-based) de la liste des dossiers (défaut 0).
  --size <n>                       Nombre de dossiers par page (défaut 30).
  --sort <champ>                   Critère de tri transmis tel quel à l'API
                                   (défaut STATUS_DATE,desc).
  --all                            Récupère tous les dossiers, sans filtre de statut.
  --legalEntityDivisionIds <ids>   Filtre de divisions, séparées par des virgules (ex. 2488,1234).
                                   Défaut : <JURIDICTION>_TELERECOURS_DIVISIONS.
  --anonymize                      Anonymise les acteurs et leurs noms dans les textes du dossier avant insertion (défaut hors production, sauf NO_ANONYMIZE=true).
  --no-anonymize                   Désactive l'anonymisation.
  --enrich <all|ongoing|none>      Phases B, B.5 et C : ongoing (défaut, hors « Terminé »),
                                   all (y compris terminés), none (saute B, B.5 et C).
  --update-piece-name              Renseigne le nom Dahlia des pièces sans nom à partir du
                                   nom de fichier (ex. P_34_requete.pdf → 034 requete).
  --force-update-piece-name        Implique --update-piece-name ; renomme aussi les pièces déjà
                                   nommées (par le scraper ou un script), sauf celles qu'un
                                   utilisateur a renommées. Sans effet avec --enrich none (B/B.5/C).
  --force                          Phases B, B.5 et C : supprime les événements, pièces (et leurs
                                   métadonnées Dahlia) et liens entre dossiers présents en base
                                   mais plus renvoyés par Télérecours pour le dossier.
  --classify                       Exécute la phase D : classification automatique des dossiers.
  --classify-overwrite             Implique --classify ; réécrit aussi les champs déjà renseignés.
  --document-ia                    Exécute la phase E : interprétation DocumentIA des décisions
                                   COMED du périmètre (cf. --enrich : ongoing hors « Terminé »,
                                   all y compris terminés). Pièces déjà interprétées ignorées.
                                   Nécessite DOCUMENT_IA_URL et DOCUMENT_IA_API_KEY.
  --force-document-ia              Implique --document-ia ; réinterprète aussi les pièces déjà
                                   interprétées, et remplace le n° ComDalo / la date COMED déjà
                                   renseignés s'ils diffèrent de la décision la plus récente
                                   (y compris une saisie manuelle).
  --dry-run                        Qualification automatique sans écriture : la phase D et le
                                   report des décisions COMED de la phase E (n° ComDalo, date
                                   COMED, type des pièces) affichent les changements prévus sans
                                   les écrire. Les phases A à C et le stockage des
                                   interprétations DocumentIA écrivent normalement.
  --help, -h                       Affiche cette aide.
`;

// Resolved run configuration plus the CLI-only --help flag, which short-circuits
// the run in the entrypoint.
export interface ScrapeCliArgs extends Args {
  help: boolean;
}

// Flags that take a following value. Reaching one of these without that value
// means the option is known but incomplete, which is a different error from an
// unknown option.
const VALUE_FLAGS = new Set([
  "--jurisdiction",
  "--page",
  "--size",
  "--sort",
  "--legalEntityDivisionIds",
  "--enrich",
]);

export function parseEnrichMode(value: string): EnrichMode {
  for (const mode of ENRICH_MODES) {
    if (mode === value) return mode;
  }
  throw new Error(`Invalid --enrich value: "${value}". Expected all | ongoing | none.`);
}

// Parse process.argv into the resolved run configuration. Defaults come from the
// environment when not provided on the CLI (see syncAnonymizeByDefault(),
// divisions from <JURISDICTION>_TELERECOURS_DIVISIONS).
export function parseArgs(argv: string[] = process.argv): ScrapeCliArgs {
  const args: ScrapeCliArgs = {
    jurisdiction: "TA069",
    page: 0,
    size: 30,
    sort: "STATUS_DATE,desc",
    all: false,
    legalEntityDivisionIds: [],
    anonymize: syncAnonymizeByDefault(),
    enrich: "ongoing",
    updatePieceName: false,
    forceUpdatePieceName: false,
    force: false,
    classify: false,
    classifyOverwrite: false,
    documentIa: false,
    forceDocumentIa: false,
    help: false,
  };

  // Distinguish an explicit --legalEntityDivisionIds from the env-derived
  // default (resolved afterwards, since it depends on the jurisdiction).
  let divisionIdsFromCli = false;

  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--jurisdiction" && i + 1 < argv.length) {
      args.jurisdiction = argv[++i];
    } else if (arg === "--page" && i + 1 < argv.length) {
      args.page = parseInt(argv[++i], 10);
    } else if (arg === "--size" && i + 1 < argv.length) {
      args.size = parseInt(argv[++i], 10);
    } else if (arg === "--sort" && i + 1 < argv.length) {
      args.sort = argv[++i];
    } else if (arg === "--all") {
      args.all = true;
    } else if (arg === "--legalEntityDivisionIds" && i + 1 < argv.length) {
      args.legalEntityDivisionIds = parseDivisionIds(argv[++i]);
      divisionIdsFromCli = true;
    } else if (arg === "--anonymize") {
      args.anonymize = true;
    } else if (arg === "--no-anonymize") {
      args.anonymize = false;
    } else if (arg === "--enrich" && i + 1 < argv.length) {
      args.enrich = parseEnrichMode(argv[++i]);
    } else if (arg === "--update-piece-name") {
      args.updatePieceName = true;
    } else if (arg === "--force-update-piece-name") {
      // Implies --update-piece-name: forcing renames without renaming would
      // silently do nothing.
      args.updatePieceName = true;
      args.forceUpdatePieceName = true;
    } else if (arg === "--force") {
      args.force = true;
    } else if (arg === "--classify") {
      args.classify = true;
    } else if (arg === "--classify-overwrite") {
      // Implies --classify: asking for a rewrite without running the phase
      // would silently do nothing.
      args.classify = true;
      args.classifyOverwrite = true;
    } else if (arg === "--document-ia") {
      args.documentIa = true;
    } else if (arg === "--force-document-ia") {
      // Implies --document-ia, for the same reason as --classify-overwrite.
      args.documentIa = true;
      args.forceDocumentIa = true;
    } else if (arg === "--dry-run") {
      args.dryRun = true;
    } else if (arg === "--help" || arg === "-h") {
      args.help = true;
    } else if (arg === "--") {
      // pnpm consumes this separator before the script sees it, but a direct
      // invocation can still forward it. It is not an option.
    } else if (VALUE_FLAGS.has(arg)) {
      throw new Error(`Missing value for ${arg}.`);
    } else {
      throw new Error(`Unknown argument: ${arg}. Run with --help to list the available options.`);
    }
  }

  // Nothing to resolve or log when the run is only going to print the usage.
  if (args.help) return args;

  // Default for divisions: <JURISDICTION>_TELERECOURS_DIVISIONS env var
  // (e.g. TA069_TELERECOURS_DIVISIONS=2488,1234), unless provided via CLI.
  // If neither is set, the array stays empty and the division filter is simply
  // not applied (all divisions of the jurisdiction are scraped).
  if (!divisionIdsFromCli) {
    const envValue = process.env[`${args.jurisdiction}_TELERECOURS_DIVISIONS`];
    if (envValue) {
      args.legalEntityDivisionIds = parseDivisionIds(envValue);
      console.log("legalEntityDivisionIds set to", args.legalEntityDivisionIds);
    }
  }

  if (args.forceUpdatePieceName && args.enrich === "none") {
    console.warn(
      "⚠ --force-update-piece-name ignoré : --enrich none saute les phases B, B.5 et C.",
    );
  }

  if (args.documentIa && !isDocumentIaEnvConfigured()) {
    console.warn(
      "WARNING: Configuration DocumentIA manquante (DOCUMENT_IA_URL et DOCUMENT_IA_API_KEY). " +
        "--document-ia et --force-document-ia sont ignorés.",
    );
    args.documentIa = false;
    args.forceDocumentIa = false;
  }

  console.log("--------------------------------------------------");
  console.log("ARGUMENTS:");
  console.log("  - jurisdiction set to", args.jurisdiction);
  console.log("  - apiJurisdiction set to", telerecoursApiJurisdictionCode(args.jurisdiction));
  console.log("  - page set to", args.page);
  console.log("  - size set to", args.size);
  console.log("  - sort set to", args.sort);
  console.log("  - all set to", args.all);
  console.log("  - legalEntityDivisionIds set to", args.legalEntityDivisionIds);
  console.log("  - anonymize set to", args.anonymize);
  console.log("  - enrich set to", args.enrich);
  console.log("  - updatePieceName set to", args.updatePieceName);
  console.log("  - forceUpdatePieceName set to", args.forceUpdatePieceName);
  console.log("  - force set to", args.force);
  console.log("  - classify set to", args.classify);
  console.log("  - classifyOverwrite set to", args.classifyOverwrite);
  console.log("  - documentIa set to", args.documentIa);
  console.log("  - forceDocumentIa set to", args.forceDocumentIa);
  console.log("  - dryRun set to", args.dryRun ?? false);
  console.log("  - divisionIdsFromCli set to", divisionIdsFromCli);
  console.log("--------------------------------------------------");
  return args;
}
