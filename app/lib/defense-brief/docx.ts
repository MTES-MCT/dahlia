import { strToU8, zipSync } from "fflate";
import { resolveFields, splitFields, type FieldValue } from "./fields";
import type { Block, DefenseBriefInput, Run } from "./templates/types";

// Minimal WordprocessingML writer: a .docx is a zip of XML parts. Child order
// inside w:rPr and w:pPr follows the schema, Word rejects any other.

export type BrandBlock = {
  png: Uint8Array;
  // Pixel size, only used for the aspect ratio and BRAND_EMU_PER_PIXEL.
  width: number;
  height: number;
  alt: string;
};

const XML_HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const W_NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const R_NS = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const PACKAGE_NS = "http://schemas.openxmlformats.org/package/2006";
const REL_TYPE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml";

// 360 000 EMU = 1 cm. 64 px (1 rem of the brand block) print as 5.5 mm.
const BRAND_EMU_PER_PIXEL = 3094;
// A4 width minus the 2 cm margins.
const CONTENT_WIDTH_EMU = 6_120_000;

type Fields = Record<string, FieldValue>;
type ParagraphOptions = { align?: "center" | "right"; size?: number; after?: number };

function escapeXml(value: string): string {
  return (
    value
      // Characters forbidden in XML 1.0, even escaped: one is enough to make Word
      // refuse the whole file.
      .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
  );
}

function runXml(text: string, run: Omit<Run, "text">, status: FieldValue["status"], size?: number) {
  // Default (black) text: white on red would vanish in viewers ignoring highlights.
  const missing = status === "missing";
  const highlight = missing ? "red" : status === "prefilled" ? "yellow" : null;
  const properties = [
    (run.bold || missing) && "<w:b/>",
    run.italic && "<w:i/>",
    size && `<w:sz w:val="${size}"/>`,
    highlight && `<w:highlight w:val="${highlight}"/>`,
    run.underline && '<w:u w:val="single"/>',
  ]
    .filter(Boolean)
    .join("");
  const content = text
    .split("\n")
    .map((line) => `<w:t xml:space="preserve">${escapeXml(line)}</w:t>`)
    .join("<w:br/>");
  return `<w:r><w:rPr>${properties}</w:rPr>${content}</w:r>`;
}

function paragraphXml(runs: Run[], fields: Fields, options: ParagraphOptions = {}): string {
  const { align = "both", size, after = 160 } = options;
  const content = runs
    .flatMap(({ text, ...run }) =>
      splitFields(text).map((part) => {
        if (typeof part === "string") return runXml(part, run, "config", size);
        const value = fields[part.field];
        if (!value) throw new Error(`Unknown defense brief field: ${part.field}`);
        return runXml(value.text, run, value.status, size);
      }),
    )
    .join("");
  return `<w:p><w:pPr><w:spacing w:after="${after}"/><w:jc w:val="${align}"/></w:pPr>${content}</w:p>`;
}

function blockXml(block: Block, fields: Fields): string {
  if (block.kind === "paragraph") return paragraphXml(block.runs, fields, { align: block.align });

  const borders = ["top", "left", "bottom", "right"]
    .map((side) => `<w:${side} w:val="single" w:sz="8" w:space="0" w:color="000000"/>`)
    .join("");
  const lines = block.lines
    .map((text) => paragraphXml([{ text, bold: true }], fields, { align: "center", after: 80 }))
    .join("");
  // The empty paragraph separates the table from the following block.
  return (
    `<w:tbl><w:tblPr><w:tblW w:w="9638" w:type="dxa"/><w:tblBorders>${borders}</w:tblBorders></w:tblPr>` +
    `<w:tblGrid><w:gridCol w:w="9638"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="9638" w:type="dxa"/></w:tcPr>` +
    `${lines}</w:tc></w:tr></w:tbl><w:p/>`
  );
}

function brandBlockXml({ width, height, alt }: BrandBlock): string {
  const cx = Math.min(Math.round(width * BRAND_EMU_PER_PIXEL), CONTENT_WIDTH_EMU);
  const cy = Math.round((cx * height) / width);
  const description = escapeXml(alt);
  return (
    '<w:p><w:pPr><w:spacing w:after="240"/></w:pPr><w:r><w:drawing>' +
    `<wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/>` +
    `<wp:docPr id="1" name="Bloc marque" descr="${description}"/>` +
    '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>' +
    `<pic:nvPicPr><pic:cNvPr id="1" name="brand.png" descr="${description}"/><pic:cNvPicPr/></pic:nvPicPr>` +
    '<pic:blipFill><a:blip r:embed="rIdBrand"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>` +
    '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>' +
    "</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>"
  );
}

