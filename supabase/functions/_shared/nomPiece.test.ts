import { describe, expect, it } from "vitest";
import { cleNom, placePiece } from "./nomPiece.ts";

const MAC = "Capture d\u2019\u00e9cran, le 2026-12-29 \u00e0\u202f18.54.37.png".normalize("NFD");

describe("une pièce jointe retrouvée par son nom", () => {
  it("retrouve une capture de Mac, recopiée avec d'autres accents, apostrophe et espaces", () => {
    expect(placePiece(["logo.png", MAC], "Capture d'écran, le 2026-12-29 à 18.54.37.png")).toBe(1);
    expect(placePiece([MAC], "capture d\u2019écran, le 2026-12-29 à 18.54.37.PNG")).toBe(0);
    expect(cleNom(MAC)).toBe("capture d ecran le 2026 12 29 a 18 54 37 png");
  });
  it("le nom exact d'abord, et le plus récent s'il revient", () => {
    expect(placePiece(["Brief-V2.pdf", "Brief V2.pdf", "Brief V2.pdf"], "brief v2.pdf")).toBe(1);
  });
  it("un morceau du nom suffit s'il ne désigne qu'un fichier, sinon rien n'est deviné", () => {
    expect(placePiece(["Contrat Nova signé.pdf", "Brief.pdf"], "contrat nova")).toBe(0);
    expect(placePiece(["Contrat Nova.pdf", "Contrat Léa.pdf"], "contrat")).toBe(-1);
    expect(placePiece(["Brief.pdf"], "…")).toBe(-1);
    expect(placePiece([], "Brief.pdf")).toBe(-1);
  });
});
