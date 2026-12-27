import { describe, expect, it } from "vitest";
// @ts-expect-error module JavaScript sans types
import { avisPhoto, ciblePhoto, orientationExif, placePhoto, sansExif } from "../photo.mjs";

/** Un JPEG minuscule : Exif avec un sens, couleurs (ICC), puis l'image. */
const jpeg = (sens: number) => {
  const tiff = Buffer.alloc(26);
  tiff.write("MM", 0, "latin1"); tiff.writeUInt16BE(42, 2); tiff.writeUInt32BE(8, 4);
  tiff.writeUInt16BE(1, 8); tiff.writeUInt16BE(0x0112, 10); tiff.writeUInt16BE(3, 12); tiff.writeUInt32BE(1, 14); tiff.writeUInt16BE(sens, 18);
  const seg = (m: number, d: Buffer) => { const t = Buffer.from([0xff, m, 0, 0]); t.writeUInt16BE(d.length + 2, 2); return Buffer.concat([t, d]); };
  return Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe1, Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff])), seg(0xe2, Buffer.from("ICC_PROFILE")), Buffer.from([0xff, 0xda, 1, 2, 3, 0xff, 0xd9])]);
};

describe("une photo pour l'app ou un media kit", () => {
  it("comprend l'emplacement dit en français, refuse un mot inconnu", () => {
    expect(placePhoto("la grande")?.cle).toBe("hero");
    expect(placePhoto("Couverture")?.cle).toBe("hero");
    expect(placePhoto("en bas")?.cle).toBe("contact");
    expect(placePhoto("capture-3")?.cle).toBe("capture-3");
    expect(placePhoto("capture-7")).toBeNull();
    expect(ciblePhoto("mediakit:Léa:couverture").cible).toBe("mediakit:Léa:hero");
    expect(ciblePhoto("createur:Léa").cle).toBe("profil");
    expect(ciblePhoto("mediakit:Léa:truc").erreur).toContain("couverture");
    expect(ciblePhoto("").cible).toBe("");
  });
  it("dit ce qui la rendrait laide", () => {
    expect(avisPhoto({ largeur: 1600, hauteur: 1200 }, "hero")).toContain("en largeur");
    expect(avisPhoto({ largeur: 600, hauteur: 800 }, "contact")).toContain("petite");
    expect(avisPhoto({ largeur: 1200, hauteur: 1600 }, "hero")).toBeNull();
    expect(avisPhoto({ largeur: 1600, hauteur: 1200 }, "capture-1")).toBeNull();
  });
  it("lit le sens, retire les données cachées et garde les couleurs et l'image", () => {
    expect(orientationExif(jpeg(6))).toBe(6);
    const net = sansExif(jpeg(6));
    expect(orientationExif(net)).toBe(1);
    expect(net.includes("Exif")).toBe(false);
    expect(net.includes("ICC_PROFILE")).toBe(true);
    expect(net.subarray(-7)).toEqual(jpeg(6).subarray(-7));
    expect(sansExif(Buffer.from("PNG"))).toEqual(Buffer.from("PNG"));
  });
});
