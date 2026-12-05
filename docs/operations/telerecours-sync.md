# Suivi de synchronisation Télérecours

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

Renommage automatique des pièces et historique `field_changes` : [../cli/update-piece-names.md](../cli/update-piece-names.md).

## Réutilisation depuis la webapp

La webapp réutilise une partie du pipeline de scraping (détail dans [../cli/scrape-telerecours.md](../cli/scrape-telerecours.md)) : `enrichCaseFile`
(`data/persistence/enrich-case-file.ts`), `getTelerecoursCaseFileClient` et
`describeError` (`data/telerecours/`) servent au rafraîchissement d'un dossier et
au téléchargement de pièces depuis l'UI. Les appels Télérecours déclenchés
depuis l'UI (rafraîchissement manuel d'un dossier et téléchargement de pièces,
y compris les archives ZIP) partagent un budget de 20 points par utilisateur et
par minute (`telerecours_sync_rate_limits`, `rate-limiter-flexible`, un point
par synchronisation ou par pièce récupérée) : au-delà, la route répond `429`
avec `Retry-After` et Télérecours n'est pas appelé. Une archive ZIP ne peut
pas demander plus de 20 pièces distinctes en une seule requête.
