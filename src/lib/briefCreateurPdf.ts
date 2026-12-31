/**
 * Le brief en PDF, tel que le créateur le reçoit (Marc, 30 déc. 2026 : « bien présenté, aux couleurs de
 * TTP, pour qu'il comprenne vite vers quoi se diriger et ce qu'il a le droit de faire »).
 *
 * Même charte que la page de vente et le rapport du mois (`charteCss`), et comme elles, ce sont les images
 * qui parlent (Marc, 31 déc. : la première version, sans image, était « digne d'un enfant de 5 ans »).
 * Une idée par page : lui et la marque ; ce qu'il publie, dessiné à sa vraie forme avec ce qu'il doit y
 * mentionner ; oui face à non ; le script comme un film, moment par moment ; la suite. Une page sans rien
 * à dire n'existe pas.
 *
 * Le PDF remis à la MARQUE est le même document, dit autrement (`briefMarquePdf`, Marc, 31 déc. : « plus beau
 * quand je dois faire passer un brief ») : ce qu'elle a commandé, le budget et le script, sans les conseils
 * donnés au créateur ni ses étapes dans l'app.
 *
 * Fonction pure : tout texte échappé, rien d'inventé. Jamais de budget dans celui du créateur.
 */
import { appAssetUrl, docHead, esc, pdfFileTitle } from "./pdfDoc";
import { charteCss, corps, fort, tons } from "./rapportPdf";
import { parseResume } from "./briefResume";
import { toISODate } from "./dates";

type T = (fr: string, vars?: Record<string, string | number>) => string;
export type BriefAPresenter = { brand: string | null; deliverables: string | null; due: string | null; objectif?: string | null; consignes?: string | null; resume?: unknown };

/** La photo de la couverture, en pixels : à préparer avec `photoDocument` avant d'appeler `briefCreateurPdf`. */
export const PHOTO_BRIEF = [1240, 1146] as const;

