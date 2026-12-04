import { afterEach, describe, expect, it, vi } from "vitest";
import { parseArgs, parseDivisionIds } from "./parse-args";

const argv = (...rest: string[]) => ["node", "scrape.ts", ...rest];

describe("parseDivisionIds", () => {
  it("splits, trims and converts to numbers", () => {
    expect(parseDivisionIds("2488, 1234 ,5")).toEqual([2488, 1234, 5]);
  });
  it("ignores empty segments", () => {
    expect(parseDivisionIds(" , 7 , ")).toEqual([7]);
  });
});

describe("parseArgs", () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it("applies defaults when no flag is given", () => {
    const args = parseArgs(argv());
    expect(args).toMatchObject({
      jurisdiction: "TA069",
      page: 0,
      size: 30,
      sort: "STATUS_DATE,desc",
      all: false,
      enrich: "ongoing",
      updatePieceName: false,
      forceUpdatePieceName: false,
      classify: false,
      classifyOverwrite: false,
    });
  });

  it("reads explicit flags", () => {
    const args = parseArgs(
      argv(
        "--jurisdiction",
        "TA075",
        "--page",
        "2",
        "--size",
        "50",
        "--all",
        "--enrich",
        "all",
        "--update-piece-name",
        "--classify",
      ),
    );
    expect(args).toMatchObject({
      jurisdiction: "TA075",
      page: 2,
      size: 50,
      all: true,
      enrich: "all",
      updatePieceName: true,
      classify: true,
      classifyOverwrite: false,
    });
  });

  it("lets --sort replace the default STATUS_DATE,desc order", () => {
    expect(parseArgs(argv("--sort", "CASE_FILE_NUMBER,asc")).sort).toBe("CASE_FILE_NUMBER,asc");
  });

  it("active --force (désactivé par défaut)", () => {
    expect(parseArgs(argv()).force).toBe(false);
    expect(parseArgs(argv("--force")).force).toBe(true);
  });

  it("--force-update-piece-name implies --update-piece-name", () => {
    const args = parseArgs(argv("--force-update-piece-name"));
    expect(args).toMatchObject({ updatePieceName: true, forceUpdatePieceName: true });
  });

  it("--update-piece-name alone does not force renames", () => {
    expect(parseArgs(argv("--update-piece-name")).forceUpdatePieceName).toBe(false);
  });

  it("warns that --force-update-piece-name is ignored with --enrich none", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    parseArgs(argv("--enrich", "none", "--force-update-piece-name"));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("--force-update-piece-name ignoré"));
    warn.mockRestore();
  });

  it("disables --document-ia when DocumentIA env vars are missing", () => {
    delete process.env.DOCUMENT_IA_URL;
    delete process.env.DOCUMENT_IA_API_KEY;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const args = parseArgs(argv("--document-ia"));
    expect(args.documentIa).toBe(false);
    expect(args.forceDocumentIa).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/^WARNING:/));
    warn.mockRestore();
  });

  it("disables --force-document-ia when DocumentIA env vars are missing", () => {
    delete process.env.DOCUMENT_IA_URL;
    delete process.env.DOCUMENT_IA_API_KEY;
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const args = parseArgs(argv("--force-document-ia"));
    expect(args.documentIa).toBe(false);
    expect(args.forceDocumentIa).toBe(false);
  });

  it("--classify-overwrite implies --classify", () => {
    const args = parseArgs(argv("--classify-overwrite"));
    expect(args).toMatchObject({ classify: true, classifyOverwrite: true });
  });

  it("parses --enrich values", () => {
    expect(parseArgs(argv("--enrich", "none")).enrich).toBe("none");
    expect(parseArgs(argv("--enrich", "ongoing")).enrich).toBe("ongoing");
    expect(parseArgs(argv("--enrich", "all")).enrich).toBe("all");
  });

  it("rejects an invalid --enrich value", () => {
    expect(() => parseArgs(argv("--enrich", "yes"))).toThrow(/all \| ongoing \| none/);
  });

  it("rejects an unknown option", () => {
    expect(() => parseArgs(argv("--jurisdiction", "TA093", "--skipEnrichment"))).toThrow(
      /Unknown argument: --skipEnrichment/,
    );
  });

  it("rejects a known option that is missing its value", () => {
    expect(() => parseArgs(argv("--enrich"))).toThrow(/Missing value for --enrich/);
  });

  it("an explicit --legalEntityDivisionIds wins over the env default", () => {
    process.env.TA069_TELERECOURS_DIVISIONS = "999";
    const args = parseArgs(argv("--legalEntityDivisionIds", "111,222"));
    expect(args.legalEntityDivisionIds).toEqual([111, 222]);
  });

  it("falls back to <JURISDICTION>_TELERECOURS_DIVISIONS when no CLI value", () => {
    process.env.TA075_TELERECOURS_DIVISIONS = "42,43";
    const args = parseArgs(argv("--jurisdiction", "TA075"));
    expect(args.legalEntityDivisionIds).toEqual([42, 43]);
  });

  it("keeps --jurisdiction as the stored instance when the API header is overridden", () => {
    process.env.TA069bis_TELERECOURS_JURISDICTION = "TA069";
    const args = parseArgs(argv("--jurisdiction", "TA069bis"));
    expect(args.jurisdiction).toBe("TA069bis");
  });

  it("reads divisions from --jurisdiction, not from the API header code", () => {
    process.env.TA069bis_TELERECOURS_JURISDICTION = "TA069";
    process.env.TA069bis_TELERECOURS_DIVISIONS = "2488";
    process.env.TA069_TELERECOURS_DIVISIONS = "999";
    const args = parseArgs(argv("--jurisdiction", "TA069bis"));
    expect(args.jurisdiction).toBe("TA069bis");
    expect(args.legalEntityDivisionIds).toEqual([2488]);
  });

  it("does not ask for help by default", () => {
    expect(parseArgs(argv()).help).toBe(false);
  });

  it("sets help for --help and -h", () => {
    expect(parseArgs(argv("--help")).help).toBe(true);
    expect(parseArgs(argv("-h")).help).toBe(true);
  });

  it("does not resolve the env divisions when help is asked", () => {
    process.env.TA069_TELERECOURS_DIVISIONS = "999";
    expect(parseArgs(argv("--help")).legalEntityDivisionIds).toEqual([]);
  });

  it("anonymizes by default outside production", () => {
    delete process.env.ENVIRONMENT;
    expect(parseArgs(argv()).anonymize).toBe(true);
  });

  it("does not anonymize by default in production", () => {
    process.env.ENVIRONMENT = "production";
    expect(parseArgs(argv()).anonymize).toBe(false);
  });

  it("does not anonymize when NO_ANONYMIZE is true", () => {
    delete process.env.ENVIRONMENT;
    process.env.NO_ANONYMIZE = "true";
    expect(parseArgs(argv()).anonymize).toBe(false);
  });

  it("still anonymizes with --anonymize when NO_ANONYMIZE is true", () => {
    process.env.NO_ANONYMIZE = "true";
    expect(parseArgs(argv("--anonymize")).anonymize).toBe(true);
  });
});
