# Prise en main

### Installation

Lancement des services tiers (postgresql)

Le fichier `docker-compose.yml` est **réservé au développement local**.
Il démarre un Postgres avec des identifiants en clair (`dahlia` / `dahlia`)
et expose le port `5432` sur l'hôte. Ne jamais réutiliser ce fichier ni
ces identifiants en préproduction ou en production.

```sh
docker compose up -d
```

Installation des librairies JS

```sh
pnpm ci
```

### Hooks Git (pre-commit)

Le script `prepare` du `package.json` configure automatiquement
[Husky](https://typicode.github.io/husky/) lors de `pnpm ci` ou `pnpm install`.
Git pointe alors vers `.husky/` comme dossier de hooks (`core.hooksPath`).

Avant chaque commit, le hook **pre-commit** exécute :

- `pnpm lint` (ESLint)
- `pnpm exec tsc --noEmit` (vérification TypeScript)
- `.agents/hooks/check-migrations.sh` (lignes Prisma parasites sur les colonnes générées — `actors.displayName*`, colonnes `*Normalized`, `memoryDeadlineDate` et son index —, cf. AGENTS.md)

Si les hooks ne semblent pas actifs après un clone (par exemple si
`git config core.hooksPath` ne renvoie rien), relancer :

```sh
pnpm prepare
```

Pour tester le hook sans committer :

```sh
.husky/pre-commit
```

Pour désactiver temporairement le hook (debug uniquement) :

```sh
HUSKY=0 git commit -m "…"
```

### Configuration de l'environnement de développement

initialisation des variables d'environnement

```sh
cp .env.example .env
```

Clé de signature des cookies de session Better Auth (cf. [`app/lib/auth.ts`](app/lib/auth.ts)).
À renseigner dans le fichier **`.env`** local (pas dans `.env.example`).

```sh
openssl rand -base64 32
```

Exemple dans `.env` :

```env
BETTER_AUTH_SECRET=<valeur affichée par la commande>
```

Récupérer des variables suivantes à partir du projet dahlia-preprod sur Scalingo :

- TA0<DEPT>_TELERECOURS_DIVISIONS
- TA0<DEPT>_TELERECOURS_PASSWORD
- TA0<DEPT>_TELERECOURS_USERNAME
- TA0<DEPT>_TELERECOURS_JURISDICTION
- DOCUMENT_IA_URL
- DOCUMENT_IA_API_KEY
- PROCONNECT_CLIENT_ID
- PROCONNECT_CLIENT_SECRET
- S3_ACCESS_KEY_ID
- S3_SECRET_ACCESS_KEY

Attention : Ne jamais committer ces valeurs.

### Exécution en environnement de développement

Lancement de l'application en envronnement de développement

```sh
pnpm dev
```

Ouvrir [http://localhost:3000](http://localhost:3000) dans votre navigateur pour voir le résultat.
