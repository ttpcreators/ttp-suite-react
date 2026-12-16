/**
 * Les beaux documents de l'agence (demande de Marc, 16 décembre 2026) : idées de contenu, plan
 * d'action, proposition, veille. Alfred écrit le fond dans un fichier `.document.json`, ce module
 * fait la mise en page : couverture bordeaux, pages claires,
 * polices de la charte (Bricolage Grotesque, Playfair Display italique : choix de Marc, ni l'une ni
 * l'autre ne « fait IA »).
 * Il ne dessine donc jamais lui même, et chaque document sort pareil.
 *
 * Ce module est aussi exigeant sur le fond : une idée sans accroche ou sans raison d'être de CE
 * créateur, une étape sans date, sans responsable ou sans preuve de fin sont refusées, avec la
 * liste complète de ce qu'il faut corriger.
 *
 * Embarqué dans `agents/alfred/contrats.mjs` (npm run alfred:contrats).
 */
import { docHead, docToday, esc, pdfFileTitle, ttpLogoUrl } from "./pdfDoc";

type Brut = Record<string, unknown>;
/** Le logo blanc et les deux polices de la charte (dossier charte/ de l'iMac), en adresses data: ou file:. */
export type CharteTtp = { logo?: string; bricolage?: string; playfair?: string };

const GENRES: Record<string, string> = {
  idees: "Idées de contenu",
  plan: "Plan d'action",
  proposition: "Proposition",
  veille: "Veille créative",
  bilan: "Bilan de collaboration",
  note: "Note",
};

const obj = (v: unknown): Brut => (v && typeof v === "object" && !Array.isArray(v) ? (v as Brut) : {});
const arr = (v: unknown): Brut[] => (Array.isArray(v) ? v.map(obj) : []);

