/**
 * Le PDF du rapport mensuel, celui qu'on envoie chaque mois au créateur.
 *
 * Direction artistique : celle de la PAGE DE VENTE (Marc, 30 déc. 2026 : « ça fait trop IA, reprends
 * la DA de page de vente » ; règles dans docs/pages-de-vente.md, « Le style »). Donc : un fond est
 * bordeaux ou blanc, jamais une teinte entre les deux ; Bricolage Grotesque seule, une graisse par
 * titre ; coins droits ; la photo bord à bord, sans texte dessus ; pas de tableau ni de liste entre
 * des traits : des phrases en deux tons, l'argent sur une feuille de devis, des étapes numérotées.
 * Quatre pages au plus, une idée par page. Une page sans rien à dire n'existe pas.
 *
 * Fonction pure : rend du HTML, tout texte échappé, rien d'inventé quand une donnée manque.
 */
import { appAssetUrl, docHead, docToday, esc, pdfFileTitle } from "./pdfDoc";
import { formatEuro } from "./money";
import { phraseDuMois, type MonthlyReport, type PlatformStat } from "./monthlyReport";

type T = (fr: string, vars?: Record<string, string | number>) => string;

/** La charte de la page de vente, pour un document à remettre (rapport du mois, brief d'un créateur). */
export const charteCss = () => `
@font-face{font-family:"Bricolage Grotesque";src:url("${esc(appAssetUrl("fonts/bricolage-grotesque.woff"))}") format("woff");font-weight:200 800;font-display:block}
@page{size:A4;margin:0;@bottom-right{content:none}}
body{font:400 12pt/1.45 "Bricolage Grotesque","Helvetica Neue",Arial,sans-serif;letter-spacing:-.01em;color:#0b0b0d}
.pg{position:relative;display:flex;flex-direction:column;width:210mm;height:296.8mm;padding:16mm;overflow:hidden;break-after:page;page-break-after:always;background:#fff}
.pg:last-child{break-after:auto;page-break-after:auto}
/* La page fait un cheveu de moins que la feuille (sinon une page blanche de plus) : l'ombre finit le bord. */
.pg.bx{background:#49060e;color:#fff;box-shadow:.6mm .6mm 0 #49060e}
p,h1,h2,h3{margin:0;font-weight:400;break-after:auto}
b{font-weight:400;color:#0b0b0d}.g{color:#6e6e73}
.bx b{color:#fff}.bx .g{color:rgba(255,255,255,.72)}
h1{font-family:inherit;font-size:58pt;line-height:1;letter-spacing:-.04em;color:#0b0b0d}
h1 span{display:block}
h2{font-size:30pt;line-height:1.06;letter-spacing:-.03em}
h3{font-size:16pt;line-height:1.2;letter-spacing:-.02em}
.coin{display:flex;justify-content:space-between;align-items:center;height:15mm}
.coin img,.fin img{height:15mm;width:auto;display:block}
.photo{position:absolute;left:0;top:43mm;width:210mm;height:146mm;background-color:#49060e;background-size:cover;background-position:50% 24%}
.photo span{position:absolute;left:14mm;bottom:14mm;color:#fff;font-weight:200;line-height:.8;letter-spacing:-.02em;white-space:nowrap}
.une .bas{position:absolute;left:16mm;right:16mm;bottom:17mm}
.une .bas p{margin-top:8mm;font-size:17pt;line-height:1.35;letter-spacing:-.02em;max-width:150mm}
.geant{margin:7mm 0 0 -.05em;font-weight:200;line-height:.86;letter-spacing:-.04em;white-space:nowrap;font-variant-numeric:tabular-nums}
.pg:not(.bx) .geant{color:#49060e}
.sous{margin-top:7mm;font-size:14pt;line-height:1.4;letter-spacing:-.015em;max-width:150mm}
.devis{margin-top:14mm;padding:10mm 11mm 9mm;background:#fff;color:#0b0b0d}
.devis b{color:#0b0b0d}.devis .g{color:#6e6e73}
.entete{display:flex;align-items:center;gap:4mm;margin-bottom:6mm}.entete img{height:10mm;display:block}.entete p:last-child{margin-left:auto}
.li{display:flex;align-items:flex-start;gap:4.5mm;padding:2.6mm 0}
.case{flex:none;position:relative;width:5.4mm;height:5.4mm;margin-top:.5mm;border:.4mm solid #77777d;border-radius:.7mm}
.case.oui{border-color:#49060e;background:#49060e}
.case i{position:absolute;left:1.45mm;top:.5mm;width:1.5mm;height:2.8mm;border:solid #fff;border-width:0 .5mm .5mm 0;transform:rotate(45deg)}
.li div{flex:1;min-width:0}.li h3,.li .prix{font-size:15pt;line-height:1.3;letter-spacing:-.02em}.li p.g{font-size:10.5pt;line-height:1.4}
.prix{white-space:nowrap;font-variant-numeric:tabular-nums}
.total{display:flex;justify-content:space-between;align-items:baseline;margin-top:4mm;padding-top:4mm;border-top:.3mm solid #0b0b0d;font-size:21pt;line-height:1.2;letter-spacing:-.025em;font-variant-numeric:tabular-nums}
.petit{margin-top:4mm;font-size:11pt;line-height:1.5}
.annee{margin-top:auto}
.barres{display:flex;align-items:flex-end;gap:2.4mm;height:32mm;margin-top:7mm}
.barres div{flex:1;display:flex;flex-direction:column;justify-content:flex-end;height:100%;font-size:8.5pt;line-height:1.2;color:rgba(255,255,255,.72)}
.barres u{display:block;margin:1.4mm 0 2mm;border:.3mm solid #fff;text-decoration:none}
.barres .ici{color:#fff}.barres .ici u{background:#fff}.barres .rien u{border-width:.3mm 0 0}
.deux{display:grid;grid-template-columns:1fr 1fr;gap:9mm 12mm;margin-top:9mm}
.deux p{margin-top:1mm;font-size:12pt}
.aud{flex:1;min-height:0;display:flex;flex-direction:column}.deux+.aud,.sous+.aud{margin-top:20mm}
.aud svg{display:block;width:100%;flex:1 1 0;min-height:10mm;max-height:90mm;margin-top:10mm;overflow:visible}
.dits{margin-top:9mm;font-size:14pt;line-height:1.6;letter-spacing:-.015em}
.pas{display:grid;grid-template-columns:1fr 1fr;gap:22mm 12mm;margin-top:26mm}
.pas .no{margin:0 0 9mm -.04em;font-size:92pt;font-weight:200;line-height:.8;letter-spacing:-.05em;font-variant-numeric:tabular-nums}
.pas h3{font-size:19pt}
.pas .g{margin-top:2.5mm;font-size:13.5pt;max-width:74mm}
.pas.plus{gap:14mm 12mm;margin-top:20mm}.pas.plus .no{font-size:64pt;margin-bottom:7mm}
.fin{margin-top:auto;display:flex;align-items:flex-end;justify-content:space-between}
`;

