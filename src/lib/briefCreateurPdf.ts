/**
 * Le brief en PDF, tel que le créateur le reçoit (Marc, 30 déc. 2026 : « bien présenté, aux couleurs de
 * TTP, pour qu'il comprenne vite vers quoi se diriger et ce qu'il a le droit de faire »).
 *
 * Même charte que la page de vente et le rapport du mois (`charteCss`). Une idée par page : la date et
 * l'objectif, ce qu'il fait face à ce qu'il évite, ce qu'il livre et ce qu'il écrit, puis le script.
 * Une page sans rien à dire n'existe pas. Le PDF de la marque reste celui de `src/views/Briefs.tsx`.
 *
 * Fonction pure : tout texte échappé, rien d'inventé. Jamais de budget ici : il ne regarde que l'agence.
 */
import { appAssetUrl, docHead, esc, pdfFileTitle } from "./pdfDoc";
import { charteCss, corps, fort, tons } from "./rapportPdf";
import { parseResume } from "./briefResume";
import { toISODate } from "./dates";

type T = (fr: string, vars?: Record<string, string | number>) => string;
export type BriefAPresenter = { brand: string | null; deliverables: string | null; due: string | null; objectif?: string | null; consignes?: string | null; resume?: unknown };

const css = () => `${charteCss()}
.date{position:absolute;left:0;top:43mm;width:210mm;height:146mm;background:#49060e;color:#fff}
.date p{position:absolute;left:16mm;top:15mm;font-size:21pt;letter-spacing:-.02em}
.date span{position:absolute;left:14mm;bottom:14mm;font-weight:200;line-height:.82;letter-spacing:-.045em;white-space:nowrap;font-variant-numeric:tabular-nums}
.pg.duo{padding:0}
.moitie{display:flex;flex-direction:column;flex:1 0 auto;padding:16mm}
.moitie.bas{background:#49060e;color:#fff}
.grand .moitie{flex:1 1 0}
.liste{margin-top:10mm}
.pt{display:flex;align-items:flex-start;gap:6mm;padding:2.4mm 0;font-size:16pt;line-height:1.35;letter-spacing:-.02em}
.grand .pt{padding:3.2mm 0;font-size:20pt;line-height:1.3;gap:7mm}.grand .rond{width:8.6mm;height:8.6mm}.grand .liste{margin-top:12mm}
.serre .pt{padding:1.7mm 0;font-size:13pt;letter-spacing:-.01em}.serre .liste{margin-top:7mm}
.pt .rond{flex:none;position:relative;width:7mm;height:7mm;border-radius:50%;background:#49060e;margin-top:.2mm}
.bas .rond{background:#fff}.serre .rond{width:5.8mm;height:5.8mm;margin-top:.1mm}
.rond svg{position:absolute;inset:0;width:100%;height:100%}
.livre+.dire{margin-top:22mm}.dire h2{margin-bottom:10mm}.dire p{margin-top:4mm;font-size:22pt;line-height:1.25;letter-spacing:-.025em;overflow-wrap:anywhere}
.dire.long p{font-size:14pt;margin-top:3mm;letter-spacing:-.01em}
.livre{margin-top:12mm;padding:9mm 11mm;background:#fff;color:#0b0b0d}
.livre .li{padding:3.4mm 0}.livre .li h3{font-size:16pt}.livre .case{width:6.2mm;height:6.2mm}
.script{font-size:15pt;line-height:1.5;letter-spacing:-.015em;white-space:pre-wrap;overflow-wrap:anywhere}h2+.script{margin-top:12mm}
`;

const COCHE = `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.6 10.4l3 3 5.8-6.6" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const CROIX = `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6.7 6.7l6.6 6.6M13.3 6.7l-6.6 6.6" fill="none" stroke="#49060e" stroke-width="1.7" stroke-linecap="round"/></svg>`;

/** Nombre de lignes à l'impression, pour choisir la mise en page (le PDF n'a pas de défilement). */
const lignesDe = (x: string, parLigne: number) => x.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / parLigne)), 0);
/** Trois tailles de texte, de la plus confortable à la plus serrée : signes par ligne, hauteurs d'une ligne et d'un écart (mm). */
const TAILLES = [{ nom: "grand", parLigne: 50, ligne: 9.2, ecart: 6.4 }, { nom: "", parLigne: 64, ligne: 7.7, ecart: 4.8 }, { nom: "serre", parLigne: 82, ligne: 6.2, ecart: 3.4 }];
type Taille = (typeof TAILLES)[number];
const hauteur = (l: string[], x: Taille) => (l.length ? 64 + l.reduce((n, y) => n + lignesDe(y, x.parLigne) * x.ligne + x.ecart, 0) : 0);
const PAGE_MM = 290;

/** Un long script se coupe entre deux lignes, page par page. */
export function pagesDeScript(texte: string, place = 28): string[] {
  const pages: string[] = [];
  let page: string[] = [];
  let n = 0;
  const poser = (l: string) => {
    const h = lignesDe(l, 66);
    if (n + h > place && page.length) {
      pages.push(page.join("\n"));
      page = [];
      n = 0;
    }
    if (page.length || l.trim()) {
      page.push(l);
      n += h;
    }
  };
  // Un paragraphe plus long que la page : coupé après une phrase, sinon entre deux mots.
  for (const l of texte.trim().split("\n")) {
    let reste = l;
    while (lignesDe(reste, 66) > place) {
      const bout = reste.slice(0, place * 58);
      const phrase = Math.max(...[". ", "! ", "? ", "… "].map((x) => bout.lastIndexOf(x))) + 1;
      const coupe = phrase > bout.length / 2 ? phrase : bout.lastIndexOf(" ") > 0 ? bout.lastIndexOf(" ") : bout.length;
      poser(reste.slice(0, coupe));
      reste = reste.slice(coupe).trimStart();
    }
    poser(reste);
  }
  if (page.length) pages.push(page.join("\n"));
  return pages;
}

