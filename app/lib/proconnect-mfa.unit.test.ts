import { decodeJwt } from "jose";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PROCONNECT_MFA_DENIED_MESSAGE,
  PROCONNECT_MFA_ERROR_CODE,
  assertProconnectMfaAcrInIdToken,
  isAcceptableProconnectMfaAcr,
  isProconnectMfaEnabled,
  proconnectMfaAuthorizationUrlParams,
  wrapAuthGetHandler,
} from "./proconnect-mfa";

describe("isProconnectMfaEnabled", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("est désactivé par défaut", () => {
    vi.stubEnv("PROCONNECT_MFA", "");
    expect(isProconnectMfaEnabled()).toBe(false);
  });

  it("accepte True et true", () => {
    vi.stubEnv("PROCONNECT_MFA", "True");
    expect(isProconnectMfaEnabled()).toBe(true);
    vi.stubEnv("PROCONNECT_MFA", "true");
    expect(isProconnectMfaEnabled()).toBe(true);
  });
});

describe("proconnectMfaAuthorizationUrlParams", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("n'ajoute pas de paramètre claims quand MFA est désactivé", () => {
    vi.stubEnv("PROCONNECT_MFA", "false");
    expect(proconnectMfaAuthorizationUrlParams()).toBeUndefined();
  });

  it("demande les niveaux ACR MFA à ProConnect", () => {
    vi.stubEnv("PROCONNECT_MFA", "true");
    const params = proconnectMfaAuthorizationUrlParams();
    expect(params).toBeDefined();
    const claims = JSON.parse(params!.claims) as {
      id_token: { acr: { essential: boolean; values: string[] } };
    };
    expect(claims.id_token.acr.essential).toBe(true);
    expect(claims.id_token.acr.values).toEqual(["eidas0-mfa", "eidas1-mfa", "eidas2", "eidas3"]);
  });
});

describe("assertProconnectMfaAcrInIdToken", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("ne vérifie rien quand MFA est désactivé", () => {
    vi.stubEnv("PROCONNECT_MFA", "false");
    expect(() => assertProconnectMfaAcrInIdToken(undefined)).not.toThrow();
  });

  it("rejette un id_token sans acr MFA acceptable", () => {
    vi.stubEnv("PROCONNECT_MFA", "true");
    const idToken = makeUnsignedJwt({ acr: "eidas1" });
    expect(() => assertProconnectMfaAcrInIdToken(idToken)).toThrow(PROCONNECT_MFA_DENIED_MESSAGE);
  });

  it("accepte un acr MFA ProConnect", () => {
    vi.stubEnv("PROCONNECT_MFA", "true");
    const idToken = makeUnsignedJwt({ acr: "eidas1-mfa" });
    expect(() => assertProconnectMfaAcrInIdToken(idToken)).not.toThrow();
    expect(isAcceptableProconnectMfaAcr(decodeJwt(idToken).acr)).toBe(true);
  });
});

describe("wrapAuthGetHandler", () => {
  it("remplace unable_to_get_user_info par proconnect_mfa_required après refus ACR", async () => {
    vi.stubEnv("PROCONNECT_MFA", "true");
    const inner = vi.fn().mockImplementation(async () => {
      try {
        assertProconnectMfaAcrInIdToken(makeUnsignedJwt({ acr: "eidas1" }));
      } catch {
        // getUserInfo catches ProconnectMfaRequiredError and returns null.
      }
      return new Response(null, {
        status: 302,
        headers: {
          location: "http://localhost:3000/connexion?error=unable_to_get_user_info",
        },
      });
    });

    const wrapped = wrapAuthGetHandler(inner);
    const response = await wrapped(
      new Request("http://localhost:3000/api/auth/callback/proconnect"),
    );

    const location = response.headers.get("location");
    expect(location).toBeTruthy();
    const url = new URL(location!);
    expect(url.searchParams.get("error")).toBe(PROCONNECT_MFA_ERROR_CODE);
    expect(url.searchParams.get("error_description")).toBe(PROCONNECT_MFA_DENIED_MESSAGE);
  });
});

function makeUnsignedJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.`;
}
