// Identify "commission de médiation" (COMED) decisions from attached-file
// metadata (name + file family), never from the file content.
//
// Rooted in comed-final.sql, extended for DALO naming typos and labels. The stored `*Normalized` columns are already
// lowercase and unaccented (Postgres `f_unaccent`) but still contain separators;
// `normalizeComedSearchName` does the separator rewrite the SQL CTE does, and
// the patterns below are the same POSIX expressions. Do not "fix" the trailing
// space on `arretes?` / `annulation` — the SQL requires it.

export type ComedVerdict = "certain" | "probable";

export interface ComedNameSource {
  dahliaNameNormalized: string | null;
  fileNameNormalized: string | null;
  fileTypeLabel: string | null;
}

export interface ComedDecision {
  jurisdictionCode: string;
  caseFileNumber: string;
  caseFileTitle: string | null;
  encodedFileId: string;
  fileName: string;
  fileTypeLabel: string;
  eventCreationDate: Date;
  verdict: ComedVerdict;
}

export interface AttachedFileComedSource extends ComedNameSource {
  encodedFileId: string;
  jurisdictionCode: string;
  caseFileNumber: string;
  fileName: string;
  fileTypeLabel: string;
  eventCreationDate: Date;
  caseFile: { title: string | null };
}

const AUTEUR_COMED = [
  "(^| )comed( |$)",
  "commission( de| la| departementale| dep| dptale)* mediation",
  "commission( de| du)? dalo",
  "commission (du )?droit au logement opposable",
].map((pattern) => new RegExp(pattern));

// Typos and separator breaks ("De?cision" → "de cision" after normalizeComedSearchName).
const EST_DECISION = [
  "(^| )(decision|decisions|decicsion|descision|decsion|de cision)( |$)",
  "(^| )decisions? contestees?( |$)",
  "notification (de la )?decision",
].map((pattern) => new RegExp(pattern));

const DALO_WORD = /(^| )dalo( |$)/;

// Outcome vocabulary on DALO-labelled pièces without the word "decision".
// "notification" stays on EST_DECISION ("notification de la decision") only — on DALO
// labels it mostly matches accusés and courriers, not COMED decisions.
const DALO_DECISION_VOCABULARY = [
  "(^| )(rejet|rejets|refus|avis)( |$)",
  "(^| )(favorable|defavorable)( |$)",
  "(^| )mediation( |$)",
].map((pattern) => new RegExp(pattern));

// Extra guards for DALO + vocabulary and commission + DALO probable branches.
const DALO_PROBABLE_ANTI = [
  "(^| )(communication|requete|requetes|courrier|courriers|lettre|lettres|mail|mails)( |$)",
  "(^| )(justificatif|accuse|lrar|secretariat|secretaire|copie|copies)( |$)",
  "(^| )(audience|audiences|referes?|refere)( |$)",
  "accuse de reception",
  "avis d audience",
].map((pattern) => new RegExp(pattern));

// Télérecours family labels treated like "Décision" for minimal "DALO + numbers" names only.
const DECISION_FAMILY_LABELS = new Set([
  "Décision",
  "Décision attaquée",
  "Décision de la juridiction",
]);

const EST_ACTE_ATTAQUE = [
  "(^| )(acte|actes) (attaque|attaques|litigieux)( |$)",
  "decisions? (attaquee?s?|contestee?s?|litigieuses?)( |$)",
].map((pattern) => new RegExp(pattern));

const ANTI_MOTIF = [
  "(^| )(recours|saisine|rapo)( |$)",
  "reglement interieur",
  "(^| )arretes? ",
  "composition",
  "justificatif de depot",
  "demande (de |)(pieces|documents|indemnitaire|prealable)",
  "indemnitaire",
  "accuse de reception du",
  "(^| )(courrier|courriers|lettre|echanges|message|messages|historique|correspondance)( |$)",
  "(^| )(prefet|prefete|prefecture|ddcs)( |$)",
  "(annule|annulant|annulation) ",
  "(^| )doctrine( |$)",
  "preuve de silence",
  "preuve du silence",
].map((pattern) => new RegExp(pattern));

const STRIP_AUTEUR_COMED = new RegExp(
  "(^| )(comed|commission( de| la| departementale| dep| dptale)* mediation|commission( de| du)? dalo|commission (du )?droit au logement opposable)( |$)",
  "g",
);

// Rule D: a COMED-only name may keep a word from this decision vocabulary
// (1_Rejet_COMED_17.12.24.pdf) and still count as certain.
const DECISION_VOCABULARY = new Set(["rejet", "rejets", "notification", "notifications"]);

const STOP_WORDS = new Set([
  "pdf",
  "doc",
  "docx",
  "du",
  "de",
  "des",
  "d",
  "la",
  "le",
  "l",
  "les",
  "et",
  "a",
  "au",
  "aux",
  "en",
  "n",
  "no",
  "bis",
  "ter",
  "piece",
  "pieces",
  "pj",
  "p",
  "janvier",
  "fevrier",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "aout",
  "septembre",
  "octobre",
  "novembre",
  "decembre",
]);

