# Harnais IA (Claude Code, Cursor)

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

Le harnais doit suivre le code. `.agents/harness-triggers.txt` associe des zones de code à des éléments du harnais. Exemple : `prisma/schema/` correspond à la section « Modèle métier » d'AGENTS.md et au diagramme mermaid de [docs/data-model/schema.md](../data-model/schema.md).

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
