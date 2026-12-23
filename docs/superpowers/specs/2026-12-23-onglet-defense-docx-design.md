# Onglet « Défense » et génération du mémoire en .docx

Statut : validée le 23/12/2026. Branche de départ : `feat/defense-brief-configuration`.

## Intention

Depuis un dossier, un agent télécharge un projet de mémoire en défense (.docx) prérempli avec les données du dossier et la configuration du département. Il le relit, le complète et le dépose lui-même sur Télérecours.

**Sources** : maquette « Modèle de mémoire v2 » pour l'écran et l'en-tête ; `MD_MODELE_L_Tardivete_VMF.odt` pour le texte.

## Objectifs

- Un onglet « Défense » dans le détail d'un dossier.
- Un modèle disponible : Injonction, motif Tardiveté.
- Un .docx qui s'ouvre dans Word et LibreOffice, où l'agent distingue ce qui est prérempli de ce qui manque.

## Hors périmètre

- Aperçu du mémoire à l'écran.
- Édition des modèles dans l'administration (onglet « Contenu » de la maquette).
- Le modèle « Refus de proposition » de la maquette et les autres types de contentieux.
- Téléversement d'un logo : l'en-tête utilise le bloc marque.
- Conservation du fichier ou des choix de l'agent.
- Contrôle de la tardiveté à partir des dates : une aide à la génération sera étudiée plus tard.
- Contrôle du sens de la décision COMED ou du type de droit (DALO/DAHO) : l'agent choisit le modèle.

**Échec même si tout fonctionne** : un mémoire au nom du mauvais préfet, ou une donnée manquante qui passe inaperçue.

## Approches

| Approche                       | Pour                                                                        | Contre                                                          |
| ------------------------------ | --------------------------------------------------------------------------- | --------------------------------------------------------------- |
| **Blocs dans le code (choix)** | Structure de la maquette, surlignage par champ, testable, aucune dépendance | Texte modifiable par un développeur ; mise en page reconstruite |
| Fichier Word à trous           | Mise en page fidèle, retouche dans Word                                     | Champs découpés par Word ; à reprendre pour l'écran d'édition   |
| Bibliothèque `docx`            | API lisible                                                                 | Dépendance pour des paragraphes, un tableau et un pied de page  |

## Écran

```
[Synthèse] [Historique (n)] [Pièces (n)] [Défense]

Proposition de mémoire en défense
Type de contentieux   [Recours injonction v]
Motif                 [Tardiveté          v]
Département           [Sélectionner       v]   <- seulement si plusieurs

(!) avertissements éventuels
[Télécharger le projet de mémoire]
```

- L'onglet est absent si le dossier est terminé (`isTerminatedStatusLabel`) ; `?tab=defense` ramène alors à la synthèse.
- Le type est prérempli avec `litigationType`. Le changer ici ne modifie pas le dossier.
- Sans modèle pour le choix : « Modèle de mémoire prochainement disponible dans DAHLIA », sans bouton.
- **Département** : un seul couvert, il est utilisé et affiché en texte ; plusieurs, l'agent choisit et rien n'est présélectionné ; aucun couvert ou aucun choisi, le mémoire reste générable avec des « XXX ».
- Le bouton ouvre la modale d'avertissement de la maquette (« J'ai compris, télécharger »).

**Règle : dès qu'un modèle existe, le mémoire est toujours générable.** Toute valeur vide est remplacée par « XXX ». Un encart d'avertissement DSFR (`Alert`, sévérité « warning »), placé au-dessus du bouton, liste les points à vérifier :

- aucun département n'est couvert par la juridiction, ou aucun n'est choisi ;
- le département n'a pas de configuration enregistrée ;
- la date de la décision COMED ou de la requête manque.

## Contenu du document

1. En-tête de première page :
   - **bloc marque en image**, identique à l'aperçu de `/admin/defense-briefs` : Marianne, désignation du préfet en police Marianne Bold, devise. L'image est générée à chaque téléchargement avec la désignation du département et porte un texte alternatif ;
   - sous l'image, en texte modifiable, d'après la maquette : direction, « Affaire suivie par : XXX », courriel, date du jour ;
   - sans désignation enregistrée, l'image ne contient que la Marianne et la devise, suivies d'un « XXX » en texte, pour que l'agent puisse le compléter dans Word.
2. Corps, d'après le .odt : encadré de titre, tribunal destinataire, POUR / CONTRE, rappel des faits, discussion, par ces motifs, signature.
3. Pied de page : direction, adresse, téléphone, numéro de page.

| Champ                                     | Source                                                                                                                        |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| N° de dossier                             | `caseFileNumber`                                                                                                              |
| Requérant                                 | acteur `isMainClaimant`                                                                                                       |
| Date de la décision COMED                 | `comedDecisionDate`                                                                                                           |
| Date d'enregistrement de la requête       | `depositDate`                                                                                                                 |
| Dénomination et civilité du préfet        | `DefenseBriefSettings` du département retenu, parmi ceux de la juridiction du dossier ; jamais déduites du nom du département |
| Direction, adresse, contacts              | `DefenseBriefSettings` du même département                                                                                    |
| Tribunal, présidence, adresse             | `Jurisdiction.court*` du dossier                                                                                              |
| Département de la commission de médiation | `Department.name` du même département, entre parenthèses                                                                      |
| Affaire suivie par, signataire            | inconnus : toujours à compléter                                                                                               |

