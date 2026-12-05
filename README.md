# DAHLIA

Application d'aide pour organiser les défenses des dossiers DALO, DAHO et DAHU.
Elle permet de récupérer et traiter les contentieux du droit au logement et à
l'hébergement opposables que les départements doivent défendre.

Ce dépôt contient la webapp DAHLIA : **Next.js** (App Router), **DSFR**
(`@codegouvfr/react-dsfr`), **Prisma** / Postgres, pipeline d'import Télérecours
dans `data/`.

## Démarrage rapide

```sh
docker compose up -d
pnpm install
cp .env.example .env   # puis renseigner les secrets locaux
pnpm dev
```

Ouvrir [http://localhost:3000](http://localhost:3000). Installation complète,
variables d'environnement et hooks Git : [docs/guides/getting-started.md](docs/guides/getting-started.md).

## Documentation

- **[docs/README.md](docs/README.md)** — index (webapp, modèle de données, CLI, ops, ADR).
- **[AGENTS.md](AGENTS.md)** — conventions de code, sécurité, commandes, harnais IA (agents et contributeurs).
- **Modèle de données** — [docs/data-model/README.md](docs/data-model/README.md) et diagramme [docs/data-model/schema.md](docs/data-model/schema.md).
- **Import Télérecours** — [docs/cli/scrape-telerecours.md](docs/cli/scrape-telerecours.md).

## Stack (résumé)

Next.js 16, React 19, TypeScript, Prisma 7, Vitest, pnpm. Détail des commandes :
`pnpm` scripts dans `package.json` et [AGENTS.md](AGENTS.md).