/** Texte propre : pas de tiret long, espaces insécables devant la ponctuation double et les unités. */
const t = (v: unknown): string =>
  (typeof v === "string" || typeof v === "number" ? String(v) : "")
    .replace(/\s+[—–]\s+/g, ", ")
    .replace(/[—–]/g, "-")
    .trim()
    .replace(/ ([:;!?»€%])/g, " $1")
    .replace(/(\p{L})'(?=[\p{L}\d«])/gu, "$1’")
    .replace(/« /g, "« ")
    .replace(/(\d) (?=\d{3}\b)/g, "$1 ");
const h = (v: unknown): string => esc(t(v));
/** Un titre : un ou deux mots entre étoiles passent en Playfair italique (« La gourde *oubliée* »). */
const titreH = (v: unknown): string => h(v).replace(/\*([^*]+)\*/g, "<i>$1</i>");
const lignes = (v: unknown): string[] => (Array.isArray(v) ? v.map(t).filter(Boolean) : []);

const imageOk = (u: unknown): u is string =>
  typeof u === "string" && (/^https:\/\/[^\s"'<>]+$/.test(u) || /^file:\/\/\/[^"'<>]+\.(jpe?g|png|webp)$/i.test(u));

/** Ce qui trahit un document pas fini : un champ à remplir ou un texte d'attente. */
const PAS_FINI = /\[[^\]]{2,40}\]|\bXX+\b|\blorem\b|à compléter|\bTODO\b|\bTBD\b/i;

const CSS = `
:root{--bx:#49060E;--creme:#F4EFEA;--ink:#0B0B0D;--accent:#49060E;--sans:"Bricolage Grotesque","Helvetica Neue",Helvetica,Arial,sans-serif;--ital:"Playfair Display",Georgia,serif}
.wrap{max-width:none;padding:0}
body{font-size:10pt;line-height:1.55}
@page{size:A4;margin:17mm 18mm 19mm;
  @bottom-left{content:"TTP Creators";font-family:"Bricolage Grotesque",Helvetica,Arial,sans-serif;font-size:8.5pt;color:#8a8a86}
  @bottom-right{content:counter(page) " / " counter(pages);font-family:"Bricolage Grotesque",Helvetica,Arial,sans-serif;font-size:7.5pt;letter-spacing:0;color:#8a8a86}}
@page couv{margin:0;@bottom-left{content:none}@bottom-right{content:none}}

.couv{page:couv;position:relative;overflow:hidden;width:210mm;height:297mm;background:var(--bx);color:#fff;
  padding:18mm;display:flex;flex-direction:column;break-after:page}
.couv .photo{position:absolute;right:0;top:0;width:100%;height:150mm;object-fit:cover;object-position:center 25%}
.couv .voile{position:absolute;left:0;top:0;width:100%;height:150.5mm;background:linear-gradient(180deg,rgba(73,6,14,.35) 0,rgba(73,6,14,.1) 45%,#49060E 100%)}
.couv>.haut,.couv>.bloc,.couv>.bas{position:relative}
.couv .haut{display:flex;justify-content:space-between;align-items:flex-start;font-size:9pt}
.couv .haut img{height:17mm;width:auto;display:block}
.couv .bloc{margin-top:auto;padding-bottom:22mm}
.couv .genre{font-size:11pt;margin:0 0 6mm;color:#e9dcd8}
.couv h1{font-family:var(--sans);font-weight:500;font-size:60pt;line-height:1.02;letter-spacing:-.05em;max-width:165mm;color:#fff}
.couv h1.long{font-size:48pt}
h1 i,h2 i,h3 i,.p i,.hook i,.fin i{font-family:var(--ital);font-style:italic;font-weight:500;letter-spacing:-.015em;font-variant-numeric:lining-nums;color:inherit}
.couv h1 i{color:#fff}
.couv .sous{margin:8mm 0 0;font-size:12.5pt;line-height:1.5;max-width:120mm;color:#f1e7e4}
.couv .bas{display:flex;justify-content:space-between;gap:8mm;padding-top:5mm;border-top:.5pt solid rgba(255,255,255,.3);font-size:9pt;color:#f1e7e4}

.part{margin:0 0 13mm}
.part.neuve{break-before:page}
.part>h2{font-weight:500;font-size:20pt;line-height:1.12;letter-spacing:-.035em;margin:0 0 5mm;color:var(--bx);break-after:avoid;text-wrap:balance}
.part p,.etapes .d,.plans figcaption,.raisons dd{text-wrap:pretty}
.part p{margin:0 0 3mm;max-width:142mm;orphans:3;widows:3}
.part .intro{font-weight:500;font-size:13.5pt;line-height:1.4;letter-spacing:-.02em;max-width:155mm;color:var(--ink)}
.source{font-size:8pt;line-height:1.45;color:#6b6b67}
.source a{color:inherit}

.chiffres{display:flex;gap:9mm;margin:0}
.chiffres div{flex:1;border-top:1.2pt solid var(--bx);padding-top:3mm;break-inside:avoid}
.chiffres b{display:block;font-weight:500;font-size:26pt;line-height:1;letter-spacing:-.05em;white-space:nowrap}
.chiffres span{display:block;margin-top:2mm;font-size:8.8pt;line-height:1.4;color:#55554f}

.points{list-style:none;margin:0;padding:0}
.points li{padding:2.7mm 0;border-bottom:.5pt solid var(--soft);break-inside:avoid}
.points li:first-child{border-top:.5pt solid var(--soft)}
.points b{font-weight:600}

table.tab{width:100%;border-collapse:collapse;font-size:9.2pt;line-height:1.45}
.tab th{font-weight:600;text-align:left;padding:0 3mm 2.2mm 0;border-bottom:1pt solid var(--ink);vertical-align:bottom}
.tab td{padding:2.8mm 3mm 2.8mm 0;border-bottom:.5pt solid var(--soft);vertical-align:top}
.tab.court{break-inside:avoid}.tab tr{break-inside:avoid}.tab thead{display:table-header-group}
.tab .num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}

.dit{margin:0 0 13mm;padding:0;break-inside:avoid}
.dit q{quotes:none;display:block;font-family:var(--ital);font-style:italic;font-size:23pt;line-height:1.18;max-width:160mm;text-wrap:balance}
.dit cite{display:block;margin-top:3mm;font-style:normal;font-size:9pt;color:#55554f}

.but{background:var(--creme);border-radius:3mm;padding:9mm 10mm;margin:0 0 13mm;display:flex;justify-content:space-between;align-items:flex-end;gap:10mm;break-inside:avoid}
.but .p{font-weight:500;font-size:20pt;line-height:1.14;letter-spacing:-.04em;margin:1.5mm 0 0;max-width:108mm;text-wrap:balance}
.but small{font-size:9pt;color:#55554f}
.but .m{text-align:right;flex:none}
.but .m b{display:block;font-weight:500;font-size:30pt;line-height:1;letter-spacing:-.05em;color:var(--bx);white-space:nowrap}

.etapes{margin:0;padding:0;list-style:none}
.etapes li{display:grid;grid-template-columns:27mm 1fr 24mm;gap:0 5mm;padding:4mm 0;border-top:.5pt solid var(--soft);break-inside:avoid}
.etapes li:last-child{border-bottom:.5pt solid var(--soft)}
.etapes .q{font-weight:500;font-size:11.5pt;line-height:1.3;letter-spacing:-.025em;color:var(--bx)}
.etapes .a{font-weight:600;font-size:10.5pt;line-height:1.4}
.etapes .d{display:block;font-weight:400;font-size:9.4pt;color:#3c3c39;margin-top:1mm}
.etapes .f{display:flex;gap:2.2mm;font-size:9pt;color:#55554f;margin-top:2mm;line-height:1.45}
.etapes .f i{flex:none;width:3mm;height:3mm;margin-top:.75mm;border:.7pt solid var(--bx);border-radius:.6mm}
.etapes .o{font-size:9.4pt;text-align:right;line-height:1.4}

.idee{break-before:page;break-inside:avoid;height:255mm;display:flex;flex-direction:column}
.idee .tete{display:flex;justify-content:space-between;align-items:baseline;gap:8mm;font-size:9.2pt;color:#55554f;padding-bottom:3mm;border-bottom:.5pt solid var(--soft)}
.idee .tete b{color:var(--bx);font-weight:600}
.idee h3{font-weight:500;font-size:32pt;line-height:1.02;letter-spacing:-.045em;margin:8mm 0 4mm;text-wrap:balance}
.idee .pitch{font-size:10.6pt;line-height:1.5;margin:0;max-width:148mm}
.idee .hook{margin:7mm 0;background:var(--bx);color:#fff;border-radius:3mm;padding:6mm 8mm 6.5mm}
.idee .hook small{display:block;font-size:8.6pt;color:#e9dcd8;margin-bottom:1.6mm}
.idee .hook p{margin:0;font-weight:500;font-size:18pt;line-height:1.2;letter-spacing:-.035em;text-wrap:balance}
/* Les cadres prennent la place qui reste : une idée tient toujours sur sa page. */
.plans{flex:1 1 0;min-height:56mm;max-height:100mm;display:grid;grid-auto-flow:column;grid-auto-columns:1fr;grid-template-rows:minmax(0,1fr) auto;gap:0 5mm}
.plans.trois{max-height:108mm}
.plans figure{display:contents}
.plans .vue{position:relative;min-height:0;background:var(--creme);border-radius:2.5mm;overflow:hidden;display:flex;align-items:center;justify-content:center;padding:9mm 4mm 5mm}
.plans .vue img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.plans .vue em{position:absolute;left:3.4mm;top:3mm;font-style:normal;font-size:7.6pt;color:#6b6b67}
.plans .vue strong{font-weight:500;font-size:12.5pt;line-height:1.2;letter-spacing:-.03em;text-align:center;text-wrap:balance}
.plans.trois .vue strong{font-size:16pt}
.plans .vue u{text-decoration:none;font-size:8pt;color:#8a8a86}
.plans .img strong{position:absolute;left:3mm;right:3mm;bottom:4mm;color:#fff;background:rgba(11,11,13,.62);border-radius:1.5mm;padding:1.5mm 2mm;font-size:11pt}
.plans figcaption{margin-top:2.4mm;font-size:8.8pt;line-height:1.42}
.plans figcaption b{display:block;color:var(--bx);font-weight:600}
.raisons{display:grid;grid-template-columns:1fr 1fr;gap:5mm 9mm;margin:auto 0 0;padding-top:6mm}
.raisons div{border-top:.5pt solid var(--soft);padding-top:2.6mm}
.raisons dt{font-weight:600;font-size:9.2pt;margin:0 0 .8mm}
.raisons dd{margin:0;font-size:9.2pt;line-height:1.45;color:#3c3c39}
.idee .source{margin:4mm 0 0}

.couv.fin{break-before:page;break-after:auto}
.couv.fin .bloc{margin:auto 0;padding:0}
.couv.fin p{margin:0;max-width:150mm;font-weight:500;font-size:33pt;line-height:1.08;letter-spacing:-.055em;text-wrap:balance}
.couv.fin .sous{font-weight:400;font-size:12.5pt;line-height:1.5;letter-spacing:0;margin-top:8mm;max-width:120mm}
.agence{background:var(--creme);border-radius:3mm;padding:8mm 10mm 5mm;margin:0 0 13mm;break-inside:avoid}
.agence h2{font-weight:500;font-size:17pt;line-height:1.15;letter-spacing:-.035em;margin:0 0 4mm;color:var(--bx)}
.agence .points li{border-color:#dfd6ce}.agence .points li:first-child{border-top:0}.agence .points li:last-child{border-bottom:0}
.contenus{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,54mm);gap:6mm}
.contenus figure{margin:0;break-inside:avoid}
.contenus img{display:block;width:100%;height:88mm;object-fit:cover;object-position:top;border-radius:2.5mm;background:var(--creme)}
.contenus figcaption{margin-top:2.4mm;font-size:8.8pt;line-height:1.42}
.couv .marque{display:flex;align-items:center;gap:5mm}
.couv .marque span{font-size:15pt;line-height:1}
.couv .marque .lm{height:13mm;max-width:44mm;width:auto;object-fit:contain;background:#fff;border-radius:2mm;padding:2mm 3mm}
a{color:inherit;text-decoration-color:#b9aaa6;text-underline-offset:.6mm}
@media screen{body{background:#ddd}.corps{background:#fff;width:210mm;margin:0 auto;padding:17mm 18mm}.couv{margin:0 auto}}
`;

const titreIdee = (i: Brut) => t(i.titre).replace(/\*/g, "");

function verifierIdee(i: Brut, n: number): string[] {
  const p: string[] = [];
  const ou = `idée ${n}${titreIdee(i) ? ` (${titreIdee(i)})` : ""}`;
  const trop = (cle: string, max: number) => {
    if (t(i[cle]).length > max) p.push(`${ou} : « ${cle} » trop long (${t(i[cle]).length} caractères, ${max} au plus)`);
  };
  if (!titreIdee(i)) p.push(`${ou} : il manque « titre »`);
  if (!t(i.accroche)) p.push(`${ou} : il manque « accroche », la phrase exacte des 3 premières secondes`);
  if (t(i.pourquoi_lui).length < 30) p.push(`${ou} : « pourquoi_lui » doit dire ce que seul ce créateur peut apporter`);
  if (!t(i.format)) p.push(`${ou} : il manque « format » (réseau et durée)`);
  const plans = arr(i.plans);
  if (plans.length < 3 || plans.length > 4) p.push(`${ou} : « plans » attend 3 ou 4 plans, il y en a ${plans.length}`);
  plans.forEach((pl, k) => {
    if (!t(pl.temps) || !t(pl.image)) p.push(`${ou}, plan ${k + 1} : il faut « temps » et « image » (ce qu'on voit)`);
    if (t(pl.image).length > 100) p.push(`${ou}, plan ${k + 1} : « image » trop long (100 caractères au plus)`);
    if (t(pl.ecran).length > 36) p.push(`${ou}, plan ${k + 1} : « ecran » trop long (36 caractères au plus)`);
  });
  trop("titre", 46);
  trop("pitch", 200);
  trop("accroche", 95);
  for (const c of ["pourquoi_lui", "marque", "tournage", "mesure"]) trop(c, 180);
  trop("source", 130);
  return p;
}

function pageIdee(i: Brut, n: number, total: number): string {
  const plans = arr(i.plans)
    .map((p) => {
      const photo = imageOk(p.photo) ? p.photo : "";
      return (
        `<figure><div class="vue${photo ? " img" : ""}">` +
        (photo ? `<img src="${esc(photo)}" alt="">` : t(p.cadre) ? `<em>${h(p.cadre)}</em>` : "") +
        (t(p.ecran) ? `<strong>${h(p.ecran)}</strong>` : photo ? "" : `<u>sans texte</u>`) +
        `</div><figcaption><b>${h(p.temps)}</b>${h(p.image)}</figcaption></figure>`
      );
    })
    .join("");
  const raisons = (
    [
      ["Pourquoi ça n'appartient qu'à " + (t(i.createur) || "ce créateur"), i.pourquoi_lui],
      ["La place de la marque", i.marque],
      ["Le tournage", i.tournage],
      ["Ce qu'on mesure", i.mesure],
    ] as [string, unknown][]
  )
    .filter(([, v]) => t(v))
    .map(([l, v]) => `<div><dt>${esc(l)}</dt><dd>${h(v)}</dd></div>`)
    .join("");
  return (
    `<article class="idee"><div class="tete"><b>Idée ${n} sur ${total}</b><span>${h(i.format)}</span></div>` +
    `<h3>${titreH(i.titre)}</h3>${t(i.pitch) ? `<p class="pitch">${h(i.pitch)}</p>` : ""}` +
    `<div class="hook"><small>Les trois premières secondes</small><p>${titreH(i.accroche)}</p></div>` +
    `<div class="plans${arr(i.plans).length === 3 ? " trois" : ""}">${plans}</div><dl class="raisons">${raisons}</dl>` +
    (t(i.source) ? `<p class="source">D'où vient l'idée : ${h(i.source)}</p>` : "") +
    `</article>`
  );
}

/** Une case de tableau ou une légende : un texte, ou { "texte", "lien" } vers la publication. */
function cellule(c: unknown): string {
  const o = obj(c);
  if (!t(o.texte)) return h(c);
  const lien = String(o.lien ?? "");
  return /^https:\/\/[^\s"'<>]+$/.test(lien) ? `<a href="${esc(lien)}">${h(o.texte)}</a>` : h(o.texte);
}

/** Une rubrique → son HTML, ou ce qui ne va pas. */
function rubrique(s: Brut, n: number, logo: string): { html: string; fin?: string; soucis: string[] } {
  const soucis: string[] = [];
  const type = t(s.type);
  const ou = `rubrique ${n} (${t(s.titre) || type || "sans titre"})`;
  const titre = t(s.titre) ? `<h2>${titreH(s.titre)}</h2>` : "";
  const source = t(s.source) ? `<p class="source" style="margin-top:3mm">Source : ${h(s.source)}</p>` : "";
  const part = (dedans: string) => `<section class="part${s.nouvelle_page === true ? " neuve" : ""}">${titre}${dedans}${source}</section>`;
  const intro = t(s.intro) ? `<p>${h(s.intro)}</p>` : "";
  switch (type) {
    case "texte": {
      const ps = (Array.isArray(s.texte) ? lignes(s.texte) : t(s.texte).split(/\n{2,}/)).filter(Boolean);
      if (!ps.length) soucis.push(`${ou} : « texte » est vide`);
      return { html: part(ps.map((p, k) => `<p${k === 0 && s.grand === true ? ' class="intro"' : ""}>${h(p)}</p>`).join("")), soucis };
    }
    case "chiffres": {
      const c = arr(s.chiffres);
      if (!c.length || c.length > 4) soucis.push(`${ou} : un à quatre chiffres, il y en a ${c.length}`);
      for (const x of c) {
        if (!t(x.valeur) || !t(x.libelle)) soucis.push(`${ou} : chaque chiffre a une « valeur » et un « libelle »`);
        if (t(x.valeur).length > 10) soucis.push(`${ou} : « ${t(x.valeur)} » est trop long pour un chiffre (10 caractères au plus)`);
      }
      if (!t(s.source)) soucis.push(`${ou} : des chiffres sans « source » (d'où ils viennent, et leur date)`);
      return { html: part(intro + `<div class="chiffres">${c.map((x) => `<div><b>${h(x.valeur)}</b><span>${h(x.libelle)}</span></div>`).join("")}</div>`), soucis };
    }
    case "agence":
    case "points": {
      const pts = Array.isArray(s.points) ? s.points : [];
      const li = pts
        .map((p) => (typeof p === "string" ? h(p) : `<b>${h(obj(p).fort)}</b> ${h(obj(p).texte)}`).trim())
        .filter((x) => x && x !== "<b></b>");
      if (!li.length) soucis.push(`${ou} : « points » est vide`);
      const ul = `<ul class="points">${li.map((x) => `<li>${x}</li>`).join("")}</ul>`;
      if (type === "agence") return { html: `<section class="agence"><h2>${titreH(s.titre) || "Ce que l’agence a pris en charge"}</h2>${ul}</section>`, soucis };
      return { html: part(intro + ul), soucis };
    }
    case "contenus": {
      const c = arr(s.contenus).filter((x) => imageOk(x.photo));
      if (!c.length || c.length > 3) soucis.push(`${ou} : une à trois images lisibles (« photo » : https, ou un fichier de etat/ qui existe), il y en a ${c.length}`);
      return { html: part(intro + `<div class="contenus">${c.map((x) => `<figure><img src="${esc(x.photo)}" alt=""><figcaption>${cellule(x)}</figcaption></figure>`).join("")}</div>`), soucis };
    }
    case "tableau": {
      const col = lignes(s.colonnes);
      const rows = Array.isArray(s.lignes) ? s.lignes.filter(Array.isArray) : [];
      if (col.length < 2 || col.length > 5) soucis.push(`${ou} : deux à cinq « colonnes »`);
      if (!rows.length) soucis.push(`${ou} : « lignes » est vide`);
      if (rows.some((r) => r.length !== col.length)) soucis.push(`${ou} : chaque ligne a autant de cases que de colonnes`);
      // Une colonne de nombres s'aligne à droite.
      const nombre = col.map((_, k) => rows.length > 0 && rows.every((r) => /^[\d\s  .,+-]+[€%kM]?$/.test(t(r[k])) && /\d/.test(t(r[k]))));
      const cl = (k: number) => (nombre[k] ? ' class="num"' : "");
      return {
        html: part(
          intro +
            `<table class="tab${rows.length < 9 ? " court" : ""}"><thead><tr>${col.map((c, k) => `<th${cl(k)}>${esc(c)}</th>`).join("")}</tr></thead><tbody>` +
            rows.map((r) => `<tr>${r.map((c: unknown, k: number) => `<td${cl(k)}>${cellule(c)}</td>`).join("")}</tr>`).join("") +
            `</tbody></table>`,
        ),
        soucis,
      };
    }
    case "citation":
      if (!t(s.texte)) soucis.push(`${ou} : « texte » est vide`);
      return { html: `<blockquote class="dit"><q>${h(s.texte)}</q>${t(s.qui) ? `<cite>${h(s.qui)}</cite>` : ""}</blockquote>`, soucis };
    case "objectif":
      if (!t(s.phrase)) soucis.push(`${ou} : il manque « phrase », l'objectif en une phrase`);
      if (!t(s.mesure) || !t(s.date)) soucis.push(`${ou} : un objectif a une « mesure » (le chiffre à atteindre) et une « date »`);
      if (t(s.mesure).length > 12) soucis.push(`${ou} : « mesure » est trop long (12 caractères au plus)`);
      return {
        html: `<section class="but"><div><small>L'objectif</small><p class="p">${titreH(s.phrase)}</p></div><div class="m"><b>${h(s.mesure)}</b><small>${h(s.date)}</small></div></section>`,
        soucis,
      };
    case "etapes": {
      const e = arr(s.etapes);
      if (!e.length) soucis.push(`${ou} : « etapes » est vide`);
      e.forEach((x, k) => {
        const manque = ["quand", "action", "qui", "fini_quand"].filter((c) => !t(x[c]));
        if (manque.length) soucis.push(`${ou}, étape ${k + 1} : il manque ${manque.map((m) => `« ${m} »`).join(", ")}`);
        if (/^(bient[oô]t|asap|rapidement|d[eè]s que possible|prochainement|plus tard)\b/i.test(t(x.quand))) soucis.push(`${ou}, étape ${k + 1} : « ${t(x.quand)} » n'est pas une date`);
      });
      return {
        html: part(
          intro +
            `<ol class="etapes">${e
              .map(
                (x) =>
                  `<li><span class="q">${h(x.quand)}</span><span><span class="a">${h(x.action)}</span>${t(x.detail) ? `<span class="d">${h(x.detail)}</span>` : ""}` +
                  `<span class="f"><i></i><span>Fini quand ${h(x.fini_quand).replace(/^(fini )?quand /i, "")}</span></span></span><span class="o">${h(x.qui)}</span></li>`,
              )
              .join("")}</ol>`,
        ),
        soucis,
      };
    }
    case "idees": {
      const ids = arr(s.idees);
      if (!ids.length) soucis.push(`${ou} : « idees » est vide`);
      ids.forEach((i, k) => soucis.push(...verifierIdee(i, k + 1)));
      const titres = ids.map((i) => titreIdee(i).toLowerCase());
      if (new Set(titres).size < titres.length) soucis.push(`${ou} : deux idées ont le même titre`);
      return { html: ids.map((i, k) => pageIdee(i, k + 1, ids.length)).join(""), soucis };
    }
    case "suite":
      if (!t(s.texte)) soucis.push(`${ou} : « texte » est vide (la prochaine action)`);
      if (t(s.texte).length > 110) soucis.push(`${ou} : « texte » trop long (110 caractères au plus)`);
      // La prochaine action est la dernière page du document, seule.
      return {
        html: "",
        fin: `<section class="couv fin"><div class="haut"><img src="${esc(logo)}" alt="TTP Creators"><span>La suite</span></div><div class="bloc"><p>${titreH(s.texte)}</p>${t(s.note) ? `<p class="sous">${h(s.note)}</p>` : ""}</div><div class="bas"><span>TTP Creators</span><span>partnerships@ttpcreators.pro</span></div></section>`,
        soucis,
      };
    default:
      return { html: "", soucis: [`${ou} : type « ${type} » inconnu (texte, chiffres, points, tableau, contenus, agence, citation, objectif, etapes, idees, suite)`] };
  }
}

/** Les polices de la charte : Bricolage Grotesque partout, Playfair Display italique pour un mot ou deux. */
function polices(c: CharteTtp): string {
  const face = (nom: string, style: string, poids: string, u?: string) =>
    u && /^(data:font\/ttf;base64,[\w+/=]+|https:\/\/[^\s"'<>()]+)$/.test(u) ? `@font-face{font-family:"${nom}";font-style:${style};font-weight:${poids};font-display:block;src:url("${u}")}` : "";
  return face("Bricolage Grotesque", "normal", "200 800", c.bricolage) + face("Playfair Display", "italic", "500", c.playfair);
}

/** Toutes les phrases du document, pour chercher un texte pas fini. */
const textes = (v: unknown): string[] => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(textes) : []);

/** Données d'Alfred → HTML du document, ou la liste de ce qu'il faut corriger. */
export function renderDocumentTtp(input: unknown, charte: CharteTtp = {}): { html: string; titre: string } | { erreur: string } {
  const d = obj(input);
  const soucis: string[] = [];
  const genre = t(d.genre);
  if (!GENRES[genre]) soucis.push(`« genre » inconnu (${Object.keys(GENRES).join(", ")})`);
  if (!t(d.titre)) soucis.push("il manque « titre »");
  if ((t(d.titre) + t(d.titre_italique)).length > 70) soucis.push("le titre de couverture est trop long (70 caractères au plus, « titre_italique » compris)");
  if (!t(d.pour)) soucis.push("il manque « pour » (à qui s'adresse le document)");
  if (t(d.sous_titre).length > 220) soucis.push("« sous_titre » trop long (220 caractères au plus)");
  const logo = imageOk(charte.logo) ? charte.logo : ttpLogoUrl();
  const rubriques = arr(d.rubriques);
  if (!rubriques.length) soucis.push("il manque « rubriques »");
  const types = rubriques.map((r) => t(r.type));
  if (types.filter((x) => x === "suite").length !== 1 || types[types.length - 1] !== "suite") soucis.push("le document finit par une seule rubrique « suite » : la prochaine action, avec sa date");
  if (genre === "idees" && !types.includes("idees")) soucis.push("un document d'idées a une rubrique « idees »");
  if (genre === "plan") for (const x of ["objectif", "etapes"]) if (!types.includes(x)) soucis.push(`un plan d'action a une rubrique « ${x} »`);
  if (genre === "bilan") {
    if (!t(d.marque) || !t(d.createur)) soucis.push("un bilan a une « marque » et un « createur »");
    if (!types.includes("tableau")) soucis.push("un bilan montre, dans un « tableau », ce que la marque avait demandé et ce qui a été livré");
    if (!types.includes("agence")) soucis.push("un bilan a une rubrique « agence » : ce que TTP a fait, avec des faits de cette collab");
    if (!types.includes("chiffres") && t(d.sans_chiffres).length < 30)
      soucis.push("un bilan sans « chiffres » : dis dans « sans_chiffres » où tu les as cherchés et pourquoi ils manquent (ce texte n'est pas imprimé)");
  }
  const rendues = rubriques.map((r, k) => rubrique(r, k + 1, logo));
  soucis.push(...rendues.flatMap((r) => r.soucis));
  const trou = textes(d).find((x) => PAS_FINI.test(x));
  if (trou) soucis.push(`un texte n'est pas fini : « ${trou.slice(0, 80)} »`);
  if (soucis.length) return { erreur: soucis.join(" ; ") };

  const photo = imageOk(d.photo) ? d.photo : "";
  const long = (t(d.titre) + t(d.titre_italique)).length > 34;
  const titre = pdfFileTitle(GENRES[genre], [t(d.titre), t(d.titre_italique)].filter(Boolean).join(" "));
  const couv =
    `<section class="couv">${photo ? `<img class="photo" src="${esc(photo)}" alt=""><span class="voile"></span>` : ``}` +
    `<div class="haut"><div class="marque"><img src="${esc(logo)}" alt="TTP Creators">${imageOk(d.logo_marque) ? `<span>×</span><img class="lm" src="${esc(d.logo_marque)}" alt="">` : ""}</div><span>${esc(t(d.date) || docToday())}</span></div>` +
    `<div class="bloc"><p class="genre">${esc(GENRES[genre])}</p><h1${long ? ' class="long"' : ""}>${h(d.titre)}${t(d.titre_italique) ? ` <i>${h(d.titre_italique)}</i>` : ""}</h1>` +
    `${t(d.sous_titre) ? `<p class="sous">${h(d.sous_titre)}</p>` : ""}</div>` +
    `<div class="bas"><span>Pour ${h(d.pour)}</span><span>TTP Creators, Lyon et Genève</span></div></section>`;
  const html = docHead(titre, polices(charte) + CSS) + `<body>${couv}<main class="corps">${rendues.map((r) => r.html).join("")}</main>${rendues.map((r) => r.fin ?? "").join("")}</body></html>`;
  return { html, titre };
}
