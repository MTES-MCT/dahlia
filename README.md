# DAHLIA

Application d'aide pour organiser les défenses des dossier DALO, DAHO et DAHU
permets de récupérer les dossiers de contentieux du droit aux logements que les départements doivent défendre

Ce répertoire contient le code de la webapp DAHLIA

- Application NextJS
- Utilisation du DSFR via `@codegouvfr/react-dsfr`

## Getting Started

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

## Harnais IA (Claude Code, Cursor)

Le dépôt embarque un « harnais » pour les agents IA. Ce sont des consignes, des garde-fous automatiques et des outils, partagés par Claude Code et Cursor. Ses objectifs : **protéger les données personnelles et les secrets**, **automatiser les règles du projet** (tests, types, migrations, accessibilité) et **garder ces règles à jour** quand le code évolue.

### Où vit quoi

| Élément                          | Emplacement                                                    | Claude Code | Cursor                                               |
| -------------------------------- | -------------------------------------------------------------- | ----------- | ---------------------------------------------------- |
| Consignes du projet              | `AGENTS.md` (`CLAUDE.md` est un lien)                          | ✅          | ✅ (lu automatiquement)                              |
| Permissions (allow / ask / deny) | `.agents/settings.json` (`.claude` est un lien vers `.agents`) | ✅          | ❌ pas d'équivalent projet → `.cursorignore` + hooks |
| Branchement des hooks            | `.agents/settings.json` / `.cursor/hooks.json`                 | ✅          | ✅                                                   |
| Scripts des hooks                | `.agents/hooks/*.sh` (communs, détectent l'outil appelant)     | ✅          | ✅                                                   |
| Skills                           | `.agents/skills/`                                              | ✅          | ✅ (lus nativement)                                  |
| Sous-agents                      | `.agents/agents/` / `.cursor/agents/` (variante Cursor)        | ✅          | ✅                                                   |
| Fichiers masqués à l'agent       | `.cursorignore`                                                | —           | ✅ (ne protège pas du terminal)                      |

### Garde-fous automatiques (hooks)

| Script          | Quand                                  | Rôle                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `guard-bash.sh` | avant chaque commande shell            | Refuse l'accès à `.env`, aux dossiers `tmp/` et `webapp_dbdata/`, l'envoi de données vers l'extérieur (`curl -d`, `scp`…), **`git commit` et `git push` (périmètre humain, cf. AGENTS.md)**, les commandes destructrices (`db:migrate`, `db:reset`, restauration prod) et les migrations qui contiennent des lignes parasites sur les colonnes générées. Le scratchpad de l'agent (`/tmp/claude-<uid>/`, hors dépôt) est autorisé. |
| `guard-read.sh` | avant la lecture d'un fichier (Cursor) | Même liste que `.cursorignore`. Sous Claude Code : `permissions.deny` Read dans `settings.json` (les deux doivent rester alignés).                                                                                                                                                                                                                                                                                                 |
| `post-edit.sh`  | après chaque modification de fichier   | Prettier sur le fichier. Sous Claude Code, ESLint en plus, avec les erreurs renvoyées à l'agent.                                                                                                                                                                                                                                                                                                                                   |
| `stop-check.sh` | en fin de tour de l'agent              | ESLint (Cursor), `tsc --noEmit` et les tests unitaires liés aux fichiers modifiés. En cas d'échec, l'agent est relancé pour corriger. Puis la **boucle d'apprentissage**, décrite ci-dessous.                                                                                                                                                                                                                                      |

Ces contrôles complètent, sans les remplacer, le hook Git `pre-commit` et la CI, qui s'appliquent à tout le monde, humains compris. Les règles ESLint `jsx-a11y` (accessibilité) sont actives partout.

### Boucle d'apprentissage

Le harnais doit suivre le code. `.agents/harness-triggers.txt` associe des zones de code à des éléments du harnais. Exemple : `prisma/schema/` correspond à la section « Modèle métier » d'AGENTS.md et au diagramme mermaid de ce README.

En fin de tour, si les fichiers modifiés correspondent à une de ces zones, l'agent doit **proposer** une mise à jour du harnais, ou confirmer « harnais OK ». Il ne l'applique jamais sans validation. Le rappel ne revient qu'une fois par état du code.

Pour une revue complète, le skill `harness-sync` compare le code au dernier commit synchronisé (`.agents/HARNESS_SYNC`). La case « Harnais IA à jour » du template de PR sert de dernier rappel.

### Skills et sous-agents

- **Skills projet** :
  - `rgaa-dsfr` : checklist RGAA + DSFR, chargée pour toute UI ;
  - `harness-sync` : revue du harnais.

  Les skills `nextjs` et `vitest` sont des skills tiers.

- **Sous-agents économiques** :
  - `scout` : recherche et inventaires en lecture seule ;
  - `runner` : exécute les suites de tests, lint et tsc, et ne renvoie que les échecs.

  Ils tournent sur un modèle léger : Haiku sous Claude Code, `composer-2` sous Cursor, ce qui se change dans `.cursor/agents/*.md`.

- Le modèle principal garde tout ce qui touche à la sécurité, aux migrations, aux données personnelles, au debugging et à l'architecture (cf. AGENTS.md, « Délégation »).

### Limites connues

- Les consignes écrites (AGENTS.md, skills) dépendent de la discipline du modèle. Seuls les hooks, ESLint, le `pre-commit` et la CI sont garantis, quel que soit le modèle.
- Sous Cursor, `afterFileEdit` ne peut pas renvoyer d'erreur à l'agent : le lint est donc fait en fin de tour.
- Les hooks nécessitent `jq`, `git` et `shasum`, disponibles par défaut sous macOS.
- Les réglages personnels vont dans `.agents/settings.local.json`, ignoré par git.

## Authentification & autorisation (ProConnect)

L'authentification repose sur [better-auth](https://www.better-auth.com/) avec le
plugin `genericOAuth` configuré pour **ProConnect** (OIDC). La configuration vit
dans [`app/lib/auth.ts`](app/lib/auth.ts) (serveur) et
[`app/lib/auth-client.ts`](app/lib/auth-client.ts) (client). Les routes d'auth
sont montées sur `/api/auth/*`.

### Variables d'environnement requises (`.env`)

| Variable                   | Description                                                                                                                   |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`       | Clé de signature des sessions. Générer avec `openssl rand -base64 32`.                                                        |
| `BETTER_AUTH_URL`          | URL de base de l'app (ex. `http://localhost:3000`).                                                                           |
| `PROCONNECT_CLIENT_ID`     | Identifiant client de l'app déclarée sur l'espace partenaire ProConnect.                                                      |
| `PROCONNECT_CLIENT_SECRET` | Secret client ProConnect.                                                                                                     |
| `PROCONNECT_URL`           | Domaine de base ProConnect (intégration : `https://fca.integ01.dev-agentconnect.fr`). Les endpoints OIDC sont sous `/api/v2`. |

> Côté espace partenaire ProConnect, déclarer la **redirect URI**
> `http://localhost:3000/api/auth/callback/proconnect` et la
> **post-logout redirect URI** `http://localhost:3000/logout` (cette route
> redirige ensuite vers l'accueil)

### Flux

- La page d'accueil `/` est **publique** ; toutes les autres pages exigent un
  compte **connecté et validé** (cf. `proxy.ts` + `app/(protected)/layout.tsx`).
- À la première connexion ProConnect, l'utilisateur est créé en base avec
  `isValidated = false` et `isAdmin = false`. Tant qu'il n'est pas validé, il voit
  un message d'attente. Les administrateurs (`isAdmin = true`) accèdent à
  `/admin/users` pour gérer les utilisateurs (création, modification, suppression).
  L'email d'un compte doit correspondre à celui utilisé avec ProConnect.
  Un utilisateur pré-créé en admin a `emailVerified = true` pour que Better Auth
  puisse rattacher le compte ProConnect au premier login (account linking).
- **Bootstrap du premier admin** via Prisma Studio (`pnpm db:studio`) ou en SQL
  (ensuite la page d'administration suffit) :

  ```sql
  UPDATE users SET "isValidated" = true, "isAdmin" = true WHERE email = 'prenom.nom@exemple.gouv.fr';
  ```

- La particularité ProConnect du `userinfo` renvoyé en **JWT signé** est gérée par
  un `getUserInfo` personnalisé (vérification via JWKS avec `jose`). La
  déconnexion fait un logout complet (`end_session_endpoint`).

## Tags des dossiers

Les **mots-clés** (tags) sont un vocabulaire contrôlé posé sur les dossiers, en
complément des champs fermés (`litigationType`, `rightType`).

- **Administration** : `/admin/tags`, réservée aux administrateurs. CRUD complet ;
  un tag porte un **libellé** (unique, insensible à la casse) et une **couleur**
  prise dans la palette d'accentuation DSFR (`app/lib/tag-colors.ts`). Un tag
  est toujours rendu en **petit badge** (`fr-badge--<couleur>`) : le DSFR ne colore
  les `fr-tag--<couleur>` que sur les éléments interactifs (`a`, `button`), un tag
  en `<span>` resterait gris. Dans le sélecteur, chaque tag retenu est un badge
  suivi d'une croix, enveloppé dans un bouton « Retirer le tag … ».
- **Suppression** : un tag encore posé sur des dossiers **ne peut pas** être
  supprimé. La modale liste alors les dossiers concernés (liens ouverts dans un
  nouvel onglet). La règle est vérifiée dans la Server Action _et_ garantie en
  base par la clé étrangère `case_file_tags.tagId ON DELETE RESTRICT`.
- **Pose d'un tag** : depuis le bloc « Qualification du dossier » (onglet Synthèse). Le champ est un
  combobox : le focus ouvre la liste, la saisie la filtre (insensible à la casse
  et aux accents). Les utilisateurs **ne peuvent pas créer** de tag depuis là.
- **Affichage** : sous le statut dans la liste des dossiers (composant
  [app/ui/case-file/case-file-identity.tsx](app/ui/case-file/case-file-identity.tsx),
  qui rend le bloc nom + titre + statut + tags), et dans le résumé du bloc
  « Qualification du dossier » de la fiche. L'en-tête de la fiche n'affiche pas
  les tags.
- **Recherche et filtre** : la facette `mc:` du tableau de bord (ex.
  `mc:urgent`, ou `mc:"à relancer"` pour un libellé multi-mots), disponible
  aussi via le bouton de filtre de la colonne « Dossier ». Les libellés de tags
  sont également couverts par la recherche en texte libre. L'export `.xlsx`
  reprend les tags à la suite du libellé du dossier.

### Périmètre de droit (cloisonnement par juridiction)

Être validé ne donne accès qu'aux dossiers de **son** périmètre. Ce périmètre est
la liste de juridictions associée à l'utilisateur depuis `/admin/users`
(table `user_jurisdiction_scopes`).

| Utilisateur                                          | Dossiers visibles                                          |
| ---------------------------------------------------- | ---------------------------------------------------------- |
| Administrateur sans juridiction                      | tous, y compris ceux sans juridiction                      |
| Administrateur avec juridictions                     | ceux dont `CaseFile.jurisdictionId` est dans son périmètre |
| Utilisateur validé                                   | ceux dont `CaseFile.jurisdictionId` est dans son périmètre |
| Périmètre vide (non admin), non validé, non connecté | aucun                                                      |

Un dossier dont `jurisdictionId` est `NULL` n'est donc visible que des administrateurs sans juridiction assignée.

La règle est appliquée **dans la couche d'accès aux données**, jamais dans un
layout ni dans un middleware (un layout ne se re-rend pas à chaque navigation et
les Route Handlers ne le traversent pas). Elle vit dans un module unique,
[app/lib/case-file-scope.ts](app/lib/case-file-scope.ts) :

- `caseFileScopeWhere()` → fragment `WHERE` à fusionner dans toute requête sur
  `CaseFile` (`{}` pour un administrateur sans juridiction, `{ jurisdictionId: { in: […] } }` sinon) ;
- `caseFileRelationScopeWhere()` → le même filtre porté par la relation
  `caseFile`, pour les tables satellites (`AttachedFile`, `CaseFileEvent`) ;
- `canAccessCaseFile({ jurisdictionCode, caseFileNumber })` → garde des Server
  Actions qui écrivent sur un dossier sans le lire.

Conséquences côté UI : un dossier hors périmètre est un **404** (`notFound()`),
indistinguable d'un dossier inexistant ; les routes de pièces répondent 404 ;
l'export `.xlsx` ne contient que les dossiers du périmètre ; et un utilisateur
non administrateur sans aucune juridiction voit un message d'explication à la
place du tableau.

## Journalisation d'audit

Chaque événement d'audit est une ligne JSON `{"type":"audit",…}` sur la sortie
standard, collectée par le drain de logs de la plateforme. Rien n'est persisté
en base. Le module est [app/lib/audit-log.ts](app/lib/audit-log.ts).

**Refus** (`outcome` : `"denied"`, avec acteur, motif, adresse IP et
horodatage) :

| Action               | Motif                                           | Cas                                                                                       |
| -------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `auth.login.failed`  | code d'erreur OAuth, ou `http_<statut>`         | callback ProConnect en échec (souvent sans compte local ; la cible porte le `providerId`) |
| `auth.access.denied` | `not_validated`                                 | session valide, compte pas encore validé                                                  |
| `auth.admin.denied`  | `unauthenticated`, `not_validated`, `not_admin` | page `/admin` ou Server Action d'administration refusée                                   |
| `auth.scope.denied`  | `out_of_scope`                                  | dossier ou pièce hors périmètre, ou identifiant inconnu (la réponse HTTP reste un 404)    |

La cible d'un refus de périmètre indique la ressource (`case_file` ou
`attached_file`) et ses identifiants.

**Mutations d'administration réussies** (acteur, action, cible, horodatage, sans
`outcome`) : `user.create`, `user.update`, `user.delete`, `tag.create`,
`tag.update`, `tag.delete`, `division.update`, `jurisdiction.update`.

## En-têtes de sécurité HTTP

[proxy.ts](proxy.ts) est le point unique où sont posés les en-têtes de sécurité
de l'application (en plus de la redirection d'authentification). Les valeurs sont
construites par [app/lib/security-headers.ts](app/lib/security-headers.ts).

