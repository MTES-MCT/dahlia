# DAHLIA — webapp

Webapp beta.gouv.fr d'aide au traitement des contentieux du droit au logement et à l'hébergement opposable (DALO/DAHO). Next.js + DSFR, données issues de Télérecours.

## Stack

- **Next.js 16** (App Router, Server Components par défaut) + **React 19**
- **TypeScript** strict, alias `@/*` → racine du repo
- **Prisma 7** + Postgres via driver adapter `@prisma/adapter-pg` (`pg`)
- **DSFR** via `@codegouvfr/react-dsfr` (Système de Design de l'État) + Tailwind v4
- **pnpm** (Node 24, cf. `.tools-version`), **Vitest** (jsdom)

## Commandes

```sh
docker compose up -d        # Postgres local
pnpm install                # installer les deps (postinstall lance prisma generate)
pnpm dev                    # dev sur http://localhost:3000
pnpm test:unit              # tests unitaires (boucle rapide, sans BDD)
pnpm test:integration       # tests d'intégration (Postgres requis)
pnpm test                   # unitaires + intégration
pnpm lint                   # eslint (next core-web-vitals + typescript)
pnpm format                 # prettier --write (formate tout le repo)
pnpm format:check           # prettier --check (utile en CI)
pnpm build                  # build prod
```

### Base de données (Prisma)

```sh
pnpm db:generate            # régénérer le client
pnpm db:studio              # Prisma Studio
pnpm db:reset               # reset complet (humain uniquement, interdit aux agents)
pnpm db:format              # formater les .prisma
```

#### ⚠ Migrations et colonnes générées (`GENERATED ALWAYS … STORED`)

La table `actors` a deux colonnes calculées par Postgres (`displayName`,
`displayNameNormalized`, cf. migrations `actor_display_name`, `search_unaccent`,
`actor_display_name_by_actor_type`). Prisma 7 **ne supporte pas** les colonnes
générées : dans le schéma elles sont déclarées en simples `String?`. Résultat,
**à chaque** `pnpm db:migrate`, Prisma détecte une fausse différence et injecte
des `ALTER TABLE "actors" ALTER COLUMN … DROP DEFAULT` que Postgres refuse
(erreur `42601`), faisant échouer la migration.

Workflow obligatoire pour créer une migration tant que ces colonnes existent :

```sh
# 1. Générer la migration SANS l'appliquer
pnpm exec prisma migrate dev --create-only --name <nom>
# 2. Éditer prisma/migrations/<…>_<nom>/migration.sql :
#    supprimer toute ligne parasite : ALTER COLUMN … DROP DEFAULT sur les colonnes
#    générées (actors.displayName*, colonnes *Normalized de attached_files,
#    case_file_events, measures, statuses) et DROP INDEX "case_files_memoryDeadlineDate_idx"
#    (ne garder que les changements réellement voulus)
# 3. Appliquer la migration corrigée
pnpm exec prisma migrate deploy
pnpm db:generate
```

Ne jamais lancer `pnpm db:migrate` directement pour une nouvelle migration : il
applique aussitôt et échoue avant qu'on puisse corriger le SQL.

### Import de données

`pnpm scrape:telerecours` : scrape l'API Télérecours et **upsert** en base. Options, `.env`, phases A.0→E et exemples : [`docs/cli/scrape-telerecours.md`](docs/cli/scrape-telerecours.md). Index CLI : [`docs/cli/README.md`](docs/cli/README.md). Identifiants : `<JURIDICTION>_TELERECOURS_USERNAME/PASSWORD` dans `.env`.

**`--jurisdiction` des scripts CLI de `data/`** : désigne toujours une **juridiction Dahlia** (`Jurisdiction.shortName` : `TA069`, `TA069bis`…), jamais un code tribunal. Elle détermine trois choses :

- **Accès** : `<shortName>_TELERECOURS_USERNAME/PASSWORD`.
- **Tribunal Télérecours** : `<shortName>_TELERECOURS_JURISDICTION`, sinon le `shortName`. Il sert d'en-tête `X-Jurisdiction-Code` et de colonne `jurisdictionCode` en base (`TA069` pour TA069 comme pour TA069bis).
- **Périmètre en base** : les dossiers dont `jurisdiction.shortName` vaut la valeur passée.

Ne jamais comparer `jurisdictionCode` à la valeur de `--jurisdiction` : TA069bis ne trouverait rien. Utiliser `jurisdictionInstanceWhere()` et `telerecoursCredentials()` de `data/jurisdiction-instance.ts`. Pour une pièce ou un autre modèle rattaché à un dossier, passer par la relation `caseFile`.

## Architecture & conventions

### Organisation des dossiers (Next.js App Router)

- **`app/`** : routes App Router. Groupes de routes entre parenthèses (ex. `(protected)/`) pour le layout/auth sans segment d'URL. Pages publiques hors de ce groupe (`/`, `/connexion`).
- **`app/**/page.tsx`** : UI de la route (Server Component par défaut). Charge les données via `app/lib/data/*`, compose des composants `app/ui/*`, exporte `metadata` / `generateMetadata`. `params` et `searchParams` sont des Promises (Next 16) : toujours `await` avant usage.
- **`app/**/layout.tsx`** : layout partagé (shell, garde d'accès). Le layout `(protected)` vérifie session + `isValidated` ; ne pas y mettre de fetch métier de page.
- **`app/**/actions.ts`** : Server Actions (`'use server'` en tête de fichier), colocalisées avec la route qu'elles mutent. Gardes d'accès (`canAccessCaseFile`, `requireAdmin` / `withAdminAction`) **avant** toute écriture ; `revalidatePath` après mutation réussie. Helpers transverses dans `app/lib/` (`admin-actions.ts`, `form-actions.ts`), pas de JSX.
- **`app/**/route.ts`** : Route Handlers pour réponses non-UI (export CSV, téléchargement de pièce, API auth). Pas de `page.tsx` et `route.ts` GET sur le même segment.
- **`app/lib/`** : code serveur / partagé **sans UI React** — Prisma, auth, scope, formatage, parsing de query, helpers de formulaires. Importable depuis pages, actions et route handlers.
- **`app/lib/data/*.ts`** : couche d'accès lecture (requêtes Prisma) appelée depuis les Server Components. Pas d'appels Prisma directs dans `page.tsx` ni dans `app/ui/`.
- **`app/ui/`** : composants React réutilisables (Server Components par défaut), organisés par domaine (`table/`, `form/`, `admin/`, …). Pas de requêtes Prisma ici ; recevoir les données en props depuis la page.
- **`data/`** (racine) : pipeline d'import / scraping Télérecours (CLI, client API, persistence). **Hors** App Router ; scripts standalone qui peuvent instancier leur propre `PrismaClient`. La webapp peut en réimporter des briques (`enrichCaseFile`, client Télérecours, `describeError`) depuis une Server Action ou un `route.ts`.
- **`docs/`** : documentation détaillée (index [`docs/README.md`](docs/README.md) ; fiches CLI dans `docs/cli/` ; modèle dans `docs/data-model/`). Le [`README.md`](README.md) racine reste une porte d'entrée courte.
- **`proxy.ts`** (racine, Next 16) : équivalent du middleware — redirection auth globale. Ne pas y mettre de logique métier de dossier.

### Données, UI et styles

- **Schéma Prisma multi-fichiers** : `prisma/schema/*.prisma` (un fichier par domaine, agrégés automatiquement). `schema.prisma` ne contient que datasource + generator ; l'URL de connexion vit dans `prisma.config.ts` (`DATABASE_URL`), **pas** dans le schéma (changement Prisma 7).
- **Tables en snake_case** via `@@map` (ex. `case_files`), modèles/champs en camelCase côté code.
- **Ids Télérecours par juridiction (tribunal administratif)** : numéros de dossier, acteurs, événements, pièces, audiences, conclusions et chambres ne sont uniques que par tribunal. Ces tables ont une clé composite `(jurisdictionCode, <id>)` et leurs FK incluent `jurisdictionCode` (ex. `where: { jurisdictionCode_caseFileNumber: … }`). Côté app, un dossier s'identifie par `CaseFileKey` / `caseFileHref()` (`app/lib/case-file-key.ts`), jamais par `caseFileNumber` seul. Détails : [`docs/data-model/README.md`](docs/data-model/README.md).
- **Client Prisma** : importer depuis `@/app/lib/prisma` (singleton sur `globalThis` pour survivre au HMR). Ne jamais instancier `new PrismaClient()` ailleurs (sauf scripts standalone dans `data/`).
- **Périmètre de droit** : toute requête sur `CaseFile`, `AttachedFile` ou `CaseFileEvent` doit être cloisonnée via `app/lib/case-file-scope.ts` (`caseFileScopeWhere()` / `caseFileRelationScopeWhere()`), et toute Server Action qui écrit sur un dossier doit d'abord appeler `canAccessCaseFile()`. Un dossier hors périmètre se comporte comme un dossier inexistant (404). Règle détaillée : [`docs/webapp/case-file-scope.md`](docs/webapp/case-file-scope.md).
- **Composants client** : `'use client'` uniquement quand nécessaire (hooks navigateur, état local interactif — ex. `useRouter` / `useSearchParams`). Le tri/pagination passent par les query params de l'URL.
- **DSFR** : utiliser les composants `@codegouvfr/react-dsfr/*` et `fr.cx(...)` pour les classes. Bootstrap DSFR dans `src/dsfr-bootstrap/` et `app/layout.tsx`.
- **Tailwind** : utiliser Tailwind v4 en complément du DSFR lorsque le DSFR ne propose pas la classe voulue ou pour personnaliser. Combiner avec `fr.cx(...)` et `clsx(...)` si besoin.
- **Styles** : éviter au maximum l'attribut `style` ; préférer des classes DSFR ou Tailwind. Si l'attribut `style` est nécessaire, demander confirmation à l'utilisateur en justifiant pourquoi les classes ne conviennent pas.
- **Largeur des champs de formulaire (accessibilité)** : un champ de saisie (input, select, champ de recherche) ne doit jamais occuper 100 % de la largeur de la page ou du conteneur. Dimensionner le champ selon la saisie attendue : grille DSFR (`fr-col-md-6`, …) ou largeur max Tailwind (ex. `max-w-md`). Exception : le champ de recherche principal d'un tableau occupe toute la largeur.
- **TypeScript** : toujours vérifier que les contrôles TypeScript passent et utiliser les types générés par Prisma (ex. `Prisma.CaseFileGetPayload`) pour le code de la couche données.
- **Titre de page (RGAA 8.5/8.6)** : toute nouvelle page doit exporter un `metadata.title` (ou `generateMetadata`) **spécifique et significatif**. Le layout racine applique le gabarit `%s - DAHLIA` : ne pas inclure « - DAHLIA » dans le titre de la page. Ajouter aussi un cas dans `app/page-titles.unit.test.tsx` (et l'inclure dans le test d'unicité des titres).

## Sécurité et données personnelles

Les dossiers DALO/DAHO contiennent des données personnelles sensibles (identité, logement, santé).

- Ne jamais lire, afficher ni copier `.env` ou un secret. Les noms de variables sont dans `.env.example`.
- Travailler uniquement sur des données anonymisées (`data/anonymize.ts`). Ne jamais restaurer la prod (`make db-restore-from-prod`) ni lire les exports locaux dans `tmp/` ou `webapp_dbdata/` (bloqués par le harnais) ; ne pas copier de dumps prod hors de ces dossiers vers l'agent.
- Ne jamais coller de données de dossier dans une recherche web, un MCP ou un service externe.
- Toute nouvelle lecture passe par `caseFileScopeWhere()`. Toute nouvelle écriture (Server Action, `route.ts`) passe d'abord par `canAccessCaseFile()` ou `requireAdmin` / `withAdminAction`.
- Valider côté serveur toute entrée utilisateur. Pas de `dangerouslySetInnerHTML`, pas de SQL brut construit par concaténation (`$queryRaw` avec template uniquement).
- Changement sensible (auth, périmètre, téléchargement de pièces) : lancer `/security-review` avant la PR.

## Accessibilité (RGAA)

Toute UI suit le skill `rgaa-dsfr` (`.agents/skills/rgaa-dsfr/SKILL.md`) : composant DSFR d'abord, HTML natif ensuite, ARIA en dernier recours. Les règles `jsx-a11y` sont actives dans ESLint. Ne pas les désactiver sans commentaire justifiant le faux positif.

## Tests

- Vitest, environnement `jsdom`, alias résolus via `vite-tsconfig-paths`.
- Tests colocalisés (`*.test.ts(x)`). Mocker Prisma avec `vi.mock('@/app/lib/prisma', ...)` (cf. `app/lib/data/case-files.test.ts`).
- Toujours exécuter la suite de tests après avoir modifier du code et vérifier que tous les tests passent : `pnpm test`
- Toujours demander confirmation avant de modifier un test pour savoir s'il faut modifier le code ou le test

## Modèle métier

`CaseFile` (dossier, PK = `(jurisdictionCode, caseFileNumber)`) relie `Actor` (mainClaimant/mainDefender), `Urgency` (optionnelle), `Status` (lastStatus), `LegalEntityDivision`, `Hearing` → `Conclusion`. Il porte aussi des `Tag` (étiquettes applicatives, M2M via `case_file_tags`), administrés dans `/admin/tags` et jamais touchés par le scraper. `Jurisdiction` couvre plusieurs `Department` (code INSEE en PK, un département peut être couvert par plusieurs juridictions, M2M via `jurisdiction_departments` ; la liste est insérée par la migration `jurisdiction_departments`, jamais par le scraper) et porte les coordonnées du tribunal destinataire des mémoires (`court*`), saisies dans `/admin/jurisdiction`. `DefenseBriefSettings` (au plus une ligne par `Department`, absente tant qu'elle n'a pas été enregistrée) porte l'en-tête des mémoires en défense (préfet, direction émettrice), saisi dans `/admin/defense-briefs` pour les seuls départements couverts par au moins une juridiction ; le tribunal destinataire vient de la juridiction, jamais de cette table. Schéma complet (diagramme mermaid) dans [`docs/data-model/schema.md`](docs/data-model/schema.md), à mettre à jour manuellement lors d'un changement de schéma.

## Debugging

- Avant toute modification de code, donne-moi tes 2 principales hypothèses sur la cause racine de cette erreur, comment tu vérifierais chacune, et laquelle tu testeras en premier. Ne modifie aucun fichier tant que nous ne sommes pas d'accord sur la cause.
- Après avoir corrigé le problème, exécute l'ensemble de la suite de tests pertinente et colle-en le résumé. Si quelque chose échoue, corrige-le avant de me dire que c'est terminé.

## Commentaires

Tous les commentaires dans les fichiers de la base de code doivent être rédigés en anglais

## Harnais IA (Claude Code et Cursor)

Configuration dans `.agents/` (`.claude` est un lien vers ce dossier) : `settings.json` (permissions, hooks), `hooks/`, `skills/`, `agents/`.
Le même harnais sert à **Cursor** : `.cursor/hooks.json` branche les mêmes scripts, `.cursorignore` masque les secrets et les données, et `.cursor/agents/` contient les variantes Cursor des sous-agents. Les skills sont lus directement dans `.agents/skills/`. Résumé complet : [`docs/guides/ai-harness.md`](docs/guides/ai-harness.md). Index documentation : [`docs/README.md`](docs/README.md).

### Git : périmètre humain

**Commit et push sont réservés au développeur**, pas à l'agent IA (agent principal ni sous-agents). L'agent ne lance jamais `git commit` ni `git push` (y compris `--amend`, force push, tags sur le remote). Il ne propose pas de committer à la place de l'humain.

Ce que l'agent peut faire : modifier le code, résumer les changements, suggérer un message de commit ou une description de PR, et utiliser Git **en lecture seule** (`git status`, `git diff`, `git log`, `git show`, …). Le développeur stage, committe et pousse lui-même ; la CI et le hook `pre-commit` s'appliquent à ce moment-là.

`guard-bash.sh` bloque `git commit` et `git push` pour renforcer cette règle.

### Hooks automatiques

Ces contrôles tournent déjà : inutile de les relancer à la main.

- `post-edit.sh` : prettier et eslint sur chaque fichier modifié.
- `guard-read.sh` (Cursor uniquement) : refuse la lecture des mêmes chemins que `.cursorignore` / `permissions.deny` Read dans `settings.json` (`.env*`, `tmp/`, `webapp_dbdata/`). Sous Claude Code : `deny` uniquement (pas de hook Read).
- `guard-bash.sh` : bloque l'accès à `.env`, la lecture shell de `tmp/` et `webapp_dbdata/`, l'exfiltration, les commandes destructrices, **`git commit` / `git push` (périmètre humain)** et les migrations parasites sur les colonnes générées.
- Sous Cursor, `pnpm db:migrate` est bloqué par `guard-bash.sh` ; sous Claude, le `PreToolUse` Bash doit être branché sur ce script (pas seulement l’allow-list).
- `stop-check.sh` : `tsc` et les tests unitaires liés en fin de tour, puis la boucle d'apprentissage.

### Maintenance du harnais (boucle d'apprentissage)

- Après toute modification de code, signaler si le harnais (ce fichier, un skill, un hook, les permissions) doit évoluer, et **proposer** le diff. Ne jamais modifier le harnais sans validation.
- `.agents/harness-triggers.txt` associe les zones de code aux éléments du harnais à revoir. Le hook de fin de tour s'en sert.
- Lancer `/harness-sync` avant une PR importante (il compare le code au dernier commit noté dans `.agents/HARNESS_SYNC`).
- Une correction répétée par l'utilisateur devient une règle ici si elle vaut pour l'équipe, ou une règle ESLint / un hook si elle peut être vérifiée par une machine.

### Délégation aux sous-agents

Le modèle principal conçoit et décide. On délègue ce qui consiste à **chercher, lister, exécuter ou résumer** :

- `scout` (haiku, lecture seule) : localiser du code, faire des inventaires (pages sans `metadata`, requêtes non cloisonnées, actions sans garde, `style=`), lire une fiche sous `docs/` ou un changelog, collecter le diff pour `/harness-sync`.
- `runner` (haiku) : lancer les suites `test` / `lint` / `tsc` complètes et ne renvoyer que les échecs.
- `general-purpose` avec `model: sonnet` : tests calqués sur un test voisin, diagramme mermaid, description de PR, revue a11y d'un diff (rapport seul).
- **Jamais délégués** : sécurité et périmètre de droit, authentification, migrations, données personnelles, debugging, architecture.

Un sous-agent renvoie toujours un résumé borné (au plus ~30 lignes) et ne prend aucune décision de sécurité.
