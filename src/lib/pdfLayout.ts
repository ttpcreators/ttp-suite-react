/**
 * Mise en page d'un VRAI fichier PDF à partir d'un document de l'app (facture, devis) :
 * la partie pure (ni DOM ni jsPDF), testée dans `pdfLayout.test.ts`.
 *
 * Le document HTML est d'abord mis en page par le navigateur (même HTML et mêmes polices
 * que l'impression, voir `htmlPdf.ts`). On en relève des « tracés » simples, en millimètres
 * depuis le coin haut gauche du contenu : mots de texte, filets, cadres, images. Ce module
 * les range ensuite par page A4, sans couper une ligne de texte ni un bloc marqué
 * `break-inside: avoid` (ligne de tableau, totaux, bon pour accord), comme le fait Chrome.
 */

/** Une page A4 et ses marges, en mm (celles de `@page` à l'impression). */
export type PdfPage = { width: number; height: number; top: number; right: number; bottom: number; left: number };
/** Page A4 et marges de `@page` dans `BASE_CSS` (`src/lib/pdfDoc.ts`) : 14 mm, 14 mm, 16 mm. */
export const PDF_PAGE: PdfPage = { width: 210, height: 297, top: 14, right: 14, bottom: 16, left: 14 };
/** Celles des contrats (`CONTRACT_CSS` les relit ici) : 16 mm, 17 mm, 18 mm. */
export const PDF_PAGE_CONTRAT: PdfPage = { width: 210, height: 297, top: 16, right: 17, bottom: 18, left: 17 };
/** Celles d'un document à la charte de la page de vente (brief, bilan, rapport) : la page entière, sans marge. */
export const PDF_PAGE_PLEINE: PdfPage = { width: 210, height: 297, top: 0, right: 0, bottom: 0, left: 0 };
/** Un document dont chaque feuille (`.pg`) est composée à la main, bord à bord (`charteCss`). */
export const estPleinePage = (html: string): boolean => /@page\s*\{\s*size:\s*A4;\s*margin:\s*0\s*;/.test(html);
/** Largeur du contenu imprimé (210 − 2 × 14 mm). */
export const pdfContentWidth = (p: PdfPage): number => p.width - p.left - p.right;
/** Hauteur utile d'une page (297 − 14 − 16 mm). */
export const pdfContentHeight = (p: PdfPage): number => p.height - p.top - p.bottom;
export const PDF_CONTENT_WIDTH = pdfContentWidth(PDF_PAGE);
export const PDF_CONTENT_HEIGHT = pdfContentHeight(PDF_PAGE);

/** Bas de page d'un contrat : la place des initiales de chacun, à gauche. */
export const PARAPHES = "Paraphes\u00a0:\u00a0\u00a0\u00a0_______________\u00a0\u00a0\u00a0_______________";

/** Un contrat de l'app (mise en page d'acte, `CONTRACT_CSS`) : ses marges et son bas de page sont à part. */
export const estContrat = (html: string): boolean => /@bottom-left\s*\{\s*content:\s*"Paraphes/.test(html);

/** 1 px CSS = 25,4 / 96 mm ; 1 px CSS = 0,75 pt. */
export const MM_PER_PX = 25.4 / 96;
export const pxToMm = (px: number): number => px * MM_PER_PX;
export const pxToPt = (px: number): number => px * 0.75;

/** Les polices embarquées dans le PDF (fichiers TTF de `public/fonts/`) ; `livre` : celle des contrats. */
export type PdfFontKey = "serif" | "serifItalic" | "sans" | "sansBold" | "livre" | "bricoTexte" | "bricoTitre" | "bricoLeger" | "bricoFin";
export const PDF_FONT_FILES: Record<PdfFontKey, string> = {
  serif: "fonts/instrument-serif-normal.ttf",
  serifItalic: "fonts/instrument-serif-italic.ttf",
  sans: "fonts/instrument-sans-regular.ttf",
  sansBold: "fonts/instrument-sans-semibold.ttf",
  livre: "fonts/livre.ttf",
  // Tirées de la police variable du site par `scripts/police-pdf.mjs`.
  bricoTexte: "fonts/bricolage-texte.ttf",
  bricoTitre: "fonts/bricolage-titre.ttf",
  bricoLeger: "fonts/bricolage-leger.ttf",
  bricoFin: "fonts/bricolage-fin.ttf",
};
/** Nom CSS de la police de la charte, et celui de son dessin pour les grands titres (posé par `htmlPdf.ts`). */
export const POLICE_CHARTE = "Bricolage Grotesque";
export const POLICE_CHARTE_TITRE = "Bricolage Titre";
/** Les mêmes graisses à l'écran et dans le fichier : la mise en page mesurée est exactement celle écrite. */
export const charteFixe = (adresse: (chemin: string) => string): string =>
  ([[POLICE_CHARTE, 200, "bricoFin"], [POLICE_CHARTE, 300, "bricoLeger"], [POLICE_CHARTE, 400, "bricoTexte"], [POLICE_CHARTE_TITRE, 400, "bricoTitre"]] as const)
    .map(([nom, graisse, cle]) => `@font-face{font-family:"${nom}";src:url("${adresse(PDF_FONT_FILES[cle])}") format("truetype");font-weight:${graisse};font-display:block}`)
    .join("");
/** Nom CSS de la police des contrats (`@font-face` de `pdfDoc.ts`). */
export const POLICE_LIVRE = "TTP Livre";

export type Rgb = [number, number, number];

export type PdfText = {
  kind: "text";
  /** Bord gauche du mot et ligne de base, en mm. */
  x: number;
  y: number;
  /** Haut et bas de la boîte du texte (pour ne jamais couper une ligne entre deux pages). */
  top: number;
  bottom: number;
  text: string;
  font: PdfFontKey;
  /** Taille en points. */
  size: number;
  color: Rgb;
  /** Espacement des lettres, en mm. */
  charSpace: number;
};
export type PdfLine = {
  kind: "line";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  color: Rgb;
  dash: "solid" | "dotted" | "dashed";
};
export type PdfBox = {
  kind: "box";
  x: number;
  y: number;
  w: number;
  h: number;
  radius: number;
  fill?: Rgb;
  stroke?: Rgb;
  lineWidth?: number;
};
export type PdfImage = { kind: "image"; x: number; y: number; w: number; h: number; radius: number; dataUrl: string };
export type PdfOp = PdfText | PdfLine | PdfBox | PdfImage;

/** Bande verticale qui ne doit pas être coupée par un saut de page. */
export type Span = { top: number; bottom: number };

/** Haut et bas d'un tracé. */
export function opSpan(op: PdfOp): Span {
  switch (op.kind) {
    case "text":
      return { top: op.top, bottom: op.bottom };
    case "line":
      return { top: Math.min(op.y1, op.y2), bottom: Math.max(op.y1, op.y2) };
    default:
      return { top: op.y, bottom: op.y + op.h };
  }
}

export function shiftOp(op: PdfOp, dy: number): PdfOp {
  switch (op.kind) {
    case "text":
      return { ...op, y: op.y - dy, top: op.top - dy, bottom: op.bottom - dy };
    case "line":
      return { ...op, y1: op.y1 - dy, y2: op.y2 - dy };
    default:
      return { ...op, y: op.y - dy };
  }
}

const EPS = 0.01;

/**
 * Hauteurs où couper les pages. Une coupe ne traverse jamais une bande à garder
 * entière (ligne de texte, image, bloc `break-inside: avoid`), sauf si la bande est
 * plus haute qu'une page : on coupe alors au plus bas possible.
 */
export function pageBreaks(keep: Span[], contentBottom: number, pageHeight: number): number[] {
  const cuts: number[] = [];
  let start = 0;
  // Garde-fou : jamais plus de 200 pages (un document de l'app en fait 1 à 10).
  while (contentBottom - start > pageHeight + EPS && cuts.length < 200) {
    let cut = start + pageHeight;
    for (let moved = true; moved; ) {
      moved = false;
      for (const s of keep) {
        if (s.bottom - s.top > pageHeight) continue; // plus haute qu'une page : coupée quand même
        if (s.top > start + EPS && s.top < cut - EPS && s.bottom > cut + EPS) {
          cut = s.top;
          moved = true;
        }
      }
    }
    if (cut <= start + EPS) cut = start + pageHeight;
    cuts.push(cut);
    start = cut;
  }
  return cuts;
}

/**
 * Range les tracés par page : chaque tracé va sur la page où il commence, remonté en
 * haut de cette page. `keep` : blocs à ne pas couper, en plus des lignes de texte et
 * des images.
 */
export function paginate(ops: PdfOp[], keep: Span[], pageHeight = PDF_CONTENT_HEIGHT): PdfOp[][] {
  if (!ops.length) return [[]];
  const spans = ops.map(opSpan);
  const contentBottom = Math.max(...spans.map((s) => s.bottom));
  const unbreakable = [...keep, ...ops.filter((o) => o.kind === "text" || o.kind === "image").map(opSpan)];
  const cuts = pageBreaks(unbreakable, contentBottom, pageHeight);
  const starts = [0, ...cuts];
  const pages: PdfOp[][] = starts.map(() => []);
  ops.forEach((op, i) => {
    const top = spans[i].top;
    let p = 0;
    while (p + 1 < starts.length && top >= starts[p + 1] - EPS) p++;
    pages[p].push(shiftOp(op, starts[p]));
  });
  return pages;
}

/**
 * Lignes d'un paragraphe à garder ensemble autour d'un saut de page (`orphans` en bas de page,
 * `widows` en haut de la suivante), comme à l'impression : jamais une ligne seule.
 */
export function lignesSolidaires(lignes: Span[], orphans: number, widows: number): Span[] {
  const n = lignes.length;
  const o = Math.max(1, orphans), w = Math.max(1, widows);
  if (n < 2 || (o === 1 && w === 1)) return [];
  if (n < o + w) return [{ top: lignes[0].top, bottom: lignes[n - 1].bottom }];
  return [
    ...(o > 1 ? [{ top: lignes[0].top, bottom: lignes[o - 1].bottom }] : []),
    ...(w > 1 ? [{ top: lignes[n - w].top, bottom: lignes[n - 1].bottom }] : []),
  ];
}

/**
 * Début d'un mot coupé en fin de ligne : le navigateur ajoute un trait d'union à l'écran, pas dans
 * le texte. Rien après un trait d'union déjà écrit, ni dans une adresse.
 */
export function finDeLigne(debut: string, suite: string): string {
  const net = debut.replace(/\u00ad/g, "");
  return /[\p{L}\u00ad]$/u.test(debut) && /^\p{L}/u.test(suite) ? `${net}-` : net;
}

/** Place d'une image dans sa boîte (`object-fit`, `object-position`), en parts de la boîte. */
export function placeImage(boite: { l: number; h: number }, image: { l: number; h: number }, fit: string, position: string): { x: number; y: number; l: number; h: number } {
  if (!/contain|cover|scale-down/.test(fit) || !image.l || !image.h || !boite.l || !boite.h) return { x: 0, y: 0, l: 1, h: 1 };
  const kx = boite.l / image.l, ky = boite.h / image.h;
  const k = fit === "cover" ? Math.max(kx, ky) : fit === "scale-down" ? Math.min(1, kx, ky) : Math.min(kx, ky);
  const l = (image.l * k) / boite.l, h = (image.h * k) / boite.h;
  const [px, py] = position.trim().split(/\s+/).map((v) => (/%$/.test(v) ? parseFloat(v) / 100 : /^0(px)?$/.test(v) ? 0 : 0.5));
  return { x: (1 - l) * (Number.isFinite(px) ? px : 0.5), y: (1 - h) * (Number.isFinite(py) ? py : 0.5), l, h };
}

/**
 * Police du PDF pour un style calculé : celle des contrats, Instrument Serif (droite ou italique)
 * si la pile commence par une police serif, sinon Instrument Sans (graisse 600 et plus : semi-gras).
 */
export function pdfFontKey(fontFamily: string, fontWeight: string | number, fontStyle: string): PdfFontKey {
  const first = String(fontFamily ?? "")
    .split(",")[0]
    .replace(/["']/g, "")
    .trim()
    .toLowerCase();
  if (first === POLICE_LIVRE.toLowerCase()) return "livre";
  if (first === POLICE_CHARTE_TITRE.toLowerCase()) return "bricoTitre";
  if (first === POLICE_CHARTE.toLowerCase()) {
    const g = Number(fontWeight) || 400;
    return g <= 250 ? "bricoFin" : g <= 350 ? "bricoLeger" : "bricoTexte";
  }
  const serif = first.includes("serif") && !first.includes("sans") ? true : ["georgia", "times", "times new roman", "iowan old style"].includes(first);
  const italic = /italic|oblique/i.test(String(fontStyle ?? ""));
  if (serif) return italic ? "serifItalic" : "serif";
  const w = String(fontWeight ?? "").trim().toLowerCase();
  const weight = w === "bold" || w === "bolder" ? 700 : Number(w) || 400;
  return weight >= 600 ? "sansBold" : "sans";
}

/** Couleur CSS calculée (« rgb(18, 18, 18) », « rgba(0, 0, 0, 0) », « #4a0a0e ») → RVB et opacité. */
export function parseCssColor(s: string | null | undefined): { rgb: Rgb; a: number } | null {
  const v = String(s ?? "").trim().toLowerCase();
  if (!v || v === "transparent" || v === "none") return null;
  const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(v);
  if (m) {
    const a = m[4] == null ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    const c = (x: string) => Math.max(0, Math.min(255, Math.round(parseFloat(x))));
    return { rgb: [c(m[1]), c(m[2]), c(m[3])], a: Number.isFinite(a) ? a : 1 };
  }
  const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(v);
  if (h) {
    const hex = h[1].length === 3 ? h[1].replace(/./g, (c) => c + c) : h[1];
    return { rgb: [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)], a: 1 };
  }
  return null;
}

/** Une couleur en partie transparente, posée sur son fond : celle que l'œil voit (un PDF n'écrit que des couleurs pleines). */
export const surFond = (c: { rgb: Rgb; a: number }, fond: Rgb): Rgb =>
  c.a >= 1 ? c.rgb : (c.rgb.map((v, i) => Math.round(v * c.a + fond[i] * (1 - c.a))) as Rgb);

/** `text-transform` appliqué à un mot (le navigateur l'affiche ainsi, le DOM garde l'original). */
export function applyTextTransform(text: string, transform: string | null | undefined): string {
  switch (String(transform ?? "").trim()) {
    case "uppercase":
      return text.toLocaleUpperCase("fr-FR");
    case "lowercase":
      return text.toLocaleLowerCase("fr-FR");
    case "capitalize":
      return text.replace(/(^|[\s\-'’])(\p{L})/gu, (_m, sep: string, c: string) => sep + c.toLocaleUpperCase("fr-FR"));
    default:
      return text;
  }
}

/** Mots d'un texte (suites sans espace ; `\s` couvre aussi les espaces insécables et fines). */
export function splitWords(text: string): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  for (const m of text.matchAll(/\S+/g)) out.push({ start: m.index ?? 0, end: (m.index ?? 0) + m[0].length });
  return out;
}

/** Nom du fichier joint : titre du document (déjà nettoyé par `pdfFileTitle`) + « .pdf ». */
export function pdfAttachmentName(title: string | null | undefined): string {
  const base = Array.from(String(title ?? ""), (c) => (c.charCodeAt(0) < 32 ? " " : c))
    .join("")
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.pdf$/i, "");
  return `${base || "Document"}.pdf`;
}

/**
 * Motif de tirets d'un filet en mm : pointillé = points ronds espacés de deux
 * épaisseurs (rendu de Chrome), tirets = trois épaisseurs pleines, trois vides.
 */
export function dashPattern(dash: PdfLine["dash"], width: number): number[] {
  if (dash === "dotted") return [0, Math.max(width, 0.05) * 2];
  if (dash === "dashed") return [width * 3, width * 3];
  return [];
}

/** Numéro de page : « 1 / 2 » (`BASE_CSS`), « Page 1 sur 2 » sur un contrat (`CONTRACT_CSS`). */
export const pageLabel = (i: number, n: number, contrat = false): string => (contrat ? `Page ${i + 1} sur ${n}` : `${i + 1} / ${n}`);