| En-tête                     | Valeur                                                         |
| --------------------------- | -------------------------------------------------------------- |
| `Content-Security-Policy`   | politique stricte avec **nonce par requête** (voir ci-dessous) |
| `X-Content-Type-Options`    | `nosniff`                                                      |
| `X-Frame-Options`           | `DENY` (pages) / `SAMEORIGIN` (prévisualisation des pièces)    |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains; preload` (hors dev)      |
| `Referrer-Policy`           | `strict-origin-when-cross-origin`                              |
| `Permissions-Policy`        | `camera=(), microphone=(), geolocation=()`                     |

### CSP à nonce

À chaque requête, `proxy.ts` tire un nonce aléatoire et le place à trois endroits :

1. dans la directive `script-src` de la CSP de **réponse** ;
2. dans l'en-tête `content-security-policy` de la **requête** — Next.js le relit
   pour l'apposer automatiquement sur ses propres scripts (bootstrap, données de
   streaming RSC) ;
3. dans l'en-tête de requête `x-nonce`, que [app/layout.tsx](app/layout.tsx)
   transmet à react-dsfr (`<DsfrHead nonce>` + `<DsfrProvider doCheckNonce>`)
   pour ses scripts inline de thème.

`script-src` vaut donc `'self' 'nonce-…' 'strict-dynamic'` : aucun script inline
non signé ne s'exécute. `'strict-dynamic'` laisse les scripts déjà autorisés
charger leurs propres chunks.

Assouplissements assumés pour l'UI et la prévisualisation des pièces
([app/ui/piece-viewer.tsx](app/ui/piece-viewer.tsx)) :

- `style-src 'unsafe-inline'` — le DSFR et plusieurs composants utilisent
  l'attribut `style`, qu'un nonce ne peut pas couvrir ; ce n'est pas un vecteur
  d'exécution de script.
- `object-src 'self'` et `frame-src 'self'` (et non `'none'`) — les PDF sont
  intégrés via `<object>` ; Chromium les traite aussi comme une frame interne.
- Sur `GET …/pieces/<id>/data` uniquement : `X-Frame-Options: SAMEORIGIN` et
  `frame-ancestors 'self'`. `DENY` / `'none'` bloquent aussi `<object>`
  (Firefox envoie `Sec-Fetch-Dest: object`). Les pages HTML restent en `DENY`.

En développement, la politique ajoute `'unsafe-eval'` (sourcemaps `eval` et Fast
Refresh) et `ws:` dans `connect-src` (websocket HMR), et le HSTS n'est pas envoyé
pour ne pas épingler `localhost` en HTTPS.

## Import des données (scraping Télérecours)

Le script [data/cli/scrape-telerecours.ts](data/cli/scrape-telerecours.ts) interroge
l'API Télérecours et **upsert** les dossiers en base. Il se lance via :

```sh
pnpm scrape:telerecours -- [options]
```

### Pré-requis (`.env`)

Le script lit les variables d'environnement préfixées par le code de
juridiction Dahlia (`--jurisdiction`, ex. `TA069_…` ou `TA069bis_…`). Ce code
est stocké en base. L'en-tête `X-Jurisdiction-Code` reprend la même valeur,
sauf si `<JURIDICTION>_TELERECOURS_JURISDICTION` la surcharge :

| Variable                                 | Rôle                                                                                                                                                                                                                                                    |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                           | Connexion Postgres où les données sont upsertées                                                                                                                                                                                                        |
| `<JURIDICTION>_TELERECOURS_USERNAME`     | Identifiant Télérecours (ex. `TA069_TELERECOURS_USERNAME`)                                                                                                                                                                                              |
| `<JURIDICTION>_TELERECOURS_PASSWORD`     | Mot de passe Télérecours                                                                                                                                                                                                                                |
| `<JURIDICTION>_TELERECOURS_DIVISIONS`    | Optionnel. IDs des divisions par défaut, séparés par des virgules (ex. `2488,1234`) — utilisé si `--legalEntityDivisionIds` n'est pas passé en CLI. Absent : aucun filtre de division.                                                                  |
| `<JURIDICTION>_TELERECOURS_JURISDICTION` | Optionnel. Surcharge uniquement l'en-tête `X-Jurisdiction-Code`. La juridiction en base reste `--jurisdiction`, ce qui conserve le compte utilisé pour les synchros. Ex. `TA069bis_TELERECOURS_JURISDICTION=TA069` pour un second compte du TA de Lyon. |

### Options

| Option                           | Défaut                         | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--jurisdiction <code>`          | `TA069`                        | Juridiction Dahlia : préfixe des variables `<code>_TELERECOURS_*` et valeur stockée en base. L'en-tête API reprend ce code, sauf si `<code>_TELERECOURS_JURISDICTION` le surcharge.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `--page <n>`                     | `0`                            | Page de départ (0-based) pour la liste des dossiers (Phase A). Le script continue ensuite jusqu'à la dernière page.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `--size <n>`                     | `30`                           | Nombre de dossiers par page lors de l'appel à `/api/case-file`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `--sort <champ>`                 | `STATUS_DATE,desc`             | Critère de tri transmis tel quel à l'API (paramètre `sort`) sur chaque page de la liste.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `--all`                          | `false`                        | Récupère **tous** les dossiers sans filtre de statut. Sans ce flag, seuls les dossiers « en cours » sont demandés (groupes INPROGRESS de l'API Télérecours, hors « Terminé »).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `--legalEntityDivisionIds <ids>` | env `…_DIVISIONS`              | Liste d'IDs de divisions à filtrer, séparés par des virgules (ex. `2488,1234`). Surcharge la variable d'env. Sert aussi à cibler les dossiers à enrichir (Phases B/C).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `--anonymize`                    | hors prod, sauf `NO_ANONYMIZE` | Anonymise les acteurs (requérants/défendeurs) et leurs noms dans les textes du dossier (voir « Anonymisation des textes du dossier ») avant insertion en base. Défaut : activée sauf si `ENVIRONMENT=production` ou `NO_ANONYMIZE=true` (CLI et rafraîchissement depuis l'app). Surcharge : `--no-anonymize` / `--anonymize`.                                                                                                                                                                                                                                                                                                                                                            |
| `--enrich <all\|ongoing\|none>`  | `ongoing`                      | Contrôle les Phases B et C : `ongoing` enrichit les dossiers actifs (hors « Terminé ») ; `all` inclut aussi les dossiers terminés ; `none` saute les Phases B et C. N'affecte pas la réconciliation (Phase A.5).                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `--update-piece-name`            | `false`                        | Phase B : renseigne le nom Dahlia (`dahliaName`) des pièces dont il est vide, à partir du nom de fichier : extension `.pdf` et préfixe `P_` retirés, identifiants Télérecours (9 chiffres ou plus, éventuellement suivis d'un index `-1`…) retirés en début et fin de nom, nombres de tête complétés à 3 chiffres, `_` remplacés par des espaces (ex. `P_20261021_34_requête.pdf` → `20261021 034 requête`) ; un courrier codé de la juridiction (`1083731924_notreq.pdf` → `Communication de la requête`) prend le nom de son type de pièce (cf. « Renommage des pièces »). Un nom déjà saisi n'est jamais écrasé. Chaque renommage est tracé dans `field_changes` (origine `scraper`). |
| `--force-update-piece-name`      | `false`                        | Implique `--update-piece-name`. Renomme aussi les pièces **déjà nommées** à partir du nom de fichier, **sauf celles qu'un utilisateur a renommées** (ligne `origin = user` dans `field_changes`). Les noms posés par le scraper ou par `pnpm update:piece-names`, et les noms sans historique, sont recalculés. Sans effet (avertissement) avec `--enrich none`. Ex. `pnpm scrape:telerecours -- --jurisdiction TA069 --enrich ongoing --force-update-piece-name`.                                                                                                                                                                                                                       |
| `--force`                        | `false`                        | Phases B et C : supprime les événements, les pièces (avec leurs métadonnées Dahlia : nom, commentaire) et les liens entre dossiers présents en base mais plus renvoyés par Télérecours pour le dossier. Utile pour nettoyer les données fusionnées par une collision d'identifiants.                                                                                                                                                                                                                                                                                                                                                                                                     |
| `--classify`                     | `false`                        | Exécute la Phase D : déduit `litigationType`, `rightType` et `summary` de chaque dossier du périmètre à partir de son texte (titre, décision). Voir « Classification automatique ».                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `--classify-overwrite`           | `false`                        | Implique `--classify`. Réécrit aussi les caractéristiques **déjà renseignées** (par défaut, seuls les champs vides sont remplis, pour ne pas écraser la saisie des utilisateurs).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `--document-ia`                  | `false`                        | Exécute la Phase E : interprétation DocumentIA des décisions COMED du périmètre (cf. `--enrich`). Voir « Interprétation DocumentIA des décisions COMED ».                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `--force-document-ia`            | `false`                        | Implique `--document-ia`. Réinterprète aussi les pièces déjà interprétées, et remplace le n° ComDalo / la date COMED déjà renseignés s'ils diffèrent de la décision la plus récente (y compris une saisie manuelle).                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `--dry-run`                      | `false`                        | Qualification automatique sans écriture : la Phase D et le report des décisions COMED de la Phase E (n° ComDalo, date COMED, `dahliaType` des pièces) affichent les changements prévus sans les écrire. Les phases A à C et le stockage des interprétations DocumentIA écrivent normalement.                                                                                                                                                                                                                                                                                                                                                                                             |
| `--help`, `-h`                   | —                              | Affiche la liste des options et quitte sans rien scraper.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