function matchesAny(value: string, patterns: readonly RegExp[]): boolean {
  return patterns.some((pattern) => pattern.test(value));
}

// Lowercase + unaccented columns, then any separator becomes a single space.
// Leading/trailing spaces are kept, as in the SQL `regexp_replace`.
export function normalizeComedSearchName(
  dahliaNameNormalized: string | null | undefined,
  fileNameNormalized: string | null | undefined,
): string {
  return `${dahliaNameNormalized ?? ""} ${fileNameNormalized ?? ""}`.replace(/[^a-z0-9]+/g, " ");
}

// Meaningful words left once the COMED mention, digits, the extension and
// function words are removed. Order does not matter (SQL uses array containment).
export function residualWords(normalizedName: string): string[] {
  const reste = normalizedName.replace(STRIP_AUTEUR_COMED, " ");
  return reste
    .split(" ")
    .filter((word) => word !== "" && !/^[0-9]+$/.test(word) && !STOP_WORDS.has(word));
}

function residualIsDecisionVocabulary(words: readonly string[]): boolean {
  return words.every((word) => DECISION_VOCABULARY.has(word));
}

function hasDaloWord(name: string): boolean {
  return DALO_WORD.test(name);
}

function matchesDaloDecisionVocabulary(name: string): boolean {
  if (!hasDaloWord(name) || matchesAny(name, DALO_PROBABLE_ANTI)) return false;
  return matchesAny(name, DALO_DECISION_VOCABULARY);
}

function isDecisionFamilyLabel(fileTypeLabel: string | null): boolean {
  return fileTypeLabel !== null && DECISION_FAMILY_LABELS.has(fileTypeLabel);
}

// "003 DALO", "DALO - 21.07.2021", etc. — only digits and function words besides DALO.
export function isMinimalDaloName(normalizedName: string): boolean {
  if (!hasDaloWord(normalizedName)) return false;
  const words = normalizedName
    .split(" ")
    .filter((word) => word !== "" && word !== "dalo" && !/^[0-9]+$/.test(word) && word !== "pdf");
  return words.length === 0;
}

// `null` when the file is not a COMED decision (SQL verdict "non", dropped by
// the WHERE). "certain" when the name states both the author and the nature, or
// states nothing but the COMED. "probable" when the Télérecours family label is
// "Décision", or the name states a decision or an attacked act (including short
// "Decision DALO …" labels), without naming the COMED.
export function classifyComedDecision(source: ComedNameSource): ComedVerdict | null {
  const name = normalizeComedSearchName(source.dahliaNameNormalized, source.fileNameNormalized);
  if (matchesAny(name, ANTI_MOTIF)) return null;

  const auteurComed = matchesAny(name, AUTEUR_COMED);
  const estDecision = matchesAny(name, EST_DECISION);
  const estActeAttaque = matchesAny(name, EST_ACTE_ATTAQUE);

  if (auteurComed && estDecision) return "certain";
  if (auteurComed && residualIsDecisionVocabulary(residualWords(name))) return "certain";
  if (
    auteurComed &&
    hasDaloWord(name) &&
    !matchesAny(name, DALO_PROBABLE_ANTI) &&
    !/(^| )(convocation|composition)( |$)/.test(name)
  ) {
    return "probable";
  }
  if (
    auteurComed &&
    /(^| )avis( |$)/.test(name) &&
    !matchesAny(name, DALO_PROBABLE_ANTI) &&
    !/(^| )(convocation|composition)( |$)/.test(name)
  ) {
    return "probable";
  }
  if (estDecision || estActeAttaque) return "probable";
  if (matchesDaloDecisionVocabulary(name)) return "probable";
  if (isMinimalDaloName(name) && isDecisionFamilyLabel(source.fileTypeLabel)) return "probable";
  if (source.fileTypeLabel === "Décision") return "probable";
  return null;
}

export function selectComedDecisions(files: readonly AttachedFileComedSource[]): ComedDecision[] {
  const decisions: ComedDecision[] = [];
  for (const file of files) {
    const verdict = classifyComedDecision(file);
    if (!verdict) continue;
    decisions.push({
      jurisdictionCode: file.jurisdictionCode,
      caseFileNumber: file.caseFileNumber,
      caseFileTitle: file.caseFile.title,
      encodedFileId: file.encodedFileId,
      fileName: file.fileName,
      fileTypeLabel: file.fileTypeLabel,
      eventCreationDate: file.eventCreationDate,
      verdict,
    });
  }
  return decisions;
}

// A case-file number is only unique within a court: count (court, number) pairs.
export function countComedDossiers(
  decisions: readonly { jurisdictionCode: string; caseFileNumber: string }[],
): number {
  return new Set(
    decisions.map((decision) => `${decision.jurisdictionCode}/${decision.caseFileNumber}`),
  ).size;
}
