import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { buildDefenseBriefDocx } from "./docx";
import { findDefenseBriefTemplate } from "./templates";
import { EMPTY_INPUT, FULL_INPUT } from "./test-input.fixture";
import type { DefenseBriefInput } from "./templates/types";

const brandBlock = { png: new Uint8Array([1, 2, 3]), width: 400, height: 200, alt: "Préfète & co" };
const template = findDefenseBriefTemplate("INJONCTION", "tardivete")!;

function build(input: DefenseBriefInput) {
  const docx = buildDefenseBriefDocx({
    blocks: template.build(input).blocks,
    input,
    now: new Date("2026-12-23T10:00:00Z"),
    brandBlock,
  });
  const files = unzipSync(docx);
  const xml = (name: string) =>
    new DOMParser().parseFromString(strFromU8(files[name]), "application/xml");
  return { files, xml, text: xml("word/document.xml").documentElement.textContent ?? "" };
}

describe("buildDefenseBriefDocx", () => {
  it("produit une archive dont chaque partie XML est valide", () => {
    const { files, xml } = build(FULL_INPUT);
    expect(Object.keys(files)).toEqual(
      expect.arrayContaining([
        "[Content_Types].xml",
        "_rels/.rels",
        "word/document.xml",
        "word/_rels/document.xml.rels",
        "word/styles.xml",
        "word/footer1.xml",
        "word/media/brand.png",
      ]),
    );
    for (const name of Object.keys(files).filter((file) => /\.(xml|rels)$/.test(file))) {
      expect(xml(name).querySelector("parsererror"), name).toBeNull();
    }
    expect([...files["word/media/brand.png"]]).toEqual([1, 2, 3]);
    expect(strFromU8(files["word/document.xml"])).toContain('descr="Préfète &amp; co"');
  });

  it("insère les données, surlignées en jaune, sans champ résiduel", () => {
    const { files, text } = build(FULL_INPUT);
    expect(text).toContain("Dossier n° 2600001");
    expect(text).toContain("la Préfète du Rhône conclut");
    expect(text).toContain("Le 23 décembre 2026");
    expect(text).not.toContain("{{");
    expect(strFromU8(files["word/document.xml"])).toContain('w:highlight w:val="yellow"');
    expect(strFromU8(files["word/footer1.xml"])).toContain("04 00 00 00 00");
  });

  it("reste générable sans aucune donnée, avec des XXX surlignés en rouge", () => {
    const { files, text, xml } = build(EMPTY_INPUT);
    expect(text).toContain("XXX conclut à ce qu’il plaise au XXX");
    expect(strFromU8(files["word/document.xml"])).toContain('w:highlight w:val="red"');
    expect(xml("word/footer1.xml").documentElement.textContent).toContain("XXX");
    // White text would vanish in viewers that ignore highlighting.
    expect(strFromU8(files["word/document.xml"])).not.toContain("FFFFFF");
  });

  it("échappe les valeurs et retire les caractères interdits en XML", () => {
    const { text, xml } = build({
      ...FULL_INPUT,
      caseFile: { ...FULL_INPUT.caseFile, claimantName: 'A & <B>\u0000\u000b "C"' },
    });
    expect(xml("word/document.xml").querySelector("parsererror")).toBeNull();
    expect(text).toContain('A & <B> "C"');
  });
});
