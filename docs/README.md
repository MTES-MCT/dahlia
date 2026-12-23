# Documentation DAHLIA

Index des guides du dépôt. Les **règles impératives** pour les agents IA restent dans [AGENTS.md](../AGENTS.md) ; ce dossier détaille le fonctionnement métier et technique.

## Guides

| Document                                               | Sujet                                                     |
| ------------------------------------------------------ | --------------------------------------------------------- |
| [guides/getting-started.md](guides/getting-started.md) | Installation, `.env`, hooks Git, `pnpm dev`               |
| [guides/ai-harness.md](guides/ai-harness.md)           | Harnais Cursor / Claude Code (hooks, skills, sous-agents) |

## Webapp

| Document                                                 | Sujet                                    |
| -------------------------------------------------------- | ---------------------------------------- |
| [webapp/auth-proconnect.md](webapp/auth-proconnect.md)   | Better Auth, ProConnect, bootstrap admin |
| [webapp/case-file-scope.md](webapp/case-file-scope.md)   | Périmètre de droit par juridiction       |
| [webapp/tags.md](webapp/tags.md)                         | Étiquettes dossiers (`/admin/tags`)      |
| [webapp/defense-briefs.md](webapp/defense-briefs.md)     | Mémoires en défense (.docx)              |
| [webapp/audit-logging.md](webapp/audit-logging.md)       | Journalisation d'audit (stdout JSON)     |
| [webapp/security-headers.md](webapp/security-headers.md) | CSP à nonce, `proxy.ts`                  |

## Modèle de données

| Document                                     | Sujet                                                 |
| -------------------------------------------- | ----------------------------------------------------- |
| [data-model/README.md](data-model/README.md) | `jurisdictionCode`, clés composites, champs dépréciés |
| [data-model/schema.md](data-model/schema.md) | Diagramme ER mermaid (à tenir à jour avec Prisma)     |

## Scripts CLI (`pnpm …`)

Index détaillé : [cli/README.md](cli/README.md). Pointeurs depuis le code : [../data/cli/README.md](../data/cli/README.md).

## Opérations et données

| Document                                                         | Sujet                                            |
| ---------------------------------------------------------------- | ------------------------------------------------ |
| [operations/telerecours-sync.md](operations/telerecours-sync.md) | Champs `telerecoursSyncAt` / hash, rate limit UI |
| [operations/storage-s3.md](operations/storage-s3.md)             | Pièces factices, bucket S3                       |

## Décisions d'architecture (ADR)

| Document                                                 | Sujet                                |
| -------------------------------------------------------- | ------------------------------------ |
| [adr/CHOIX_TECHNOLOGIQUE.md](adr/CHOIX_TECHNOLOGIQUE.md) | Choix Postgres, Next.js, hébergement |
| [adr/INVESTIGATION.md](adr/INVESTIGATION.md)             | Notes d'investigation                |
| [adr/open-questions.md](adr/open-questions.md)           | Questions ouvertes produit           |

## Où écrire une nouvelle doc

| Changement                                             | Fichiers à mettre à jour                                                                                                                    |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Nouveau script `data/cli/*.ts` + entrée `package.json` | `docs/cli/<nom>.md`, [cli/README.md](cli/README.md), [data/cli/README.md](../data/cli/README.md)                                            |
| Schéma Prisma                                          | [data-model/schema.md](data-model/schema.md), [data-model/README.md](data-model/README.md), AGENTS.md « Modèle métier »                     |
| Règle de classification                                | [../data/classification/rules.md](../data/classification/rules.md), éventuellement [cli/classify-case-files.md](cli/classify-case-files.md) |
| Auth, CSP, périmètre                                   | fiche `webapp/*` + garde-fous AGENTS si règle impérative                                                                                    |
| Harnais (hooks, permissions)                           | AGENTS.md, [guides/ai-harness.md](guides/ai-harness.md), `.agents/harness-triggers.txt`                                                     |

Les fiches CLI recommandent un en-tête YAML (`title`, `topics`, `code`, `pnpm`) pour faciliter la navigation des agents — voir [cli/scrape-telerecours.md](cli/scrape-telerecours.md).