### Anonymisation des textes du dossier

Avec `--anonymize` (et lors du rafraîchissement d'un dossier hors production,
sauf `NO_ANONYMIZE=true`),
les noms des personnes physiques du dossier (parties, représentants, acteurs des
événements) sont remplacés par leurs faux noms dans le titre du dossier, le
dispositif de la dernière décision (`operativePart`), les commentaires
d'événements et les noms de pièces (`fileName`, `originalFileName`,
`dahliaName`). Les e-mails complémentaires du dossier
(`directoryComplementaryEmails`), quand ils sont renseignés, deviennent
`fake@example.fr`. Un dossier lié importé sans enrichissement (Phase C) ne connaît
que ses acteurs principaux. La comparaison ignore la casse, les accents
et les séparateurs. Elle porte sur des mots entiers : un nom collé à un autre mot
(`requeteDupont.pdf`) n'est pas reconnu. Les noms des personnes morales restent
inchangés, comme dans `anonymizeActor`.

Les vrais noms n'existent qu'à la réponse de Télérecours : `pnpm
update:piece-names` ne peut pas nettoyer une base déjà anonymisée. Il faut
relancer le scraping, qui nettoie aussi les noms Dahlia déjà posés et
l'historique `field_changes` de ces pièces. Pour inclure les dossiers terminés :

