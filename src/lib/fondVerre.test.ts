import { describe, expect, it } from "vitest";
import { VITRES_VERRE, VOILE_MAX, VOILE_MIN, VOILE_TELEPHONE, barreDe, barreGardee, flouPourVerre, fondVerreValide, recadrage1610, voilePhoto } from "./fondVerre";

// La feuille de style est lue sur le disque (Vitest remplace tout import d'un .css par une
// chaîne vide). Le nom du module est assemblé pour que TypeScript ne cherche pas les types
// de Node, absents du projet de l'app.
const { readFileSync } = (await import(/* @vite-ignore */ "node:" + "fs")) as { readFileSync: (fichier: URL, encodage: "utf8") => string };
const css = readFileSync(new URL("../index.css", import.meta.url), "utf8");

const BASE = "https://projet.supabase.co";
const PHOTO = {
  v: 1798329600000,
  net: "https://projet.supabase.co/storage/v1/object/public/avatars/verre/1798329600000.webp",
  flou: "data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=",
  barre: "#22272b",
};

describe("photo de fond du Verre : ce que l'app accepte du réglage d'équipe", () => {
  it("rend la photo quand le réglage est complet", () => {
    expect(fondVerreValide(PHOTO, BASE)).toEqual(PHOTO);
  });

  it("rend la photo d'origine (null) quand rien n'est réglé", () => {
    expect(fondVerreValide(undefined, BASE)).toBeNull();
    expect(fondVerreValide(null, BASE)).toBeNull();
    expect(fondVerreValide("verre", BASE)).toBeNull();
    expect(fondVerreValide({ v: 1 }, BASE)).toBeNull();
  });

  it("refuse une photo nette rangée ailleurs que dans le dossier verre/ du stockage de l'app", () => {
    const avec = (net: string) => fondVerreValide({ ...PHOTO, net }, BASE);
    expect(avec("https://ailleurs.example/storage/v1/object/public/avatars/verre/1.webp")).toBeNull();
    expect(avec("https://projet.supabase.co/storage/v1/object/public/avatars/agency/1.webp")).toBeNull();
    expect(avec("https://projet.supabase.co/storage/v1/object/public/avatars/verre/../agency/1.webp")).toBeNull();
    expect(avec("https://projet.supabase.co/storage/v1/object/public/avatars/verre/1.svg")).toBeNull();
    // Une adresse qui sortirait du url("…") de la feuille de style.
    expect(avec('https://projet.supabase.co/storage/v1/object/public/avatars/verre/1.webp"),url("https://ailleurs.example/x')).toBeNull();
  });

  it("refuse une photo floutée qui n'est pas une petite image écrite en base64", () => {
    const avec = (flou: string) => fondVerreValide({ ...PHOTO, flou }, BASE);
    expect(avec("https://ailleurs.example/x.webp")).toBeNull();
    expect(avec("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=")).toBeNull();
    expect(avec('data:image/webp;base64,AAAA"),url("https://ailleurs.example/x')).toBeNull();
    expect(avec("data:image/webp;base64," + "A".repeat(80_000))).toBeNull();
  });

  it("refuse une couleur de barre qui n'est pas un code à six chiffres", () => {
    expect(fondVerreValide({ ...PHOTO, barre: "red" }, BASE)).toBeNull();
    expect(fondVerreValide({ ...PHOTO, barre: "#22272b;background:url(x)" }, BASE)).toBeNull();
  });

  it("accepte aussi une photo nette en JPEG (navigateur sans WebP)", () => {
    const jpg = { ...PHOTO, net: PHOTO.net.replace(".webp", ".jpg"), flou: PHOTO.flou.replace("image/webp", "image/jpeg") };
    expect(fondVerreValide(jpg, BASE)).toEqual(jpg);
  });
});

