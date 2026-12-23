# Règles de caractérisation des dossiers

Ce fichier décrit `rules.ts` : le jeu de règles qui déduit les caractéristiques
métier d’un dossier à partir de son texte libre. Il explique comment lire une
règle, pourquoi l’ordre compte, et comment le moteur s’en sert à la
classification.

## Ce que les règles produisent

Trois attributs, les mêmes que ceux produits par la classification automatique :

| Attribut         | Valeurs                                                                             | Sens                                                                      |
| ---------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `rightType`      | `DALO` / `DAHO` / `NI_DALO_NI_DAHO`                                                 | Droit au logement ou à l’hébergement, ou aucun des deux                   |
| `litigationType` | `LIQUIDATION_ASTREINTE`, `REFERE`, `INDEMNITAIRE`, `INJONCTION`, `EXCES_DE_POUVOIR` | Nature du recours                                                         |
| `summary`        | Chaîne libre courte                                                                 | **Déprécié** : plus affiché ni saisi dans l’application, conservé en base |

Une règle n’est pas obligée de tout remplir. Certaines ne posent que le type de
droit, d’autres seulement un `summary`. C’est voulu : plusieurs règles
**complètent** un même dossier, attribut par attribut.

## Quand et comment c’est utilisé

Le moteur est **pur** : `classify(input, rules)` reçoit du texte et renvoie un
résultat

1. Charge les dossiers non supprimés qui ont un **titre** (sans titre, rien à
   analyser : le dossier est ignoré, pas listé parmi les « non reconnus »).
2. Construit l’entrée du moteur :
   - `title` : intitulé Télérecours ;
   - `decision` : nature + dispositif de la dernière lecture de décision,
     concaténés (souvent encore vide aujourd’hui).
3. Appelle `classify()` avec `DEFAULT_RULES`.
4. Décide quoi écrire (`planCaseFileUpdate`) :
   - seulement les attributs que les règles ont **effectivement produits** ;
   - seulement s’ils **diffèrent** de la valeur en base ;
   - et, **sauf si c'est demandé explicitement avec les options `--overwrite` / `--classify-overwrite`**, seulement si le champ
     est encore vide — pour ne pas écraser une saisie humaine.

La reprise ciblée `--reclassify <ancien>:<nouveau>` (`reclassify-case-files.ts`)
suit une autre règle d’écriture : elle remplace un `litigationType` déjà
renseigné, mais seulement s’il a été écrit par une règle et n’a pas été validé
par un agent depuis. Détail :
[classify-case-files.md](../../docs/cli/classify-case-files.md).

Un dossier est « reconnu » dès qu’**au moins un** attribut a été déduit. Un
dossier « non reconnu » n’a matché aucune règle utile.

## Normalisation : écrire les motifs contre une forme canonique

Les titres Télérecours sont saisis à la main. Ponctuation, casses, accents,
tirets, underscores et retours à la ligne varient. Avant tout matching, chaque
champ passe par `normalizeText` :

- minuscules ;
- accents retirés (`hébergement` → `hebergement`) ;
- toute suite de caractères **non alphanumériques** réduite à **une** espace.

Conséquence : les motifs de `rules.ts` sont écrits **déjà normalisés**. On ne
cherche pas `d'astreinte` ni `d’astreinte`, mais `d astreinte`. On n’écrit pas
`hébergement`, mais `hebergement`.

Exemples d’équivalence :

| Titre brut                               | Texte vu par les règles                |
| ---------------------------------------- | -------------------------------------- |
| `DALO_Liquidation d'astreinte`           | `dalo liquidation d astreinte`         |
| `DALO - LIQUIDATION ASTREINTES`          | `dalo liquidation astreintes`          |
| `LOGEMENT - Recours en excès de pouvoir` | `logement recours en exces de pouvoir` |

`\b` (frontière de mot) reste pertinent : après normalisation, les mots sont
séparés par des espaces.

## Anatomie d’une règle

Chaque entrée de `DEFAULT_RULES` a cette forme :