const DEBUT = "\u0001";
const FIN = "\u0002";
/** Deux tons dans une phrase : l'information (entre marques) en noir ou en blanc, le reste en gris. */
export const fort = (x: string) => `${DEBUT}${x}${FIN}`;
export const tons = (phrase: string) => esc(phrase).replaceAll(DEBUT, "<b>").replaceAll(FIN, "</b>");

/** « de novembre », « d'octobre ». */
export const deMois = (mois: string) => (/^[aeiouyàâéèêîôûh]/i.test(mois) ? `d'${mois}` : `de ${mois}`);

/** Corps d'un mot géant (en points) pour qu'il tienne sur une ligne de `largeur` millimètres. */
export const corps = (mot: string, largeur: number, max: number) => Math.min(max, Math.floor(largeur / (mot.length * 0.52) / 0.3528));

/** Un chiffre géant : l'espace fine de « 3 440 » se ferme à cette taille, on la prend entière. */
const large = (x: string) => x.replace(/\u202f/g, "\u00a0");

/** La courbe des abonnés : un trait, rien d'autre. */
export function courbeSvg(points: PlatformStat["points"]): string {
  if (points.length < 3) return "";
  const v = points.map((p) => p.f);
  const bas = Math.min(...v);
  const ecart = Math.max(...v) - bas || 1;
  const xy = v.map((f, i) => `${((i / (v.length - 1)) * 300).toFixed(1)} ${(2 + (1 - (f - bas) / ecart) * 56).toFixed(1)}`);
  return `<svg viewBox="0 0 300 60" preserveAspectRatio="none" aria-hidden="true"><polyline points="${xy.join(" ")}" fill="none" stroke="#49060e" stroke-width="1.8" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
}

export function rapportPdf(r: MonthlyReport, nom: string, t: T, lang: "fr" | "en", o: { argent: boolean; photo?: string | null }): string {
  const e = r.earnings;
  const loc = lang === "en" ? "en-GB" : "fr-FR";
  const mois = r.label.split(" ")[0];
  const label = r.label.charAt(0).toLocaleUpperCase("fr") + r.label.slice(1);
  const nb = (n: number) => Math.round(n).toLocaleString(loc);
  const taux = (x: string) => (lang === "en" ? x.replace(",", ".").replace(/\s%/, "%") : x);
  const logo = (blanc = false) => `<img src="${esc(appAssetUrl(`proposition/logo-${blanc ? "blanc" : "bordeaux"}.png`))}" alt="TTP Creators">`;

  // 1. L'ouverture : la photo bord à bord, le mois, et ce qui s'est passé en une phrase.
  const [noir, gris] = phraseDuMois(r, t);
  const prenom = nom.split(" ")[0];
  const ouverture =
    `<section class="pg une"><div class="coin">${logo()}<p>${tons(`${fort(nom)}, ${r.label}`)}</p></div>` +
    (o.photo
      ? `<div class="photo" style="background-image:url('${esc(o.photo).replace(/'/g, "%27")}')"></div>`
      : `<div class="photo"><span style="font-size:${corps(prenom, 182, 190)}pt">${esc(prenom)}</span></div>`) +
    `<div class="bas"><h1><span>${lang === "en" ? "Your" : "Ton mois"}</span><span>${esc(lang === "en" ? mois : deMois(mois))}</span></h1>` +
    (noir ? `<p class="g">${tons(`${fort(noir)}${gris ? ` ${gris}` : ""}`)}</p>` : "") +
    `</div></section>`;

  // 2. L'argent, sur sa feuille : une case cochée par facture payée, le total suit.
  const montre = o.argent && (e.share > 0 || e.paidOut > 0);
  const ligne = (titre: string, prix: number, paye: boolean, dessous: string) =>
    `<div class="li"><span class="case${paye ? " oui" : ""}">${paye ? "<i></i>" : ""}</span><div><h3>${esc(titre)}</h3><p class="g">${esc(dessous)}</p></div><span class="prix">${esc(formatEuro(prix))}</span></div>`;
  const suite = [
    e.cashed && e.pending ? t("{n} encaissés, {m} en attente.", { n: fort(formatEuro(e.cashed)), m: fort(formatEuro(e.pending)) }) : "",
    e.paidOut && e.share ? t("{n} versés sur ton compte ce mois-ci.", { n: fort(formatEuro(e.paidOut)) }) : "",
  ].filter(Boolean).join(" ");
  const max = Math.max(1, ...r.annee.map((x) => x.share));
  const court = (m: string) => new Date(`${m}-15T12:00:00`).toLocaleDateString(loc, { month: "short" });
  const annee = r.annee.filter((x) => x.share > 0).length > 1
    ? `<div class="annee"><h3 class="g">${tons(t("{n} depuis janvier", { n: fort(formatEuro(e.yearShare)) }))}</h3><div class="barres">` +
      r.annee.map((x) => `<div class="${x.share ? (x.month === r.month ? "ici" : "") : "rien"}">${x.share ? esc(nb(x.share)) : ""}<u style="height:${x.share ? Math.max(1, (x.share / max) * 20).toFixed(1) : "0"}mm"></u>${esc(court(x.month))}</div>`).join("") +
      `</div></div>`
    : "";
  // La feuille tient au-dessus de l'année : les factures en trop se rangent dans une dernière ligne.
  const place = annee ? 4 : 7;
  const lignes = r.invoices.length > place ? r.invoices.slice(0, place - 1) : r.invoices;
  const reste = r.invoices.slice(lignes.length);
  const gros = large(formatEuro(e.share || e.paidOut));
  const argent = !montre ? "" :
    `<section class="pg bx"><h2>${esc(e.share ? (lang === "en" ? `Your ${mois} share` : `Ta part ${deMois(mois)}`) : t("Versé ce mois"))}</h2>` +
    `<p class="geant" style="font-size:${corps(gros, 176, 118)}pt">${esc(gros)}</p>` +
    (e.billed ? `<p class="sous g">${tons(t("Sur {amount} facturés, commission de {rate} déjà retirée.", { amount: fort(formatEuro(e.billed)), rate: fort(lang === "en" ? `${e.rate}%` : `${e.rate} %`) }))}</p>` : "") +
    (lignes.length
      ? `<div class="devis"><div class="entete">${logo()}<p>${esc(t("Tes factures"))}</p><p class="g">${esc(label)}</p></div>` +
        lignes.map((i) => ligne(i.party || i.ref, i.share, i.status === "payee", i.status === "payee" ? t("Payée") : t("En attente de paiement"))).join("") +
        (reste.length ? `<div class="li"><div><h3>${esc(t("Et {n} autres", { n: reste.length }))}</h3></div><span class="prix">${esc(formatEuro(reste.reduce((s, i) => s + i.share, 0)))}</span></div>` : "") +
        `<p class="total"><span>${esc(t("Ta part"))}</span><span>${esc(formatEuro(e.share))}</span></p>` +
        (suite ? `<p class="petit g">${tons(suite)}</p>` : "") +
        `</div>`
      : "") +
    annee + `</section>`;

  // 3. Les collabs et l'audience : des phrases, un chiffre géant, un trait.
  const vues = r.marques.slice(0, 6);
  const collabs = vues.length
    ? `<h2>${esc(t("Tes collabs"))}</h2><div class="deux">` +
      vues.map((m) => `<div><h3>${esc(m.brand)}</h3><p class="g">${tons([fort(`${m.publiee ? t("Publiée") : t("Signée")}.`), m.detail.replace(/ · /g, ", ")].filter(Boolean).join(" "))}</p></div>`).join("") +
      `</div>` + (r.marques.length > vues.length ? `<p class="sous g">${esc(t("Et {n} autres", { n: r.marques.length - vues.length }))}</p>` : "")
    : "";
  const reseaux = [...r.stats].sort((a, b) => b.end - a.end);
  const evolution = (s: PlatformStat) => (s.delta ? t(s.delta > 0 ? ", {n} de plus en un mois" : ", {n} de moins en un mois", { n: fort(nb(Math.abs(s.delta))) }) : "");
  const phrases = [
    ...reseaux.slice(1).map((s) => `${t("{n} abonnés {platform}", { n: fort(nb(s.end)), platform: s.label })}${evolution(s)}.`),
    r.reach?.reach ? t("{n} personnes touchées en 28 jours.", { n: fort(nb(r.reach.reach)) }) : "",
    r.reach?.views ? t("{n} vues en 28 jours.", { n: fort(nb(r.reach.views)) }) : "",
    r.engagement ? `${t("{er} d'engagement sur {platform}", { er: fort(taux(r.engagement.er)), platform: r.engagement.label })}${r.engagement.prev ? t(", contre {er} le mois d'avant", { er: taux(r.engagement.prev) }) : ""}.` : "",
  ].filter(Boolean);
  const audience = reseaux.length || phrases.length
    ? `<div class="aud"><h2>${esc(t("Ton audience"))}</h2>` +
      (reseaux[0]
        ? `<p class="geant" style="font-size:${corps(nb(reseaux[0].end), 176, 112)}pt">${esc(large(nb(reseaux[0].end)))}</p>` +
          `<p class="sous g">${tons(`${fort(t("abonnés {platform}", { platform: reseaux[0].label }))}${evolution(reseaux[0])}.`)}</p>${courbeSvg(reseaux[0].points)}`
        : "") +
      (phrases.length ? `<div class="dits g">${phrases.map((x) => `<p>${tons(x)}</p>`).join("")}</div>` : "") +
      `</div>`
    : "";
  const activite = collabs || audience ? `<section class="pg">${collabs}${audience}</section>` : "";

  // 4. Ce que l'agence a fait, en étapes numérotées. Une seule ligne ne fait pas une page.
  const apports = r.apports.length > 1
    ? `<section class="pg bx"><h2>${esc(t("Ce qu'on a fait pour toi"))}</h2><div class="pas${r.apports.length > 4 ? " plus" : ""}">` +
      r.apports.map((a, i) => `<div><p class="no">${i + 1}</p><h3>${esc(a.titre)}</h3><p class="g">${esc(a.texte)}</p></div>`).join("") +
      `</div><div class="fin">${logo(true)}<p class="g">${esc(docToday(loc))}</p></div></section>`
    : "";

  return (
    docHead(pdfFileTitle(t("Rapport {month} {name}", { month: r.label, name: nom })), charteCss()) +
    `<body class="plein">${ouverture}${argent}${activite}${apports}</body></html>`
  );
}