```sh
pnpm scrape:telerecours -- --enrich all --anonymize
```

### Déroulé du script

1. **Phase A** — scrape la liste `/api/case-file` (paginée) et upsert chaque dossier
   avec ses entités de base (acteurs, statut, urgence, division, dernière audience…).
2. **Phase B** _(sautée si `--enrich none`)_ — pour chaque dossier en base
   dans les divisions ciblées (hors « Terminé », sauf `--enrich all`), récupère
   le détail enrichi, **toutes** les audiences, les mesures (events) et les pièces
   jointes.
3. **Phase C** _(sautée si `--enrich none`)_ — crée les liens entre dossiers liés
   (`related-case-files`) pour les mêmes dossiers cibles. Un dossier lié absent
   de la base est d'abord importé depuis son détail Télérecours (avec, en
   `--enrich all`, ses acteurs, audiences, mesures et pièces jointes). Si
   Télérecours le refuse (compte sans droit sur le dossier, champs requis
   manquants…), un avertissement est affiché et le lien n'est pas créé.
4. **Phase D** _(exécutée uniquement avec `--classify`)_ — applique le moteur de
   règles de classification aux dossiers du périmètre (voir « Classification
   automatique des dossiers » plus bas).
5. **Phase E** _(exécutée uniquement avec `--document-ia`)_ — envoie à DocumentIA
   les décisions COMED candidates des dossiers du périmètre (hors « Terminé »,
   sauf `--enrich all`) qui ne sont pas encore interprétées (voir
   « Interprétation DocumentIA des décisions COMED » plus bas).

### Suivi de synchronisation Télérecours

