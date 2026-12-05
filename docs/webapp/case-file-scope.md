# Périmètre de droit (cloisonnement par juridiction)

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
