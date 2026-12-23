# Mémoires en défense (onglet « Défense »)

L'onglet « Défense » d'un dossier non terminé télécharge un projet de mémoire en .docx. Rien n'est enregistré : ni le fichier, ni les choix de l'agent.

## Règles

- **Toujours générable** : une valeur inconnue est imprimée « XXX » sur fond rouge et signalée par un encart. Les données du dossier sont surlignées en jaune.
- **Département** : il vient de la juridiction du dossier. S'il y en a plusieurs, l'agent choisit ; la route refuse un département d'une autre juridiction.
- **Préfet, direction** : `DefenseBriefSettings` du département (`/admin/defense-briefs`). **Tribunal** : `Jurisdiction.court*` (`/admin/jurisdiction`).
- **Bloc marque** : image PNG générée à partir de la police et des SVG du paquet DSFR installé.

## Code

| Fichier                                 | Rôle                                                     |
| --------------------------------------- | -------------------------------------------------------- |
| `app/lib/defense-brief/templates/`      | Un dossier par modèle, interface commune dans `types.ts` |
| `app/lib/defense-brief/fields.ts`       | Valeur de chaque champ `{{…}}`, avertissements communs   |
| `app/lib/defense-brief/docx.ts`         | Écriture du .docx (en-tête, corps, pied de page)         |
| `app/lib/defense-brief/brand-block.tsx` | Bloc marque en image                                     |
| `…/[caseFileNumber]/defense/download`   | Route `GET ?type=…&motif=…&departement=…`                |

## Ajouter un modèle

1. Créer `templates/<motif>/template.ts` avec un objet `satisfies DefenseBriefTemplate`.
2. L'ajouter à `DEFENSE_BRIEF_TEMPLATES` dans `templates/index.ts`.

Le test `templates/index.unit.test.ts` vérifie chaque modèle de la liste : clé unique, champs connus, génération sans données.
