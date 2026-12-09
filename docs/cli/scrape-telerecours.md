---
title: Import Télérecours
topics: [telerecours, scrape, cli]
code:
  - data/cli/scrape-telerecours.ts
  - data/scrape/pipeline.ts
  - data/scrape/phase-b5-enrich-reconciled.ts
pnpm: scrape:telerecours
---

# Import Télérecours — `pnpm scrape:telerecours`

Documentation du CLI [`scrape-telerecours.ts`](../../data/cli/scrape-telerecours.ts) : variables d'environnement, options, orchestration des phases, échanges avec les services tiers et persistance Postgres.

Moteur de classification (phase D) : [classify-case-files.md](classify-case-files.md). Interprétation DocumentIA (phase E) : [interpret-comed-decisions.md](interpret-comed-decisions.md). Renommage des pièces : [update-piece-names.md](update-piece-names.md).

## Lancement

```sh
pnpm scrape:telerecours -- [options]
```

Le script charge `.env` (`dotenv/config`), parse les arguments ([`parse-args.ts`](../../data/cli/parse-args.ts)), instancie Prisma + le client Télérecours, puis délègue à [`runScrape`](../../data/scrape/pipeline.ts).

### Pré-requis (`.env`)

Le script lit les variables préfixées par le code de juridiction Dahlia (`--jurisdiction`, ex. `TA069_…`). Ce code est stocké en base. L'en-tête `X-Jurisdiction-Code` reprend ce code, sauf si `<JURISDICTION>_TELERECOURS_JURISDICTION` le surcharge.

| Variable                                  | Rôle                                                                                                                                                                                               |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                            | Connexion Postgres où les données sont upsertées                                                                                                                                                   |
| `<JURISDICTION>_TELERECOURS_USERNAME`     | Identifiant Télérecours (ex. `TA069_TELERECOURS_USERNAME`)                                                                                                                                         |
| `<JURISDICTION>_TELERECOURS_PASSWORD`     | Mot de passe Télérecours                                                                                                                                                                           |
| `<JURISDICTION>_TELERECOURS_DIVISIONS`    | Optionnel. IDs des divisions par défaut, séparés par des virgules — utilisé si `--legalEntityDivisionIds` n'est pas passé en CLI. Absent : aucun filtre de division.                               |
| `<JURISDICTION>_TELERECOURS_JURISDICTION` | Optionnel. Surcharge uniquement l'en-tête `X-Jurisdiction-Code`. La juridiction en base reste `--jurisdiction`. Ex. `TA069bis_TELERECOURS_JURISDICTION=TA069` pour un second compte du TA de Lyon. |
| `DOCUMENT_IA_URL`, `DOCUMENT_IA_API_KEY`  | Requis avec `--document-ia`. Optionnel : `DOCUMENT_IA_WORKFLOW_ID`, `DOCUMENT_IA_POLL_INTERVAL_MS`, `DOCUMENT_IA_TIMEOUT_MS` ([`document-ia/client.ts`](../../data/document-ia/client.ts)).        |
| `ENVIRONMENT`, `NO_ANONYMIZE`             | Contrôlent l'anonymisation par défaut hors `--anonymize` / `--no-anonymize` (voir ci-dessous).                                                                                                     |

### Options

