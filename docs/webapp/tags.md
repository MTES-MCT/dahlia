# Tags des dossiers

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