export function briefCreateurPdf(b: BriefAPresenter, nom: string, t: T, lang: "fr" | "en"): string {
  const dit = (x: string | null | undefined) => (x && x.trim() !== "—" ? x.trim() : "");
  const marque = dit(b.brand) || t("Ta collab");
  const r = parseResume(b.resume);
  const faire = r?.faire ?? [];
  const eviter = r?.eviter ?? [];
  const mentions = r?.mentions ?? [];
  const livrables = r?.livrables.length ? r.livrables : dit(b.deliverables) ? [dit(b.deliverables)] : [];
  const iso = toISODate(b.due);
  const jour = iso ? new Date(`${iso}T12:00:00`).toLocaleDateString(lang === "en" ? "en-GB" : "fr-FR", { day: "numeric", month: "long" }) : dit(b.due);
  const logo = (blanc = false) => `<img src="${esc(appAssetUrl(`proposition/logo-${blanc ? "blanc" : "bordeaux"}.png`))}" alt="TTP Creators">`;
  const phrase = (x: string) => (/[.!?…]$/.test(x) ? x : `${x}.`);

  // 1. La date d'abord : c'est ce qu'on cherche en rouvrant un brief.
  const ouverture =
    `<section class="pg une"><div class="coin">${logo()}<p>${tons(fort(nom))}</p></div>` +
    `<div class="date">${jour ? `<p>${esc(t("À rendre le"))}</p>` : ""}<span style="font-size:${corps(jour || marque, 188, 170)}pt">${esc(jour || marque)}</span></div>` +
    `<div class="bas"><h1><span>${esc(t("Ton brief"))}</span><span style="font-size:${corps(marque, 178, 58)}pt">${esc(marque)}</span></h1>` +
    (dit(b.objectif) || dit(b.deliverables)
      ? `<p class="g">${tons([dit(b.objectif) && fort(phrase(dit(b.objectif))), dit(b.deliverables) && phrase(dit(b.deliverables))].filter(Boolean).join(" "))}</p>`
      : "") +
    `</div></section>`;

  // 2. Oui en haut, non en bas : on voit la limite avant de lire.
  const liste = (l: string[], signe: string) => `<div class="liste">${l.map((x) => `<div class="pt"><span class="rond">${signe}</span><p>${esc(x)}</p></div>`).join("")}</div>`;
  const oui = faire.length ? `<div class="moitie"><h2>${esc(t("Ce que tu fais"))}</h2>${liste(faire, COCHE)}</div>` : "";
  const non = eviter.length ? `<div class="moitie bas"><h2>${esc(t("Ce que tu évites"))}</h2>${liste(eviter, CROIX)}</div>` : "";
  const feuille = (x: string, taille: Taille) => (x ? `<section class="pg duo ${taille.nom}">${x}</section>` : "");
  // En grand, chaque liste tient dans sa moitié ; plus petit, la page se partage selon la longueur.
  const [grand, , serre] = TAILLES;
  const ensemble = Math.max(hauteur(faire, grand), hauteur(eviter, grand)) <= PAGE_MM / (oui && non ? 2 : 1) ? grand : TAILLES.slice(1).find((x) => hauteur(faire, x) + hauteur(eviter, x) <= PAGE_MM);
  const seule = (l: string[]) => TAILLES.find((x) => hauteur(l, x) <= PAGE_MM) ?? serre;
  const regles = ensemble ? feuille(oui + non, ensemble) : feuille(oui, seule(faire)) + feuille(non, seule(eviter));

  // 3. Ce qu'il coche en livrant, et les mots à mettre dans la publication.
  const fin = `<div class="fin">${logo(true)}<p class="g">${tons(t("{q} Écris-nous dans l'app avant de tourner.", { q: fort(t("Un doute ?")) }))}</p></div>`;
  const aLivrer = livrables.length ? `<h2>${esc(t("Ce que tu livres"))}</h2><div class="livre">${livrables.map((x) => `<div class="li"><span class="case"></span><div><h3>${esc(x)}</h3></div></div>`).join("")}</div>` : "";
  const long = mentions.join("").length > 260;
  const aDire = mentions.length ? `<div class="dire${long ? " long" : ""}"><h2>${esc(t("Ce que tu mentionnes"))}</h2>${mentions.map((x) => `<p>${esc(x)}</p>`).join("")}</div>` : "";
  const place = 60 + livrables.reduce((n, x) => n + lignesDe(x, 58) * 7.6 + 7, 0) + mentions.reduce((n, x) => n + lignesDe(x, long ? 76 : 48) * (long ? 7.2 : 9.8) + 4, 40);
  const livraison = !aLivrer && !aDire ? "" :
    place > 245 && aLivrer && aDire
      ? `<section class="pg bx">${aLivrer}</section><section class="pg bx">${aDire}${fin}</section>`
      : `<section class="pg bx">${aLivrer}${aDire}${fin}</section>`;

  // 4. Le script, en entier.
  const script = pagesDeScript(dit(b.consignes))
    .map((x, i) => `<section class="pg">${i ? "" : `<h2>${esc(t("Ton script"))}</h2>`}<div class="script">${esc(x)}</div></section>`)
    .join("");

  return docHead(pdfFileTitle(t("Brief {brand} {name}", { brand: marque, name: nom })), css()) + `<body class="plein">${ouverture}${regles}${livraison}${script}</body></html>`;
}
