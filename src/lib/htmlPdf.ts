import type { jsPDF as JsPdf } from "jspdf";
import { CONTRACT_CSS, appAssetUrl, livreFace } from "@/lib/pdfDoc";
import type { OutAttachment } from "@/lib/mailSend";
import {
  PARAPHES,
  PDF_FONT_FILES,
  PDF_PAGE,
  PDF_PAGE_CONTRAT,
  POLICE_LIVRE,
  applyTextTransform,
  dashPattern,
  estContrat,
  finDeLigne,
  lignesSolidaires,
  pageLabel,
  paginate,
  parseCssColor,
  pdfAttachmentName,
  pdfContentHeight,
  pdfContentWidth,
  pdfFontKey,
  placeImage,
  pxToMm,
  pxToPt,
  splitWords,
  type PdfFontKey,
  type PdfOp,
  type PdfPage,
  type Rgb,
  type Span,
} from "@/lib/pdfLayout";

/*
 * Un document de l'app (facture, devis, contrat) en VRAI fichier PDF, prêt à joindre à un mail
 * ou à signer.
 *
 * Le HTML est exactement celui de l'impression (« Enregistrer en PDF ») : il est mis en
 * page par le navigateur dans un iframe caché, à la largeur d'une page A4 imprimée, avec
 * les mêmes polices. On relève la position de chaque mot, de chaque filet et du logo, puis
 * jsPDF (chargé à la demande) écrit le fichier : texte sélectionnable, polices embarquées,
 * pages A4 numérotées comme à l'impression. Rien n'est recalculé : le PDF reprend le texte
 * affiché, au caractère près. Un contrat garde ses marges, ses mots coupés en fin de ligne, ses
 * tirets, « Paraphes » et « Page 1 sur 6 » en bas de page.
 *
 * Rendu : texte (souligné compris), filets (pleins, pointillés, tirets), cadres et fonds, images
 * de la même origine (logo, signature), textes posés en CSS (`::before`, `::after`). Non rendus :
 * SVG en ligne, en-tête de tableau répété sur chaque page. Les lettres sont posées sans crénage
 * (jsPDF ne le gère pas).
 */

/** Délai max de fabrication (chargement de jsPDF et des polices compris). */
const TIMEOUT_MS = 25_000;

/**
 * Mise en page du relevé : ce que l'impression change par rapport à l'écran (`@media print`
 * de `BASE_CSS`), et des lettres posées à leur chasse exacte (sans crénage, ligatures ni
 * chiffres tabulaires, que jsPDF ne sait pas rendre) : chaque mot du PDF a alors exactement
 * la largeur mesurée par le navigateur.
 */
const PRINT_LIKE_CSS =
  ".wrap{max-width:none!important;margin:0!important;padding:0!important}" +
  "html{-webkit-text-size-adjust:100%;text-size-adjust:100%}" +
  "*,*::before,*::after{font-kerning:none!important;font-variant-ligatures:none!important;font-variant-numeric:normal!important;font-feature-settings:normal!important}";