```ts
{
  id: "litigation-refere",           // identifiant stable, tracé dans les logs / CSV
  description: "…",                  // pourquoi la règle existe (sorties --explain)
  pattern: /\breferes?\b( (liberte|suspension))?/, // regex (simplifiée ici) sur le texte NORMALISÉ
  fields: ["title"],                 // optionnel : champs à inspecter, dans l’ordre
  litigationType: "REFERE",          // attributs optionnels, indépendants
  rightType: "DALO",
  summary: "Référé",                 // chaîne fixe, ou fonction (match, texte) => string
  examples: ["…"],                   // titres réels Télérecours, testés automatiquement
}
```

Points d’interprétation :

- **`id`** : apparaît dans les logs (`ruleIds`) et le CSV d’export. Ne pas le
  renommer à la légère.
- **`pattern`** : un `String.match` (donc le **premier** match dans le champ,
  pas tous). Les groupes de capture servent surtout aux `summary` calculés.
- **`fields`** : par défaut `title` puis `decision`. Une règle restreinte à
  `["title"]` ignore volontairement le dispositif de la décision. C’est le cas
  du filet `litigation-annulation-decision` : le mot « annulation » dans un
  dispositif est trop générique (toutes chambres).
- **`summary` fonction** : reçoit le `RegExpMatchArray` et le texte normalisé.
  Exemple : `litigation-refere` distingue « Référé liberté », « Référé
  suspension » et « Référé ».
- **`examples`** : titres **bruts** (tels que dans Télérecours). Le test les
  normalise, vérifie que **cette** règle pose bien les attributs attendus, et
  qu’**aucune règle antérieure** ne les lui vole.

## Sémantique du moteur : la première règle gagne, par attribut

`classify()` parcourt `DEFAULT_RULES` de haut en bas. Pour chaque règle, il
essaie les champs dans l’ordre (`fields` ou `title` puis `decision`). Au
premier champ qui matche :

1. Pour chaque attribut que la règle **propose**, s’il n’est **pas encore
   renseigné** dans le résultat, il est posé.
2. Si au moins un attribut a réellement été posé, la règle est enregistrée dans
   `matches` (avec le champ et la liste des attributs qu’elle a contribués).
3. La règle n’est **plus réévaluée** sur les champs suivants.

Conséquences pratiques :

- **L’ordre dans `rules.ts` est de la sémantique**, pas de la documentation.
  Une règle trop générique placée trop haut « vole » l’attribut aux plus
  spécifiques.
- Les attributs sont **indépendants**. Un titre `DALO_Liquidation d'astreinte`
  est caractérisé par **deux** règles : l’une pose `rightType = DALO`, l’autre
  pose `litigationType` et `summary`.
- Une règle plus bas qui matche encore mais dont tous les attributs sont déjà
  pris **ne contribue rien** (elle n’apparaît pas dans `matches`).
- On peut donc laisser une règle de section B poser un `summary` informatif,
  puis une règle de section C poser seulement le `litigationType` manquant.

## Les six sections, de la plus spécifique à la plus générique

Le fichier est découpé en blocs 0 → E. Ce n’est pas décoratif : c’est
l’ordre d’évaluation.

### 0. Ni DALO ni DAHO (`rightType = NI_DALO_NI_DAHO`)

Évaluées **en premier** : dès que l’une matche, `rightType` est pris et
aucune règle suivante ne peut plus poser DALO ou DAHO. Le type de contentieux
reste, lui, déduit par les autres sections (un « référé liberté » reste un
`REFERE`).

| Id                                           | Motif                             |
| -------------------------------------------- | --------------------------------- |
| `right-type-none-refere-liberte`             | Référé liberté                    |
| `right-type-none-hebergement-urgence`        | Hébergement d’urgence             |
| `right-type-none-arrete-amende-collectivite` | Arrêté, amende ou collectivité(s) |

### A. Type de droit (`rightType` seulement)

But : décider DALO vs DAHO **avant** que le reste du titre ne brouille la
piste.

1. Absence de proposition d’hébergement → **DAHO**, même si le titre dit
   « DALO » ou « logement ».
