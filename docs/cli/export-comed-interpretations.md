---
title: Export des interprétations COMED
topics: [comed, document-ia, cli]
code:
  - data/cli/export-comed-interpretations.ts
pnpm: export:comed
---

# Export des interprétations COMED — `pnpm export:comed`

Exporte en CSV les lignes `attached_file_interpretations` liées aux décisions
COMED (résultats DocumentIA déjà stockés). Ne relance pas DocumentIA ni
Télérecours.

```sh
pnpm export:comed -- --help
```

Pour produire des interprétations en base, utiliser
[interpret-comed-decisions.md](interpret-comed-decisions.md) ou la phase E du
[scrape Télérecours](scrape-telerecours.md) (`--document-ia`).

Code : [`data/cli/export-comed-interpretations.ts`](../../data/cli/export-comed-interpretations.ts).
