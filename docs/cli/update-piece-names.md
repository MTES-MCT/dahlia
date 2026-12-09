---
title: Renommage des pièces (CLI)
topics: [pieces, cli, telerecours]
code:
  - data/cli/update-piece-names.ts
pnpm: update:piece-names
---

# Renommage des pièces — `pnpm update:piece-names`

Le nom Dahlia d'une pièce (`dahliaName`) peut être posé par un agent (édition de
la pièce), par le scraper (`--update-piece-name`, `--force-update-piece-name`) ou
par ce script. Chaque changement de nom est tracé dans
`field_changes` (`model = AttachedFile`, `modelId = encodedFileId`,
`field = dahliaName`) avec son origine : `user`, `scraper` ou `script`.

Détails du suivi sync et du comportement webapp : [../operations/telerecours-sync.md](../operations/telerecours-sync.md). Options scrape équivalentes : [scrape-telerecours.md](scrape-telerecours.md).

## Règles `autoDahliaName`

- **Courriers de la juridiction codés** : quand la pièce est de la famille
  `COUK` et que son fichier ne contient qu'un code et un identifiant Télérecours
  (`1083731924_notreq.pdf`, `notjuge_1167250019.pdf`), le code est remplacé par le
  libellé du type de pièce (`fileTypeLabel`) : `Communication de la requête`,
  `Notification de jugement`. L'identifiant numérique n'est pas conservé dans le
  nom Dahlia. Le code (`notreq`, `comrqsoc`, `notpcc`, `letgre`…) désigne toujours
  le type de pièce. Sur la base TA069, on compte 83 codes ;
  chacun correspond à un seul type et n'apparaît jamais hors de `COUK`.
- **Sinon** : le nom est dérivé du nom de fichier, en retirant les identifiants
  Télérecours (9 chiffres ou plus, index `-1`… compris) en début et fin de nom de fichier.

La table `field_changes` est polymorphe (`model` + `modelId`, toujours avec
`jurisdictionCode`) et sans clé étrangère : l'historique d'une pièce supprimée par
`--force` (scrape) est supprimé explicitement par le code.

Les vrais noms n'existent qu'à la réponse Télérecours : une base déjà anonymisée ne se
« nettoie » pas via ce script seul — relancer le scraping (éventuellement
`--enrich all --anonymize`), cf. [scrape-telerecours.md](scrape-telerecours.md).

## Commande et options

```sh
# Pièces sans nom d'un tribunal, sans appel à Télérecours
pnpm update:piece-names -- --jurisdiction TA069 --dry-run
# Renomme aussi les pièces déjà nommées par le scraper ou le script, sans
# toucher à celles renommées par un utilisateur (même règle que le scraper)
pnpm update:piece-names -- --jurisdiction TA069 --force-update-piece-name
```

| Option                      | Description                                  |
| --------------------------- | -------------------------------------------- |
| `--jurisdiction <code>`     | Tribunal cible (défaut : tous les tribunaux) |
| `--dry-run`                 | Simulation sans écriture                     |
| `--force-update-piece-name` | Même sémantique que sur le scrape            |
| `--verbose`                 | Journalisation détaillée                     |
| `--help`                    | Aide                                         |
