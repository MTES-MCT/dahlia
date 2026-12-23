import { afterEach, describe, expect, it, vi } from "vitest";
import {
  API_HOST,
  assertTelerecoursApiUrl,
  buildTelerecoursRequestUrl,
  describeError,
  isTelerecoursHttp4xxError,
  encodeApiPathSegment,
  fetchWithRetry,
  parseContentDispositionFileName,
  telerecoursApiJurisdictionCode,
  telerecoursApiUrl,
} from "./http";

describe("isTelerecoursHttp4xxError", () => {
  it("detects fetchWithRetry 4xx messages", () => {
    expect(
      isTelerecoursHttp4xxError(
        new Error(
          "GET https://administrations.telerecours.fr/api/case-file/X failed: 404 Not Found",
        ),
      ),
    ).toBe(true);
  });

  it("ignores 5xx, auth and exhausted retries", () => {
    expect(
      isTelerecoursHttp4xxError(
        new Error("GET https://administrations.telerecours.fr/api/case-file → 503"),
      ),
    ).toBe(false);
    expect(
      isTelerecoursHttp4xxError(
        new Error("GET https://x failed after 4 attempts — TypeError: fetch failed"),
      ),
    ).toBe(false);
    expect(isTelerecoursHttp4xxError(new Error("failed: 502 Bad Gateway"))).toBe(false);
  });
});

describe("describeError", () => {
  it("flattens a nested cause chain", () => {
    const inner = Object.assign(new Error("socket hang up"), { code: "ECONNRESET" });
    const outer = new Error("fetch failed", { cause: inner });
    expect(describeError(outer)).toBe(
      "Error: fetch failed → caused by [ECONNRESET] socket hang up",
    );
  });
  it("stringifies non-Error values", () => {
    expect(describeError("boom")).toBe("boom");
  });
});

describe("parseContentDispositionFileName", () => {
  it("prefers the RFC 5987 filename* form", () => {
    expect(parseContentDispositionFileName("attachment; filename*=UTF-8''m%C3%A9moire.pdf")).toBe(
      "mémoire.pdf",
    );
  });
  it("falls back to the classic filename form", () => {
    expect(parseContentDispositionFileName('attachment; filename="memoire.pdf"')).toBe(
      "memoire.pdf",
    );
  });
  it("returns undefined when absent", () => {
    expect(parseContentDispositionFileName(null)).toBeUndefined();
  });
});

describe("telerecoursApiUrl", () => {
  it("builds an absolute URL from a relative path", () => {
    expect(telerecoursApiUrl("/api/case-file")).toBe(`${API_HOST}/api/case-file`);
  });

  it("rejects absolute URLs passed as paths", () => {
    expect(() => telerecoursApiUrl("https://evil.example/api")).toThrow(/relative API path/);
  });

  it("rejects disallowed path prefixes", () => {
    expect(() => telerecoursApiUrl("/api/admin/users")).toThrow(/Disallowed Télérecours API path/);
  });
});

describe("buildTelerecoursRequestUrl", () => {
  it("returns a URL object for the Télérecours host", () => {
    const url = buildTelerecoursRequestUrl("/api/case-file/ABC123");
    expect(url.hostname).toBe("administrations.telerecours.fr");
    expect(url.pathname).toBe("/api/case-file/ABC123");
  });
});

describe("encodeApiPathSegment", () => {
  it("rejects path separators and encodes safe values", () => {
    expect(() => encodeApiPathSegment("a/b")).toThrow(/path separators/);
    expect(encodeApiPathSegment("abc")).toBe("abc");
  });
});

describe("assertTelerecoursApiUrl", () => {
  it("accepts the Télérecours API host", () => {
    expect(assertTelerecoursApiUrl(`${API_HOST}/api/case-file`).href).toBe(
      `${API_HOST}/api/case-file`,
    );
  });

  it("rejects other hosts", () => {
    expect(() => assertTelerecoursApiUrl("https://evil.example/api")).toThrow(/Disallowed/);
  });

  it("rejects non-HTTPS schemes", () => {
    expect(() => assertTelerecoursApiUrl("http://administrations.telerecours.fr/api")).toThrow(
      /Disallowed/,
    );
  });
});

describe("telerecoursApiJurisdictionCode", () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it("returns the jurisdiction when no override is set", () => {
    delete process.env.TA069bis_TELERECOURS_JURISDICTION;
    expect(telerecoursApiJurisdictionCode("TA069bis")).toBe("TA069bis");
  });

  it("returns the header override", () => {
    process.env.TA069bis_TELERECOURS_JURISDICTION = "TA069";
    expect(telerecoursApiJurisdictionCode("TA069bis")).toBe("TA069");
  });

  it("ignores a blank override", () => {
    process.env.TA069bis_TELERECOURS_JURISDICTION = "   ";
    expect(telerecoursApiJurisdictionCode("TA069bis")).toBe("TA069bis");
  });
});

describe("fetchWithRetry", () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
    vi.unstubAllGlobals();
  });

  it("returns the response on success", async () => {
    const ok = new Response("ok", { status: 200 });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(ok));
    const res = await fetchWithRetry("/api/case-file", "token", "TA069");
    expect(res.status).toBe(200);
  });

  it("sends the stored jurisdiction as X-Jurisdiction-Code", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await fetchWithRetry("/api/case-file", "token", "TA069bis");
    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(URL),
      expect.objectContaining({
        headers: expect.objectContaining({ "X-Jurisdiction-Code": "TA069bis" }),
      }),
    );
  });

  it("sends the env override as X-Jurisdiction-Code", async () => {
    process.env.TA069bis_TELERECOURS_JURISDICTION = "TA069";
    const fetchMock = vi.fn().mockResolvedValue(new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await fetchWithRetry("/api/case-file", "token", "TA069bis");
    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(URL),
      expect.objectContaining({
        headers: expect.objectContaining({ "X-Jurisdiction-Code": "TA069" }),
      }),
    );
  });

  it("throws AuthenticationError on 401 (to trigger re-login upstream)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("no", { status: 401 })));
    await expect(fetchWithRetry("/api/case-file", "token", "TA069")).rejects.toMatchObject({
      name: "AuthenticationError",
    });
  });

  it("retries on 500 then succeeds", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("err", { status: 500 }))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const res = await fetchWithRetry("/api/case-file", "token", "TA069");

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  }, 15000);

  it("rejects forged absolute URLs before calling fetch", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchWithRetry("https://evil.example/api", "token", "TA069")).rejects.toThrow(
      /relative API path/,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