À la fin de chaque enrichissement (Phase B ou rafraîchissement depuis l'UI),
`enrichCaseFile` met à jour trois champs de suivi sur le dossier. Ils sont
distincts de `updatedAt` (géré par Prisma et modifié à chaque écriture en base,
y compris les mises à jour locales dans l'application) :

| Champ                    | Mis à jour quand…                                                                     | Rôle                                                                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `telerecoursSyncAt`      | À **chaque** synchronisation avec Télérecours, qu'il y ait eu changement ou non.      | Indique la dernière fois que le scraper (ou l'UI) a interrogé Télérecours pour ce dossier.                                             |
| `telerecoursUpdatedAt`   | Uniquement lorsque le contenu scrapé **a réellement changé** depuis la dernière fois. | Indique la dernière fois que Télérecours a apporté une modification détectable (détail, audiences, mesures ou pièces).                 |
| `telerecoursContentHash` | En même temps que `telerecoursUpdatedAt`.                                             | Empreinte SHA-256 du payload scrapé (détail + audiences + mesures + pièces), utilisée pour comparer deux synchronisations successives. |

Le détecteur de changement calcule un hash du payload complet renvoyé par
Télérecours (voir `data/persistence/content-hash.ts`). Les collections sont triées
par identifiant stable avant hachage, de sorte qu'un simple réordonnancement ne
soit pas interprété comme une modification. Si le hash est identique à celui déjà
stocké, seul `telerecoursSyncAt` est rafraîchi ; `telerecoursUpdatedAt` et
`telerecoursContentHash` restent inchangés.

Les pièces (`attached_files`) ont leur propre suivi : `createdAt` à la création,
`telerecoursUpdatedAt` lorsque le scraper constate un changement de leurs données
Télérecours (sans changement, la pièce n'est pas réécrite), et `updatedAt` à toute
écriture (Télérecours ou métadonnées Dahlia). `updatedAt` est écrit par le code,
pas par Prisma (`@updatedAt`).

### Renommage des pièces et historique `field_changes`

Le nom Dahlia d'une pièce (`dahliaName`) peut être posé par un agent (édition de
la pièce), par le scraper (`--update-piece-name`, `--force-update-piece-name`) ou
par le script `pnpm update:piece-names`. Chaque changement de nom est tracé dans
`field_changes` (`model = AttachedFile`, `modelId = encodedFileId`,
`field = dahliaName`) avec son origine : `user`, `scraper` ou `script`.

Nom calculé automatiquement (`autoDahliaName`) :

- **Courriers de la juridiction codés** : quand la pièce est de la famille
  `COUK` et que son fichier ne contient qu'un code et un identifiant Télérecours
  (`1083731924_notreq.pdf`, `notjuge_1167250019.pdf`), le code est remplacé par le
  libellé du type de pièce (`fileTypeLabel`) : `Communication de la requête`,
  `Notification de jugement`. L'identifiant numérique n'est pas conservé dans le
  nom Dahlia. Le code (`notreq`, `comrqsoc`, `notpcc`, `letgre`…) désigne toujours
  le type de pièce. Sur la base TA069, on compte 83 codes ;
  chacun correspond à un seul type et n'apparaît jamais hors de `COUK`.
- **Sinon** : le nom est dérivé du nom de fichier (cf. `--update-piece-name`), en
  retirant aussi les identifiants Télérecours (9 chiffres ou plus, index `-1`…
  compris) en début et fin de nom de fichier.

La table `field_changes` est polymorphe (`model` + `modelId`, toujours avec
`jurisdictionCode`) et sans clé étrangère : l'historique d'une pièce supprimée par
`--force` est supprimé explicitement par le code.

```sh
# Pièces sans nom d'un tribunal, sans appel à Télérecours
pnpm update:piece-names -- --jurisdiction TA069 --dry-run
# Renomme aussi les pièces déjà nommées par le scraper ou le script, sans
# toucher à celles renommées par un utilisateur (même règle que le scraper)
pnpm update:piece-names -- --jurisdiction TA069 --force-update-piece-name
```

Options : `--jurisdiction <code>` (défaut : tous les tribunaux), `--dry-run`,
`--force-update-piece-name`, `--verbose`, `--help`.

### Exemples

```sh
# Scrape complet de la juridiction par défaut (TA069), divisions issues de l'env
pnpm scrape:telerecours

# Cibler une juridiction et des divisions précises
pnpm scrape:telerecours -- --jurisdiction TA069 --legalEntityDivisionIds 2488

# Récupérer tous les dossiers quelques soit leur statut
pnpm scrape:telerecours -- --all

# Enrichir aussi les dossiers au statut « Terminé » (phases B et C)
pnpm scrape:telerecours -- --enrich all

# Tester rapidement la seule Phase A, anonymisée, sur une page
pnpm scrape:telerecours -- --page 0 --size 30 --enrich none --anonymize

# Scrape complet + classification automatique des dossiers (champs vides uniquement)
pnpm scrape:telerecours -- --classify

# Idem, en recalculant aussi les caractéristiques déjà renseignées
pnpm scrape:telerecours -- --classify-overwrite

# Scrape complet + interprétation DocumentIA des décisions COMED pas encore interprétées
pnpm scrape:telerecours -- --document-ia

# Afficher l'aide (liste des options)
pnpm scrape:telerecours -- --help
```

### Architecture du code

Le code de scraping est organisé par responsabilité sous `data/`, depuis
l'entrypoint CLI jusqu'à la couche de persistance :

```text
data/
  cli/
    scrape-telerecours.ts      # entrypoint mince : wiring Prisma + client → runScrape → exit
    parse-args.ts              # parseArgs / getEnv / parseDivisionIds (fonctions pures)
    classify-case-files.ts     # entrypoint du script de classification (pnpm classify:case-files)
    parse-classify-args.ts     # parseClassifyArgs (fonction pure)
    flag-requete-favorites.ts  # rattrapage : marque en favori les pièces « Requête » (pnpm flag:requete-favorites)
    update-piece-names.ts      # renomme les pièces en base depuis leur nom de fichier (pnpm update:piece-names)
  telerecours/
    client.ts                  # TelerecoursClient — méthodes typées (renvoient les DTO)
    client.interface.ts        # interface TelerecoursClient = le « seam » que les tests mockent
    http.ts                    # fetchWithRetry, backoff, describeError, content-disposition
    auth.ts                    # flux d'authentification OIDC / PKCE
    types.ts                   # DTO de l'API Télérecours
  persistence/
    upsert-case-file.ts        # upsertCaseFile + upsertActor (vue liste)
    enrich-case-file.ts        # enrichCaseFile + upserts détail / audiences / events / pièces
    attached-file-dahlia-name.ts # renommage des pièces (dahliaName) + historique field_changes
    paginate.ts                # helper de pagination des endpoints Télérecours
  scrape/
    pipeline.ts                # Args, ScrapeDeps, runScrape (orchestration A → A.5 → B → C → D)
    phase-a-list.ts            # phaseA + reconcileDeleted (Phase A.5, soft-delete)
    phase-b-enrich.ts          # phaseB
    phase-c-related.ts         # phaseC + linkRelatedCaseFiles
    phase-d-classify.ts        # phaseD — classification (opt-in via --classify)
    where.ts                   # divisionWhere / scrapedPerimeterWhere (fragments Prisma, purs)
  classification/
    types.ts                   # champs analysés, attributs déduits, forme d'une règle
    normalize.ts               # normalizeText (minuscules, sans accent, ponctuation aplatie)
    rules.ts                   # DEFAULT_RULES — le moteur de règles, ordonné et commenté
    engine.ts                  # classify() — applique les règles (pure, sans I/O)
    classify-case-files.ts     # lecture/écriture Prisma + planCaseFileUpdate (option de réécriture)
    classification-csv.ts      # toClassificationCsv — rendu CSV du résultat (--export-csv)
  anonymize.ts                 # anonymisation des acteurs et de leurs noms dans les textes
  telecharge-fichier.ts        # script standalone de téléchargement de pièce (pnpm download:dev)
```

Trois principes guident cette organisation :

1. **Injection de dépendances (`ScrapeDeps`)** — la pipeline et les phases
   reçoivent `{ prisma, client, rateLimitMs }` au lieu d'instancier Prisma et le
   client eux-mêmes ou de lire un singleton global. C'est ce qui rend chaque
   phase testable avec un faux client et un Prisma mocké.
2. **Client typé (`TelerecoursClient`)** — les méthodes du client renvoient
   directement les DTO (`PagedResponse<CaseFile>`, `CaseFileDetail`…). L'interface
   `client.interface.ts` est le contrat partagé entre l'implémentation réelle
   (`client.ts`) et le faux client des tests : un fixture qui dévie de la forme
   attendue échoue à la compilation.
3. **Phases A.5 (réconciliation)** — après la Phase A, tout dossier présent en
   base dans le périmètre scrapé mais **absent** de la liste renvoyée par
   Télérecours est marqué supprimé (soft-delete `isDeleted`/`deletedAt`). Le
   périmètre reflète le scope du scrape (juridiction Dahlia `--jurisdiction`,
   divisions ciblées, et hors « Terminé » sans `--all`).

La webapp réutilise une partie de ce code : `enrichCaseFile`
(`data/persistence/enrich-case-file.ts`), `getTelerecoursCaseFileClient` et
`describeError` (`data/telerecours/`) servent au rafraîchissement d'un dossier et
au téléchargement de pièces depuis l'UI. Les appels Télérecours déclenchés
depuis l'UI (rafraîchissement manuel d'un dossier et téléchargement de pièces,
y compris les archives ZIP) partagent un budget de 20 points par utilisateur et
par minute (`telerecours_sync_rate_limits`, `rate-limiter-flexible`, un point
par synchronisation ou par pièce récupérée) : au-delà, la route répond `429`
avec `Retry-After` et Télérecours n'est pas appelé. Une archive ZIP ne peut
pas demander plus de 20 pièces distinctes en une seule requête.