2. Acronymes explicites `DAHO` puis `DALO`.
3. Mot « hébergement » sans acronyme → DAHO.
4. Mot « logement » / `logt` / `lgt` sans acronyme → DALO.

Ces règles ne touchent ni au contentieux ni à la raison.

### B. Situations au libellé prioritaire (`summary`, parfois `litigationType`)

Libellés plus parlants que le type de recours. Elles viennent **avant** la
section C pour que le `summary` soit déjà pris : une liquidation d’astreinte
plus bas ne pourra plus l’écraser.

| Id                                      | Raison posée                                | `litigationType`         |
| --------------------------------------- | ------------------------------------------- | ------------------------ |
| `litigation-refere`                     | Référé / Référé liberté / Référé suspension | `REFERE`                 |
| `situation-execution-jugement`          | Exécution de jugement                       | `INJONCTION`             |
| `situation-carence-hebergement-urgence` | Carence en hébergement d’urgence            | _(aucun — laissé à C–E)_ |

`litigation-refere` passe en tête : un référé nommé dans l’intitulé reste un
référé, quoi qu’il demande. Un référé suspension demande justement la
« suspension de l’exécution de la décision », à ne pas confondre avec
l’exécution d’un jugement. La règle ne lit que le titre et ignore les référés
qui citent une décision passée, souvent celle à exécuter : « ordonnance /
jugement / décision de référé » (numéro ou date numérique possibles entre les
deux), « juge des référés », « rendue / prononcée en référé ».

`situation-execution-jugement` couvre « exécution du jugement / de la décision
/ de l’ordonnance », « exe jugt » et « demande (d’)exécution ». Comme elle pose
aussi `INJONCTION`, ce type l’emporte sur les marqueurs de la section C (par
exemple une liquidation d’astreinte citée dans le même titre). La règle ne lit
que le titre : le dispositif d’une décision parle couramment d’exécution, quel
que soit l’objet du recours.

Pour `situation-carence-hebergement-urgence`, le type de contentieux, s’il est
identifiable par ailleurs, sera posé par C (ou D, ou E).

### C. Type de contentieux (marqueurs explicites)

Quand le titre **nomme** la procédure.

| Id                                 | `litigationType`        | `summary`                                        |
| ---------------------------------- | ----------------------- | ------------------------------------------------ |
| `litigation-faux-dalo`             | `EXCES_DE_POUVOIR`      | _(aucun)_                                        |
| `litigation-liquidation-astreinte` | `LIQUIDATION_ASTREINTE` | Liquidation d’astreinte                          |
| `litigation-demande-astreinte`     | `INJONCTION`            | _(aucun)_                                        |
| `litigation-refere-fallback`       | `REFERE`                | Référé / Référé liberté / Référé suspension      |
| `litigation-indemnitaire`          | `INDEMNITAIRE`          | Recours indemnitaire                             |
| `litigation-injonction`            | `INJONCTION`            | Recours en injonction                            |
| `litigation-exces-de-pouvoir`      | `EXCES_DE_POUVOIR`      | _(aucun — laissé aux situations plus parlantes)_ |

`litigation-refere-fallback` rattrape ce que `litigation-refere` écarte : un
référé cité seulement dans la décision, ou une « ordonnance de référé » sans
autre indication.

La règle indemnitaire est volontairement large : fautes de frappe
(`indemmitaire`), « indemnisation », « condamnation … à verser », « réparation
du préjudice », « trouble dans les conditions d’existence ».

### D. Situations qui **qualifient** la procédure (`summary` + `litigationType`)

Le titre décrit un **fait** d’où l’on infère le recours, sans le nommer.

| Id                                           | Inférence                                           | Pourquoi cet ordre interne                                                     |
| -------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------ |
| `situation-rejet-commission`                 | REP — recours contre le rejet de la commission      | La commission est nommée : c’est le libellé le plus précis                     |
| `situation-refus-reconnaissance-prioritaire` | REP — refus de reconnaissance prioritaire           | **Après** la précédente : si la commission est citée, on préfère son `summary` |
| `situation-sortie-dispositif`                | Injonction — recours contre la sortie du dispositif |                                                                                |
| `situation-refus-logement`                   | Injonction — refus de logement                      |                                                                                |
| `situation-absence-proposition-logement`     | Injonction DALO                                     |                                                                                |
| `situation-absence-proposition-hebergement`  | Injonction DAHO                                     | Le `rightType` DAHO a déjà été posé en A                                       |

