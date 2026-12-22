import { AsyncLocalStorage } from "node:async_hooks";
import { decodeJwt } from "jose";

/** ACR values that imply MFA per ProConnect partner documentation. */
export const PROCONNECT_MFA_ACR_VALUES = ["eidas0-mfa", "eidas1-mfa", "eidas2", "eidas3"] as const;

export const PROCONNECT_MFA_DENIED_MESSAGE =
  "Vous ne pouvez pas accéder au service sans avoir une double authentification installée. Veuillez installer une application d'authentification et vous connecter à nouveau.";

export const PROCONNECT_MFA_ERROR_CODE = "proconnect_mfa_required";

const proconnectMfaCallbackContext = new AsyncLocalStorage<{ mfaDenied?: boolean }>();

export function isProconnectMfaEnabled(): boolean {
  const raw = process.env.PROCONNECT_MFA?.trim().toLowerCase();
  return raw === "true" || raw === "1";
}

/** OIDC `claims` authorization request parameter (URI-encoded by URLSearchParams). */
export function proconnectMfaAuthorizationUrlParams(): Record<string, string> | undefined {
  if (!isProconnectMfaEnabled()) {
    return undefined;
  }
  return {
    claims: JSON.stringify({
      id_token: {
        acr: {
          essential: true,
          values: [...PROCONNECT_MFA_ACR_VALUES],
        },
      },
    }),
  };
}

export function isAcceptableProconnectMfaAcr(acr: unknown): boolean {
  return typeof acr === "string" && (PROCONNECT_MFA_ACR_VALUES as readonly string[]).includes(acr);
}

/**
 * Server-side check of the `acr` claim in the verified id_token (ProConnect requirement).
 */
export function assertProconnectMfaAcrInIdToken(idToken: string | null | undefined): void {
  if (!isProconnectMfaEnabled()) {
    return;
  }
  if (!idToken) {
    markProconnectMfaDenied();
    throw new ProconnectMfaRequiredError();
  }
  let acr: unknown;
  try {
    acr = decodeJwt(idToken).acr;
  } catch {
    markProconnectMfaDenied();
    throw new ProconnectMfaRequiredError();
  }
  if (!isAcceptableProconnectMfaAcr(acr)) {
    markProconnectMfaDenied();
    throw new ProconnectMfaRequiredError();
  }
}

export class ProconnectMfaRequiredError extends Error {
  readonly code = PROCONNECT_MFA_ERROR_CODE;

  constructor() {
    super(PROCONNECT_MFA_DENIED_MESSAGE);
    this.name = "ProconnectMfaRequiredError";
  }
}

export function markProconnectMfaDenied(): void {
  const store = proconnectMfaCallbackContext.getStore();
  if (store) {
    store.mfaDenied = true;
  }
}

/**
 * Maps Better Auth's generic `unable_to_get_user_info` redirect to a specific MFA error
 * when the id_token failed the ACR check during the same callback request.
 */
export function wrapAuthGetHandler(get: (request: Request) => Response | Promise<Response>) {
  return (request: Request) =>
    proconnectMfaCallbackContext.run({}, async () => {
      const response = await get(request);
      const store = proconnectMfaCallbackContext.getStore();
      if (!store?.mfaDenied) {
        return response;
      }
      store.mfaDenied = false;

      const location = response.headers.get("location");
      if (!location) {
        return response;
      }

      let url: URL;
      try {
        url = new URL(location, request.url);
      } catch {
        return response;
      }

      if (url.searchParams.get("error") !== "unable_to_get_user_info") {
        return response;
      }

      url.searchParams.set("error", PROCONNECT_MFA_ERROR_CODE);
      url.searchParams.set("error_description", PROCONNECT_MFA_DENIED_MESSAGE);

      const headers = new Headers(response.headers);
      headers.set("location", url.toString());
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    });
}
