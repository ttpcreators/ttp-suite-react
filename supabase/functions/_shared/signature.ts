// ============================================================================
// _shared/signature.ts : poser une signature, des paraphes, une date ou un texte sur un PDF.
// ----------------------------------------------------------------------------
// Utilisé par l'app (src/components/signer-document.tsx) et par le connecteur (outil
// signer_document) : Alfred signe exactement comme l'app. La bibliothèque pdf-lib est passée en
// paramètre (paquet npm dans l'app, « npm: » dans la fonction). Logique pure, testée par
// signature.test.ts. L'original n'est jamais modifié : on rend un nouveau PDF.
// Une signature est un tracé (des points), pas une image : nette à toutes les tailles.
// ============================================================================

/** Un tracé au doigt, rogné : `l` × `h`, épaisseur `e`, une liste [x0, y0, x1, y1…] par trait. */
export type Trace = { l: number; h: number; e: number; traits: number[][] };
export type Genre = "signature" | "paraphe" | "texte";
/**
 * Ce qu'on pose sur une page, en parts de la page telle qu'elle s'affiche (0 à 1, depuis le haut
 * et la gauche). `l` : largeur du tracé ; pour un texte, taille des lettres. `y` : le haut.
 */
export type Tampon = { page: number; genre: Genre; x: number; y: number; l: number; texte?: string };
/** Un bout de ligne : ses mots, sa place (points, depuis le haut ; `y` est la ligne d'écriture), la taille des lettres. */
export type Mot = { t: string; x: number; y: number; l: number; e?: number };
/** Les textes d'une page affichée, ligne par ligne. */
export type PageLue = { l: number; h: number; mots: Mot[] };
/**
 * Le cadre laissé pour signer, en parts de la page (jusqu'à `droite`), et ce que sa légende demande
 * d'écrire avec la signature : « Date et signature, précédées de « Lu et approuvé » ».
 */
export type Cadre = { haut: number; bas: number; droite: number; mention: string; date: boolean };

/** Une page lue par pdf.js, avec la place de chaque texte sur la page affichée (rotation comprise). */
export function lirePage(vue: { width: number; height: number; transform: number[] }, items: unknown[]): PageLue {
  const v = vue.transform;
  const mots: Mot[] = [];
  for (const it of items as { str?: string; transform?: number[]; width?: number }[]) {
    if (!it.str?.trim() || !it.transform) continue;
    const [x, y] = [it.transform[4], it.transform[5]];
    const m = { t: it.str, x: v[0] * x + v[2] * y + v[4], y: v[1] * x + v[3] * y + v[5], l: it.width ?? 0, e: Math.hypot(it.transform[2] ?? 0, it.transform[3] ?? 0) || 10 };
    // Un PDF fait mot par mot (ceux de l'app) : les voisins d'une même ligne se lisent d'un bloc, « Pour TTP Creators ».
    const a = mots[mots.length - 1];
    const vide = a ? m.x - a.x - a.l : 0;
    if (a && Math.abs(m.y - a.y) < m.e * 0.2 && Math.abs(m.e - (a.e ?? 0)) < m.e * 0.2 && vide > -m.e * 0.5 && vide < m.e * 2.2) {
      a.t += (vide > m.e * 0.12 && !/\s$/.test(a.t) && !/^\s/.test(m.t) ? " " : "") + m.t;
      a.l = m.x + m.l - a.x;
    } else mots.push(m);
  }
  return { l: vue.width, h: vue.height, mots };
}

const n2 = (v: number) => Math.round(v * 100) / 100;