### E. Filet de sécurité (évalué en dernier)

`litigation-annulation-decision` : une demande d’annulation d’une décision
administrative est un REP, avec le `summary` « Recours en annulation d’une
décision ».

Restreinte à `fields: ["title"]`. Dans un **dispositif**, « annulation de la
décision » est le libellé standard de **toute** annulation, y compris hors
DALO/DAHO. Matcher `decision` ramènerait des dossiers d’autres chambres.

## Exemple pas à pas

Titre : `DALO : absence de proposition d'hébergement. Décision du 05/01/2016.`

1. Normalisation →
   `dalo absence de proposition d hebergement decision du 05 01 2016`.
2. **0** : ni référé liberté, ni hébergement d’urgence, ni arrêté / amende /
   collectivité.
3. **A** `right-type-daho-absence-proposition-hebergement` → `rightType = DAHO`.
   Plus tard, `right-type-dalo-explicit` matcherait aussi « dalo », mais
   `rightType` est déjà pris.
4. **B** : aucun motif de référé / exécution / carence.
5. **C** : pas de liquidation, référé, indemnitaire, injonction **nommée**, ni
   « exces de pouvoir » / `rep`.
6. **D** `situation-absence-proposition-hebergement` →
   `litigationType = INJONCTION`,
   `summary = "Absence de proposition d'hébergement"`.
7. **E** matcherait « decision » dans un autre intitulé d’annulation ; ici
   `litigationType` et `summary` sont déjà posés, donc sans effet.

Résultat : DAHO + injonction + « Absence de proposition d’hébergement ».

Autre cas fréquent, `DALO_Liquidation d'astreinte` :

- 0 ne matche pas, A → DALO ;
- C → liquidation d’astreinte (type **et** raison) ;
- B n’a rien pris avant, donc C peut encore poser le `summary`.

## Lire `matches` (logs, CSV)

Chaque contribution est `{ ruleId, field, attributes }`. Un dossier typique
agrège plusieurs ids, par exemple :

```text
right-type-dalo-explicit + litigation-liquidation-astreinte
```

En `--dry-run` / `--verbose`, une ligne ressemble à :

```text
2400745: DALO_Liquidation d'astreinte, litigationType=LIQUIDATION_ASTREINTE, rightType=DALO, summary=Liquidation d'astreinte (right-type-dalo-explicit + litigation-liquidation-astreinte)
```

Si un attribut manque dans cette ligne, aucune règle ne l’a produit (ou il
était déjà en base et `--overwrite` n’est pas actif).

## Ajouter ou ajuster une règle

1. Placer la nouvelle entrée **dans la bonne section**, et **au bon rang**
   dans cette section (plus spécifique au-dessus).
2. Écrire le `pattern` contre du texte **normalisé**. Vérifier avec
   `normalizeText("titre réel")` si le motif est ambigu.
3. Ne renseigner que les attributs que la règle **doit** poser. Pour un
   `summary` plus informatif que le libellé de contentieux, mettre la règle en
   B ; n’y ajouter `litigationType` que s’il doit primer sur les marqueurs de
   la section C.
4. Ajouter des `examples` : des titres **réels**, pas inventés. Le test
   `rules.unit.test.ts` garantit que chaque exemple est reconnu **par cette
   règle** et qu’aucune règle **au-dessus** ne lui prend ses attributs.
5. Ajouter une ligne dans le tableau de cas de bout en bout du même fichier
   de test (titre → triplet attendu), surtout si plusieurs règles
   coopèrent.
6. Lancer `pnpm test` sur `data/classification/`. Un
   `pnpm classify:case-files -- --jurisdiction TA069 --dry-run` liste les
   dossiers encore non reconnus : c’est la source habituelle des prochaines
   règles.