const css = () => `${charteCss()}
.pg .bord{position:absolute;left:16mm;right:16mm;bottom:9mm;display:flex;justify-content:space-between;font-size:9pt;line-height:1;letter-spacing:0;color:#6e6e73}
.pg.bx .bord{color:rgba(255,255,255,.72)}
/* Couverture : la photo occupe les deux tiers, le texte se range dessous sur deux colonnes. */
.couv .visage{position:absolute;left:-.3mm;top:-.3mm;width:210.6mm;height:194.3mm;background-size:cover;background-position:50% 22%}
.couv .dessous{position:absolute;left:16mm;right:16mm;top:205mm;bottom:16mm;display:grid;grid-template-columns:minmax(0,1fr) 46mm;gap:0 12mm}
.couv .dessous>div{display:flex;flex-direction:column;justify-content:space-between}
.couv h1{line-height:.98}
.couv .but{font-size:16pt;line-height:1.32;letter-spacing:-.02em;text-wrap:pretty}
.couv .quand p{font-size:12pt}.couv .quand strong{display:block;margin-top:1.5mm;font-weight:400;font-size:25pt;line-height:1.05;letter-spacing:-.03em;color:#49060e}
.couv img{width:11mm;height:auto;display:block}
.couv.sans .dessous{top:16mm;grid-template-columns:minmax(0,1fr)}
.couv .tetiere{display:flex;align-items:center;justify-content:space-between;font-size:14pt;letter-spacing:-.015em}
.couv.sans h1{color:#fff;font-weight:200;line-height:.86;letter-spacing:-.05em;margin-left:-.04em}
.couv.sans .quand strong{color:#fff;font-size:34pt}.couv.sans .deuxcol{display:grid;grid-template-columns:minmax(0,1fr) 62mm;gap:12mm;align-items:end}
/* Ce qu'il publie : un cadre par contenu, à sa vraie forme. */
.scene{display:grid;grid-template-columns:101mm minmax(0,1fr);gap:0 9mm;margin-top:11mm}
.scene .droite{display:flex;flex-direction:column;justify-content:space-between}
.cadre{position:relative;flex:none;background:#49060e;color:#fff}
.cadre i{position:absolute;left:9%;bottom:7%;font-style:normal;font-weight:200;line-height:.8;letter-spacing:-.05em;font-variant-numeric:tabular-nums}
.cadre .haut{position:absolute;left:7mm;top:9mm;font-size:10.5pt;line-height:1.2;letter-spacing:0}
.cadre .dite{position:absolute;left:7mm;right:7mm;bottom:9mm;font-weight:300;line-height:1.08;letter-spacing:-.035em;text-wrap:balance}
.rangs{display:grid;gap:0 7mm;align-items:end;justify-content:start;margin-top:11mm}.rangs .quoi{align-self:start}
.rang{display:flex;align-items:flex-end;gap:3mm}
.dit{display:grid;gap:8mm;padding-top:7.4mm}
.dit div{position:relative}
.dit h3,.mots h3{font-size:var(--m,18pt);overflow-wrap:anywhere;text-wrap:balance}.dit p,.mots p{margin-top:1.2mm;font-size:13.5pt;line-height:1.35;color:#6e6e73}
/* Un trait relie la mention à l'endroit de l'écran où elle se lit. */
.dit .lien::before{content:"";position:absolute;right:calc(100% + 1.4mm);top:3.6mm;width:7.4mm;border-top:.35mm solid #0b0b0d}
.trait{position:absolute;right:0;top:11.2mm;border-top:.35mm solid #fff}
.quoi{margin-top:5mm;font-size:15pt;line-height:1.3;letter-spacing:-.02em;color:#6e6e73;text-wrap:pretty}
.reste{display:grid;gap:3.6mm}.reste .li{padding:0}.reste h3{font-size:16pt}
.bas-page{margin-top:auto;margin-bottom:9mm}
.grand .reste,.grand .mots{gap:9mm;grid-template-columns:minmax(0,1fr)}.grand h3{font-weight:300;font-size:36pt;line-height:1.08;letter-spacing:-.04em}.grand .li{grid-template-columns:minmax(0,1fr)}.grand .case{display:none}.grand p{font-size:16pt}
.mots{display:grid;grid-template-columns:1fr 1fr;gap:9mm 12mm}
.planche{display:grid;gap:3mm;align-content:start}
.consignes{display:flex;flex-direction:column;justify-content:flex-end}
.consignes ul,ul.consignes{margin:0;padding:0;list-style:none;display:grid;justify-content:stretch;gap:6mm;line-height:1.22;letter-spacing:-.028em}
.consignes.deux ul{grid-template-columns:1fr 1fr;gap:5mm 12mm}
.consignes h3{margin-bottom:5mm;font-size:14pt;color:#6e6e73}
.consignes li{color:#6e6e73;text-wrap:pretty;overflow-wrap:anywhere}.bx .consignes li{color:rgba(255,255,255,.72)}.bx .consignes b{color:#fff}
ul.consignes.seules{margin:auto 24mm 9mm 0;line-height:1.16;letter-spacing:-.035em}
/* Oui, non : deux colonnes pleine page. */
.pg.face{flex-direction:row;padding:0}
.face>div{display:flex;flex-direction:column;justify-content:space-between;flex:1 1 0;min-width:0;padding:16mm 13mm 21mm 16mm}
.face .non{background:#49060e;color:#fff;padding:16mm 16mm 21mm 13mm;box-shadow:.6mm .6mm 0 #49060e}
.face .mot{margin-left:-.05em;font-weight:200;font-size:118pt;line-height:.8;letter-spacing:-.055em}
.face .oui .mot{color:#49060e}
.face .mot+ul{margin-top:12mm}.face ul{margin:0;padding:0;list-style:none;display:grid;gap:var(--e,7mm);font-size:var(--f,17pt);line-height:1.3;letter-spacing:-.02em}
.face li{color:#6e6e73;text-wrap:pretty;overflow-wrap:anywhere}.face .non li{color:rgba(255,255,255,.72)}.face .non b{color:#fff}
.face.seul>div{padding-right:40mm}
.face .bord span:last-child{color:rgba(255,255,255,.72)}.face.seul .oui~.bord span:last-child{color:#6e6e73}
/* Le script, moment par moment : ce qui se dit en grand et en bordeaux, ce qui se montre en noir. */
.cle{margin-top:4mm;font-size:14pt;color:#6e6e73;letter-spacing:-.015em}.cle em{font-style:normal;color:#49060e}
.film{margin-top:15mm;display:grid;gap:12mm}
.film.plein{flex:1;align-content:space-between;margin-bottom:11mm}
.temps{display:grid;grid-template-columns:47mm minmax(0,1fr);gap:0 9mm;align-items:start}
.temps h3{padding-top:.4mm;font-weight:300;font-size:calc(21pt*var(--k,1));line-height:1.05;letter-spacing:-.035em;color:#6e6e73;overflow-wrap:anywhere}
.temps p,.texte{font-size:calc(16pt*var(--k,1));line-height:1.38;letter-spacing:-.02em;white-space:pre-wrap;overflow-wrap:anywhere;text-wrap:pretty}
.temps q,.texte q{quotes:none;color:#49060e}
.temps q{display:block;margin:3.4mm 0;font-size:calc(28pt*var(--k,1));line-height:1.1;letter-spacing:-.035em;text-wrap:balance}
.temps q.un{margin-top:-1mm}
.texte{margin-top:15mm}
.pg .pas{gap:30mm 12mm;margin-top:30mm}.pg .pas .no{font-size:112pt;margin-bottom:10mm}.pg .pas h3{font-size:22pt}.pg .pas .g{font-size:15pt}
`;