/** Le tracé en chemin SVG, arrondi entre les points. `vers` place chaque point (l'identité sinon). */
export function chemin(traits: number[][], vers: (x: number, y: number) => [number, number] = (x, y) => [x, y]): string {
  const p = (x: number, y: number) => vers(x, y).map(n2).join(" ");
  return traits.filter((t) => t.length >= 2).map((t) => {
    // Un point seul (le point d'un i) : un trait minuscule, que le bout rond rend visible.
    if (t.length < 4) return `M ${p(t[0], t[1])} L ${p(t[0] + 0.1, t[1])}`;
    let d = `M ${p(t[0], t[1])}`;
    for (let i = 2; i < t.length - 2; i += 2) d += ` Q ${p(t[i], t[i + 1])} ${p((t[i] + t[i + 2]) / 2, (t[i + 1] + t[i + 3]) / 2)}`;
    return `${d} L ${p(t[t.length - 2], t[t.length - 1])}`;
  }).join(" ");
}

/** Rogne le tracé à l'encre et le ramène à 300 de large au plus. null : rien de tracé (un simple appui). */
export function rogner(traits: number[][], epaisseur: number): Trace | null {
  const xs = traits.flatMap((t) => t.filter((_, i) => i % 2 === 0)), ys = traits.flatMap((t) => t.filter((_, i) => i % 2 === 1));
  if (!xs.length) return null;
  const m = epaisseur / 2;
  const [x0, x1, y0, y1] = [Math.min(...xs) - m, Math.max(...xs) + m, Math.min(...ys) - m, Math.max(...ys) + m];
  if (Math.max(x1 - x0, y1 - y0) < epaisseur * 5) return null;
  const k = 300 / Math.max(x1 - x0, y1 - y0);
  return { l: n2((x1 - x0) * k), h: n2((y1 - y0) * k), e: n2(epaisseur * k), traits: traits.map((t) => t.map((v, i) => n2((v - (i % 2 ? y0 : x0)) * k))) };
}

const nombre = (v: unknown, max: number) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max;
/** Un tracé relu de la base ou de l'appareil : null s'il n'a pas la bonne forme. */
export function lireTrace(v: unknown): Trace | null {
  const t = v as Trace | null;
  if (!t || typeof t !== "object" || !nombre(t.l, 400) || !nombre(t.h, 400) || !nombre(t.e, 60) || !t.l || !t.h || !Array.isArray(t.traits) || !t.traits.length || t.traits.length > 80) return null;
  return t.traits.every((x) => Array.isArray(x) && x.length >= 2 && x.length % 2 === 0 && x.length <= 4000 && x.every((c) => nombre(c, 400))) ? { l: t.l, h: t.h, e: t.e, traits: t.traits } : null;
}

/** Hauteur d'un tampon, en part de la hauteur de page. */
export function hauteur(t: Tampon, page: { l: number; h: number }, trace: Trace | null): number {
  return t.genre === "texte" ? (t.l * page.l * 1.25) / page.h : trace ? (t.l * page.l * trace.h) / trace.l / page.h : 0;
}

const LARGEUR = { signature: 0.26, paraphe: 0.075 } as const;
/** Une largeur qui garde le tracé lisible sans dépasser sa place (une signature haute reste basse). */
function largeur(genre: "signature" | "paraphe", trace: Trace, page: { l: number; h: number }): number {
  const hautMax = genre === "signature" ? 0.075 : 0.032;
  return Math.min(LARGEUR[genre], (hautMax * page.h * trace.l) / trace.h / page.l);
}
const borne = (v: number, max: number) => Math.max(0.01, Math.min(v, max));

const ligneParaphes = (p: PageLue) => p.mots.find((m) => /paraphe|initials/i.test(m.t) && m.t.length < 80 && m.y > p.h * 0.8);
/** Le document laisse la place des initiales en bas de ses pages. */
export const demandeParaphes = (pages: PageLue[]): boolean => pages.some((p) => !!ligneParaphes(p));

