# Onglet « Défense » et mémoire .docx : plan d'implémentation

> **Exécution :** directe, tâche par tâche, tests d'abord (superpowers:executing-plans). Pas de commit par l'agent (AGENTS.md) : le développeur committe.

**Goal:** télécharger depuis un dossier un projet de mémoire en défense « Injonction – Tardiveté » prérempli.

**Architecture:** un modèle transforme `DefenseBriefInput` en blocs et avertissements. Un moteur commun remplace les champs, ajoute l'en-tête et le pied de page, puis zippe le .docx. L'onglet client et la route utilisent les mêmes fonctions pures.

**Tech Stack:** Next.js 16, Prisma 7, `fflate`, `next/og`, `@codegouvfr/react-dsfr`, Vitest.

**Spec:** [`../specs/2026-12-23-onglet-defense-docx-design.md`](../specs/2026-12-23-onglet-defense-docx-design.md)

## Global Constraints

- Aucune nouvelle dépendance, aucune migration.
- Un modèle existant est toujours générable ; valeur vide → « XXX » sur fond rouge.
- Lecture du dossier par `fetchCaseFileDetail` uniquement.
- Commentaires de code en anglais, pas d'attribut `style` dans l'interface.
- Un champ de formulaire n'occupe jamais toute la largeur.

## Review Focus

1. Nom contenant `&`, `<` ou un caractère de contrôle : le fichier reste lisible (tâche 2).
2. Dossier et configuration entièrement vides : le fichier est généré avec des « XXX » (tâches 1 et 2).
3. Dépôt peu après minuit à Paris : la date affichée est celle de Paris (tâche 1).
4. Désignation du préfet longue ou sur plusieurs lignes : rien n'est coupé dans l'image (tâche 3).
5. Code de département d'une autre juridiction dans l'URL : 400 (tâche 4).

### Task 1: Modèles et champs

**Files:** créer `app/lib/defense-brief/templates/{types,index}.ts`, `templates/tardivete/template.ts`, `app/lib/defense-brief/fields.ts` ; tests `templates/index.unit.test.ts`, `fields.unit.test.ts`.

**Produces:**

- `DefenseBriefTemplate`, `DefenseBriefInput`, `DefenseBriefOutput` (voir spec) ; `Run = { text; bold?; italic?; underline? }` ; `Block = { kind: "paragraph"; runs; align? } | { kind: "titleBox"; lines }`.
- `DEFENSE_BRIEF_TEMPLATES`, `findDefenseBriefTemplate(litigationType: string, motive: string)`.
- `resolveFields(input, now: Date): Record<DefenseBriefField, { text: string; status: "prefilled" | "missing" | "config" }>`, `splitFields(text): (string | { field: string })[]`, `configWarnings(input): string[]`.

- [ ] Tests : chaque modèle a une clé unique, n'utilise que des champs connus et se construit avec une entrée vide.
- [ ] Tests : `null` ou texte vide → `{ text: "XXX", status: "missing" }` ; dépôt `2026-08-02T22:30:00Z` → `03/08/2026` ; « Préfète\ndu Rhône » → « la Préfète du Rhône » ; Madame + « Préfet du Rhône » → « Madame le Préfet du Rhône » ; délégation → « Pour la Préfète et par délégation ».
- [ ] Vérifier l'échec, implémenter, vérifier le succès : `pnpm vitest run --config vitest.unit.config.mts app/lib/defense-brief`.

### Task 2: Génération du .docx

**Files:** créer `app/lib/defense-brief/docx.ts` et son test.

**Consumes:** tâche 1. **Produces:** `buildDefenseBriefDocx({ blocks, input, now, brandBlock: BrandBlock }): Uint8Array`, avec `BrandBlock = { png: Uint8Array; width: number; height: number; alt: string }`.

- [ ] Tests sur l'archive relue avec `unzipSync` : XML valide de chaque partie, `A & <B>` échappé, `\u0000` retiré, surlignage jaune et rouge, « XXX » pour une entrée vide, image et texte alternatif présents.
- [ ] Vérifier l'échec, implémenter, vérifier le succès (même commande).

### Task 3: Bloc marque en image

**Files:** créer `app/lib/defense-brief/brand-block.tsx` et son test (environnement `node`).

**Produces:** `wrapDesignation(designation: string): string[]` (24 caractères par ligne, coupe entre deux mots), `renderBrandBlock(designation: string): Promise<BrandBlock>`.

- [ ] Tests : signature PNG ; dimensions du PNG égales à celles annoncées ; largeur croissante avec la ligne la plus longue ; désignation vide acceptée ; coupe des lignes.
- [ ] Vérifier l'échec, implémenter à partir de l'essai, vérifier le succès.

### Task 4: Données et route

**Files:** modifier `app/lib/data/defense-brief-settings.ts` et ajouter à son test ; créer `app/(protected)/case_files/[jurisdictionCode]/[caseFileNumber]/defense/download/route.ts` et son test.

**Produces:** `fetchDefenseBriefConfig(jurisdictionId: number | null): Promise<{ court; departments: { code; name; settings }[] }>`, `buildDefenseBriefInput(caseFile, config, departmentCode: string | null): DefenseBriefInput` (dans `fields.ts` ; un seul département → retenu d'office).

- [ ] Tests : 404 hors périmètre sans lecture de la configuration ; 400 pour dossier terminé, modèle inconnu, département non couvert ; 200 sans département ; type MIME, nom de fichier et `no-store`.
- [ ] Vérifier l'échec, implémenter, vérifier le succès.

### Task 5: Onglet

**Files:** modifier `app/lib/case-file-tabs.ts`, `app/ui/tabs/case-file-tab-nav.tsx`, `app/ui/tabs/case-file-tabs.tsx`, `page.tsx` du dossier ; créer `app/ui/case-file/case-file-defense-panel.tsx` et son test.

**Produces:** `isDefenseTabEnabled(statusLabel: string): boolean` ; `parseCaseFileTab(tab, searchParams?, isAdmin?, defenseEnabled = false)`.

- [ ] Tests : onglet défense refusé si terminé ; type prérempli ; message sans modèle et pas de bouton ; liste des départements seulement si plusieurs ; encart d'avertissement ; URL de téléchargement.
- [ ] Vérifier l'échec, implémenter, vérifier le succès.

### Task 6: Vérification

- [ ] `docs/webapp/defense-briefs.md` et lien dans l'index ; `pnpm test`, `tsc --noEmit`, `pnpm lint`, `pnpm build`.
- [ ] Parcours dans l'application et ouverture d'un fichier généré avec des données fictives.
