# Authentification et autorisation (ProConnect)

L'authentification repose sur [better-auth](https://www.better-auth.com/) avec le
plugin `genericOAuth` configuré pour **ProConnect** (OIDC). La configuration vit
dans [`app/lib/auth.ts`](app/lib/auth.ts) (serveur) et
[`app/lib/auth-client.ts`](app/lib/auth-client.ts) (client). Les routes d'auth
sont montées sur `/api/auth/*`.

### Variables d'environnement requises (`.env`)

| Variable                   | Description                                                                                                                                                                                                                                                                                                                  |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`       | Clé de signature des sessions. Générer avec `openssl rand -base64 32`.                                                                                                                                                                                                                                                       |
| `BETTER_AUTH_URL`          | URL de base de l'app (ex. `http://localhost:3000`).                                                                                                                                                                                                                                                                          |
| `PROCONNECT_CLIENT_ID`     | Identifiant client de l'app déclarée sur l'espace partenaire ProConnect.                                                                                                                                                                                                                                                     |
| `PROCONNECT_CLIENT_SECRET` | Secret client ProConnect.                                                                                                                                                                                                                                                                                                    |
| `PROCONNECT_URL`           | Domaine de base ProConnect (intégration : `https://fca.integ01.dev-agentconnect.fr`). Les endpoints OIDC sont sous `/api/v2`.                                                                                                                                                                                                |
| `PROCONNECT_MFA`           | Si `true` / `True` / `1`, force la MFA ProConnect : paramètre OIDC `claims` (ACR `eidas*-mfa`, `eidas2`, `eidas3`) et refus de connexion si l'`id_token` ne porte pas un ACR acceptable. Voir [double authentification ProConnect](https://partenaires.proconnect.gouv.fr/docs/fournisseur-service/double_authentification). |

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
- Avec `PROCONNECT_MFA` activé, le flux OIDC envoie les `claims` ACR exigés par
  ProConnect (`app/lib/proconnect-mfa.ts`) ; après le callback, l'`acr` de
  l'`id_token` est contrôlé côté serveur avant création de session. En cas de
  refus, l'utilisateur est renvoyé sur `/connexion` avec le message partenaire
  ProConnect.