/** Un paraphe par page : après « Paraphes : » s'il est écrit en bas (l'agence sur le premier trait, l'autre partie sur le second), sinon en bas à droite. */
export function placesParaphes(pages: PageLue[], trace: Trace, role: "agence" | "createur" = "agence"): Tampon[] {
  return pages.map((p, page) => {
    const l = largeur("paraphe", trace, p);
    const h = hauteur({ page, genre: "paraphe", x: 0, y: 0, l }, p, trace);
    const mot = ligneParaphes(p);
    const traits = mot ? [...mot.t.matchAll(/_{4,}/g)] : [];
    const trait = traits[role === "agence" ? 0 : 1] ?? traits[0];
    let x = 0.94 - l;
    if (mot && trait) {
      // Le milieu du trait, d'après la place des lettres : une espace compte pour une demi-lettre.
      const poids = (t: string) => [...t].reduce((n, c) => n + (/[\s:]/.test(c) ? 0.5 : 1), 0);
      x = (mot.x + (mot.l * (poids(mot.t.slice(0, trait.index)) + trait[0].length / 2)) / poids(mot.t.trimEnd())) / p.l - l / 2;
    } else if (mot) x = (mot.x + (mot.t.length > 14 ? mot.l * 0.45 : mot.l + 6)) / p.l;
    const y = mot ? mot.y / p.h - h * 0.85 : 0.955 - h;
    return { page, genre: "paraphe", x: borne(x, 0.99 - l), y: borne(y, 0.99 - h), l };
  });
}

const OU_SIGNER = /signature|lu et approuv|read and approved|bon pour accord|^(Pour|POUR|For|FOR) [^.;]+$|signed by|sign here|signer ici/i;
const AGENCE = /agence|agency|ttp/i;
const lettres = (m: Mot) => m.e ?? 10;
/** « Fait à Lyon, le …………… » resté vide (le créateur signe avant l'agence) : chacun date alors sa signature. */
const DATE_VIDE = /^\s*fait à .*\ble\s?(?:…{2,}|[._]{5,})/i;

/**
 * Le vide laissé pour signer sous le nom de la partie, jusqu'à la légende du cadre (la sienne, ou celle
 * du cadre d'à côté). Pas de cadre : la dernière ligne sous laquelle il reste de la place.
 */
function sousLeNom(p: PageLue, nom: Mot): { sous: Mot; cadre: Cadre | null } | null {
  const dessous = p.mots.filter((m) => m.y > nom.y + 1 && m.y < nom.y + p.h * 0.3).sort((a, b) => a.y - b.y || a.x - b.x);
  const colonne = (m: Mot) => m.x < nom.x + p.l * 0.2 && m.x + m.l > nom.x - 4;
  let sous = nom;
  for (const m of dessous) {
    const legende = OU_SIGNER.test(m.t.trim());
    if (!colonne(m) && !legende) continue;
    const haut = sous.y + lettres(sous) * 0.7, bas = m.y - lettres(m) * 2;
    if (bas - haut >= p.h * 0.045) {
      if (bas - haut > p.h * 0.14) return { sous, cadre: null };
      // Sa propre légende se lit en entier, même sur plusieurs lignes ; celle d'à côté ne lui demande rien.
      const sienne = dessous.find((x) => colonne(x) && Math.abs(x.y - m.y) < lettres(m));
      const texte = sienne ? dessous.filter((x) => Math.abs(x.x - sienne.x) < 4 && x.y >= sienne.y && x.y < sienne.y + lettres(m) * 3.5).map((x) => x.t.trim()).join(" ") : "";
      const voisin = Math.min(...p.mots.filter((x) => x.x > nom.x + nom.l && Math.abs(x.y - nom.y) < 3).map((x) => x.x), p.l * 0.95);
      return { sous, cadre: { haut: haut / p.h, bas: bas / p.h, droite: (voisin - 8) / p.l, mention: /lu et approuv/i.test(texte) ? "Lu et approuvé" : /read and approved/i.test(texte) ? "Read and approved" : "", date: /\bdate\b/i.test(texte) || p.mots.some((x) => DATE_VIDE.test(x.t)) } };
    }
    if (colonne(m)) sous = m;
  }
  return sous.y < p.h * 0.88 ? { sous, cadre: null } : null;
}