| Option                           | Défaut                         | Description                                                                                                                                                                                                                   |
| -------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--jurisdiction <code>`          | `TA069`                        | Juridiction Dahlia : préfixe des variables `<code>_TELERECOURS_*` et valeur stockée en base. L'en-tête API reprend ce code, sauf si `<code>_TELERECOURS_JURISDICTION` le surcharge.                                           |
| `--page <n>`                     | `0`                            | Page de départ (0-based) pour la liste des dossiers (phase A). Le script continue jusqu'à la dernière page.                                                                                                                   |
| `--size <n>`                     | `30`                           | Nombre de dossiers par page lors de l'appel à `/api/case-file`.                                                                                                                                                               |
| `--sort <champ>`                 | `STATUS_DATE,desc`             | Critère de tri transmis tel quel à l'API (`sort`) sur chaque page de la liste.                                                                                                                                                |
| `--all`                          | `false`                        | Récupère **tous** les dossiers sans filtre de statut. Sans ce flag, seuls les dossiers « en cours » sont demandés (groupes INPROGRESS, hors « Terminé »).                                                                     |
| `--legalEntityDivisionIds <ids>` | env `…_DIVISIONS`              | Liste d'IDs de divisions, séparés par des virgules (ex. `2488,1234`). Surcharge la variable d'env. Cible aussi les dossiers à enrichir (phases B/C).                                                                          |
| `--anonymize`                    | hors prod, sauf `NO_ANONYMIZE` | Anonymise les acteurs et leurs noms dans les textes du dossier avant insertion (voir « Anonymisation »). Défaut via `syncAnonymizeByDefault()` : activée sauf `ENVIRONMENT=production` ou `NO_ANONYMIZE=true`.                |
| `--no-anonymize`                 | —                              | Désactive l'anonymisation pour ce run.                                                                                                                                                                                        |
| `--enrich <all\|ongoing\|none>`  | `ongoing`                      | Phases B et C : `ongoing` (hors « Terminé »), `all` (y compris terminés), `none` (saute B, B.5 et C). N'affecte pas la phase A.5 (`--all`).                                                                                   |
| `--update-piece-name`            | `false`                        | Phase B : renseigne `dahliaName` des pièces vides à partir du nom de fichier (cf. [update-piece-names.md](update-piece-names.md)). Jamais d'écrasement d'un nom déjà saisi ; tracé dans `field_changes` (`origin = scraper`). |
| `--force-update-piece-name`      | `false`                        | Implique `--update-piece-name`. Renomme aussi les pièces déjà nommées, **sauf** celles qu'un utilisateur a renommées (`origin = user` dans `field_changes`). Sans effet (avertissement) avec `--enrich none` (B, B.5, C).     |
| `--force`                        | `false`                        | Phases B, B.5 et C : supprime événements, pièces (métadonnées Dahlia comprises) et liens entre dossiers présents en base mais plus renvoyés par Télérecours.                                                                  |
| `--classify`                     | `false`                        | Phase D : déduit `litigationType`, `rightType`, `summary` (voir [classify-case-files.md](classify-case-files.md)).                                                                                                            |
| `--classify-overwrite`           | `false`                        | Implique `--classify`. Réécrit aussi les caractéristiques déjà renseignées.                                                                                                                                                   |
| `--document-ia`                  | `false`                        | Phase E : interprétation DocumentIA des décisions COMED du périmètre (cf. `--enrich`). Voir [interpret-comed-decisions.md](interpret-comed-decisions.md).                                                                     |
| `--force-document-ia`            | `false`                        | Implique `--document-ia`. Réinterprète les pièces déjà traitées ; peut remplacer n° ComDalo / date COMED divergents de la décision la plus récente.                                                                           |
| `--dry-run`                      | `false`                        | Phase D et report COMED de la phase E (n° ComDalo, date, `dahliaType`) en journalisation seule. Phases A à C et stockage des interprétations DocumentIA écrivent normalement.                                                 |
| `--help`, `-h`                   | —                              | Affiche l'aide (`SCRAPE_USAGE` dans [`parse-args.ts`](../../data/cli/parse-args.ts)) et quitte.                                                                                                                               |

### Anonymisation des textes du dossier

Avec `--anonymize` (ou le défaut hors production, y compris rafraîchissement dossier depuis l'app hors prod), les noms des personnes physiques sont remplacés par des faux noms dans le titre, le dispositif (`operativePart`), les commentaires d'événements et les noms de pièces (`fileName`, `originalFileName`, `dahliaName`). Les e-mails complémentaires (`directoryComplementaryEmails`) deviennent `fake@example.fr`. Un dossier lié importé sans enrichissement (phase C) ne connaît que ses acteurs principaux. La comparaison ignore casse, accents et séparateurs ; elle porte sur des mots entiers (un nom collé à un autre mot n'est pas reconnu). Les personnes morales restent inchangées (`anonymizeActor`).

Les vrais noms n'existent qu'à la réponse Télérecours : une base déjà anonymisée ne se « nettoie » pas via `pnpm update:piece-names` seul — il faut relancer le scraping (éventuellement `--enrich all --anonymize` pour inclure les dossiers terminés).

### Exemples

```sh
pnpm scrape:telerecours
pnpm scrape:telerecours -- --jurisdiction TA069 --legalEntityDivisionIds 2488
pnpm scrape:telerecours -- --all
pnpm scrape:telerecours -- --enrich all
pnpm scrape:telerecours -- --page 0 --size 30 --enrich none --anonymize
pnpm scrape:telerecours -- --enrich all --anonymize
pnpm scrape:telerecours -- --classify
pnpm scrape:telerecours -- --classify-overwrite
pnpm scrape:telerecours -- --document-ia
pnpm scrape:telerecours -- --help
```

## Services tiers

| Service                               | Hôte / config                                           | Rôle dans le scrape                                                                              |
| ------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| **Télérecours (auth)**                | `https://authentification.telerecours.fr` (OIDC + PKCE) | Obtention du jeton d'accès avant tout appel API                                                  |
| **Télérecours (API)**                 | `https://administrations.telerecours.fr`                | Liste et détail des dossiers, acteurs, audiences, mesures, pièces, liens, téléchargement binaire |
| **Postgres**                          | `DATABASE_URL`                                          | Upsert de toutes les entités métier Dahlia                                                       |
| **DocumentIA** _(optionnel, phase E)_ | `DOCUMENT_IA_URL` + `DOCUMENT_IA_API_KEY`               | OCR / extraction sur les décisions COMED (workflow asynchrone + polling)                         |