### Tests

La suite est lancée avec `pnpm test` (Vitest). Le scraping est testé **sans
réseau ni base réelle**, en mockant l'API Télérecours à deux niveaux :

- **Niveau pipeline / mapping** (la majorité des tests) — un faux client
  implémentant `TelerecoursClient` (`data/test-support/fake-client.ts`) renvoie
  des fixtures typées (`data/test-support/fixtures.ts`), et Prisma est mocké via
  `mockDeep<PrismaClient>()` (`vitest-mock-extended`). On vérifie ainsi
  l'orchestration des phases, la pagination, la réconciliation (soft-delete), le
  mapping DTO → Prisma et la dérivation du `lastProducer`.
- **Niveau client HTTP** — quelques tests stubbent `fetch`
  (`vi.stubGlobal("fetch", …)`) pour couvrir ce que le mock d'interface ne voit
  pas : retry sur 429/5xx, `AuthenticationError` sur 401 (déclenchant la
  reconnexion en amont), et le parsing de l'en-tête `Content-Disposition`.

Les fonctions pures (`parseArgs`, `divisionWhere`/`scrapedPerimeterWhere`,
`describeError`, `findLastProducerId`) ont des tests unitaires directs. Le délai
de rate-limiting (`rateLimitMs`) est injectable et fixé à `0` dans les tests pour
ne pas attendre réellement.

## Classification automatique des dossiers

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

# Simuler et exporter le résultat en CSV (une ligne par dossier classé)
pnpm classify:case-files -- --jurisdiction TA069 --dry-run --export-csv audits/classification.csv
```

### Options du script

| Option                           | Défaut     | Description                                                                                                                                                                                                                                             |
| -------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--jurisdiction <code>`          | _(requis)_ | Code juridiction (`Jurisdiction.shortName`, ex. `TA069`). Sans lui ni `--all-jurisdictions`, le script affiche l'aide.                                                                                                                                  |
| `--all-jurisdictions`            | `false`    | Traite tous les dossiers, toutes juridictions confondues.                                                                                                                                                                                               |
| `--legalEntityDivisionIds <ids>` | _(aucun)_  | Restreint le traitement à des divisions (ids séparés par des virgules).                                                                                                                                                                                 |
| `--overwrite`                    | `false`    | Réécrit les champs déjà renseignés. Par défaut, seuls les champs vides sont remplis : la saisie utilisateur est intacte.                                                                                                                                |
| `--dry-run`                      | `false`    | Affiche ce qui serait écrit, sans rien modifier.                                                                                                                                                                                                        |
| `--verbose`                      | `false`    | Une ligne par dossier modifié (déjà implicite en `--dry-run`).                                                                                                                                                                                          |
| `--export-csv <fichier>`         | _(aucun)_  | Écrit le résultat dans un CSV : `jurisdictionCode, caseFileNumber, title, status, litigationType, rightType, summary, rules`. Les dossiers classés d'abord, puis **tous** les non reconnus (numéro, titre et statut, colonnes de classification vides). |

Les dossiers sans titre (`NULL` ou vide) sont ignorés : ils n'ont aucun texte à
analyser, ils ne sont donc ni comptés ni listés dans les non-reconnus.

La même fonctionnalité est disponible pendant la synchronisation Télérecours via
`--classify` (activer la Phase D) et `--classify-overwrite` (activer la phase +
réécrire les champs existants). Les dossiers soft-supprimés sont toujours exclus.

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
   ni — sans `--overwrite` — un champ déjà renseigné.
5. Chaque champ écrit est tracé dans la table `field_changes` (`model = CaseFile`,
   `modelId` = numéro de dossier, champ, ancienne et nouvelle valeur, règle dans
   `origin`, `changedAt`), dans la
   même transaction que la mise à jour du dossier. Rien n'est tracé en
   `--dry-run`.

Les règles sont ordonnées en sections :

