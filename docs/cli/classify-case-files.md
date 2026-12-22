---
title: Classification automatique des dossiers
topics: [classification, cli]
code:
  - data/cli/classify-case-files.ts
  - data/classification/
pnpm: classify:case-files
---

# Classification automatique des dossiers — `pnpm classify:case-files`

Les caractéristiques métier d'un dossier — `litigationType` (type de contentieux)
et `rightType` (DALO / DAHO / ni DALO ni DAHO) — sont saisies à la main dans l'application. Un
moteur de règles (`data/classification/`) permet de les **déduire du texte
scrapé** : aujourd'hui le titre Télérecours, demain la décision (les deux champs
sont déjà exposés au moteur).

Chaque valeur posée par le moteur est tracée dans `field_changes` (`model = CaseFile`).
Le bloc « Qualification du dossier » (onglet Synthèse) demande une revue par un
agent tant qu'un changement de `litigationType` ou `rightType` est plus récent
que `case_files.qualificationValidatedAt`. Enregistrer le bloc ne met cette date
à jour que si une revue était en attente : sinon, seuls les champs sont enregistrés.

Le champ `summary` (anciennement la « Raison ») est **déprécié** : il n'apparaît
plus dans les formulaires ni dans le nom d'affichage des dossiers. La colonne
reste en base et le moteur de classification continue de la remplir.

```sh
# Simuler la classification d'une juridiction (aucune écriture)
pnpm classify:case-files -- --jurisdiction TA069 --dry-run

# Remplir les caractéristiques vides des dossiers de TA069
pnpm classify:case-files -- --jurisdiction TA069

# Recalculer et réécrire aussi les caractéristiques déjà renseignées
pnpm classify:case-files -- --jurisdiction TA069 --overwrite

# Simuler la correction des référés classés à tort en injonction, puis relire le CSV
pnpm classify:case-files -- --jurisdiction TA034 --reclassify INJONCTION:REFERE --dry-run --export-csv audits/referes.csv

# Simuler et exporter le résultat en CSV (une ligne par dossier classé)
pnpm classify:case-files -- --jurisdiction TA069 --dry-run --export-csv audits/classification.csv
```

### Options du script