/**
 * Où signer : dans le cadre ou sous la mention qui le demande, en partant de la fin du document. `role`
 * départage deux signataires côte à côte (« L'Agence » et « Le Talent »), `signataire` est le nom du
 * créateur (« Pour Léna Essai »). Rien d'écrit : bas de la dernière page.
 */
export function placeSignature(pages: PageLue[], trace: Trace, role: "agence" | "createur" = "agence", signataire = ""): Tampon & { cadre?: Cadre } {
  const nomPropre = signataire.trim().toLowerCase();
  const moi = (t: string) => (role === "agence" ? AGENCE.test(t) : !AGENCE.test(t) && (/talent|cr[ée]at|influenc|creator/i.test(t) || (nomPropre.length > 2 && t.toLowerCase().includes(nomPropre))));
  for (let page = pages.length - 1; page >= 0; page--) {
    const p = pages[page];
    const courts = p.mots.filter((m) => m.t.trim().length > 2 && m.t.trim().length <= 60);
    const appels = courts.filter((m) => OU_SIGNER.test(m.t.trim()));
    if (!appels.length) continue;
    // Le nom de la partie : celui qui est lui-même une mention (« Pour l'Agence »), sinon le plus proche d'une mention ; à égalité, le plus bas.
    const loin = (m: Mot) => Math.min(...appels.map((a) => Math.hypot(a.x - m.x, a.y - m.y)));
    const noms = courts.filter((m) => moi(m.t) && appels.some((a) => Math.abs(a.y - m.y) < p.h * 0.12));
    const nom = noms.length ? noms.reduce((a, b) => (loin(b) < loin(a) - 1 || (loin(b) < loin(a) + 1 && b.y >= a.y) ? b : a)) : appels.reduce((a, b) => (b.y >= a.y ? b : a));
    const l = largeur("signature", trace, p);
    const h = hauteur({ page, genre: "signature", x: 0, y: 0, l }, p, trace);
    const place = sousLeNom(p, nom);
    const cadre = place?.cadre;
    const x = borne(nom.x / p.l, 0.99 - l);
    if (cadre) {
      // Posée sur le trait du cadre, réduite s'il est bas.
      const k = Math.min(1, (cadre.bas - cadre.haut) / h);
      return { page, genre: "signature", x, y: cadre.bas - h * k, l: l * k, cadre };
    }
    return { page, genre: "signature", x, y: borne((place?.sous ?? nom).y / p.h + 0.012, 0.99 - h), l };
  }
  const page = Math.max(0, pages.length - 1), p = pages[page] ?? { l: 595, h: 842, mots: [] };
  const l = largeur("signature", trace, p);
  const h = hauteur({ page, genre: "signature", x: 0, y: 0, l }, p, trace);
  return { page, genre: "signature", ...placeLibre(p, l, h), l };
}

/** Un endroit sans texte dans le bas de la page, à droite puis à gauche ; page pleine : en bas à droite. */
function placeLibre(p: PageLue, l: number, h: number): { x: number; y: number } {
  const marge = 0.008;
  const libre = (x: number, y: number) =>
    p.mots.every((m) => {
      const haut = m.y / p.h - 0.014, bas = m.y / p.h + 0.004;
      return bas < y - marge || haut > y + h + marge || (m.x + m.l) / p.l < x - marge || m.x / p.l > x + l + marge;
    });
  const essais = [0.8, 0.82, 0.84, 0.86, 0.78, 0.76, 0.74, 0.72, 0.7, 0.88, 0.67, 0.64, 0.61, 0.58, 0.55, 0.52, 0.5];
  for (const y of essais) for (const x of [0.92 - l, 0.5 - l / 2, 0.1]) if (y + h < 0.97 && libre(x, y)) return { x, y };
  return { x: 0.92 - l, y: 0.8 };
}