/** « Filmer dehors, en lumière naturelle » : l'ordre en noir, la précision en gris. */
const ordre = (x: string) => {
  const m = /^(.{6,90}?)([,:(.;]\s?.+)$/su.exec(x);
  return tons(m ? `${fort(m[1])}${m[2]}` : fort(x));
};
/** Dans un script, ce qui se dit (entre guillemets) ressort de ce qui se montre. */
const CITATION = /[«“"]\s?([^«»“”"]{2,}?)\s?[»”"]/g;
const paroles = (x: string) => esc(x.replace(CITATION, (m) => `\u0001${m}\u0002`)).replace(/\s*\u0001/g, " <q>").replace(/\u0002\s*/g, "</q> ").trim().replace(/^<q>/, '<q class="un">');
/** « 45 s », « 10 % » : le nombre et son unité restent sur la même ligne. */
const soude = (x: string) => x.replace(/(\d) (?=(?:s|h|j|min|sec|mn|cm|kg|k|M|€|%)(?![\p{L}\d]))/gu, "$1\u00a0");
const majuscule = (x: string) => x.charAt(0).toLocaleUpperCase("fr") + x.slice(1);

/** Nombre de lignes à l'impression, pour choisir la taille et couper les pages (un PDF ne défile pas). */
const lignesDe = (x: string, parLigne: number) => x.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / parLigne)), 0);

export type Contenu = { n: number; nom: string; rapport: number; phrase: string };
const FORMES: [RegExp, string, number][] = [
  [/^(?:reels?|réels?)/i, "Reel", 9 / 16], [/^(?:stories|story|storys)/i, "Story", 9 / 16], [/^tik\s?toks?/i, "TikTok", 9 / 16],
  [/^shorts?/i, "Short", 9 / 16], [/^(?:vid[ée]os?|videos?)/i, "Vidéo", 9 / 16], [/^(?:carrousels?|carousels?)/i, "Carrousel", 4 / 5],
  [/^(?:posts?|publications?)/i, "Post", 4 / 5], [/^photos?/i, "Photo", 4 / 5], [/^sets? de stor(?:ies|y|ys)/i, "Stories", 9 / 16], [/^(?:contenus?|ugc)/i, "UGC", 9 / 16],
];
/** « 1 réels » s'écrit vite dans l'app ; dans un document, « 1 Reel ». */
const accorde = (x: string) => x.replace(/(^|[^\d.,])1\s+r[ée]els?(?![\p{L}])/giu, (_, a: string) => `${a}1 Reel`).replace(/(^|[^\d.,])1\s+stories(?![\p{L}])/giu, (_, a: string) => `${a}1 story`);
/** Les contenus à publier, reconnus dans les livrables (« 1 Reel et 3 stories ») ; le reste est rendu tel quel. */
export function contenusDe(livrables: string[]): { contenus: Contenu[]; reste: string[] } {
  const contenus: Contenu[] = [];
  const reste: string[] = [];
  for (const l of livrables)
    for (const m of accorde(l).split(/\s*(?:\+|\bet\b|\band\b|&)\s*(?=\d)|[\s,;]+(?=\d{1,2}\s+(?:sets? de |r[ée]els?|stor|tik\s?tok|posts?|vid[ée]o|photos?|carr?ou))/i).map((x) => x.trim()).filter(Boolean)) {
      const x = /^(\d{1,2})\s*(?:x\s*)?(.+)$/i.exec(m);
      const forme = x && FORMES.find(([r]) => r.test(x[2]));
      if (x && forme && +x[1] > 0 && +x[1] <= 12) contenus.push({ n: +x[1], nom: forme[1], rapport: forme[2], phrase: m });
      else reste.push(m === l ? m : majuscule(m));
    }
  // Le contenu le plus rare est le plus important : un Reel passe devant trois stories.
  return { contenus: contenus.sort((a, b) => +/^Stor/.test(a.nom) - +/^Stor/.test(b.nom)), reste };
}

