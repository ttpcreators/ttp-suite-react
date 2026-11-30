import type { jsPDF as JsPdf } from "jspdf";
import { appAssetUrl } from "@/lib/pdfDoc";
import type { OutAttachment } from "@/lib/mailSend";
import {
  PDF_CONTENT_WIDTH,
  PDF_FONT_FILES,
  PDF_PAGE,
  applyTextTransform,
  dashPattern,
  pageLabel,
  paginate,
  parseCssColor,
  pdfAttachmentName,
  pdfFontKey,
  pxToMm,
  pxToPt,
  splitWords,
  type PdfFontKey,
  type PdfOp,
  type Span,
} from "@/lib/pdfLayout";

/*
 * Un document de l'app (facture, devis) en VRAI fichier PDF, prêt à joindre à un mail.
 *
 * Le HTML est exactement celui de l'impression (« Enregistrer en PDF ») : il est mis en
 * page par le navigateur dans un iframe caché, à la largeur d'une page A4 imprimée, avec
 * les mêmes polices. On relève la position de chaque mot, de chaque filet et du logo, puis
 * jsPDF (chargé à la demande) écrit le fichier : texte sélectionnable, polices Instrument
 * embarquées, pages A4 numérotées comme à l'impression. Rien n'est recalculé : le PDF
 * reprend le texte affiché, au caractère près.
 *
 * Rendu : texte, filets (pleins, pointillés, tirets), cadres et fonds, images de la même
 * origine (logo). Non rendus : pseudo-éléments (`::before`), SVG en ligne, en-tête de tableau
 * répété sur chaque page. Les lettres sont posées sans crénage (jsPDF ne le gère pas).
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
let fontsMod: Promise<Record<PdfFontKey, string>> | null = null;
function loadFonts(): Promise<Record<PdfFontKey, string>> {
  fontsMod ??= Promise.all(
    (Object.entries(PDF_FONT_FILES) as [PdfFontKey, string][]).map(async ([key, path]) => {
      const res = await fetch(appAssetUrl(path));
      if (!res.ok) throw new Error(`police ${path} : ${res.status}`);
      return [key, toBase64(await res.arrayBuffer())] as const;
    }),
  )
    .then((list) => Object.fromEntries(list) as Record<PdfFontKey, string>)
    .catch((e) => {
      fontsMod = null;
      throw e;
    });
  return fontsMod;
}

// ── Mise en page dans un iframe caché ───────────────────────────────────────
function openFrame(html: string): Promise<HTMLIFrameElement> {
  return new Promise((resolve, reject) => {
    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.tabIndex = -1;
    // Comme `printHtml` : aucun script du document ne s'exécute, polices et images lues depuis l'app.
    iframe.setAttribute("sandbox", "allow-same-origin");
    iframe.style.cssText = `position:fixed;left:-10000px;top:0;width:${PDF_CONTENT_WIDTH}mm;height:${PDF_PAGE.height}mm;border:0;opacity:0;pointer-events:none`;
    iframe.onload = () => resolve(iframe);
    iframe.onerror = () => reject(new Error("iframe"));
    iframe.srcdoc = withCss(html, PRINT_LIKE_CSS);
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

function imageDataUrl(img: HTMLImageElement, wPx: number, hPx: number): string | null {
  try {
    if (!img.naturalWidth || !img.naturalHeight) return null;
    // Assez net pour l'impression (environ 300 dpi), sans alourdir le fichier.
    const scale = Math.min(4, Math.max(1, img.naturalWidth / Math.max(1, wPx)));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(wPx * scale));
    canvas.height = Math.max(1, Math.round(hPx * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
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
        push(raw.slice(w.start, w.end) + space, rects[0]);
        continue;
      }
      // Mot coupé sur deux lignes (rare) : lettre par lettre, regroupées par ligne.
      let run = "";
      let first: DOMRect | null = null;
      for (let i = w.start; i < w.end; i++) {
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const r = range.getClientRects()[0];
        if (!r) continue;
        if (first && Math.abs(r.top - first.top) > 1) {
          push(run, first);
          run = "";
          first = null;
        }
        if (!first) first = r;
        run += raw[i];
      }
      if (first && run) push(run + space, first);
    }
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
        const dataUrl = imageDataUrl(el as HTMLImageElement, r.width, r.height);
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

function draw(pdf: JsPdf, pages: PdfOp[][], names: Record<PdfFontKey, string>) {
  const glyphs = glyphChecker(pdf, names);
  const ox = PDF_PAGE.left;
  const oy = PDF_PAGE.top;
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
    // Numéro de page en marge, comme `@bottom-right` à l'impression (Instrument Sans 7 pt).
    const label = pageLabel(i, pages.length);
    const size = 7;
    const space = (size * 0.12 * 25.4) / 72;
    pdf.setFont(names.sans, "normal");
    pdf.setFontSize(size);
    pdf.setTextColor(163, 163, 158);
    const width = pdf.getTextWidth(label) + space * (label.length - 1);
    pdf.text(label, PDF_PAGE.width - PDF_PAGE.right - width, PDF_PAGE.height - PDF_PAGE.bottom / 2 + 0.9, { baseline: "alphabetic", charSpace: space });
  });
}

/**
 * Fabrique le PDF d'un document HTML de l'app (`invoiceHTML`, `pdfShell`…), au rendu de
 * l'impression. Renvoie une pièce jointe prête pour le rédacteur de mails. Le nom du
 * fichier est le `<title>` du document (`pdfFileTitle`) suivi de « .pdf ».
 */
export async function htmlToPdfAttachment(html: string): Promise<OutAttachment> {
  let iframe: HTMLIFrameElement | null = null;
  const work = (async () => {
    // jsPDF et les polices se chargent pendant la mise en page.
    const libs = Promise.all([loadJsPdf(), loadFonts()]);
    libs.catch(() => undefined);
    iframe = await openFrame(html);
    const win = iframe.contentWindow;
    const doc = iframe.contentDocument;
    if (!win || !doc?.body) throw new Error("document vide");
    await settle(doc);
    // Polices du document pas chargées (réseau) : la mise en page serait faite avec une police
    // de repli, et le PDF aurait des mots qui se chevauchent. On s'arrête (repli : impression).
    if (fontsOf(doc).some((f) => f.status !== "loaded")) throw new Error("polices du document non chargées");
    const m = measure(doc, win);
    if (!m.ops.some((o) => o.kind === "text")) throw new Error("aucun texte relevé");
    const [{ jsPDF }, fonts] = await libs;
    const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true, putOnlyUsedFonts: true });
    const names = {} as Record<PdfFontKey, string>;
    for (const key of Object.keys(PDF_FONT_FILES) as PdfFontKey[]) {
      const file = `ttp-${key}.ttf`;
      pdf.addFileToVFS(file, fonts[key]);
      pdf.addFont(file, `ttp-${key}`, "normal", "normal", "Identity-H");
      names[key] = `ttp-${key}`;
    }
    const title = m.title || "Document";
    pdf.setProperties({ title, creator: "TTP Suite" });
    pdf.setLanguage("fr");
    draw(pdf, paginate(m.ops, m.keep), names);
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