function withCss(html: string, css: string): string {
  const tag = `<style>${css}</style>`;
  return /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${tag}</head>`) : tag + html;
}

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

// ── Chargements à la demande (gardés pour les fois suivantes) ───────────────
let jsPdfMod: Promise<typeof import("jspdf")> | null = null;
function loadJsPdf() {
  jsPdfMod ??= import("jspdf").catch((e) => {
    jsPdfMod = null;
    throw e;
  });
  return jsPdfMod;
}
const fontsMod = new Map<PdfFontKey, Promise<string>>();
function loadFont(key: PdfFontKey): Promise<string> {
  let p = fontsMod.get(key);
  if (!p) {
    p = (async () => {
      const res = await fetch(appAssetUrl(PDF_FONT_FILES[key]));
      if (!res.ok) throw new Error(`police ${PDF_FONT_FILES[key]} : ${res.status}`);
      return toBase64(await res.arrayBuffer());
    })().catch((e) => {
      fontsMod.delete(key);
      throw e;
    });
    fontsMod.set(key, p);
  }
  return p;
}

// ── Mise en page dans un iframe caché ───────────────────────────────────────
function openFrame(html: string, page: PdfPage): Promise<HTMLIFrameElement> {
  return new Promise((resolve, reject) => {
    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.tabIndex = -1;
    // Comme `printHtml` : aucun script du document ne s'exécute, polices et images lues depuis l'app.
    iframe.setAttribute("sandbox", "allow-same-origin");
    iframe.style.cssText = `position:fixed;left:-10000px;top:0;width:${pdfContentWidth(page)}mm;height:${page.height}mm;border:0;opacity:0;pointer-events:none`;
    iframe.onload = () => resolve(iframe);
    iframe.onerror = () => reject(new Error("iframe"));
    // Un contrat rangé avant le 30 décembre 2026 demande une police de l'appareil, qu'un PDF ne peut pas
    // emporter : il prend la mise en page d'aujourd'hui (mêmes classes, même texte).
    const ancien = page === PDF_PAGE_CONTRAT && !html.includes(`font-family:"${POLICE_LIVRE}"`);
    iframe.srcdoc = withCss(html, (ancien ? livreFace() + CONTRACT_CSS : "") + PRINT_LIKE_CSS);
    document.body.appendChild(iframe);
  });
}

/** Polices déclarées par le document (`@font-face`) ; liste vide si le navigateur ne sait pas les lister. */
function fontsOf(doc: Document): FontFace[] {
  try {
    return doc.fonts ? Array.from(doc.fonts) : [];
  } catch {
    return [];
  }
}

/** Attend les polices du document (Instrument Serif et Sans) et ses images. 6 s au plus. */
async function settle(doc: Document): Promise<void> {
  const fonts = doc.fonts ? Promise.all(fontsOf(doc).map((f) => f.load().catch(() => undefined))).then(() => doc.fonts.ready) : Promise.resolve();
  const images = Array.from(doc.images).map((img) =>
    img.complete ? Promise.resolve() : new Promise<void>((r) => { img.onload = img.onerror = () => r(); }),
  );
  await Promise.race([Promise.all([fonts, ...images]), new Promise((r) => setTimeout(r, 6000))]);
}

const COPIES = [
  "position", "left", "right", "top", "bottom", "display", "color", "font-family", "font-size", "font-weight", "font-style", "line-height",
  "letter-spacing", "text-transform", "margin-left", "margin-right", "margin-top", "margin-bottom", "padding-left", "padding-right",
];
/** Un tiret ou une puce posés en CSS deviennent de vrais éléments, au même endroit : le relevé ne lit que ceux-là. */
function materialiser(doc: Document, win: Window): void {
  const faits: { el: Element; ou: "before" | "after"; span: HTMLElement }[] = [];
  for (const el of Array.from(doc.body.querySelectorAll("*"))) {
    for (const ou of ["before", "after"] as const) {
      const cs = win.getComputedStyle(el, `::${ou}`);
      const texte = /^"((?:[^"\\]|\\.)+)"$/.exec(cs.content || "")?.[1];
      if (!texte?.trim() || cs.display === "none") continue;
      const span = doc.createElement("span");
      span.textContent = texte.replace(/\\(.)/g, "$1");
      for (const p of COPIES) span.style.setProperty(p, cs.getPropertyValue(p));
      faits.push({ el, ou, span });
    }
  }
  if (!faits.length) return;
  const style = doc.createElement("style");
  style.textContent = "[data-pdf-before]::before,[data-pdf-after]::after{content:none!important}";
  doc.head.append(style);
  for (const f of faits) {
    f.el.setAttribute(`data-pdf-${f.ou}`, "");
    if (f.ou === "before") f.el.prepend(f.span);
    else f.el.append(f.span);
  }
}

type Measure = {
  ops: PdfOp[];
  /** Blocs `break-inside: avoid` et lignes de tableau, à ne pas couper entre deux pages. */
  keep: Span[];
  /** `<title>` du document : nom du fichier (`pdfFileTitle`). */
  title: string;
};

/** Écart haut de la boîte du texte → ligne de base, en fraction de la taille de police. */
function baselineProbe(doc: Document) {
  const cache = new Map<string, number>();
  return (cs: CSSStyleDeclaration): number => {
    const key = `${cs.fontFamily}|${cs.fontWeight}|${cs.fontStyle}`;
    const hit = cache.get(key);
    if (hit != null) return hit;
    const box = doc.createElement("div");
    box.style.cssText = `position:absolute;left:0;top:0;white-space:nowrap;line-height:normal;font-size:100px;letter-spacing:0;font-family:${cs.fontFamily};font-weight:${cs.fontWeight};font-style:${cs.fontStyle}`;
    const text = doc.createTextNode("Hg");
    const mark = doc.createElement("span");
    mark.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline";
    box.append(text, mark);
    doc.body.appendChild(box);
    const r = doc.createRange();
    r.selectNodeContents(text);
    const top = r.getBoundingClientRect().top;
    const base = mark.getBoundingClientRect().top;
    box.remove();
    const ratio = base > top ? (base - top) / 100 : 0.8;
    cache.set(key, ratio);
    return ratio;
  };
}

function imageDataUrl(img: HTMLImageElement, wPx: number, hPx: number, fit: string, position: string): string | null {
  try {
    if (!img.naturalWidth || !img.naturalHeight) return null;
    // Assez net pour l'impression (environ 300 dpi), sans alourdir le fichier. Un dessin (signature) l'est toujours.
    const scale = /^data:image\/svg/.test(img.src) ? 4 : Math.min(4, Math.max(1, img.naturalWidth / Math.max(1, wPx)));
    const p = placeImage({ l: wPx, h: hPx }, { l: img.naturalWidth, h: img.naturalHeight }, fit, position);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(wPx * scale));
    canvas.height = Math.max(1, Math.round(hPx * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, p.x * canvas.width, p.y * canvas.height, p.l * canvas.width, p.h * canvas.height);
    return canvas.toDataURL("image/png");
  } catch {
    return null; // image d'une autre origine : ignorée
  }
}

function measure(doc: Document, win: Window): Measure {
  const ops: PdfOp[] = [];
  const keep: Span[] = [];
  const baseline = baselineProbe(doc);
  const range = doc.createRange();
  const sy = win.scrollY || 0;
  const sx = win.scrollX || 0;
  const X = (px: number) => pxToMm(px + sx);
  const Y = (px: number) => pxToMm(px + sy);

  const textOps = (node: Text, cs: CSSStyleDeclaration) => {
    const raw = node.data;
    if (!raw.trim()) return;
    const color = parseCssColor(cs.color);
    if (!color || color.a === 0) return;
    const sizePx = parseFloat(cs.fontSize) || 16;
    const font = pdfFontKey(cs.fontFamily, cs.fontWeight, cs.fontStyle);
    const ls = cs.letterSpacing === "normal" ? 0 : parseFloat(cs.letterSpacing) || 0;
    const ratio = baseline(cs);
    const push = (text: string, rect: DOMRect) => {
      const shown = applyTextTransform(text, cs.textTransform).trimEnd() + (/\s$/.test(text) ? " " : "");
      if (!shown.trim()) return;
      ops.push({
        kind: "text",
        x: X(rect.left),
        y: Y(rect.top + ratio * sizePx),
        top: Y(rect.top),
        bottom: Y(rect.bottom),
        text: shown,
        font,
        size: pxToPt(sizePx),
        color: color.rgb,
        charSpace: pxToMm(ls),
      });
    };
    for (const w of splitWords(raw)) {
      range.setStart(node, w.start);
      range.setEnd(node, w.end);
      const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
      if (!rects.length) continue;
      // Espace qui suit le mot : écrit avec lui (invisible), pour un copier-coller lisible.
      const space = /\s/.test(raw[w.end] ?? "") ? " " : "";
      if (rects.length === 1) {
        push(raw.slice(w.start, w.end).replace(/\u00ad/g, "") + space, rects[0]);
        continue;
      }
      // Mot coupé sur deux lignes (rare) : lettre par lettre, regroupées par ligne.
      let run = "";
      let first: DOMRect | null = null;
      for (let i = w.start; i < w.end; i++) {
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        // Première lettre après la coupure : le navigateur donne aussi le bout de la ligne d'avant.
        const r = Array.from(range.getClientRects()).findLast((x) => x.height > 0);
        if (!r) continue;
        if (first && Math.abs(r.top - first.top) > 1) {
          push(finDeLigne(run, raw.slice(i, w.end)), first);
          run = "";
          first = null;
        }
        if (!first) first = r;
        run += raw[i];
      }
      if (first && run) push(run.replace(/\u00ad/g, "") + space, first);
    }
  };

  /** Les lignes de texte d'un élément (haut et bas de chacune), dans l'ordre. */
  const lignesDe = (el: Element): { top: number; bottom: number; left: number; right: number }[] => {
    range.selectNodeContents(el);
    const lignes: { top: number; bottom: number; left: number; right: number }[] = [];
    for (const r of Array.from(range.getClientRects())) {
      if (r.width <= 0 || r.height <= 0) continue;
      const l = lignes.find((x) => r.top < x.bottom - 1 && r.bottom > x.top + 1);
      if (l) Object.assign(l, { top: Math.min(l.top, r.top), bottom: Math.max(l.bottom, r.bottom), left: Math.min(l.left, r.left), right: Math.max(l.right, r.right) });
      else lignes.push({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
    }
    return lignes.sort((a, b) => a.top - b.top);
  };

  const walk = (el: Element) => {
    const cs = win.getComputedStyle(el);
    if (cs.display === "none") return;
    const visible = cs.visibility !== "hidden" && cs.visibility !== "collapse";
    const tag = el.tagName.toUpperCase();
    if (["SCRIPT", "STYLE", "HEAD", "TITLE", "META", "LINK", "TEMPLATE"].includes(tag)) return;
    const r = el.getBoundingClientRect();
    const isRoot = el === doc.documentElement || el === doc.body;

    if (!isRoot && (cs.breakInside === "avoid" || cs.getPropertyValue("page-break-inside") === "avoid" || tag === "TR") && r.height > 0)
      keep.push({ top: Y(r.top), bottom: Y(r.bottom) });
    // Titre de section (`break-after: avoid`) : jamais seul en bas de page. Il reste avec le
    // début de ce qui le suit, et avec le filet de sa section s'il en est le premier élément.
    const next = el.nextElementSibling;
    if (!isRoot && next && (cs.breakAfter === "avoid" || cs.getPropertyValue("page-break-after") === "avoid") && r.height > 0) {
      const parent = el.parentElement;
      const top = parent && parent.firstElementChild === el && parent !== doc.body ? parent.getBoundingClientRect().top : r.top;
      keep.push({ top: Y(top), bottom: Y(next.getBoundingClientRect().top) + 1 });
    }

    // Un paragraphe ne laisse jamais une ligne seule de l'autre côté d'un saut de page.
    if (!isRoot && /^(block|list-item)$/.test(cs.display) && Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n as Text).data.trim()))
      keep.push(...lignesSolidaires(lignesDe(el).map((l) => ({ top: Y(l.top), bottom: Y(l.bottom) })), parseInt(cs.orphans, 10) || 2, parseInt(cs.widows, 10) || 2));

    if (visible && !isRoot && r.width > 0 && r.height > 0 && /underline/.test(cs.textDecorationLine || cs.textDecoration || "") && el.textContent?.trim()) {
      const color = parseCssColor(cs.textDecorationColor) ?? parseCssColor(cs.color);
      const px = parseFloat(cs.fontSize) || 16;
      const width = pxToMm(parseFloat(cs.textDecorationThickness) || px / 18);
      const ecart = parseFloat(cs.textUnderlineOffset) || px * 0.1;
      if (color)
        for (const l of lignesDe(el)) {
          const y = Y(l.top + baseline(cs) * px + ecart) + width / 2;
          ops.push({ kind: "line", x1: X(l.left), y1: y, x2: X(l.right), y2: y, width, color: color.rgb, dash: "solid" });
        }
    }

    if (visible && !isRoot && r.width > 0 && r.height > 0) {
      const radius = pxToMm(parseFloat(cs.borderTopLeftRadius) || 0);
      const bg = parseCssColor(cs.backgroundColor);
      if (bg && bg.a > 0) ops.push({ kind: "box", x: X(r.left), y: Y(r.top), w: pxToMm(r.width), h: pxToMm(r.height), radius, fill: bg.rgb });

      const side = (s: "Top" | "Right" | "Bottom" | "Left") => {
        const width = parseFloat(cs.getPropertyValue(`border-${s.toLowerCase()}-width`)) || 0;
        const style = cs.getPropertyValue(`border-${s.toLowerCase()}-style`);
        const color = parseCssColor(cs.getPropertyValue(`border-${s.toLowerCase()}-color`));
        return width > 0 && style !== "none" && style !== "hidden" && color && color.a > 0 ? { width, style, color: color.rgb } : null;
      };
      const sides = { Top: side("Top"), Right: side("Right"), Bottom: side("Bottom"), Left: side("Left") };
      const all = [sides.Top, sides.Right, sides.Bottom, sides.Left];
      const same = all.every((s) => s && s.width === all[0]?.width && s.style === all[0]?.style && s.color.join() === all[0]?.color.join());
      if (same && radius > 0 && sides.Top) {
        // Cadre arrondi (cases de signature du devis).
        const w = pxToMm(sides.Top.width);
        ops.push({ kind: "box", x: X(r.left) + w / 2, y: Y(r.top) + w / 2, w: pxToMm(r.width) - w, h: pxToMm(r.height) - w, radius: Math.max(0, radius - w / 2), stroke: sides.Top.color, lineWidth: w });
      } else {
        const dash = (style: string) => (style === "dotted" ? "dotted" : style === "dashed" ? "dashed" : "solid") as "dotted" | "dashed" | "solid";
        if (sides.Top) {
          const w = pxToMm(sides.Top.width);
          ops.push({ kind: "line", x1: X(r.left), y1: Y(r.top) + w / 2, x2: X(r.right), y2: Y(r.top) + w / 2, width: w, color: sides.Top.color, dash: dash(sides.Top.style) });
        }
        if (sides.Bottom) {
          const w = pxToMm(sides.Bottom.width);
          ops.push({ kind: "line", x1: X(r.left), y1: Y(r.bottom) - w / 2, x2: X(r.right), y2: Y(r.bottom) - w / 2, width: w, color: sides.Bottom.color, dash: dash(sides.Bottom.style) });
        }
        if (sides.Left) {
          const w = pxToMm(sides.Left.width);
          ops.push({ kind: "line", x1: X(r.left) + w / 2, y1: Y(r.top), x2: X(r.left) + w / 2, y2: Y(r.bottom), width: w, color: sides.Left.color, dash: dash(sides.Left.style) });
        }
        if (sides.Right) {
          const w = pxToMm(sides.Right.width);
          ops.push({ kind: "line", x1: X(r.right) - w / 2, y1: Y(r.top), x2: X(r.right) - w / 2, y2: Y(r.bottom), width: w, color: sides.Right.color, dash: dash(sides.Right.style) });
        }
      }

      if (tag === "IMG") {
        const dataUrl = imageDataUrl(el as HTMLImageElement, r.width, r.height, cs.objectFit, cs.objectPosition);
        if (dataUrl) ops.push({ kind: "image", x: X(r.left), y: Y(r.top), w: pxToMm(r.width), h: pxToMm(r.height), radius, dataUrl });
      }
    }

    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === 3) {
        if (visible) textOps(child as Text, cs);
      } else if (child.nodeType === 1) walk(child as Element);
    }
  };

  walk(doc.documentElement);
  return { ops, keep, title: (doc.title || "").trim() };
}

// ── Écriture du PDF ─────────────────────────────────────────────────────────
type Glyphs = { has: (font: PdfFontKey, ch: string) => boolean };

/** Lecture prudente de la table des caractères de jsPDF (en cas de doute : « présent »). */
function glyphChecker(pdf: JsPdf, names: Record<PdfFontKey, string>): Glyphs {
  const maps = new Map<PdfFontKey, Record<number, number> | null>();
  const mapOf = (font: PdfFontKey) => {
    if (!maps.has(font)) {
      try {
        pdf.setFont(names[font], "normal");
        const meta = (pdf.getFont() as unknown as { metadata?: { cmap?: { unicode?: { codeMap?: Record<number, number> } } } }).metadata;
        maps.set(font, meta?.cmap?.unicode?.codeMap ?? null);
      } catch {
        maps.set(font, null);
      }
    }
    return maps.get(font) ?? null;
  };
  return {
    has(font, ch) {
      const map = mapOf(font);
      if (!map) return true;
      const cp = ch.codePointAt(0) ?? 0;
      return !!map[cp];
    },
  };
}

/** Découpe un mot en morceaux dessinables : police d'origine, sinon Instrument Sans (plus de caractères). */
function runsFor(text: string, font: PdfFontKey, glyphs: Glyphs): { text: string; font: PdfFontKey }[] {
  const out: { text: string; font: PdfFontKey }[] = [];
  for (const ch of Array.from(text)) {
    const f = glyphs.has(font, ch) ? font : glyphs.has("sans", ch) ? "sans" : null;
    if (!f) continue; // ni l'une ni l'autre (emoji…) : laissé de côté plutôt qu'un carré vide
    const last = out[out.length - 1];
    if (last && last.font === f) last.text += ch;
    else out.push({ text: ch, font: f });
  }
  return out;
}

function draw(pdf: JsPdf, pages: PdfOp[][], names: Record<PdfFontKey, string>, page: PdfPage) {
  const glyphs = glyphChecker(pdf, names);
  const ox = page.left;
  const oy = page.top;
  const contrat = page === PDF_PAGE_CONTRAT;
  pages.forEach((ops, i) => {
    if (i > 0) pdf.addPage("a4", "portrait");
    for (const op of ops) {
      if (op.kind === "text") {
        let x = ox + op.x;
        for (const run of runsFor(op.text, op.font, glyphs)) {
          pdf.setFont(names[run.font], "normal");
          pdf.setFontSize(op.size);
          pdf.setTextColor(op.color[0], op.color[1], op.color[2]);
          pdf.text(run.text, x, oy + op.y, { baseline: "alphabetic", charSpace: op.charSpace });
          x += pdf.getTextWidth(run.text) + op.charSpace * Array.from(run.text).length;
        }
      } else if (op.kind === "line") {
        pdf.setDrawColor(op.color[0], op.color[1], op.color[2]);
        pdf.setLineWidth(op.width);
        pdf.setLineCap(op.dash === "dotted" ? "round" : "butt");
        pdf.setLineDashPattern(dashPattern(op.dash, op.width), 0);
        pdf.line(ox + op.x1, oy + op.y1, ox + op.x2, oy + op.y2);
        pdf.setLineDashPattern([], 0);
        pdf.setLineCap("butt");
      } else if (op.kind === "box") {
        if (op.fill) pdf.setFillColor(op.fill[0], op.fill[1], op.fill[2]);
        if (op.stroke) {
          pdf.setDrawColor(op.stroke[0], op.stroke[1], op.stroke[2]);
          pdf.setLineWidth(op.lineWidth ?? 0.2);
        }
        const style = op.fill && op.stroke ? "FD" : op.fill ? "F" : "S";
        if (op.radius > 0) pdf.roundedRect(ox + op.x, oy + op.y, op.w, op.h, op.radius, op.radius, style);
        else pdf.rect(ox + op.x, oy + op.y, op.w, op.h, style);
      } else if (op.kind === "image") {
        const r = Math.min(op.radius, op.w / 2, op.h / 2);
        if (r > 0) {
          pdf.saveGraphicsState();
          pdf.roundedRect(ox + op.x, oy + op.y, op.w, op.h, r, r, null);
          pdf.clip();
          pdf.discardPath();
        }
        pdf.addImage(op.dataUrl, "PNG", ox + op.x, oy + op.y, op.w, op.h, undefined, "FAST");
        if (r > 0) pdf.restoreGraphicsState();
      }
    }
    // Bas de page en marge, comme à l'impression : le numéro à droite (Instrument Sans 7 pt) ; sur un
    // contrat, « Paraphes » à gauche et « Page 1 sur 6 », dans la police du contrat.
    const label = pageLabel(i, pages.length, contrat);
    const size = contrat ? 6.8 : 7;
    const space = contrat ? 0 : (size * 0.12 * 25.4) / 72;
    const gris: Rgb = contrat ? [138, 138, 133] : [163, 163, 158];
    const y = page.height - page.bottom / 2 + 0.9;
    pdf.setFont(contrat ? names.livre : names.sans, "normal");
    pdf.setFontSize(size);
    pdf.setTextColor(gris[0], gris[1], gris[2]);
    const width = pdf.getTextWidth(label) + space * (label.length - 1);
    pdf.text(label, page.width - page.right - width, y, { baseline: "alphabetic", charSpace: space });
    if (contrat) pdf.text(PARAPHES, page.left, y, { baseline: "alphabetic" });
  });
}

/**
 * Fabrique le PDF d'un document HTML de l'app (`invoiceHTML`, `pdfShell`…), au rendu de
 * l'impression. Renvoie une pièce jointe prête pour le rédacteur de mails. Le nom du
 * fichier est le `<title>` du document (`pdfFileTitle`) suivi de « .pdf ».
 */
export async function htmlToPdfAttachment(html: string): Promise<OutAttachment> {
  let iframe: HTMLIFrameElement | null = null;
  const page = estContrat(html) ? PDF_PAGE_CONTRAT : PDF_PAGE;
  const work = (async () => {
    // jsPDF se charge pendant la mise en page.
    const lib = loadJsPdf();
    lib.catch(() => undefined);
    iframe = await openFrame(html, page);
    const win = iframe.contentWindow;
    const doc = iframe.contentDocument;
    if (!win || !doc?.body) throw new Error("document vide");
    await settle(doc);
    // Polices du document pas chargées (réseau) : la mise en page serait faite avec une police
    // de repli, et le PDF aurait des mots qui se chevauchent. On s'arrête (repli : impression).
    if (fontsOf(doc).some((f) => f.status !== "loaded")) throw new Error("polices du document non chargées");
    materialiser(doc, win);
    const m = measure(doc, win);
    if (!m.ops.some((o) => o.kind === "text")) throw new Error("aucun texte relevé");
    // Les polices du document, plus Instrument Sans : elle dépanne d'une lettre que l'autre n'a pas.
    const keys = [...new Set<PdfFontKey>(["sans", ...(page === PDF_PAGE_CONTRAT ? (["livre"] as const) : []), ...m.ops.flatMap((o) => (o.kind === "text" ? [o.font] : []))])];
    const [{ jsPDF }, fonts] = await Promise.all([lib, Promise.all(keys.map(loadFont))]);
    const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true, putOnlyUsedFonts: true });
    const names = {} as Record<PdfFontKey, string>;
    for (const [i, key] of keys.entries()) {
      const file = `ttp-${key}.ttf`;
      pdf.addFileToVFS(file, fonts[i]);
      pdf.addFont(file, `ttp-${key}`, "normal", "normal", "Identity-H");
      names[key] = `ttp-${key}`;
    }
    const title = m.title || "Document";
    pdf.setProperties({ title, creator: "TTP Suite" });
    pdf.setLanguage("fr");
    draw(pdf, paginate(m.ops, m.keep, pdfContentHeight(page)), names, page);
    const buf = pdf.output("arraybuffer");
    return { filename: pdfAttachmentName(title), mimeType: "application/pdf", contentBase64: toBase64(buf), size: buf.byteLength } satisfies OutAttachment;
  })();
  let timer = 0;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error("délai dépassé")), TIMEOUT_MS);
      }),
    ]);
  } finally {
    window.clearTimeout(timer);
    // L'iframe part dans tous les cas (même après le délai, quand elle finit par se charger).
    void work.catch(() => undefined).finally(() => (iframe as HTMLIFrameElement | null)?.remove());
    (iframe as HTMLIFrameElement | null)?.remove();
  }
}
