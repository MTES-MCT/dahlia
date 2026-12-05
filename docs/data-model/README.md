# Modèle de données

Source de vérité : `prisma/schema/*.prisma`. Le diagramme entité-relation est dans [schema.md](schema.md) ; il est maintenu **manuellement** à partir de ces fichiers — le mettre à jour lors d'un changement de schéma.

## Identifiants Télérecours et `jurisdictionCode`

Les identifiants Télérecours (numéro de dossier, acteur, événement, pièce,
audience, conclusion, chambre) ne sont uniques **qu'au sein d'une juridiction**,
en général un tribunal administratif (TA069, TA034…). Chaque table concernée porte une
colonne `jurisdictionCode` (code du tribunal Télérecours) qui fait partie de sa clé
primaire et de toutes ses clés étrangères composites : `CaseFile` a pour clé
`(jurisdictionCode, caseFileNumber)`, `Actor` `(jurisdictionCode, id)`, etc. Une
ligne ne peut donc pas relier des objets de deux tribunaux. Les catalogues
nationaux (`Quality`, `Measure`, `Status`, `Urgency`, `ConclusionOperativePart`,
`LegalEntityDivision`, `FileFamilyType`) restent globaux.

`jurisdictionCode` n'est pas la juridiction Dahlia : TA069 et TA069bis sont deux
instances (`Jurisdiction.shortName`) du même tribunal, et partagent
`jurisdictionCode = TA069`. Ce code est enregistré sur `Jurisdiction` à sa
création, depuis `<shortName>_TELERECOURS_JURISDICTION` (à défaut le
`shortName`). Le scraper refuse de tourner si la variable ne correspond plus à la
valeur en base. L'URL d'un dossier est `/case_files/<jurisdictionCode>/<caseFileNumber>` ;
les anciennes URL `/case_files/<caseFileNumber>` redirigent quand le numéro est
sans ambiguïté.

La migration `jurisdiction_code_composite_keys` déduit le tribunal des dossiers
(`jurisdictionId`, qui ne doit jamais être `NULL`) et duplique par tribunal les
lignes déjà fusionnées par une collision (acteurs, audiences, conclusions,
chambres, événements). Après son déploiement, relancer un scrape complet
(`--all --enrich all`) de chaque juridiction pour corriger leur contenu.

Le champ `CaseFile.summary` est **déprécié** (plus affiché ni saisi dans
l'application) mais conservé en base.

## Résumé métier

`CaseFile` (dossier) relie `Actor` (requérant / défenseur), `Urgency`, `Status`,
`LegalEntityDivision`, audiences et conclusions. Les étiquettes applicatives
(`Tag`, M2M `case_file_tags`) sont administrées dans `/admin/tags` et ne sont pas
modifiées par le scraper. Voir aussi [AGENTS.md](../../AGENTS.md) (« Modèle métier »).