### Juridiction Dahlia vs tribunal Télérecours

L'option `--jurisdiction` (`TA069`, `TA069bis`, …) pilote trois choses distinctes :

- **Identifiants** : `<code>_TELERECOURS_USERNAME` / `_PASSWORD`
- **En-tête API** : `X-Jurisdiction-Code` = `<code>_TELERECOURS_JURISDICTION` si défini, sinon le `shortName`
- **Périmètre en base** : dossiers dont `jurisdiction.shortName` = `--jurisdiction` (pas la colonne `jurisdictionCode` seule)

Voir [`jurisdiction-instance.ts`](../../data/jurisdiction-instance.ts).

## Architecture du code

```text
data/
  cli/
    scrape-telerecours.ts      # entrypoint : Prisma + client → runScrape → exit
    parse-args.ts              # parseArgs, SCRAPE_USAGE
  telerecours/                 # auth OIDC/PKCE, http, TelerecoursClient
  persistence/                 # upsertCaseFile, enrichCaseFile, content-hash, pièces
  scrape/
    pipeline.ts                # runScrape : A.0 → A → (A.5 | B.5*) → B → C → [D] → [E]  (*B.5 si enrich≠none)
    phase-a0.ts, phase-a-list.ts, phase-b5-enrich-reconciled.ts, phase-b-enrich.ts, phase-c-related.ts
    phase-d-classify.ts, phase-e-document-ia.ts, where.ts
  classification/              # phase D (moteur + règles)
  document-ia/                 # client phase E
```

`ScrapeDeps` (`{ prisma, client, rateLimitMs?, documentIa? }`) injecte Prisma et le client pour les tests. L'interface `TelerecoursClient` est le contrat mocké en unitaire.

## Vue d'ensemble des phases

```mermaid
flowchart LR
  subgraph entry["Entrypoint"]
    CLI[scrape-telerecours.ts]
  end

  subgraph optional["Phases optionnelles"]
    D[Phase D<br/>--classify]
    E[Phase E<br/>--document-ia]
  end

  CLI --> A0[Phase A.0<br/>catalogue statuts]
  A0 --> A[Phase A<br/>liste dossiers]
  A --> REC{A.5 ou B.5}
  REC --> B[Phase B<br/>enrichissement]
  B --> C[Phase C<br/>dossiers liés]
  C --> D
  D --> E


```

| Traitement                                                                      | Phases                                                                                                                                                              | Options CLI                                                                                  |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| **Anonymisation** (acteurs Télérecours, noms dans titres / événements / pièces) | **A** (upsert liste : acteurs principaux), **B** (détail complet), **C** (import d’un dossier lié : acteurs + détail ; même enrichissement que B si `--enrich all`) | `--anonymize`, `--no-anonymize` (défaut `syncAnonymizeByDefault()`)                          |
| **Renommage des pièces** (`dahliaName` depuis le nom de fichier)                | **B**, **B.5** (si `enrich≠none`) ; **C** si `--enrich all`                                                                                                         | `--update-piece-name`, `--force-update-piece-name` (ignoré avec `--enrich none` : B, B.5, C) |

Phases **D** et **E** ne relancent pas l’anonymisation des payloads Télérecours ni le renommage automatique des pièces. En **E**, la réponse DocumentIA est anonymisée avant enregistrement selon `syncAnonymizeByDefault()` (règle distincte de `--anonymize`).

Codes de sortie du process (`runScrape`) :

| Code | Signification                                                                 |
| ---- | ----------------------------------------------------------------------------- |
| `0`  | Succès (éventuellement avec pages de liste en erreur signalées en fin de run) |
| `1`  | Au moins une page de la Phase A a échoué après les tentatives HTTP            |
| `2`  | Aucun dossier récupéré en Phase A                                             |

---

## Phase A.0 — Catalogue des statuts

Synchronise le référentiel des statuts Télérecours en base avant la liste des dossiers.