/** La mention qui a donné sa place à la signature, pour la dire en toutes lettres (« Pour L'Agence »), ou "". */
export function motVoisin(p: PageLue, t: Tampon): string {
  const pres = p.mots.filter((m) => m.t.trim().length > 2 && m.y / p.h <= t.y + 0.01 && m.y / p.h > t.y - 0.09 && m.x / p.l < t.x + t.l && (m.x + m.l) / p.l > t.x - 0.02);
  return pres.length ? pres.reduce((a, b) => (b.y >= a.y ? b : a)).t.trim().slice(0, 80) : "";
}

/**
 * La date et la mention écrites avec la signature. Dans un cadre : sur une ligne en haut (« Lu et approuvé,
 * le 29 décembre 2026 »), la signature dessous, sur le trait. Sinon la mention au-dessus (la signature
 * descend) et la date dessous.
 */
export function avecTextes({ cadre, ...s }: Tampon & { cadre?: Cadre }, page: PageLue, trace: Trace, o: { mention?: string; date?: string }): Tampon[] {
  if (!o.mention && !o.date) return [s];
  if (cadre) {
    const texte = o.mention && o.date ? `${o.mention}, ${o.date.charAt(0).toLowerCase()}${o.date.slice(1)}` : o.mention || o.date || "";
    const l = Math.min(0.0145, (cadre.droite - s.x) / (texte.length * 0.52));
    const libre = cadre.bas - cadre.haut - hauteur({ ...s, genre: "texte", l }, page, null) - 0.002;
    const h = hauteur(s, page, trace);
    if (libre >= Math.min(h, 0.032)) {
      const k = Math.min(1, libre / h);
      return [{ page: s.page, genre: "texte", x: s.x, y: cadre.haut, l, texte }, { ...s, l: s.l * k, y: cadre.bas - h * k }];
    }
  }
  const taille = Math.min(0.018, 11 / page.l);
  const ligne = hauteur({ ...s, genre: "texte", l: taille }, page, null) + 0.004;
  const haut = o.mention ? ligne : 0;
  const total = haut + hauteur(s, page, trace) + (o.date ? ligne : 0);
  const y = Math.min(s.y, 0.985 - total);
  return [
    ...(o.mention ? [{ page: s.page, genre: "texte" as const, x: s.x, y, l: taille, texte: o.mention }] : []),
    { ...s, y: y + haut },
    ...(o.date ? [{ page: s.page, genre: "texte" as const, x: s.x, y: y + haut + hauteur(s, page, trace) + 0.004, l: taille, texte: o.date }] : []),
  ];
}

/** « Le 29 décembre 2026 », ou « 29 December 2026 » sur un document en anglais. */
export function dateDuJour(anglais = false, le = new Date()): string {
  const d = new Intl.DateTimeFormat(anglais ? "en-GB" : "fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" }).format(le);
  return anglais ? d : `Le ${d}`;
}

/** « Contrat Velta.pdf » → « Contrat Velta (signé).pdf », une seule fois. */
export function nomSigne(nom: string): string {
  const base = String(nom ?? "").trim().replace(/\.(pdf|html?|png|jpe?g|webp)$/i, "").replace(/\s*\(signé\)$/i, "").slice(0, 160) || "Document";
  return `${base} (signé).pdf`;
}

/** Le PDF porte déjà une signature électronique (DocuSign, Yousign…) : le modifier l'annulerait. */
export function dejaCertifie(octets: Uint8Array): boolean {
  const mot = [47, 66, 121, 116, 101, 82, 97, 110, 103, 101]; // /ByteRange
  for (let i = octets.indexOf(47); i >= 0; i = octets.indexOf(47, i + 1)) if (mot.every((c, k) => octets[i + k] === c)) return true;
  return false;
}