- Donnée du dossier : surlignée en jaune. Donnée manquante, y compris de configuration : « XXX » en noir gras sur fond rouge (un texte blanc disparaîtrait dans les lecteurs qui ignorent le surlignage). Configuration présente : texte normal.
- « Mme/M. » est surligné en rouge : DAHLIA ne connaît pas la civilité du requérant.
- Les dates sont formatées dans le fuseau Europe/Paris.
- Formule du préfet, règle de la maquette : « la préfète … » si la désignation commence par « Préfète », « Madame le préfet … » si la civilité est Madame, sinon « le préfet … ».

## Construction

- `app/lib/defense-brief/templates/` : un dossier par typologie de modèle.
  - `types.ts` : l'interface commune ci-dessous et les types de blocs.
  - `index.ts` : liste des modèles et recherche par type de contentieux et motif ; seul point d'entrée du reste du code.
  - `tardivete/template.ts` : texte du .odt avec champs `{{…}}`.
- `app/lib/defense-brief/fields.ts` : dossier + configuration → `DefenseBriefInput`, puis valeur de chaque champ (fonctions pures).
- `app/lib/defense-brief/docx.ts` : blocs + valeurs → .docx avec `fflate`. Toute valeur est échappée en XML et les caractères de contrôle sont retirés.
- `app/lib/data/defense-brief-settings.ts` : lecture des départements, de leur configuration et du tribunal pour la juridiction du dossier.
- `app/ui/case-file/case-file-defense-panel.tsx` : composant client (listes, modale).
- `GET …/[caseFileNumber]/defense/download?type=…&motif=…&departement=…` : route Node.js.
- `app/lib/defense-brief/brand-block.tsx` : bloc marque en PNG avec `ImageResponse` (`next/og`, inclus dans Next.js), à partir de la police `Marianne-Bold.woff` et des SVG du paquet `@codegouvfr/react-dsfr` installé. Une ligne trop longue est coupée entre deux mots. Essai concluant hors du dépôt. PNG plutôt que SVG dans le .docx, car le SVG n'est pas affiché par toutes les versions de Word.
- Aucune migration.

### Interface d'un modèle

Tous les modèles reçoivent la même entrée et rendent la même sortie. TypeScript le vérifie à la compilation (`satisfies DefenseBriefTemplate`).

```ts
interface DefenseBriefTemplate {
  litigationType: LitigationType;
  motive: string; // stable key used in the URL, e.g. "tardivete"
  motiveLabel: string; // e.g. "Tardiveté"
  build(input: DefenseBriefInput): DefenseBriefOutput;
}

// Same data for every template; null means unknown, rendered as "XXX".
interface DefenseBriefInput {
  caseFile: {
    caseFileNumber: string;
    claimantName: string | null;
    comedDecisionDate: Date | null;
    depositDate: Date | null;
  };
  court: { name: string | null; presidency: string | null; addressLines: string[] };
  department: { name: string; settings: DefenseBriefSettingsInput | null } | null;
}

interface DefenseBriefOutput {
  blocks: Block[]; // body only
  warnings: string[]; // specific to the template
}
```

- L'en-tête, le pied de page, le remplacement des champs, les « XXX », les surlignages et les avertissements de configuration sont communs : un modèle ne les gère pas.
- Ajouter un modèle : créer son dossier et l'ajouter à `index.ts`. L'écran, la route et le générateur ne changent pas.

## Sécurité

- La route lit le dossier par `fetchCaseFileDetail`, donc dans le périmètre de l'agent ; sinon 404.
- `departement` est facultatif ; s'il est fourni, il doit être couvert par la juridiction du dossier ; `type` et `motif` doivent désigner un modèle existant ; dossier non terminé. Sinon 400.
- Réponse en `Cache-Control: no-store`. Aucune donnée personnelle dans l'URL au-delà du numéro de dossier déjà présent, ni dans les journaux.

## Vérification

- Tests unitaires : contrat commun exécuté sur chaque modèle de `index.ts` (clé unique, champs connus, génération avec une entrée entièrement vide), champs présents et manquants, formules du préfet, échappement XML, archive relue, image du bloc marque présente et valide, route (404, 400, département absent ou hors juridiction), onglet et panneau.
- Contrôle manuel : parcours dans l'application et ouverture du fichier dans un traitement de texte.
- `pnpm test`, `tsc`, lint, puis `/security-review` avant la PR.

## Écarts avec le .odt, confirmés

1. Le bloc « Pièces jointes » est retiré du modèle.
2. « suivant l'expiration et ce délai » devient « suivant l'expiration de ce délai ».
3. Préfet du Rhône et tribunal de Lyon, en dur dans les conclusions, viennent de la configuration.
4. « La commission départementale de médiation […] de la Seine-Saint-Denis » devient « La commission départementale de médiation […] (Seine-Saint-Denis) » : le nom vient de la base, sans table de prépositions dans le code.

Les citations juridiques sont reprises telles quelles, sans vérification juridique.