```mermaid
sequenceDiagram
  participant S as CLI scrape
  participant AUTH as authentification.telerecours.fr
  participant API as Télérecours API
  participant PG as Postgres

  S->>AUTH: OIDC/PKCE (si jeton absent)
  AUTH-->>S: access_token
  S->>API: GET /api/parametres/statusGroups?statusType=ALL
  API-->>S: groupes de statuts
  S->>PG: upsert référentiel statuts
```

---

## Phase A — Liste paginée des dossiers

Parcourt `/api/case-file` page par page (à partir de `--page`, taille `--size`, tri `--sort`). Sans `--all`, filtre sur les groupes de statuts « en cours » (`getInProgressStatusGroupIds`).

```mermaid
sequenceDiagram
  participant S as CLI scrape
  participant API as Télérecours API
  participant PG as Postgres

  S->>PG: upsert juridiction
  loop chaque page
    S->>API: GET /api/case-file (page, size, sort, filtres statuts)
    API-->>S: dossiers de la page
    S->>PG: upsert dossiers (acteurs, statut, urgence, division)
  end
```

---

## Réconciliation après la phase A (liste complète uniquement)

Ignorée si la phase A a des **pages en erreur** (un numéro absent de `seen` pourrait encore exister dans Télérecours).

Le périmètre des dossiers « absents » suit `scrapedPerimeterWhere` : instance `--jurisdiction`, divisions ciblées, `isDeleted: false`, et hors statut « Terminé » **en base** sauf avec `--all` ([`where.ts`](../../data/scrape/where.ts)).

| Mode                             | Comportement                                                                                                                                                                                                                                                |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`--all`** (phase **A.5**)      | Dossiers absents de la liste **complète** → **soft-delete** (plus dans Télérecours pour ce périmètre).                                                                                                                                                      |
| **Sans `--all`** (phase **B.5**) | Dossiers absents de la liste **en cours** → **enrichissement** (souvent passés « Terminé » côté Télérecours). **Succès** : dossier **visible** avec dernier état (`isDeleted` reste `false`). **Échec** enrich (ex. dossier introuvable) → **soft-delete**. |

### Phase A.5 (`--all`)

```mermaid
sequenceDiagram
  participant S as CLI scrape
  participant PG as Postgres

  S->>PG: soft-delete dossiers du périmètre absents de la liste Phase A
```

### Phase B.5 (défaut, sans `--all`)

```mermaid
sequenceDiagram
  participant S as CLI scrape
  participant API as Télérecours API
  participant PG as Postgres

  loop chaque dossier absent de la liste en cours
    S->>API: enrichissement (détail, pièces, événements…)
    alt succès
      API-->>S: dernier état (ex. Terminé)
      S->>PG: upsert, isDeleted false
    else échec
      S->>PG: soft-delete
    end
  end
```

Comme B et C : **sautée avec `--enrich none`** (les dossiers absents de la liste en cours ne sont pas réconciliés ce run). Réutilise renommage pièces et `--force` comme la phase B.

---

## Phase B — Enrichissement dossier par dossier

Cible les dossiers du périmètre (`ongoing` = hors statut « Terminé », `all` = tous). Pour chaque numéro de dossier, [`enrichCaseFile`](../../data/persistence/enrich-case-file.ts) enchaîne les endpoints détail et collections paginées.

```mermaid
sequenceDiagram
  participant S as CLI scrape
  participant API as Télérecours API
  participant PG as Postgres

  S->>PG: dossiers du périmètre à enrichir
  loop chaque dossier
    S->>API: GET détail, acteurs, mesures, audiences, pièces (paginé)
    API-->>S: données dossier
    S->>PG: upsert détail, acteurs, audiences, événements, pièces
  end
```

Endpoints Télérecours utilisés par dossier (préfixe `/api/case-file/{id}` ou `/api/file-api`) :

| Étape                | Endpoint                                       |
| -------------------- | ---------------------------------------------- |
| Détail               | `GET /api/case-file/{caseFileNumber}`          |
| Acteurs              | `GET …/actors?page&size`                       |
| Audiences            | `GET …/hearings?page&size`                     |
| Mesures (événements) | `GET …/measures?page&size`                     |
| Pièces               | `GET /api/file-api/{caseFileNumber}?page&size` |

---

## Phase C — Liens entre dossiers

Pour chaque dossier cible (même périmètre que la Phase B), récupère le rapport des dossiers liés accessibles, crée les liens `relatedCaseFile`, et importe un dossier lié absent de la base.

