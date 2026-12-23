import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { designationLines } from "@/app/lib/defense-brief-settings";
import type { BrandBlock } from "./docx";

// PNG version of the DSFR brand block previewed in /admin/defense-briefs
// (`.fr-logo`): same font, same SVGs and same proportions, read from the
// installed DSFR package. Printed on paper, hence a PNG rather than an SVG that
// older Word versions do not display.

const DSFR_DIRECTORY = path.join(process.cwd(), "node_modules/@codegouvfr/react-dsfr/dsfr");

// Pixels per rem of the `.fr-logo` rules: high enough to print sharply.
const REM = 64;
const FONT_SIZE = 1.05 * REM;
const LINE_HEIGHT = Math.ceil(FONT_SIZE * 1.0317);
const GAP = Math.round(REM / 3);
const FLAG = { width: 2.75 * REM, height: REM, svgHeight: 1.125 * REM };
const MOTTO = { width: 2.625 * REM, height: 1.875 * REM };

const MAX_LINE_LENGTH = 24;
// Upper bound of the average uppercase glyph width, in em. ponytail: estimate,
// measure the text if a designation ever gets cropped.
const GLYPH_WIDTH = 0.85;

export function wrapDesignation(designation: string): string[] {
  return designationLines(designation).flatMap((line) =>
    line.split(/\s+/).reduce<string[]>((lines, word) => {
      const last = lines.at(-1);
      if (last !== undefined && `${last} ${word}`.length <= MAX_LINE_LENGTH) {
        return [...lines.slice(0, -1), `${last} ${word}`];
      }
      return [...lines, word];
    }, []),
  );
}

// First background image of `.fr-logo::<pseudo>`, as an SVG document.
function logoSvg(css: string, pseudo: "before" | "after"): string {
  const pattern = new RegExp(
    `\\.fr-logo::${pseudo}\\s*\\{[^}]*?url\\("data:image/svg\\+xml;charset=utf8,([^"]*)"\\)`,
  );
  const encoded = pattern.exec(css)?.[1];
  if (!encoded) throw new Error(`DSFR brand block SVG not found: .fr-logo::${pseudo}`);
  return decodeURIComponent(encoded);
}

const toDataUri = (svg: string) =>
  `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

async function loadAssets() {
  const [css, font] = await Promise.all([
    readFile(path.join(DSFR_DIRECTORY, "dsfr.css"), "utf8"),
    // The renderer reads woff, not woff2.
    readFile(path.join(DSFR_DIRECTORY, "fonts/Marianne-Bold.woff")),
  ]);
  return {
    font,
    flag: toDataUri(logoSvg(css, "before")),
    // The motto is a sprite of four variants: keep the top left one (black).
    motto: toDataUri(logoSvg(css, "after").replace("0 0 252 180", "0 0 126 90")),
  };
}

let assetsPromise: ReturnType<typeof loadAssets> | undefined;

export async function renderBrandBlock(designation: string): Promise<BrandBlock> {
  assetsPromise ??= loadAssets().catch((error) => {
    // Do not cache a failed read.
    assetsPromise = undefined;
    throw error;
  });
  const { font, flag, motto } = await assetsPromise;

  const lines = wrapDesignation(designation);
  const longestLine = Math.max(0, ...lines.map((line) => line.length));
  const width = Math.ceil(Math.max(FLAG.width, longestLine * GLYPH_WIDTH * FONT_SIZE));
  const height = FLAG.height + GAP + lines.length * LINE_HEIGHT + GAP + MOTTO.height;

  // `style` is the only styling the image renderer supports: this JSX is drawn
  // into a PNG, never sent to a browser.
  /* eslint-disable @next/next/no-img-element, jsx-a11y/alt-text */
  const image = new ImageResponse(
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: "100%",
        height: "100%",
        background: "#fff",
        color: "#000",
        fontFamily: "Marianne",
        fontWeight: 700,
      }}
    >
      <div
        style={{
          display: "flex",
          width: FLAG.width,
          height: FLAG.height,
          marginBottom: GAP,
          backgroundImage:
            "linear-gradient(90deg, #000091 0%, #000091 50%, #e1000f 50%, #e1000f 100%)",
        }}
      >
        <img src={flag} width={FLAG.width} height={FLAG.svgHeight} style={{ marginTop: -4 }} />
      </div>
      {lines.map((line, index) => (
        <div
          key={index}
          style={{
            display: "flex",
            height: LINE_HEIGHT,
            fontSize: FONT_SIZE,
            lineHeight: 1.0317,
            letterSpacing: "-0.01em",
            whiteSpace: "nowrap",
          }}
        >
          {line.toUpperCase()}
        </div>
      ))}
      <img src={motto} width={MOTTO.width} height={MOTTO.height} style={{ marginTop: GAP }} />
    </div>,
    { width, height, fonts: [{ name: "Marianne", weight: 700, data: font }] },
  );
  /* eslint-enable @next/next/no-img-element, jsx-a11y/alt-text */

  return {
    png: new Uint8Array(await image.arrayBuffer()),
    width,
    height,
    alt: `${lines.join(" ") || "République française"}. Liberté, Égalité, Fraternité`,
  };
}