export type Moment = { titre: string; texte: string };
/** Le script découpé en moments quand il est écrit ainsi (« 0 à 3 secondes : … », « Fin : … »), sinon null. */
export function momentsDe(script: string): Moment[] | null {
  const m: Moment[] = [];
  for (const p of script.trim().split(/\n+/)) {
    const x = /^\s*(?:[-•*]\s*)?([^:«"\n]{2,38}?)\s*:\s+(\S[\s\S]*)$/.exec(p);
    if (x) m.push({ titre: majuscule(x[1]).replace(/(\d)\s*(?:secondes?|sec\.?)\b/gi, "$1\u00a0s"), texte: majuscule(x[2]) });
    else if (m.length) m[m.length - 1].texte += `\n${p.trim()}`;
    else return null;
  }
  return m.length > 1 ? m : null;
}

/** Un long script se coupe entre deux lignes, page par page. */
export function pagesDeScript(texte: string, place = 26, parLigne = 62): string[] {
  const pages: string[] = [];
  let page: string[] = [];
  let n = 0;
  const poser = (l: string) => {
    const h = lignesDe(l, parLigne);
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
    while (lignesDe(reste, parLigne) > place) {
      const bout = reste.slice(0, Math.floor(place * parLigne * 0.88));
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

export function briefCreateurPdf(b: BriefAPresenter, nom: string, t: T, lang: "fr" | "en", o: { photo?: string | null; /** Le document de la marque, et son budget s'il est connu. */ marque?: { budget: string } } = {}): string {
  const m = o.marque;
  const prenom = nom.split(" ")[0];
  const dit = (x: string | null | undefined) => (x && x.trim() !== "—" ? soude(x.trim()) : "");
  const marque = dit(b.brand) || (m ? "Votre campagne" : t("Ta collab"));
  // Les conseils au créateur restent entre lui et l'agence.
  const r = m ? null : parseResume(b.resume);
  const faire = (r?.faire ?? []).map(soude);
  const eviter = (r?.eviter ?? []).map(soude);
  const mentions = (r?.mentions ?? []).map(soude);
  const livrables = r?.livrables.length ? r.livrables.map(soude) : dit(b.deliverables) ? [dit(b.deliverables)] : [];
  const resumeLivre = accorde(dit(b.deliverables)).replace(/(\p{L})\s+(?=\d+\s+sets? de )/giu, "$1, ");
  const iso = toISODate(b.due);
  const jour = iso ? new Date(`${iso}T12:00:00`).toLocaleDateString(lang === "en" ? "en-GB" : "fr-FR", { day: "numeric", month: "long" }) : dit(b.due);
  const logo = (blanc = false) => `<img src="${esc(appAssetUrl(`proposition/logo-${blanc ? "blanc" : "bordeaux"}.png`))}" alt="TTP Creators">`;
  const phrase = (x: string) => (/[.!?…]$/.test(x) ? x : `${x}.`);
  const pages: { classe: string; html: string }[] = [];

  // 1. Lui, la marque, la date.
  const objectif = dit(b.objectif);
  const but = [objectif && fort(phrase(objectif)), resumeLivre && objectif.length + resumeLivre.length < 230 ? phrase(resumeLivre) : ""].filter(Boolean).join(" ");
  const corpsBut = but.length > 200 ? 12.5 : 16;
  const cote = (titre: string, x: string) => `<div${titre ? ' style="margin-bottom:6mm"' : ""}><p class="g">${esc(titre)}</p><strong>${esc(x)}</strong></div>`;
  const quand = m
    ? jour || m.budget ? `<div class="quand">${jour ? cote("Livraison le", jour) : ""}${m.budget ? cote("Budget", m.budget) : ""}</div>` : `<div class="quand"><strong>Brief</strong></div>`
    : jour ? `<div class="quand"><p class="g">${esc(t("À rendre le"))}</p><strong>${esc(jour)}</strong></div>` : "";
  const avec = !prenom ? "" : t("avec {name}", { name: prenom });
  // Un petit mot (« et », « de ») reste avec le suivant.
  const mots = marque.split(/\s+/).reduce<string[]>((l, x) => (l.length && l[l.length - 1].split(" ").pop()!.length < 4 ? [...l.slice(0, -1), `${l[l.length - 1]} ${x}`] : [...l, x]), []);
  const plusLong = mots.reduce((a, x) => (x.length > a.length ? x : a), "");
  if (o.photo)
    pages.push({
      classe: "couv",
      html: `<div class="visage" style="background-image:url('${esc(o.photo).replace(/'/g, "%27")}')"></div><div class="dessous"><div><h1 style="font-size:${Math.min(50, corps(plusLong, 118, 50), Math.max(28, Math.min(corps(marque, 118, 50), corps(avec, 118, 50))))}pt"><span>${esc(marque)}</span>${avec ? `<span class="g">${esc(avec)}</span>` : ""}</h1>${but ? `<p class="but g" style="font-size:${corpsBut}pt">${tons(but)}</p>` : ""}</div><div>${quand || "<span></span>"}${logo()}</div></div>`,
    });
  else
    pages.push({
      classe: "couv sans bx",
      html: `<div class="dessous"><div><div class="tetiere">${logo(true)}<p>${esc(nom)}</p></div><h1 style="font-size:${Math.min(corps(plusLong, 186, 150), Math.floor(430 / Math.max(2, mots.length)))}pt">${mots.map((x) => `<span>${esc(x)}</span>`).join("")}</h1><div class="deuxcol">${but ? `<p class="but g" style="font-size:${corpsBut}pt">${tons(but)}</p>` : "<span></span>"}${quand}</div></div></div>`,
    });

  // 2. Ce qu'il publie, à la forme et au nombre exacts, avec les mots à y mettre.
  const { contenus, reste } = contenusDe(livrables);
  const loi = (x: string) => /collaboration commerciale|publicit|partenariat|paid partnership|advert/i.test(x);
  const motsA = [...mentions].sort((a, z) => +loi(z) - +loi(a));
  const mention = (x: string, trait: boolean) => `<div${trait ? ' class="lien"' : ""}><h3>${esc(x)}</h3>${loi(x) && x.length < 60 ? `<p>${esc(t("À l'écran, du début à la fin."))}</p>` : ""}</div>`;
  const script = dit(b.consignes);
  const NOMS: Record<string, string> = { Vidéo: t("Vidéo"), Carrousel: t("Carrousel") };
  const nomDe = (c: Contenu) => NOMS[c.nom] ?? c.nom;
  const cadre = (c: Contenu, i: number, l: number, dedans = "") =>
    `<div class="cadre" style="width:${l.toFixed(1)}mm;height:${(l / c.rapport).toFixed(1)}mm">${dedans || `<i style="font-size:${c.n > 1 ? Math.min(110, Math.round(l * 1.2)) : corps(nomDe(c), l * 0.8, 96)}pt">${c.n > 1 ? i + 1 : esc(nomDe(c))}</i>`}</div>`;
  const rang = (c: Contenu, l: number, dedans = "") => `<div class="rang">${Array.from({ length: c.n }, (_, i) => cadre(c, i, l, i ? "" : dedans)).join("")}</div>`;
  const enRangees = (c: Contenu, haut: number) => {
    const large = Math.ceil(c.n / 2);
    const l = Math.min((178 - 3 * (large - 1)) / large, haut * c.rapport);
    return `<div style="display:grid;gap:3mm;justify-content:start;grid-template-columns:repeat(${large},${l.toFixed(1)}mm)">${Array.from({ length: c.n }, (_, i) => cadre(c, i, l)).join("")}</div>`;
  };
  const quoi = (c: Contenu) => `<p class="quoi">${tons(c.phrase.replace(/^(\d+\s*(?:x\s*)?[\p{L}-]+)/u, (m) => fort(m)))}</p>`;
  const liste = (l: string[]) => `<div class="reste">${l.map((x) => `<div class="li"><span class="case"></span><div><h3>${esc(x)}</h3></div></div>`).join("")}</div>`;
  const hListe = (l: string[]) => l.reduce((n, x) => n + lignesDe(x, 62) * 7 + 3.6, 0);
  // Les mentions se lisent par rangées de deux ; trop longues, elles passent à la page suivante.
  const corpsMots = motsA.join("").length > 900 ? 14 : 18;
  const rangees = Array.from({ length: Math.ceil(motsA.length / 2) }, (_, i) => motsA.slice(i * 2, i * 2 + 2));
  const hRangee = (l: string[]) => Math.max(...l.map((x) => lignesDe(x, 540 / corpsMots))) * corpsMots * 0.44 + 17;
  const hMots = rangees.reduce((n, l) => n + hRangee(l), 0);
  const blocDe = (l: string[][]) => `<div class="mots" style="--m:${corpsMots}pt">${l.flat().map((x) => mention(x, false)).join("")}</div>`;
  const blocMots = blocDe(rangees);
  const titreLivre = `<h2>${esc(m ? (prenom ? `Ce que ${prenom} crée` : "Les contenus") : t("Ce que tu crées"))}</h2>`;
  const h2Reste = `<h2>${esc(m ? "Ce qui est livré" : t("Ce que tu livres"))}</h2>`;
  const [grand, second, ...autres] = contenus;
  const nomDans = (c: Contenu, l: number) => `<i style="font-size:${corps(nomDe(c), l * 0.8, 96)}pt">${esc(nomDe(c))}</i>`;
  const mentionHaut = (l: number, x: string) => `<p class="haut">${esc(x)}</p><span class="trait" style="width:${Math.max(6, l - 14 - x.length * 1.95).toFixed(1)}mm"></span>`;
  const premiere = [...script.matchAll(CITATION)][0]?.[1] ?? "";
  const premierePhrase = (l: number, haut = "") =>
    premiere.length > 8 && premiere.length < 120 && grand.rapport < 0.7
      ? (haut ? mentionHaut(l, haut) : "") + `<p class="dite" style="font-size:${premiere.length < 45 ? 38 : premiere.length < 80 ? 30 : 24}pt">${esc(premiere)}</p>`
      : "";
  let aLister = grand ? [...autres.map((c) => c.phrase), ...reste] : livrables;
  let aDire = motsA.length > 0;
  let aFaire = faire.length > 0;
  /** Ce qu'il fait, à côté ou au-dessous de ce qu'il crée : un brief court tient alors sur une page. */
  const consignes = (f: number, deux = false) =>
    `<div class="consignes${deux ? " deux" : ""}"><h3>${esc(t("Ce que tu fais"))}</h3><ul style="font-size:${f}pt">${faire.map((x) => `<li>${ordre(x)}</li>`).join("")}</ul></div>`;
  // 1, 4, 6 ou 9 contenus d'un même format remplissent la même surface : un écran, ou une planche d'écrans.
  const planche = grand && (grand.n === 1 ? 1 : second ? 0 : ({ 4: 2, 6: 3, 9: 3 } as Record<number, number>)[grand.n] ?? 0);
  if (grand) {
    let html = "";
    let h = 0;
    const dits = motsA.length <= 4 && lignesDe(motsA.join("\n"), 22) <= 8;
    const hautPlanche = planche ? ((101 - 3 * (planche - 1)) / planche / grand.rapport + 3) * (grand.n / planche) - 3 : 0;
    const hDits = motsA.reduce((n, x) => n + lignesDe(x, 20) * 7.8 + (loi(x) ? 14 : 8), 0);
    const place = hautPlanche - (dits ? hDits : 0) - 22;
    const f = [22, 18, 15].find((x) => faire.reduce((n, y) => n + lignesDe(y, 440 / x) * x * 0.432 + 7, 0) < place);
    const court = !!f && aFaire && !second && !eviter.length && dits;
    if (planche && dits && (motsA.length || second || court)) {
      // À gauche ce qu'il crée, avec sa première phrase ; à droite ce qui s'y rattache, mention par mention.
      const l = (101 - 3 * (planche - 1)) / planche;
      const loiHaut = grand.n === 1 && motsA[0] && loi(motsA[0]) && motsA[0].length < 44 ? motsA[0] : "";
      const dedans = grand.n > 1 || grand.rapport > 0.7 ? "" : premierePhrase(l, loiHaut) || (loiHaut ? mentionHaut(l, loiHaut) + nomDans(grand, l) : "");
      const l2 = second ? Math.min((68 - 3 * (second.n - 1)) / second.n, 44) : 0;
      html =
        `<div class="scene"><div class="planche" style="grid-template-columns:repeat(${planche},${l.toFixed(1)}mm)">${Array.from({ length: grand.n }, (_, i) => cadre(grand, i, l, i ? "" : dedans)).join("")}</div>` +
        `<div class="droite"><div class="dit">${motsA.map((x, i) => mention(x, i === 0 && dedans.includes("trait"))).join("")}</div>${second ? rang(second, l2) : court ? consignes(f) : ""}</div>` +
        `<div>${quoi(grand)}</div><div>${second ? quoi(second) : ""}</div></div>`;
      h = 45 + hautPlanche + 8 + Math.max(lignesDe(grand.phrase, 42), second ? lignesDe(second.phrase, 28) : 0) * 7;
      aDire = false;
      if (court) aFaire = false;
    } else if (grand.n === 1 && !second && !motsA.length) {
      // Rien d'autre à dire que l'écran : il prend la page.
      html = `<div class="scene" style="grid-template-columns:118mm minmax(0,1fr)"><div>${rang(grand, 118, premierePhrase(118))}</div><div class="consignes">${quoi(grand)}</div></div>`;
      h = 45 + 118 / grand.rapport;
    } else {
      // Plusieurs : tous sur une même ligne quand ils tiennent, sinon une ligne par format.
      const n = grand.n + (second?.n ?? 0);
      if (n <= 4 || (n === 5 && second)) {
        const l = Math.min((178 - (second ? 7 : 0) - 3 * (n - (second ? 2 : 1))) / n, 87.5);
        const cs = [grand, ...(second ? [second] : [])];
        html = `<div class="rangs" style="grid-template-columns:${cs.map((c) => `${(l * c.n + 3 * (c.n - 1)).toFixed(1)}mm`).join(" ")}">${cs.map((c) => rang(c, l)).join("")}${cs.map(quoi).join("")}</div>`;
        h = 45 + l / 0.5625 + 16;
      } else if (!second) {
        html = `<div style="margin-top:11mm">${enRangees(grand, 82)}${quoi(grand)}</div>`;
        h = 45 + 167 + 14;
      } else {
        html = [grand, second].map((c) => `<div style="margin-top:11mm">${rang(c, Math.min((178 - 3 * (c.n - 1)) / c.n, 78 * c.rapport))}${quoi(c)}</div>`).join("");
        h = 225;
      }
      const enDeux = Array.from({ length: Math.ceil(faire.length / 2) }, (_, i) => Math.max(...faire.slice(i * 2, i * 2 + 2).map((x) => lignesDe(x, 29)))).reduce((n, x) => n + x * 7.4 + 5, 14);
      if (aFaire && !motsA.length && !aLister.length && !eviter.length && h + enDeux < 268) {
        html += `<div class="bas-page">${consignes(17, true)}</div>`;
        h += enDeux;
        aFaire = false;
      } else if (aDire && h + hMots + 14 < 262) {
        html += `<div class="${aLister.length ? "" : "bas-page"}"${aLister.length ? ' style="margin-top:14mm"' : ""}>${blocMots}</div>`;
        h += hMots + 14;
        aDire = false;
      }
    }
    if (aLister.length && h + hListe(aLister) + 10 < 272) {
      html += `<div class="bas-page">${liste(aLister)}</div>`;
      aLister = [];
    }
    pages.push({ classe: "", html: titreLivre + html });
  }
  const peu = (l: string[]) => l.length < 5 && lignesDe(l.join("\n"), 26) < 8;
  // Une très longue liste : les premières lignes remplissent leurs pages, la fin suit le chemin habituel.
  while (hListe(aLister) > 215) {
    let k = 0;
    for (let n = 0; k < aLister.length && (k === 0 || n + hListe([aLister[k]]) < 205); k++) n += hListe([aLister[k]]);
    pages.push({ classe: "", html: `${h2Reste}<div style="margin-top:12mm">${liste(aLister.slice(0, k))}</div>` });
    aLister = aLister.slice(k);
  }
  const suiteListe = aLister.length ? `${h2Reste}<div class="${peu(aLister) ? "grand bas-page" : ""}"${peu(aLister) ? "" : ' style="margin-top:12mm"'}>${liste(aLister)}</div>` : "";
  const h2Mots = `<h2>${esc(t("Ce que tu mentionnes"))}</h2>`;
  if (!aDire) {
    if (suiteListe) pages.push({ classe: "", html: suiteListe });
  } else if (peu(motsA) && (!suiteListe || peu(aLister))) {
    if (suiteListe) pages.push({ classe: "", html: suiteListe });
    pages.push({ classe: "", html: `${h2Mots}<div class="grand bas-page">${blocMots}</div>` });
  } else if (hListe(aLister) + hMots < 185)
    pages.push({ classe: "", html: `${suiteListe}${suiteListe ? h2Mots.replace("<h2>", '<h2 style="margin-top:26mm">') : h2Mots}<div style="margin-top:12mm">${blocMots}</div>` });
  else {
    if (suiteListe) pages.push({ classe: "", html: suiteListe });
    let page: string[][] = [];
    let n = 0;
    let titre = h2Mots;
    const finir = () => { if (page.length) pages.push({ classe: "", html: `${titre}<div${titre ? ' style="margin-top:12mm"' : ""}>${blocDe(page)}</div>` }); page = []; n = 0; titre = ""; };
    for (const l of rangees) {
      if (n + hRangee(l) > 212) finir();
      page.push(l);
      n += hRangee(l);
    }
    finir();
  }

  // 3. Oui à gauche, non à droite : on voit la limite avant de lire.
  // La plus grande taille qui tient ; au-delà de la plus petite, la suite passe à la page d'après.
  const TAILLES = [[34, 13, 15, 15.6], [24, 10, 21, 11.2], [19, 8, 27, 9.2], [16, 6.4, 32, 7.6], [13.5, 5, 38, 6.4]] as const;
  const large = faire.length && eviter.length ? 1 : 1.9;
  const enPages = (l: string[]) => {
    const haut = (x: string, [, ecart, parLigne, ligne]: (typeof TAILLES)[number]) => lignesDe(x, parLigne * large) * ligne + ecart;
    const taille = TAILLES.find((z) => [faire, eviter].every((c) => c.reduce((n, x) => n + haut(x, z), 0) < 205)) ?? TAILLES[4]; // le même corps des deux côtés
    const p: string[][] = [];
    let n = Infinity;
    for (const x of l) {
      const h = haut(x, taille);
      if (n + h > 205) {
        p.push([]);
        n = 0;
      }
      p[p.length - 1].push(x);
      n += h;
    }
    return p.map((q) => ({ q, taille }));
  };
  const colonne = (c: ReturnType<typeof enPages>[number] | undefined, mot: string, classe: string) =>
    c ? `<div class="${classe}"><p class="mot">${esc(mot)}</p><ul style="--f:${c.taille[0]}pt;--e:${c.taille[1]}mm">${c.q.map((x) => `<li>${ordre(x)}</li>`).join("")}</ul></div>` : "";
  const oui = aFaire ? enPages(faire) : [];
  const non = enPages(eviter);
  for (let i = 0; i < Math.max(oui.length, non.length); i++)
    if (!aFaire || !eviter.length) {
      const [c, titre] = oui[i] ? [oui[i], t("Ce que tu fais")] : [non[i], t("Ce que tu évites")];
      pages.push({ classe: oui[i] ? "" : "bx", html: `<h2>${esc(titre)}</h2><ul class="consignes seules" style="font-size:${c.taille[0]}pt;gap:${c.taille[1]}mm">${c.q.map((x) => `<li>${ordre(x)}</li>`).join("")}</ul>` });
    } else pages.push({ classe: `face${oui[i] && non[i] ? "" : " seul"}`, html: colonne(oui[i], t("Oui"), "oui") + colonne(non[i], t("Non"), "non") });

  // 4. Le script, en entier : un film quand il est écrit par moments.
  const moments = script ? momentsDe(script) : null;
  const parle = /<q/.test(paroles(script));
  const legende = m ? `${fort("En bordeaux,")} ce qui se dit. En noir, ce qui se montre.` : t("{a} ce que tu dis. En noir, ce que tu montres.", { a: fort(t("En bordeaux,")) });
  const titreScript = `<h2>${esc(m ? "Le script" : t("Ton script"))}</h2>${parle ? `<p class="cle">${tons(legende).replace("<b>", "<em>").replace("</b>", "</em>")}</p>` : ""}`;
  if (moments) {
    // La plus grande taille qui tient sur une page ; sinon la taille normale, sur plusieurs.
    const haut = (x: string, k: number) =>
      [...x.matchAll(CITATION)].reduce((n, c) => n + lignesDe(c[0], 26 / k) * 11 * k + 7, 0) + lignesDe(x.replace(CITATION, "").trim(), 46 / k) * 7.8 * k + 10;
    const k = [1.28, 1.14].find((x) => moments.reduce((n, m) => n + haut(m.texte, x), 0) < 200) ?? 1;
    let page: string[] = [];
    let n = 0;
    let premiere = true;
    const finir = () => {
      if (page.length) pages.push({ classe: "", html: `${premiere ? titreScript : ""}<div class="film${page.length > 2 && n > 100 ? " plein" : ""}" style="--k:${k}${premiere ? "" : ";margin-top:0"}">${page.join("")}</div>` });
      premiere = false;
      page = [];
      n = 0;
    };
    for (const m of moments)
      pagesDeScript(m.texte, 20, 46).forEach((bout, i) => {
        const h = haut(bout, k);
        if (n + h > 208) finir();
        page.push(`<div class="temps"><h3>${i ? "" : esc(m.titre)}</h3><p>${paroles(bout)}</p></div>`);
        n += h;
      });
    finir();
  } else if (script) {
    // Un script court se lit en grand : il n'a pas à flotter en haut d'une page vide.
    const [f, place, parLigne] = script.length < 170 ? [44, 12, 22] : script.length < 320 ? [32, 15, 31] : script.length < 640 ? [22, 21, 45] : [16, 27, 62];
    pagesDeScript(script, place, parLigne).forEach((x, i) => pages.push({ classe: "", html: `${i ? "" : titreScript}<div class="texte" style="font-size:${f}pt${f > 30 ? ";font-weight:300;line-height:1.12;letter-spacing:-.04em" : f > 20 ? ";line-height:1.25;letter-spacing:-.03em" : ""}${i ? ";margin-top:0" : f > 30 ? ";margin:auto 0 9mm" : ""}">${paroles(x)}</div>` }));
  }

  // 5. La suite, dans l'ordre : ce qu'il fait maintenant, et quand il a le droit de publier.
  const pas: [string, string][] = [
    [t("Propose ton idée"), t("Dans l'app, avant de tourner.")],
    [t("Attends notre oui"), t("On la valide avec la marque.")],
    [t("Envoie ta vidéo"), jour ? t("Dans l'app, avant le {date}.", { date: fort(jour) }) : t("Dans l'app, dès qu'elle est prête.")],
    /\bugc\b/i.test(`${b.deliverables} ${livrables.join(" ")}`)
      ? [t("Rien à publier"), t("La marque s'en sert sur ses comptes.")]
      : [t("Publie"), t("Une fois validée. Colle ensuite le lien dans l'app.")],
  ];
  if (!m) pages.push({
    classe: "bx",
    html: `<h2>${esc(t("La suite"))}</h2><div class="pas">${pas.map(([h, p], i) => `<div><p class="no">${i + 1}</p><h3>${esc(h)}</h3><p class="g">${tons(p)}</p></div>`).join("")}</div><div class="fin" style="margin-bottom:8mm">${logo(true)}<p class="g">${tons(t("{q} Écris-nous dans l'app avant de tourner.", { q: fort(t("Un doute ?")) }))}</p></div>`,
  });

  const bord = (i: number) => (i ? `<p class="bord"><span>${esc(`${marque}, ${nom}`)}</span><span>${i + 1} / ${pages.length}</span></p>` : "");
  return (
    docHead(pdfFileTitle(t("Brief {brand} {name}", { brand: marque, name: nom })), css()) +
    `<body class="plein">${pages.map((p, i) => `<section class="pg ${p.classe}">${p.html}${bord(i)}</section>`).join("")}</body></html>`
  );
}

/** Le brief remis à la marque : en français, sans rien de ce qui se dit entre l'agence et le créateur. */
export const briefMarquePdf = (b: BriefAPresenter & { budget?: string | null }, nom: string, o: { photo?: string | null } = {}) =>
  briefCreateurPdf(b, nom, (fr, vars) => fr.replace(/\{(\w+)\}/g, (x, k: string) => String(vars?.[k] ?? x)), "fr", { ...o, marque: { budget: b.budget && b.budget.trim() !== "—" ? b.budget.trim() : "" } });