describe("photo de fond du Verre : recadrage en 16:10, centré, sans déformer", () => {
  it("coupe le haut et le bas d'une photo trop haute", () => {
    expect(recadrage1610(4000, 3000)).toEqual({ x: 0, y: 250, l: 4000, h: 2500 });
    expect(recadrage1610(1000, 2000)).toEqual({ x: 0, y: 688, l: 1000, h: 625 });
  });

  it("coupe les côtés d'une photo trop large", () => {
    expect(recadrage1610(5000, 2000)).toEqual({ x: 900, y: 0, l: 3200, h: 2000 });
  });

  it("garde entière une photo déjà en 16:10", () => {
    expect(recadrage1610(3200, 2000)).toEqual({ x: 0, y: 0, l: 3200, h: 2000 });
  });
});

// Une image unie, en RGBA.
function aplat(l: number, h: number, rvb: readonly number[]): Uint8ClampedArray {
  const px = new Uint8ClampedArray(l * h * 4);
  for (let i = 0; i < l * h; i++) px.set([rvb[0], rvb[1], rvb[2], 255], i * 4);
  return px;
}
const pixel = (px: Uint8ClampedArray, l: number, x: number, y: number) => [...px.slice((y * l + x) * 4, (y * l + x) * 4 + 3)];

describe("photo de fond du Verre : le texte reste lisible quelle que soit la photo", () => {
  // Contraste WCAG 2, écrit ici à part du code testé.
  const lin = (c: number) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
  const lum = (c: readonly number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const contraste = (a: readonly number[], b: readonly number[]) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  // Une vitre : sa teinte fumée posée sur la photo floutée (bloc VERRE de index.css).
  const sous = (teinte: readonly number[], alpha: number, p: readonly number[]) => p.map((c, i) => teinte[i] * alpha + c * (1 - alpha));
  const page = (p: readonly number[]) => sous([13, 15, 17], 0.7, p);
  const menu = (p: readonly number[]) => sous([20, 23, 25], 0.44, p);
  // Les textes les plus faibles de chaque vitre.
  const ROUGE = [255, 122, 112];
  const BLEU = [106, 163, 255];
  const ESTOMPE = [157, 161, 168];
  const NOTE_DU_MENU = [210, 213, 217];
  const lePlusJuste = (p: readonly number[]) => Math.min(contraste(ROUGE, page(p)), contraste(BLEU, page(p)), contraste(ESTOMPE, page(p)), contraste(NOTE_DU_MENU, menu(p)));

  it("assombrit une photo blanche juste assez pour que chaque texte tienne 4,5:1", () => {
    const { pixels } = flouPourVerre(aplat(32, 20, [255, 255, 255]), 32, 20);
    const juste = lePlusJuste(pixel(pixels, 32, 16, 10));
    expect(juste).toBeGreaterThanOrEqual(4.5);
    expect(juste).toBeLessThan(5); // pas plus sombre que nécessaire
  });

  it("tient aussi sous une couleur vive", () => {
    const { pixels } = flouPourVerre(aplat(32, 20, [0, 255, 0]), 32, 20);
    expect(lePlusJuste(pixel(pixels, 32, 16, 10))).toBeGreaterThanOrEqual(4.5);
  });

  it("règle l'ensemble sur le point le plus clair de la photo", () => {
    const px = aplat(64, 40, [30, 30, 30]);
    for (let y = 0; y < 40; y++) for (let x = 40; x < 64; x++) px.set([255, 255, 255, 255], (y * 64 + x) * 4);
    const { pixels } = flouPourVerre(px, 64, 40);
    for (let x = 0; x < 64; x++) expect(lePlusJuste(pixel(pixels, 64, x, 20))).toBeGreaterThanOrEqual(4.5);
  });

  it("laisse telle quelle une photo grise et sombre, jusque dans les coins", () => {
    const { pixels } = flouPourVerre(aplat(32, 20, [50, 50, 50]), 32, 20);
    expect(pixels).toEqual(aplat(32, 20, [50, 50, 50]));
  });
});

describe("app iPhone : la photo nette sous son voile", () => {
  const lin = (c: number) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
  const lum = (c: readonly number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  // Le texte gris (un blanc à 80 %) posé sur la photo, elle-même sous le voile sombre.
  const contraste = (p: readonly number[], voile: number) => {
    const fond = p.map((c, i) => [10, 12, 14][i] * voile + c * (1 - voile));
    return (lum(fond.map((c) => c + (255 - c) * 0.8)) + 0.05) / (lum(fond) + 0.05);
  };

  it("assombrit une photo blanche juste assez pour lire le texte gris", () => {
    const voile = voilePhoto(aplat(8, 5, [255, 255, 255]));
    expect(contraste([255, 255, 255], voile)).toBeGreaterThanOrEqual(4.5);
    expect(contraste([255, 255, 255], voile)).toBeLessThan(5);
  });

  it("se règle sur le point le plus clair, et reste léger sur une photo sombre", () => {
    const px = aplat(8, 5, [20, 20, 20]);
    expect(voilePhoto(px)).toBe(VOILE_MIN);
    px.set([255, 255, 255, 255], 12);
    expect(contraste([255, 255, 255], voilePhoto(px))).toBeGreaterThanOrEqual(4.5);
  });

  it("garde un voile mesuré, et refuse une valeur hors bornes", () => {
    expect(fondVerreValide({ ...PHOTO, voile: 0.5 }, BASE)).toEqual({ ...PHOTO, voile: 0.5 });
    expect(fondVerreValide({ ...PHOTO, voile: 0 }, BASE)).toEqual(PHOTO);
    expect(fondVerreValide({ ...PHOTO, voile: "0.5" }, BASE)).toEqual(PHOTO);
    expect(VOILE_MAX).toBeLessThan(1);
  });

  it("reprend la teinte et l'encre de la feuille de style", () => {
    expect(css).toContain(`--voile-teinte: ${VOILE_TELEPHONE.teinte.join(" ")};`);
    expect(css).toContain(`--muted-foreground: rgb(255 255 255 / ${VOILE_TELEPHONE.encre});`);
  });
});

describe("photo de fond du Verre : couleur du haut de l'écran sur téléphone", () => {
  // Vitre de la page (13, 15, 17 à 70 %) posée sur un gris 51 : 24,4 · 25,8 · 27,2.
  it("rend la couleur de la vitre posée sur le haut de la photo", () => {
    expect(barreDe(aplat(40, 25, [51, 51, 51]), 40, 25)).toBe("#181a1b");
  });

  it("ne regarde que le haut de la photo, au centre (ce qu'un téléphone montre)", () => {
    const px = aplat(40, 25, [200, 0, 0]);
    for (let y = 0; y < 3; y++) for (let x = 12; x < 28; x++) px.set([51, 51, 51, 255], (y * 40 + x) * 4);
    expect(barreDe(px, 40, 25)).toBe("#181a1b");
  });
});

describe("photo de fond du Verre : copie gardée sur l'appareil", () => {
  it("retrouve la couleur du haut de l'écran dans la copie gardée", () => {
    expect(barreGardee(JSON.stringify({ ...PHOTO, barre: "#30241c" }))).toBe("#30241c");
  });

  it("ne rend rien sans copie, ou si elle est abîmée", () => {
    expect(barreGardee(null)).toBeNull();
    expect(barreGardee("{")).toBeNull();
    expect(barreGardee("null")).toBeNull();
    expect(barreGardee(JSON.stringify({ ...PHOTO, barre: "red" }))).toBeNull();
  });
});

describe("photo de fond du Verre : mêmes teintes et mêmes textes que la feuille de style", () => {
  const hex = (c: readonly number[]) => "#" + c.map((x) => x.toString(16).padStart(2, "0")).join("");
  const regle = (selecteur: string) => {
    const debut = css.indexOf(`\n${selecteur} {`);
    expect(debut).toBeGreaterThan(-1);
    return css.slice(debut, css.indexOf("\n}", debut));
  };

  it.each(VITRES_VERRE.map((v) => [v.jeton, v] as const))("%s", (_nom, vitre) => {
    expect(regle('[data-theme="verre"]')).toContain(`${vitre.jeton}: rgba(${vitre.teinte.join(", ")}, ${vitre.alpha});`);
    const bloc = regle(vitre.regle);
    for (const [jeton, couleur] of Object.entries(vitre.textes)) expect(bloc).toContain(`${jeton}: ${hex(couleur)};`);
  });
});
