---
title: Recherche de décisions COMED
topics: [comed, cli]
code:
  - data/cli/find-comed-decisions.ts
pnpm: find-comed-decisions
---

# Recherche de pièces COMED — `pnpm find-comed-decisions`

Liste les pièces jointes susceptibles d'être des décisions de la commission de
médiation (COMED), d'après les mêmes règles de nommage que
[interpret-comed-decisions.md](interpret-comed-decisions.md). Utile pour auditer le
périmètre avant un run DocumentIA.

```sh
pnpm find-comed-decisions -- --help
```

Code : [`data/cli/find-comed-decisions.ts`](../../data/cli/find-comed-decisions.ts).
