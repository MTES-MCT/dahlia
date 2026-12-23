---
title: Interprétation DocumentIA (COMED)
topics: [document-ia, comed, cli]
code:
  - data/cli/interpret-comed-decisions.ts
  - data/comed/
pnpm: interpret:comed
---

# Interprétation DocumentIA des décisions COMED — `pnpm interpret:comed`

`pnpm interpret:comed` (`data/cli/interpret-comed-decisions.ts`) repère les
décisions de la commission de médiation parmi les pièces jointes (mêmes règles
de nommage que `pnpm find-comed-decisions`), télécharge chaque pièce depuis
Télérecours et l'envoie à [DocumentIA](https://github.com/etalab-ia/document-ia)
(workflow `document-classification-extraction-v2`, classification restreinte à
`decision_comed` / `autre`, extraction du schéma `decision_comed`). Le résultat
est stocké dans `attached_file_interpretations` (une ligne par pièce) :

| Colonne        | Contenu                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------ |
| `status`       | `SUCCESS`, `FAILED` (réessayée au prochain lancement) ou `SKIPPED` (format/taille non supportés) |
| `documentType` | classification DocumentIA (`decision_comed` = confirmée, `autre` = faux positif du nommage)      |
| `confidence`   | confiance de la classification (0..1)                                                            |
| `metadata`     | champs extraits `{ numero_recours, sens_decision, date_decision, demandeur, … }`                 |
| `rawResult`    | réponse DocumentIA complète (sans `workflow_metadata`)                                           |

Une pièce `SUCCESS` ou `SKIPPED` n'est plus renvoyée, sauf `--force-document-ia`.

**Anonymisation.** DocumentIA reçoit toujours la **vraie pièce** Télérecours (jamais
le faux PDF `mocked_pdfs` du visualiseur). Sa réponse est anonymisée avant d'être
enregistrée, selon la même règle que `scrape:telerecours` (`syncAnonymizeByDefault()` :
hors production, sauf `NO_ANONYMIZE=true`). La fonction est `anonymizeDocumentIaResult`
(`data/anonymize.ts`) :

- `demandeur` (`"NOM Prénom"`) est remplacé par le faux nom que `anonymizeActor()`
  donne à cette personne, dans `metadata`, `rawResult.extraction.properties` et
  `anomaly.raw_value` ;
- ce nom est aussi remplacé dans tous les autres textes (`motifs_decision`,
  `motifs_recours`, `classification.explanation`…) ;
- `barcodes` est vidé (un 2D-Doc peut contenir une identité) ;
- les autres champs restent en clair : `numero_recours`, `type_recours`, `sens_decision`,
  les dates (`date_decision`, `date_courrier`, `date_reception_recours`),
  `departement_commission`, `tribunal_competent`, la classification et la confiance.

Les interprétations enregistrées avant cette règle sur une base non-prod sont en
clair : relancer avec `--force-document-ia` pour les anonymiser.

Le traitement se fait **dossier par dossier** (ici comme en Phase E du
scraper) : toutes les pièces candidates du dossier sont interprétées, puis ses
décisions confirmées (y compris celles des lancements précédents) sont
aussitôt reportées sur le modèle (`data/comed/apply-comed-decisions.ts`) avant
de passer au dossier suivant. Au sein d'un dossier, les pièces sont
téléchargées une à une (pause `rateLimitMs` entre deux téléchargements), mais
leurs exécutions DocumentIA tournent **en parallèle** : l'API v2 n'accepte
qu'un fichier par exécution, le batch se fait donc côté Dahlia. Les résultats
sont enregistrés une fois toutes les exécutions du dossier terminées. Un lancement interrompu conserve donc les
dossiers déjà traités. Les dossiers dont toutes les pièces sont déjà
interprétées sont aussi mis à jour, sans appel à DocumentIA :

- `attached_files.dahliaType` passe à `DECISION_COMED` pour chaque pièce
  confirmée, et à `AUTRE` pour chaque pièce que DocumentIA classe autrement
  (y compris une ancienne `DECISION_COMED` réinterprétée ; une `REQUETE` est
  conservée). `--apply-only` recalcule ces types à partir des interprétations
  déjà stockées, sans appeler DocumentIA ;
- le dossier reçoit le `numero_recours` (`comDaloNumber`), la `date_decision`
  (`comedDecisionDate`) et le `sens_decision` (`comedDecisionSens` : code
  DocumentIA traduit, un code inconnu est ignoré) de sa décision **la plus récente** (date de décision
  extraite, puis date de dépôt de la pièce). Par défaut, **champs vides
  uniquement** : une valeur déjà saisie est conservée. Avec
  `--force-document-ia`, une valeur différente de la décision la plus récente
  est remplacée, **y compris une saisie manuelle** (une valeur absente de la
  décision ne vide jamais le champ) ;
- chaque champ écrit est tracé dans `field_changes` (`origin = document-ia`) :
  le bloc « Qualification du dossier » affiche « Qualification automatique à
  valider » sous le champ, comme pour le type de contentieux et le droit
  opposable.

`--dry-run` affiche ces changements sans les écrire (les interprétations
DocumentIA sont, elles, stockées).

```sh
# Pièces des dossiers non terminés, toutes juridictions
pnpm interpret:comed
# Un seul tribunal, y compris les dossiers terminés
pnpm interpret:comed -- --jurisdiction TA034 --enrich all
# Réinterpréter même les pièces déjà en base, et remplacer les valeurs du dossier
pnpm interpret:comed -- --force-document-ia
# Voir ce qui serait reporté sur les dossiers, sans l'écrire
pnpm interpret:comed -- --dry-run
# Reporter seulement les pièces déjà interprétées, sans appel à DocumentIA
# (ex. quota DocumentIA épuisé)
pnpm interpret:comed -- --jurisdiction TA093 --apply-only
```

Avec `--apply-only`, ni les identifiants Télérecours ni la configuration
DocumentIA ne sont nécessaires.

Variables d'environnement : `DOCUMENT_IA_URL`, `DOCUMENT_IA_API_KEY` (et,
optionnelles, `DOCUMENT_IA_WORKFLOW_ID`, `DOCUMENT_IA_POLL_INTERVAL_MS`,
`DOCUMENT_IA_TIMEOUT_MS`), cf. `.env.example`. Les identifiants Télérecours de
chaque juridiction (`<JURIDICTION>_TELERECOURS_*`) sont aussi nécessaires.

Si DocumentIA répond 502, l'appel (envoi ou suivi) est retenté jusqu'à 4 fois sur
30 s (2, 4, 8 puis 16 s). Au-delà, la pièce passe en `FAILED` et sera réessayée au
prochain lancement.