```mermaid
sequenceDiagram
  participant S as CLI scrape
  participant API as Télérecours API
  participant PG as Postgres

  loop chaque dossier source
    S->>API: GET …/related-case-files-report
    API-->>S: dossiers liés accessibles
    opt lié absent en base
      S->>API: GET détail (ou parcours enrichissement complet si --enrich all)
      API-->>S: dossier lié
      S->>PG: upsert dossier importé
    end
    S->>PG: upsert liens relatedCaseFile
  end
```

---

## Phase D — Classification automatique _(option `--classify`)_

**Aucun appel réseau** : lecture Postgres + moteur de règles local ([`data/classification/`](../../data/classification/)). Met à jour `litigationType`, `rightType`, `summary` sur le périmètre scrapé. `--dry-run` journalise sans écrire ; `--classify-overwrite` réécrit les champs déjà renseignés.

```mermaid
sequenceDiagram
  participant S as CLI scrape
  participant PG as Postgres

  Note over S: moteur de règles local — pas d'appel réseau hors Postgres
  loop dossiers du périmètre
    S->>PG: lecture titres / textes décision
    S->>PG: mise à jour litigationType, rightType, summary (sauf --dry-run)
  end
```

---

## Phase E — DocumentIA / décisions COMED _(option `--document-ia`)_

Pour chaque pièce candidate COMED du périmètre : téléchargement binaire via Télérecours, envoi au workflow DocumentIA, stockage dans `attached_file_interpretations`, puis report sur le dossier (n° ComDalo, date, types de pièces) sauf en `--dry-run` pour cette partie « apply ».

```mermaid
sequenceDiagram
  participant S as CLI scrape
  participant API as Télérecours API
  participant IA as DocumentIA
  participant PG as Postgres

  S->>PG: pièces COMED candidates (périmètre)
  loop chaque pièce à interpréter
    S->>API: GET /api/file-api/{id}/data
    API-->>S: fichier binaire
    S->>IA: workflow d'interprétation (async + polling)
    IA-->>S: extraction structurée
    S->>PG: upsert interprétation (+ report sur dossier sauf dry-run apply)
  end
```

Variables DocumentIA : `DOCUMENT_IA_URL`, `DOCUMENT_IA_API_KEY`, optionnellement `DOCUMENT_IA_WORKFLOW_ID`, `DOCUMENT_IA_POLL_INTERVAL_MS`, `DOCUMENT_IA_TIMEOUT_MS` ([`document-ia/client.ts`](../../data/document-ia/client.ts)).

---

## Authentification Télérecours (transversal)

Toutes les méthodes du client passent par `ensureAuthenticated` : un seul jeton en mémoire par run, renouvelé via le flux décrit dans [`auth.ts`](../../data/telerecours/auth.ts). Les requêtes HTTP incluent `Authorization: Bearer …` et `X-Jurisdiction-Code` (code tribunal, éventuellement surchargé par l'env).

```mermaid
sequenceDiagram
  participant S as CLI scrape
  participant AUTH as authentification.telerecours.fr
  participant API as administrations.telerecours.fr

  alt jeton absent ou réponse 401
    S->>AUTH: OIDC authorize + login + token (PKCE)
    AUTH-->>S: access_token
  end
  S->>API: GET/POST (Bearer, X-Jurisdiction-Code)
  API-->>S: JSON ou binaire (file-api)
```

Seuls les préfixes `/api/case-file`, `/api/parametres` et `/api/file-api` sont autorisés ([`http.ts`](../../data/telerecours/http.ts)).

---

## Matrice phases × options

| Phase | Toujours                                      | Condition / option                                                                          |
| ----- | --------------------------------------------- | ------------------------------------------------------------------------------------------- |
| A.0   | oui                                           | —                                                                                           |
| A     | oui                                           | `--page`, `--size`, `--sort`, `--all`, divisions                                            |
| A.5   | si liste complète et `--all`                  | soft-delete des absents ; ignorée si pages en erreur                                        |
| B.5   | liste complète, sans `--all`, `enrich ≠ none` | enrich des absents ; soft-delete si échec                                                   |
| B, C  | si `enrich ≠ none`                            | `ongoing` / `all` ; `--force`, renommage pièces                                             |
| D     | non                                           | `--classify` ; `--dry-run` affecte l'écriture                                               |
| E     | non                                           | `--document-ia` ; `--dry-run` affecte le report sur dossier, pas le stockage interprétation |

## Tests

`pnpm test` — phases mockées via faux `TelerecoursClient` (`data/test-support/`) et `mockDeep<PrismaClient>()`. Client HTTP : retry 429/5xx, 401 → reconnexion. `parseArgs`, `where.ts`, `describeError` ont des tests directs. `rateLimitMs` est à `0` dans les tests.
