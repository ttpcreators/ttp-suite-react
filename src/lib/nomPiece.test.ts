import { describe, expect, it } from "vitest";
import { decouperNom, renommerPiece } from "./nomPiece";

describe("le titre d'une pièce jointe", () => {
  it("remplace le nom et garde l'extension du fichier", () => {
    expect(renommerPiece("Capture d’écran 2026-12-27 à 10.42.13.png", "Stats de Zoé, décembre")).toBe("Stats de Zoé, décembre.png");
  });

  it("garde l'extension telle qu'elle est écrite", () => {
    expect(renommerPiece("IMG_4821.JPG", "Portrait")).toBe("Portrait.JPG");
  });

  it("ne double pas une extension tapée à la main", () => {
    expect(renommerPiece("devis.pdf", "Devis Maison Lune.PDF")).toBe("Devis Maison Lune.pdf");
  });

  it("retire ce qu'un nom de fichier refuse", () => {
    expect(renommerPiece("a.png", 'Stats: Zoé / "déc"?')).toBe("Stats Zoé déc.png");
  });

  it("ne change rien quand le titre est vide", () => {
    expect(renommerPiece("a.png", "   ")).toBe("a.png");
    expect(renommerPiece("a.png", " /?: ")).toBe("a.png");
  });

  it("laisse le nom tel quel quand le titre n'a pas été touché", () => {
    expect(renommerPiece("Rapport — final  v2.pdf", "Rapport — final  v2")).toBe("Rapport — final  v2.pdf");
    expect(renommerPiece("Rapport — final  v2.pdf", " Rapport — final  v2.pdf ")).toBe("Rapport — final  v2.pdf");
  });

  it("nomme aussi un fichier sans extension", () => {
    expect(renommerPiece("LISEZMOI", "Notes")).toBe("Notes");
  });

  it("ne prend pas un point au milieu du titre pour une extension", () => {
    expect(renommerPiece("a.png", "Bilan v1.2 final")).toBe("Bilan v1.2 final.png");
  });

  it("coupe un titre trop long", () => {
    const nom = renommerPiece("a.png", "x".repeat(300));
    expect(nom).toBe(`${"x".repeat(120)}.png`);
  });
});

describe("le nom et l'extension d'un fichier", () => {
  it("sépare la dernière extension", () => {
    expect(decouperNom("Stats de Zoé.png")).toEqual({ base: "Stats de Zoé", ext: ".png" });
    expect(decouperNom("archive.tar.gz")).toEqual({ base: "archive.tar", ext: ".gz" });
  });

  it("ne voit pas d'extension dans une heure ou un numéro de version", () => {
    expect(decouperNom("Capture à 10.42.13")).toEqual({ base: "Capture à 10.42.13", ext: "" });
  });

  it("ne voit pas d'extension dans un nom qui commence par un point", () => {
    expect(decouperNom(".env")).toEqual({ base: ".env", ext: "" });
  });
});