| Option                            | Défaut     | Description                                                                                                                                                                                                                                             |
| --------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--jurisdiction <code>`           | _(requis)_ | Code juridiction (`Jurisdiction.shortName`, ex. `TA069`). Sans lui ni `--all-jurisdictions`, le script affiche l'aide.                                                                                                                                  |
| `--all-jurisdictions`             | `false`    | Traite tous les dossiers, toutes juridictions confondues.                                                                                                                                                                                               |
| `--legalEntityDivisionIds <ids>`  | _(aucun)_  | Restreint le traitement à des divisions (ids séparés par des virgules).                                                                                                                                                                                 |
| `--overwrite`                     | `false`    | Réécrit les champs déjà renseignés. Par défaut, seuls les champs vides sont remplis : la saisie utilisateur est intacte.                                                                                                                                |
| `--reclassify <ancien>:<nouveau>` | _(aucun)_  | Reprise ciblée après une correction de règle, voir ci-dessous. Incompatible avec `--overwrite`.                                                                                                                                                         |
| `--dry-run`                       | `false`    | Affiche ce qui serait écrit, sans rien modifier.                                                                                                                                                                                                        |
| `--verbose`                       | `false`    | Une ligne par dossier modifié (déjà implicite en `--dry-run`). Sans effet avec `--reclassify`, qui liste toujours chaque dossier.                                                                                                                       |
| `--export-csv <fichier>`          | _(aucun)_  | Écrit le résultat dans un CSV : `jurisdictionCode, caseFileNumber, title, status, litigationType, rightType, summary, rules`. Les dossiers classés d'abord, puis **tous** les non reconnus (numéro, titre et statut, colonnes de classification vides). |

**Reprise ciblée (`--reclassify`)** : par défaut une règle corrigée ne vaut que
pour les dossiers pas encore classés, et `--overwrite` écraserait les choix des
agents. `--reclassify INJONCTION:REFERE` ne modifie que `litigationType`, sur les
dossiers classés `INJONCTION` par une règle et que les règles actuelles classent
`REFERE`. Les choix des agents ne sont pas dans `field_changes` : un dossier dont
l'origine est incertaine est listé (console et CSV, colonne `heldBack`) sans être
modifié. Le CSV contient `jurisdictionCode, caseFileNumber, title, status, from,
to, heldBack`. Chaque correction est tracée, donc le bloc « Qualification du
dossier » redemande une revue.

Les dossiers sans titre (`NULL` ou vide) sont ignorés : ils n'ont aucun texte à
analyser, ils ne sont donc ni comptés ni listés dans les non-reconnus.

La même fonctionnalité est disponible pendant la synchronisation Télérecours via
`--classify` et `--classify-overwrite` (phase D, cf. [scrape-telerecours.md](scrape-telerecours.md)). Les dossiers soft-supprimés sont toujours exclus.

Référence détaillée du moteur et des règles : [../../data/classification/rules.md](../../data/classification/rules.md).

### Fonctionnement du moteur de règles

1. Chaque champ analysé (`title`, `decision`) est **normalisé** : minuscules,
   accents retirés, toute suite de caractères non alphanumériques (apostrophes
   typographiques, `_`, `-`, `/`, retours à la ligne…) réduite à une espace.
   `"DALO_Liquidation d'astreinte"` et `"DALO - LIQUIDATION ASTREINTES"`
   deviennent ainsi la même chose aux yeux des règles.
2. Les règles de `rules.ts` sont évaluées **dans l'ordre** ; chaque règle est une
   regex écrite en forme normalisée, plus les attributs qu'elle attribue. Pour un
   attribut donné, **la première règle qui le fournit gagne** : les règles les
   plus spécifiques sont donc placées en premier. Une règle qui matche mais dont
   tous les attributs sont déjà pourvus n'a aucun effet.
3. Une règle peut se limiter à certains champs (`fields: ["decision"]`) et son
   `summary` peut être calculé à partir des groupes de capture (ex. « Référé
   liberté » vs « Référé suspension »).
4. L'écriture en base ne touche jamais un champ que les règles n'ont pas produit,
   ni — sans `--overwrite` — un champ déjà renseigné. Seule exception : la
   reprise ciblée `--reclassify`, qui remplace un `litigationType` écrit par une
   règle.
5. Chaque champ écrit est tracé dans la table `field_changes` (`model = CaseFile`,
   `modelId` = numéro de dossier, champ, ancienne et nouvelle valeur, règle dans
   `origin`, `changedAt`), dans la
   même transaction que la mise à jour du dossier. Rien n'est tracé en
   `--dry-run`.

Les règles sont ordonnées en sections :

| Section                    | Rôle                                                                                                                                                                       |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0. Ni DALO ni DAHO         | Référé liberté, hébergement d'urgence, arrêté / amende / collectivité : posent `rightType = NI_DALO_NI_DAHO` en premier, aucune autre règle ne peut alors poser DALO/DAHO. |
| A. Type de droit           | Absence de proposition d'hébergement → DAHO, puis acronyme explicite (`DALO`/`DAHO`) prioritaire sur le vocabulaire générique (« logement » / « hébergement »).            |
| B. Situations prioritaires | Référé nommé dans l'intitulé, puis exécution de jugement et carence en hébergement d'urgence : passent avant la section C, dont elles priment les marqueurs.               |
| C. Type de contentieux     | Marqueurs explicites : liquidation d'astreinte, référé, indemnitaire, injonction, excès de pouvoir.                                                                        |
| D. Situations qualifiantes | `summary` **et** `litigationType` (refus de reconnaissance prioritaire, rejet de la commission, absence de proposition…).                                                  |

### Ajouter une règle

Ajouter une entrée dans `DEFAULT_RULES` (`data/classification/rules.ts`), à la
bonne place dans l'ordre, avec un ou plusieurs `examples` : des titres **réels**
que la règle doit reconnaître. `rules.unit.test.ts` vérifie automatiquement que
chaque exemple est reconnu par sa règle et qu'aucune règle antérieure ne lui vole
ses attributs, en plus du tableau de cas de bout en bout. Un
`pnpm classify:case-files -- --jurisdiction TA069 --dry-run` liste les dossiers
non reconnus, utile pour repérer les règles manquantes.
