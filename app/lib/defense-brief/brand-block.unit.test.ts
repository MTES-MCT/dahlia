// @vitest-environment node
import { describe, expect, it } from "vitest";
import { renderBrandBlock, wrapDesignation } from "./brand-block";

const pngSize = (png: Uint8Array) => {
  const view = new DataView(png.buffer, png.byteOffset);
  return { width: view.getUint32(16), height: view.getUint32(20) };
};

describe("wrapDesignation", () => {
  it("respecte les lignes saisies et coupe les longues entre deux mots", () => {
    expect(wrapDesignation("Préfète\n\n du Rhône ")).toEqual(["Préfète", "du Rhône"]);
    expect(wrapDesignation("Préfète de la région Auvergne-Rhône-Alpes")).toEqual([
      "Préfète de la région",
      "Auvergne-Rhône-Alpes",
    ]);
  });
});

describe("renderBrandBlock", () => {
  it("produit un PNG aux dimensions annoncées, avec un texte alternatif", async () => {
    const block = await renderBrandBlock("Préfète\ndu Rhône");
    expect([...block.png.slice(1, 4)]).toEqual([...Buffer.from("PNG")]);
    expect(pngSize(block.png)).toEqual({ width: block.width, height: block.height });
    expect(block.alt).toBe("Préfète du Rhône. Liberté, Égalité, Fraternité");
  });

  it("s'agrandit avec le texte pour ne rien couper", async () => {
    const short = await renderBrandBlock("Préfet");
    const long = await renderBrandBlock("Préfet\ndes Alpes-de-Haute-Provence");
    expect(long.width).toBeGreaterThan(short.width);
    expect(long.height).toBeGreaterThan(short.height);
  });

  it("accepte une désignation vide", async () => {
    const block = await renderBrandBlock("");
    expect(block.alt).toBe("République française. Liberté, Égalité, Fraternité");
    expect(pngSize(block.png).width).toBe(block.width);
  });
});