| Section                                    | Rôle                                                                                                                                                                       |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0. Ni DALO ni DAHO                         | Référé liberté, hébergement d'urgence, arrêté / amende / collectivité : posent `rightType = NI_DALO_NI_DAHO` en premier, aucune autre règle ne peut alors poser DALO/DAHO. |
| A. Type de droit                           | Absence de proposition d'hébergement → DAHO, puis acronyme explicite (`DALO`/`DAHO`) prioritaire sur le vocabulaire générique (« logement » / « hébergement »).            |
| B. Situations ne qualifiant pas le recours | Alimentent seulement `summary` (exécution de jugement, carence en hébergement d'urgence…), avant la section C car plus informatives que le libellé du contentieux.         |
| C. Type de contentieux                     | Marqueurs explicites : liquidation d'astreinte, référé, indemnitaire, injonction, excès de pouvoir.                                                                        |
| D. Situations qualifiantes                 | `summary` **et** `litigationType` (refus de reconnaissance prioritaire, rejet de la commission, absence de proposition…).                                                  |

### Ajouter une règle

Ajouter une entrée dans `DEFAULT_RULES` (`data/classification/rules.ts`), à la
bonne place dans l'ordre, avec un ou plusieurs `examples` : des titres **réels**
que la règle doit reconnaître. `rules.unit.test.ts` vérifie automatiquement que
chaque exemple est reconnu par sa règle et qu'aucune règle antérieure ne lui vole
ses attributs, en plus du tableau de cas de bout en bout. Un
`pnpm classify:case-files -- --jurisdiction TA069 --dry-run` liste les dossiers
non reconnus, utile pour repérer les règles manquantes.

## Interprétation DocumentIA des décisions COMED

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
de passer au dossier suivant. Un lancement interrompu conserve donc les
dossiers déjà traités. Les dossiers dont toutes les pièces sont déjà
interprétées sont aussi mis à jour, sans appel à DocumentIA :

- `attached_files.dahliaType` passe à `DECISION_COMED` pour chaque pièce
  confirmée, et revient à `null` si une réinterprétation la classe autrement ;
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

## Schéma de base de données

Source de vérité : `prisma/schema/*.prisma`. Le diagramme ci-dessous est généré
manuellement à partir de ces fichiers ; pensez à le mettre à jour lors d'un
changement de schéma.

### Identifiants Télérecours et `jurisdictionCode`

Les identifiants Télérecours (numéro de dossier, acteur, événement, pièce,
audience, conclusion, chambre) ne sont uniques **qu'au sein d'une juridiction**,
en général un tribunal administratif (TA069, TA034…). Chaque table concernée porte une
colonne `jurisdictionCode` (code du tribunal Télérecours) qui fait partie de sa clé
primaire et de toutes ses clés étrangères composites : `CaseFile` a pour clé
`(jurisdictionCode, caseFileNumber)`, `Actor` `(jurisdictionCode, id)`, etc. Une
ligne ne peut donc pas relier des objets de deux tribunaux. Les catalogues
nationaux (`Quality`, `Measure`, `Status`, `Urgency`, `ConclusionOperativePart`,
`LegalEntityDivision`, `FileFamilyType`) restent globaux.

`jurisdictionCode` n'est pas la juridiction Dahlia : TA069 et TA069bis sont deux
instances (`Jurisdiction.shortName`) du même tribunal, et partagent
`jurisdictionCode = TA069`. Ce code est enregistré sur `Jurisdiction` à sa
création, depuis `<shortName>_TELERECOURS_JURISDICTION` (à défaut le
`shortName`). Le scraper refuse de tourner si la variable ne correspond plus à la
valeur en base. L'URL d'un dossier est `/case_files/<jurisdictionCode>/<caseFileNumber>` ;
les anciennes URL `/case_files/<caseFileNumber>` redirigent quand le numéro est
sans ambiguïté.

La migration `jurisdiction_code_composite_keys` déduit le tribunal des dossiers
(`jurisdictionId`, qui ne doit jamais être `NULL`) et duplique par tribunal les
lignes déjà fusionnées par une collision (acteurs, audiences, conclusions,
chambres, événements). Après son déploiement, relancer un scrape complet
(`--all --enrich all`) de chaque juridiction pour corriger leur contenu.

Le champ `CaseFile.summary` est **déprécié** (plus affiché ni saisi dans
l'application) mais conservé en base.

```mermaid
erDiagram
    CaseFile {
        string jurisdictionCode PK
        string caseFileNumber PK
        string title "nullable"
        DateTime creationDate "nullable"
        DateTime depositDate "nullable"
        string type "nullable"
        DateTime estimatedHearingDate "nullable"
        string estimatedHearingPeriod "nullable"
        DateTime earliestInstructionClosingDate "nullable"
        string directoryReference "nullable"
        string directoryComplementaryEmails "array"
        string keywords "array"
        int recipientContactCount "nullable"
        int assignedToLegalEntityDivisionId FK "nullable"
        int jurisdictionId FK "nullable"
        int urgencyId FK
        int lastStatusId FK
        DateTime lastStatusDate
        string lastHearingId FK "nullable"
        string procedureState "nullable"
        string comment "nullable"
        string comDaloNumber "nullable"
        DateTime comedDecisionDate "nullable, date"
        enum comedDecisionSens "nullable, ComedDecisionSens"
        DateTime qualificationValidatedAt "nullable"
        int chamberId FK "nullable"
        int mainClaimantId FK
        int mainDefenderId FK "nullable"
        int lastProducerId FK "nullable"
        DateTime createdAt
        DateTime updatedAt
        DateTime telerecoursSyncAt "nullable"
        DateTime telerecoursUpdatedAt "nullable"
        string telerecoursContentHash "nullable"
    }

    LegalEntityDivision {
        int id PK
        string name
        string shortName UK
    }

    Jurisdiction {
        int id PK
        string name
        string shortName UK "instance Dahlia, ex. TA069bis"
        string jurisdictionCode "tribunal Télérecours, ex. TA069"
    }

    Urgency {
        int id PK
        string key "nullable"
        string description
        string colorHexadecimalCode
    }

    Status {
        int id PK
        string label
        string category
        int groupId
    }

    Chamber {
        string jurisdictionCode PK
        int id PK
        string name
    }

    Hearing {
        string jurisdictionCode PK
        string hearingId PK
        DateTime convocationDate
        string room
        DateTime creationDate "nullable"
        DateTime modificationDates "array"
        int lastConclusionId FK "nullable, scoped by hearingId"
    }

    CaseFileHearing {
        string jurisdictionCode PK "FK"
        string caseFileNumber PK "FK"
        string hearingId PK "FK"
    }

    Tag {
        int id PK
        string label UK
        string color "accentuation DSFR (fr-badge--couleur)"
        DateTime createdAt
        DateTime updatedAt
    }

    CaseFileTag {
        string jurisdictionCode PK "FK"
        string caseFileNumber PK "FK"
        int tagId PK "FK"
        DateTime createdAt
    }

    FieldChange {
        int id PK
        string jurisdictionCode
        enum model "CaseFile | AttachedFile"
        string modelId "caseFileNumber | encodedFileId (pas de FK)"
        string field "litigationType | rightType | summary | dahliaName"
        string previousValue "nullable"
        string newValue
        string origin "id de règle | user | scraper | script"
        DateTime changedAt
    }

    Conclusion {
        string jurisdictionCode PK "FK"
        string hearingId PK "FK"
        int id PK
        string conclusionSense
        DateTime publicationDate
        string author "nullable"
        int conclusionOperativePartId FK "nullable"
    }

    ConclusionOperativePart {
        int id PK
        string label UK
    }

    Actor {
        string jurisdictionCode PK
        int id PK
        string firstName "nullable"
        string lastName "nullable"
        string lastFirstName "nullable"
        string firstLastName "nullable"
        string legalPersonName "nullable"
        string legalEntityName "nullable"
        int legalEntityId "nullable"
        ActorType actorType
        string qualityCode FK
    }

    Quality {
        string code PK
        string name UK
    }

    Measure {
        string code PK
        string label
        string type
        bool isImportant
        string family "nullable"
    }

    CaseFileEvent {
        string jurisdictionCode PK "FK"
        int id PK
        int subEventId
        DateTime eventDate
        string deadlineLabel "nullable"
        DateTime receiptDate "nullable"
        DateTime instructionClosingDate "nullable"
        string comment "nullable"
        bool hasAttachment
        bool generateAR
        int nbEventFile
        bool piecesNonDownloadable "nullable"
        int relatedEventCount
        string caseFileNumber FK
        string measureCode FK
        int actorId FK "nullable"
    }

    FileFamilyType {
        string code PK
        string label
    }

    AttachedFile {
        string jurisdictionCode PK "FK"
        string encodedFileId PK
        string originalFileName
        string fileName
        string mimeType
        string documentType
        int subEventId
        int receiptAcknowledgmentId "nullable"
        string receiptAcknowledgmentType "nullable"
        string fileTypeLabel
        DateTime eventCreationDate
        string dahliaName "nullable"
        string comment "nullable"
        boolean isFavorite
        AttachedFileDahliaType dahliaType "nullable"
        string caseFileNumber FK
        int eventId FK
        string fileFamilyTypeCode FK
        DateTime createdAt
        DateTime updatedAt "écrit par le code, pas @updatedAt"
        DateTime telerecoursUpdatedAt "nullable"
    }

    AttachedFileInterpretation {
        int id PK
        string jurisdictionCode FK
        string encodedFileId FK
        enum status "SUCCESS | FAILED | SKIPPED"
        string documentType "nullable, classification DocumentIA"
        float confidence "nullable"
        json metadata "nullable, champs extraits"
        json rawResult "nullable"
        string errorMessage "nullable"
        string workflowId
        string executionId "nullable"
        DateTime createdAt
        DateTime updatedAt
    }

    RelatedCaseFile {
        string jurisdictionCode PK "FK"
        string caseFileNumber PK "FK"
        string relatedCaseFileNumber PK "FK"
    }

    LastDecisionReading {
        string jurisdictionCode PK "FK"
        string caseFileNumber PK "FK"
        DateTime readingDate
        DateTime notificationDate "nullable"
        string nature "nullable"
        string operativePart "nullable"
    }

    User {
        string id PK
        string name
        string email UK
        boolean emailVerified
        string image "nullable"
        string firstName "nullable"
        string lastName "nullable"
        boolean isValidated "défaut false (autorisation)"
        boolean isAdmin "défaut false (accès /admin)"
        DateTime createdAt
        DateTime updatedAt
    }

    UserJurisdictionScope {
        string userId PK "FK"
        int jurisdictionId PK "FK"
        DateTime createdAt
    }

    SavedSearch {
        int id PK
        string userId FK "unique avec name"
        string name
        string query "recherche dahliaq brute"
        string statusGroup "onglet : en_cours, termine, tous"
        DateTime createdAt
        DateTime updatedAt
    }

    TelerecoursSyncRateLimit {
        string key PK "user id préfixé"
        int points
        bigint expire "nullable, epoch ms"
    }

    LegalEntityDivision ||--o{ CaseFile : "assignedTo"
    Jurisdiction        ||--o{ CaseFile : "scrapedFrom"
    User                ||--o{ UserJurisdictionScope : "périmètre de droit"
    Jurisdiction        ||--o{ UserJurisdictionScope : "périmètre de droit"
    User                ||--o{ SavedSearch : "recherches sauvegardées"
    Urgency             ||--o{ CaseFile : "has urgency"
    Status              ||--o{ CaseFile : "lastStatus"
    Chamber             ||--o{ CaseFile : "chamber"
    CaseFile            |o--o| Hearing  : "lastHearing"
    CaseFile            ||--o{ CaseFileHearing : "caseFileHearings"
    Hearing             ||--o{ CaseFileHearing : "caseFiles"
    CaseFile            ||--o{ CaseFileTag : "caseFileTags"
    Tag                 ||--o{ CaseFileTag : "dossiers étiquetés"
    CaseFile            ||--o{ FieldChange : "model=CaseFile (polymorphe, sans FK)"
    AttachedFile        ||--o{ FieldChange : "model=AttachedFile (polymorphe, sans FK)"
    Actor               ||--o{ CaseFile : "mainClaimant"
    Actor               ||--o{ CaseFile : "mainDefender"
    Actor               |o--o{ CaseFile : "lastProducer"
    Hearing             |o--o| Conclusion : "lastConclusion"
    Hearing             ||--o{ Conclusion : "conclusions"
    ConclusionOperativePart |o--o{ Conclusion : "operativePart"
    Quality             ||--o{ Actor    : "has quality"
    CaseFile            ||--o{ CaseFileEvent : "events"
    Measure             ||--o{ CaseFileEvent : "type"
    Actor               |o--o{ CaseFileEvent : "actor"
    CaseFile            ||--o{ AttachedFile : "attachedFiles"
    CaseFileEvent       ||--o{ AttachedFile : "event"
    FileFamilyType      ||--o{ AttachedFile : "family"
    AttachedFile        ||--o| AttachedFileInterpretation : "interpretation"
    CaseFile            ||--o{ RelatedCaseFile : "source"
    CaseFile            ||--o{ RelatedCaseFile : "target"
    CaseFile            |o--o| LastDecisionReading : "lastDecisionReading"
```

## Pièces factices (hors production) et stockage S3

Hors production (et sauf `NO_FAKE_FILE=true`), le contenu des pièces n'est pas
téléchargé depuis Télérecours : un PDF factice est servi selon le type de pièce
(`app/lib/mocked-pieces.ts`). Ces PDF sont lus dans le bucket S3 (Outscale)
`s3://<S3_BUCKET>/<S3_PREFIX>/mocked_pdfs/<fichier>.pdf` quand S3 est configuré,
sinon dans le dossier local `files/mocked_pdfs`.

```sh
S3_ENDPOINT=https://oos.cloudgouv-eu-west-1.outscale.com
S3_REGION=cloudgouv-eu-west-1
S3_BUCKET=dahlia
S3_PREFIX=files
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
# Nécessaires avec les versions récentes du SDK AWS v3 sur un stockage non-AWS
AWS_REQUEST_CHECKSUM_CALCULATION=WHEN_REQUIRED
AWS_RESPONSE_CHECKSUM_VALIDATION=WHEN_REQUIRED
```

## Questions Ouvertes

### Pièces jointes

Le pièces sont enregistrées dans Télérecours
Puis on ajoute des pièces dans DAHLIA
Et on les repartages dans Télérecours et/ou LITIJ

Est-ce qu'on peut s'épargner de stocker les pièces qui le sont déjà dans Télérecours ?