function headerXml(fields: Fields, brandBlock: BrandBlock): string {
  const line = (text: string, options: ParagraphOptions = {}) =>
    paragraphXml([{ text }], fields, { after: 0, ...options });
  return [
    brandBlockXml(brandBlock),
    // The image cannot hold an editable "XXX": print it right below.
    fields.prefect.status === "missing" ? line("{{prefect}}") : "",
    paragraphXml([{ text: "{{directionName}}", bold: true }], fields, { after: 0 }),
    line("Affaire suivie par : {{handledBy}}"),
    line("Courriel : {{directionEmail}}"),
    line("Le {{today}}", { align: "right", after: 240 }),
  ].join("");
}

function footerXml(fields: Fields): string {
  const pageField = ["begin", "end"].map(
    (type) => `<w:r><w:fldChar w:fldCharType="${type}"/></w:r>`,
  );
  // Footer lines are separated by dashes rather than line breaks.
  const singleLine = {
    ...fields,
    directionAddress: {
      ...fields.directionAddress,
      text: fields.directionAddress.text.replaceAll("\n", " – "),
    },
  };
  const options = { align: "center", size: 16, after: 0 } as const;
  return (
    `${XML_HEADER}<w:ftr ${W_NS}>` +
    paragraphXml([{ text: "{{directionName}}" }], singleLine, options) +
    paragraphXml(
      [{ text: "{{directionAddress}} – Standard : {{directionPhone}}" }],
      singleLine,
      options,
    ) +
    `<w:p><w:pPr><w:jc w:val="right"/></w:pPr>${pageField[0]}<w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>${pageField[1]}</w:p>` +
    "</w:ftr>"
  );
}

function relationshipsXml(relationships: [id: string, type: string, target: string][]): string {
  const items = relationships
    .map(
      ([id, type, target]) =>
        `<Relationship Id="${id}" Type="${REL_TYPE}/${type}" Target="${target}"/>`,
    )
    .join("");
  return `${XML_HEADER}<Relationships xmlns="${PACKAGE_NS}/relationships">${items}</Relationships>`;
}

export function buildDefenseBriefDocx({
  blocks,
  input,
  now,
  brandBlock,
}: {
  blocks: Block[];
  input: DefenseBriefInput;
  now: Date;
  brandBlock: BrandBlock;
}): Uint8Array {
  const fields: Fields = resolveFields(input, now);
  const body = headerXml(fields, brandBlock) + blocks.map((b) => blockXml(b, fields)).join("");

  const parts: Record<string, string> = {
    "[Content_Types].xml":
      `${XML_HEADER}<Types xmlns="${PACKAGE_NS}/content-types">` +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Default Extension="png" ContentType="image/png"/>' +
      `<Override PartName="/word/document.xml" ContentType="${CONTENT_TYPE}.document.main+xml"/>` +
      `<Override PartName="/word/styles.xml" ContentType="${CONTENT_TYPE}.styles+xml"/>` +
      `<Override PartName="/word/footer1.xml" ContentType="${CONTENT_TYPE}.footer+xml"/></Types>`,
    "_rels/.rels": relationshipsXml([["rId1", "officeDocument", "word/document.xml"]]),
    "word/_rels/document.xml.rels": relationshipsXml([
      ["rIdStyles", "styles", "styles.xml"],
      ["rIdFooter", "footer", "footer1.xml"],
      ["rIdBrand", "image", "media/brand.png"],
    ]),
    // Same font and size as the reference template (Times, 11 pt).
    "word/styles.xml":
      `${XML_HEADER}<w:styles ${W_NS}><w:docDefaults><w:rPrDefault><w:rPr>` +
      '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>' +
      '<w:sz w:val="22"/><w:lang w:val="fr-FR"/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>',
    "word/footer1.xml": footerXml(fields),
    "word/document.xml":
      `${XML_HEADER}<w:document ${W_NS} ${R_NS} ` +
      'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
      'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
      `xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body}` +
      '<w:sectPr><w:footerReference w:type="default" r:id="rIdFooter"/>' +
      '<w:pgSz w:w="11906" w:h="16838"/>' +
      '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/>' +
      "</w:sectPr></w:body></w:document>",
  };

  return zipSync({
    ...Object.fromEntries(Object.entries(parts).map(([name, xml]) => [name, strToU8(xml)])),
    "word/media/brand.png": brandBlock.png,
  });
}