/** Ce qui sert de pdf-lib ici (même objet dans le navigateur et dans la fonction). */
// deno-lint-ignore no-explicit-any
export type PdfLib = any;

/** Lettres que la police du PDF ne connaît pas (emoji, guillemets rares) : retirées plutôt que de tout faire échouer. */
// deno-lint-ignore no-control-regex
const ecrivable = (s: string) => s.replace(/[\u00a0\u202f]/g, " ").replace(/’/g, "'").replace(/[^\u0020-\u007e\u00a1-\u00ff€œŒ–—]/g, "");

/**
 * Pose les tampons et rend le nouveau PDF. Tient compte des pages tournées et rognées : ce qu'on
 * voit à l'écran est ce qui sort. Erreurs : « protege » (mot de passe), « illisible », « rien ».
 */
export async function tamponner(lib: PdfLib, octets: Uint8Array, tampons: Tampon[], traces: { signature?: Trace | null; paraphe?: Trace | null }): Promise<Uint8Array> {
  let doc;
  try {
    doc = await lib.PDFDocument.load(octets, { updateMetadata: false });
  } catch (e) {
    throw new Error(/encrypt/i.test(String((e as Error)?.message)) ? "protege" : "illisible");
  }
  const pages = doc.getPages();
  const encre = lib.rgb(0.05, 0.07, 0.24);
  let police: { widthOfTextAtSize: (t: string, n: number) => number } | null = null;
  let poses = 0;
  for (const t of tampons) {
    const page = pages[t.page];
    if (!page) continue;
    const c = page.getCropBox();
    const angle = ((page.getRotation().angle % 360) + 360) % 360;
    const droit = angle % 180 === 0;
    const P = { l: droit ? c.width : c.height, h: droit ? c.height : c.width };
    // D'un point de la page affichée (depuis le haut) à un point du PDF (depuis le bas).
    const vers = (x: number, y: number): [number, number] =>
      angle === 90 ? [c.x + y, c.y + x] : angle === 180 ? [c.x + c.width - x, c.y + y] : angle === 270 ? [c.x + c.width - y, c.y + c.height - x] : [c.x + x, c.y + c.height - y];
    if (t.genre === "texte") {
      const texte = ecrivable(t.texte ?? "").trim();
      if (!texte) continue;
      police ??= await doc.embedFont(lib.StandardFonts.Helvetica);
      const taille = t.l * P.l;
      const [x, y] = vers(t.x * P.l, t.y * P.h + taille);
      page.drawText(texte, { x, y, size: taille, font: police, color: encre, rotate: lib.degrees(angle) });
    } else {
      const trace = traces[t.genre];
      if (!trace) continue;
      const k = (t.l * P.l) / trace.l;
      const d = chemin(trace.traits, (x, y) => {
        const [X, Y] = vers(t.x * P.l + x * k, t.y * P.h + y * k);
        return [X, -Y]; // pdf-lib retourne l'axe vertical d'un chemin SVG
      });
      page.drawSvgPath(d, { x: 0, y: 0, borderColor: encre, borderWidth: trace.e * k, borderLineCap: lib.LineCapStyle.Round });
    }
    poses++;
  }
  if (!poses) throw new Error("rien");
  doc.setModificationDate(new Date());
  return await doc.save();
}

/** Une photo (JPEG ou PNG) devient un PDF d'une page A4 au plus, pour être signée comme le reste. */
export async function imageEnPdf(lib: PdfLib, octets: Uint8Array): Promise<Uint8Array> {
  const doc = await lib.PDFDocument.create();
  const png = octets[0] === 0x89 && octets[1] === 0x50;
  const img = png ? await doc.embedPng(octets) : await doc.embedJpg(octets);
  const k = Math.min(595 / img.width, 842 / img.height);
  const page = doc.addPage([img.width * k, img.height * k]);
  page.drawImage(img, { x: 0, y: 0, width: img.width * k, height: img.height * k });
  return await doc.save();
}
