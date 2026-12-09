# Scripts CLI — documentation

| Commande `pnpm`               | Fiche                                                              | Code                                             |
| ----------------------------- | ------------------------------------------------------------------ | ------------------------------------------------ |
| `scrape:telerecours`          | [scrape-telerecours.md](scrape-telerecours.md)                     | `data/cli/scrape-telerecours.ts`                 |
| `update:piece-names`          | [update-piece-names.md](update-piece-names.md)                     | `data/cli/update-piece-names.ts`                 |
| `classify:case-files`         | [classify-case-files.md](classify-case-files.md)                   | `data/cli/classify-case-files.ts`                |
| `interpret:comed`             | [interpret-comed-decisions.md](interpret-comed-decisions.md)       | `data/cli/interpret-comed-decisions.ts`          |
| `find-comed-decisions`        | [find-comed-decisions.md](find-comed-decisions.md)                 | `data/cli/find-comed-decisions.ts`               |
| `export:comed`                | [export-comed-interpretations.md](export-comed-interpretations.md) | `data/cli/export-comed-interpretations.ts`       |
| `flag:requete-favorites`      | _(aide `--help`)_                                                  | `data/cli/flag-requete-favorites.ts`             |
| `check:id-collisions`         | _(aide `--help`)_                                                  | `data/cli/check-id-collisions.ts`                |
| `reschedule-deliberation:dev` | _(aide `--help`)_                                                  | `data/cli/reschedule-deliberation-case-files.ts` |

**`--jurisdiction`** sur les scripts `data/` : juridiction Dahlia (`Jurisdiction.shortName`, ex. `TA069`, `TA069bis`), pas le code tribunal seul. Voir [AGENTS.md](../../AGENTS.md) (« Import de données ») et [scrape-telerecours.md](scrape-telerecours.md).
