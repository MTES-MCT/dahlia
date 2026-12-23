import type { Block, DefenseBriefInput, DefenseBriefTemplate, Run } from "../types";

const paragraph = (...runs: (string | Run)[]): Block => ({
  kind: "paragraph",
  runs: runs.map((run) => (typeof run === "string" ? { text: run } : run)),
});
const centered = (text: string, bold = false): Block => ({
  kind: "paragraph",
  align: "center",
  runs: [{ text, bold }],
});
const heading = (text: string): Block => paragraph({ text, bold: true });

const CLAIMANT = "{{civility}} {{claimant}}";

const BLOCKS: Block[] = [
  {
    kind: "titleBox",
    lines: ["MÉMOIRE EN DÉFENSE", "Recours en injonction", "Dossier n° {{caseFileNumber}}"],
  },
  centered("À Mesdames et Messieurs les Présidents et Conseillers du {{court}}"),
  centered("{{court}}\n{{courtAddress}}"),
  heading("POUR"),
  paragraph("{{prefectCapitalized}},\n{{directionAddress}}"),
  heading("CONTRE"),
  paragraph(CLAIMANT),
  paragraph(
    `{{courtSalutation}}, vous m’avez communiqué la requête introductive d’instance présentée par ${CLAIMANT}, laquelle appelle les observations suivantes dont j’ai l’honneur de vous faire part.`,
  ),
  centered("RAPPEL DES FAITS", true),
  paragraph(
    "La commission départementale de médiation « Droit au Logement Opposable » ({{department}}) a reconnu par décision du {{comedDecisionDate}} le relogement du requérant comme étant prioritaire et urgent au titre du DALO.",
  ),
  paragraph(
    "Par une requête introductive d’instance enregistrée au greffe de votre Tribunal le {{depositDate}} le requérant formule un « recours pour non proposition de logement ».",
  ),
  paragraph("L’affaire se présente en l’état."),
  centered("DISCUSSION", true),
  paragraph(
    `La requête de ${CLAIMANT} sera rejetée pour les raisons de fait et de droit qui suivent.`,
  ),
  heading("SUR L’IRRECEVABILITÉ DE LA REQUÊTE"),
  heading("1°/ EN DROIT"),
  paragraph(
    "Aux termes de l’article L. 441-2-3-1 du Code de la construction et de l’habitation (CCH) :",
  ),
  paragraph(
    "« ",
    {
      text: "Le demandeur qui a été reconnu par la commission de médiation comme prioritaire et comme devant être logé d’urgence et qui n’a pas reçu, dans un délai fixé par décret, une offre de logement tenant compte de ses besoins et de ses capacités ",
      italic: true,
    },
    {
      text: "peut introduire un recours devant la juridiction administrative tendant à ce que soit ordonné son logement ou son relogement.",
      bold: true,
      italic: true,
      underline: true,
    },
    {
      text: " / (...) / Le président du tribunal administratif ou le magistrat qu’il désigne, lorsqu’il constate que la demande a été reconnue comme prioritaire par la commission de médiation et doit être satisfaite d’urgence et que n’a pas été offert au demandeur un logement tenant compte de ses besoins et de ses capacités, ordonne le logement ou le relogement de celui-ci par l’Etat et peut assortir cette injonction d’une astreinte (...)",
      italic: true,
    },
    " ».",
  ),
  paragraph(
    "La jurisprudence administrative a retenu, concernant l’application combinée de l’article R. 441-16-1 du CCH et de l’article R. 778-2 du Code de justice administrative (",
    { text: "CE, 3 mai 2024, n° 476125", bold: true },
    ") :",
  ),
  paragraph(
    "« ",
    { text: "le recours", italic: true, underline: true },
    { text: " devant la juridiction administrative ", italic: true },
    { text: "prévu au I de l’article L. 441-2-3-1", italic: true, underline: true },
    {
      text: " peut être introduit par le demandeur qui n’a pas reçu d’offre de logement tenant compte de ses besoins et capacités passé ",
      italic: true,
    },
    {
      text: "un délai de trois mois à compter de la décision de la commission de médiation",
      bold: true,
      italic: true,
    },
    {
      text: " le reconnaissant comme prioritaire et comme devant être logé d’urgence",
      italic: true,
    },
    " [...] ",
    {
      text: "dans les départements comportant au moins une agglomération, ou une partie d’une agglomération, de plus de 300 000 habitants",
      underline: true,
    },
    ",",
    { text: " ce ", bold: true },
    { text: "délai est de six mois", bold: true, underline: true },
    " », ",
    {
      text: "ce recours doit alors être présenté dans un délai de quatre mois suivant l’expiration de ce délai.",
      bold: true,
      underline: true,
    },
  ),
  paragraph("Toute requête doit satisfaire aux prescriptions précitées pour être recevable."),
  paragraph({ text: "2°/ EN FAIT", bold: true, underline: true }),
  paragraph(
    `${CLAIMANT} se prévaut de la décision du {{comedDecisionDate}} par laquelle la commission de médiation a reconnu le caractère prioritaire et urgent de sa situation.`,
  ),
  paragraph(
    "Toutefois cette décision fait mention des délais opposables à un éventuel recours fondé sur le I de l’article L. 441-2-3-1 du CCH, en précisant qu’un tel recours pourrait être présenté dans un délai de 4 mois après l’expiration d’un délai de 6 mois passé la reconnaissance de priorité, et en l’absence de relogement.",
  ),
  paragraph(
    `Or, la requête de ${CLAIMANT} n’a été enregistrée au greffe du Tribunal administratif que le {{depositDate}}.`,
  ),
  paragraph({
    text: `Dans ces conditions, la requête de ${CLAIMANT} doit être rejetée comme tardive.`,
    bold: true,
    underline: true,
  }),
  centered("PAR CES MOTIFS", true),
  paragraph(
    "Et sous réserve de tous autres à produire, déduire ou suppléer au besoin d’office, {{prefect}} conclut à ce qu’il plaise au {{court}} de bien vouloir :",
  ),
  paragraph(
    "1. ",
    { text: "REJETER", bold: true },
    ` la requête de ${CLAIMANT}, à raison de son irrecevabilité.`,
  ),
  centered("{{prefectDelegation}}"),
  centered("{{signatory}}"),
];

function warnings({ caseFile }: DefenseBriefInput): string[] {
  if (caseFile.comedDecisionDate && caseFile.depositDate) return [];
  return [
    "La date de la décision COMED ou celle de la requête est inconnue : elle sera remplacée par « XXX ».",
  ];
}

export const tardiveteTemplate = {
  litigationType: "INJONCTION",
  motive: "tardivete",
  motiveLabel: "Tardiveté",
  build: (input) => ({ blocks: BLOCKS, warnings: warnings(input) }),
} satisfies DefenseBriefTemplate;
