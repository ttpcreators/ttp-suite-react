/**
 * Le bilan de campagne en PDF, celui qu'on remet à la marque (Marc, 31 déc. 2026 : « refais aussi le design
 * des PDF de débrief »).
 *
 * Même charte que la page de vente, le rapport du mois et le brief (`charteCss`) : bordeaux ou blanc, une
 * idée par page, l'image et le chiffre avant le texte. La couverture ; le chiffre qui compte, en géant, et les
 * autres expliqués en mots ; chaque contenu dessiné à sa vraie forme, plus haut quand il a mieux marché ; ce
 * qu'on retient ; la suite ; les captures. Une page sans rien à dire n'existe pas, un champ vide ne se voit
 * pas (l'ancien écrivait « CA généré — »).
 *
 * Fonction pure : tout texte échappé, rien d'inventé. Le corps du MAIL du bilan reste `debriefHTML`
 * (src/views/Debrief.tsx) : une messagerie ne lit pas cette mise en page.
 */
import { appAssetUrl, docHead, esc, pdfFileTitle } from "./pdfDoc";
import { charteCss, corps, fort, tons } from "./rapportPdf";
import { fmtCompact, type PostStat } from "./engagement";
import { parseAmountStrict } from "./money";

export type BilanAPresenter = {
  brand: string;
  creator: string;
  period: string;
  deliverables: string;
  budget: string;
  revenue: string;
  roi: string;
  summary: string;
  kpis: { l: string; v: string }[];
  highlights: string[];
  renewal?: string;
  /** Un contenu par ligne ; vide si le bilan n'a que des totaux. */
  contenus: PostStat[];
  /** Totaux des contenus, quand on les connaît. */
  vues: number;
  interactions: number;
  /** Nombre de contenus derrière les chiffres (0 : inconnu). */
  nombre: number;
};

const css = () => `${charteCss()}
.pg .bord{position:absolute;left:16mm;right:16mm;bottom:9mm;display:flex;justify-content:space-between;font-size:9pt;line-height:1;letter-spacing:0;color:#6e6e73}
.pg.bx .bord{color:rgba(255,255,255,.72)}
/* Couverture : la photo occupe les deux tiers, le texte se range dessous. */
.couv .visage{position:absolute;left:-.3mm;top:-.3mm;width:210.6mm;height:194.3mm;background-size:cover;background-position:50% 22%}
.couv .dessous{position:absolute;left:16mm;right:16mm;top:205mm;bottom:16mm;display:grid;grid-template-columns:minmax(0,1fr) 46mm;gap:0 12mm}
.couv .dessous>div{display:flex;flex-direction:column;justify-content:space-between}
.couv h1{line-height:.98}
.couv .but{font-size:15pt;line-height:1.34;letter-spacing:-.02em;text-wrap:pretty}
.couv .quoi{font-size:12pt;line-height:1.4;color:#6e6e73}.couv .quoi strong{display:block;margin-bottom:1.5mm;font-weight:400;font-size:22pt;line-height:1.05;letter-spacing:-.03em;color:#49060e}
.couv img{width:11mm;height:auto;display:block}
.couv.sans .dessous{top:16mm;grid-template-columns:minmax(0,1fr)}
.couv .tetiere{display:flex;align-items:center;justify-content:space-between;font-size:14pt;letter-spacing:-.015em}
.couv.sans h1{color:#fff;font-weight:200;line-height:.86;letter-spacing:-.05em;margin-left:-.04em}
.couv.sans .quoi{color:rgba(255,255,255,.72)}.couv.sans .quoi strong{color:#fff}
.couv.sans .deuxcol{display:grid;grid-template-columns:minmax(0,1fr) 62mm;gap:12mm;align-items:end}
/* Les chiffres : le plus fort en géant, les autres en grand avec leur phrase. */
.chiffres{display:grid;grid-template-columns:1fr 1fr;gap:15mm 12mm;margin-top:auto;margin-bottom:9mm}
.chiffres.haut{margin-top:26mm;margin-bottom:0}
.chiffres strong{display:block;font-weight:200;font-size:var(--c,46pt);line-height:.9;letter-spacing:-.045em;font-variant-numeric:tabular-nums;white-space:nowrap}
.pg:not(.bx) .chiffres strong{color:#49060e}
.chiffres p{margin-top:3.4mm;font-size:14pt;line-height:1.32;letter-spacing:-.015em;text-wrap:pretty}
.apres{margin-top:9mm;font-size:18pt;line-height:1.3;letter-spacing:-.025em;max-width:160mm;text-wrap:pretty}
/* Les contenus : un écran par contenu, tous posés sur la même ligne, plus haut quand il a mieux marché. */
.ecrans{display:grid;align-items:end;gap:0 5mm;margin-top:auto;margin-bottom:9mm}
.ecran{display:flex;align-items:flex-end;background:#49060e;color:#fff}
.ecran strong{padding:0 0 5mm 4mm;font-weight:200;line-height:.86;letter-spacing:-.045em;white-space:nowrap;font-variant-numeric:tabular-nums}
.nom{align-self:start;margin-top:4mm;font-size:13pt;line-height:1.35;letter-spacing:-.015em}.nom h3{font-size:15pt}
.lignes-c{display:grid;gap:8mm;margin-top:18mm}.lignes-c h3{display:flex;justify-content:space-between;font-size:16pt}.lignes-c u{display:block;margin-top:2.4mm;height:7mm;background:#49060e;text-decoration:none}.lignes-c p{margin-top:1.6mm;font-size:11.5pt}
/* Ce qu'on retient, et la suite : du texte en grand, en deux tons. */
.dit-grand{margin:auto 18mm 9mm 0;padding:0;list-style:none;display:grid;line-height:1.17;letter-spacing:-.035em}
.dit-grand li{color:#6e6e73;text-wrap:pretty;overflow-wrap:anywhere}.bx .dit-grand li{color:rgba(255,255,255,.72)}
.captures{display:grid;gap:5mm;margin-top:11mm;flex:1;min-height:0;margin-bottom:9mm}
.captures div{background-size:contain;background-repeat:no-repeat;background-position:0 0}
`;

const vide = (x: string | null | undefined) => !x || !x.trim() || x.trim() === "—" || x.trim() === "-";
const net = (x: string | null | undefined) => (vide(x) ? "" : x!.trim().replace(/(\d) (?=(?:s|h|j|min|k|K|M|€|%|janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)(?![\p{L}\d]))/gu, "$1\u00a0"));
const phrase = (x: string) => (/[.!?…]$/.test(x) ? x : `${x}.`);
const minuscule = (x: string) => x.charAt(0).toLocaleLowerCase("fr") + x.slice(1);
const lignesDe = (x: string, parLigne: number) => Math.max(1, Math.ceil(x.length / parLigne));

/** Un indicateur dit en mots, comme on l'expliquerait à la marque : « 6,4 % », « ont réagi en le voyant ». */
export function expliquer(l: string, plusieurs: boolean): string {
  const x = l.toLowerCase();
  if (x === "reach" || x.startsWith("couverture")) return plusieurs ? "personnes touchées, tous contenus additionnés" : "personnes touchées";
  if (x === "engagement") return "d'engagement : j'aime, commentaires, partages et enregistrements";
  if (x === "clics") return "clics vers votre site";
  if (x.startsWith("ventes")) return "ventes attribuées à la campagne";
  if (x.includes("1000 vues")) return "pour 1 000 vues";
  if (x.includes("1000")) return "pour 1 000 personnes touchées";
  if (x.includes("interaction")) return "par interaction";
  return minuscule(l);
}

/** « Publication le 3 décembre 2026 · bilan à 7 jours » : la date d'un côté, le délai de l'autre. */
const periodeDe = (p: string) => net(p).split(/\s*·\s*/).filter(Boolean);

/** Les points forts « 1,2 k enregistrements : le contenu est gardé » : le fait en noir, le sens en gris. */
const enDeux = (x: string) => {
  const m = /^(.{4,90}?)(\s?[:,(;.]\s.+)$/su.exec(x);
  return tons(m ? `${fort(m[1])}${m[2]}` : fort(x));
};

export function bilanPdf(b: BilanAPresenter, o: { photo?: string | null; captures?: string[] } = {}): string {
  const marque = net(b.brand) || "Votre campagne";
  const nom = net(b.creator);
  const prenom = nom.split(" ")[0];
  const logo = (blanc = false) => `<img src="${esc(appAssetUrl(`proposition/logo-${blanc ? "blanc" : "bordeaux"}.png`))}" alt="TTP Creators">`;
  const pages: { classe: string; html: string }[] = [];
  const plusieurs = b.nombre > 1;

  // 1. La couverture : lui, la marque, la campagne.
  const [quand, ...delai] = periodeDe(b.period);
  const livre = net(b.deliverables).replace(/\s*·\s*/g, ", ");
  const but = [livre ? fort(phrase(livre)) : "", quand ? phrase(quand) : ""].filter(Boolean).join(" ");
  const cote = `<div class="quoi"><strong>Bilan de campagne</strong>${delai.length ? esc(delai.join(", ").replace(/^bilan /i, "")) : ""}</div>`;
  const mots = marque.split(/\s+/).reduce<string[]>((l, x) => (l.length && l[l.length - 1].split(" ").pop()!.length < 4 ? [...l.slice(0, -1), `${l[l.length - 1]} ${x}`] : [...l, x]), []);
  const plusLong = mots.reduce((a, x) => (x.length > a.length ? x : a), "");
  const tailleBut = but.length > 150 ? 12.5 : 15;
  if (o.photo) {
    const avec = prenom ? `avec ${prenom}` : "";
    const taille = Math.min(50, corps(plusLong, 118, 50), Math.max(28, Math.min(corps(marque, 118, 50), avec ? corps(avec, 118, 50) : 50)));
    pages.push({
      classe: "couv",
      html: `<div class="visage" style="background-image:url('${esc(o.photo).replace(/'/g, "%27")}')"></div><div class="dessous"><div><h1 style="font-size:${taille}pt"><span>${esc(marque)}</span>${avec ? `<span class="g">${esc(avec)}</span>` : ""}</h1>${but ? `<p class="but g" style="font-size:${tailleBut}pt">${tons(but)}</p>` : ""}</div><div>${cote}${logo()}</div></div>`,
    });
  } else
    pages.push({
      classe: "couv sans bx",
      html: `<div class="dessous"><div><div class="tetiere">${logo(true)}<p>${esc(nom)}</p></div><h1 style="font-size:${Math.min(corps(plusLong, 186, 150), Math.floor(430 / Math.max(2, mots.length)))}pt">${mots.map((x) => `<span>${esc(x)}</span>`).join("")}</h1><div class="deuxcol">${but ? `<p class="but g" style="font-size:${tailleBut}pt">${tons(but)}</p>` : "<span></span>"}${cote}</div></div></div>`,
    });

  // 2. Les chiffres : le plus parlant en géant, les autres dessous. L'argent ne se montre que s'il est connu.
  const kpis = b.kpis.filter((k) => !vide(k.v)).map((k) => ({ v: net(k.v), dit: expliquer(k.l, plusieurs) }));
  const chiffres = [
    ...(b.vues > 0 ? [{ v: fmtCompact(b.vues), dit: "vues" }] : []),
    ...kpis,
    ...(b.interactions > 0 ? [{ v: fmtCompact(b.interactions), dit: "interactions" }] : []),
  ];
  const budget = net(b.budget);
  const ventes = net(b.revenue);
  const [nBudget, nVentes] = [parseAmountStrict(budget) ?? 0, parseAmountStrict(ventes) ?? 0];
  // « pour 1 000 vues » se lit avec le budget ; sans lui, ces prix n'ont pas de sens.
  const prix = kpis.filter((k) => /^p(?:ar|our) /.test(k.dit));
  const [premier, ...suite] = chiffres.filter((c) => !prix.some((p) => p.v === c.v && p.dit === c.dit));
  const combien = b.nombre ? ` en ${b.nombre} contenu${plusieurs ? "s" : ""}` : "";
  const grille = (l: { v: string; dit: string }[], classe = "") => {
    const large = Math.max(...l.map((x) => x.v.length));
    return `<div class="chiffres${classe}" style="--c:${Math.min(l.length > 4 ? 46 : 58, corps("x".repeat(large), 82, 58))}pt">${l.map((x) => `<div><strong>${esc(x.v.replace(/\u202f/g, "\u00a0"))}</strong><p class="g">${esc(x.dit)}</p></div>`).join("")}</div>`;
  };
  const resume = net(b.summary);
  // Budget et ventes connus : dessinés côte à côte sur leur page. Sinon, le budget rejoint les autres chiffres.
  const face = nBudget > 0 && nVentes > 0;
  const seuls = face ? [] : [...(budget ? [{ v: budget, dit: "de budget, hors taxes" }] : []), ...(ventes ? [{ v: ventes, dit: "de ventes générées" }] : []), ...prix];
  if (premier)
    pages.push({
      classe: "bx",
      html: `<h2>Ce que la campagne a donné</h2><p class="geant" style="font-size:${corps(premier.v, 178, 176)}pt;margin-top:13mm">${esc(premier.v.replace(/\u202f/g, "\u00a0"))}</p><p class="apres g">${tons(`${fort(premier.dit)}${/vues|personnes/.test(premier.dit) && !premier.dit.includes("tous") ? combien : ""}.`)}</p>${suite.length + seuls.length ? grille([...suite, ...seuls].slice(0, 6)) : ""}`,
    });
  const trop = premier ? [...suite, ...seuls].slice(6) : seuls;
  if (face) {
    const max = Math.max(nBudget, nVentes);
    const colonne = (n: number, v: string) => `<div class="ecran" style="height:${Math.max(26, (n / max) * 165).toFixed(1)}mm"><strong style="font-size:${Math.min(corps(budget, 78, 62), corps(ventes, 78, 62))}pt">${esc(v.replace(/\u202f/g, "\u00a0"))}</strong></div>`;
    const fois = nVentes / nBudget;
    pages.push({
      classe: "",
      html:
        `<h2>Budget et ventes</h2>${fois >= 1.1 ? `<p class="sous g">${tons(`Les ventes font ${fort(`${fois.toFixed(1).replace(".", ",").replace(",0", "")} fois le budget`)}.`)}</p>` : ""}` +
        `<div class="ecrans" style="grid-template-columns:1fr 1fr">${colonne(nBudget, budget)}${colonne(nVentes, ventes)}<div class="nom"><h3>Budget, hors taxes</h3></div><div class="nom"><h3>Ventes générées</h3>${prix.length ? `<p class="g">${prix.map((k) => `${esc(k.v)} ${esc(k.dit)}`).join("<br>")}</p>` : ""}</div></div>`,
    });
  } else if (trop.length) pages.push({ classe: premier ? "" : "bx", html: `<h2>La campagne en chiffres</h2>${grille(trop)}` });

  // 3. Contenu par contenu, sur la même mesure pour tous : des vues, sinon des personnes, sinon des j'aime.
  const MESURES = [["views", "vues"], ["reach", "personnes touchées"], ["likes", "j'aime"]] as const;
  const mesure = MESURES.find(([k]) => b.contenus.length > 1 && b.contenus.every((c) => c[k] > 0));
  if (mesure) {
    const [cle, unite] = mesure;
    const l = [...b.contenus].sort((x, y) => y[cle] - x[cle]);
    const max = l[0][cle];
    const suiteDe = (c: PostStat) => [cle !== "likes" && c.likes ? `${fmtCompact(c.likes)} j'aime` : "", c.comments ? `${fmtCompact(c.comments)} commentaires` : "", c.saves ? `${fmtCompact(c.saves)} enregistrements` : "", c.shares ? `${fmtCompact(c.shares)} partages` : ""].filter(Boolean).slice(0, l.length > 4 ? 4 : 3);
    if (l.length <= 4) {
      const large = (178 - 5 * (l.length - 1)) / l.length;
      const plafond = Math.min(178, Math.max(large * 1.78, 120));
      const taille = Math.min(...l.map((c) => corps(fmtCompact(c[cle]), large - 8, 72)));
      pages.push({
        classe: "",
        html:
          `<h2>Contenu par contenu</h2><p class="sous g">${tons(`La hauteur dit le nombre de ${fort(unite)}.`)}</p>` +
          `<div class="ecrans" style="grid-template-columns:repeat(${l.length},minmax(0,1fr))">${l.map((c) => `<div class="ecran" style="height:${Math.max(24, (c[cle] / max) * plafond).toFixed(1)}mm"><strong style="font-size:${taille}pt">${esc(fmtCompact(c[cle]).replace(/\u202f/g, "\u00a0"))}</strong></div>`).join("")}` +
          `${l.map((c) => `<div class="nom"><h3>${esc(c.kind)}</h3>${suiteDe(c).map((x) => `<p class="g">${esc(x)}</p>`).join("")}</div>`).join("")}</div>`,
      });
    } else
      for (let i = 0; i < l.length; i += 7)
        pages.push({
          classe: "",
          html: `${i ? "" : "<h2>Contenu par contenu</h2>"}<div class="lignes-c"${i ? ' style="margin-top:0"' : ""}>${l.slice(i, i + 7).map((c) => `<div><h3><span>${esc(c.kind)}</span><span>${esc(fmtCompact(c[cle]))} ${unite}</span></h3><u style="width:${Math.max(1.5, (c[cle] / max) * 100).toFixed(1)}%"></u><p class="g">${esc(suiteDe(c).join(", "))}</p></div>`).join("")}</div>`,
        });
  }

  // 4. Ce qu'on retient : la synthèse et les points forts, en grand.
  const TAILLES = [[38, 11, 24], [30, 9, 31], [24, 8, 39], [19, 7, 50], [15, 5.5, 64]] as const;
  const textes = (titre: string, l: string[], classe: string, rendre: (x: string) => string, fin = "") => {
    const haut = (x: string, [f, e, p]: (typeof TAILLES)[number]) => lignesDe(x, p) * f * 0.413 + e;
    const place = fin ? 190 : 215;
    const z = TAILLES.find((t) => l.reduce((n, x) => n + haut(x, t), 0) < place) ?? TAILLES[4];
    const paquets: string[][] = [[]];
    let n = 0;
    for (const x of l) {
      if (n + haut(x, z) > place && paquets[paquets.length - 1].length) {
        paquets.push([]);
        n = 0;
      }
      paquets[paquets.length - 1].push(x);
      n += haut(x, z);
    }
    paquets.forEach((q, i) =>
      pages.push({ classe, html: `${i ? "" : `<h2>${esc(titre)}</h2>`}<ul class="dit-grand" style="font-size:${z[0]}pt;gap:${z[1]}mm;font-weight:${z[0] > 26 ? 300 : 400}">${q.map((x) => `<li>${rendre(x)}</li>`).join("")}</ul>${i === paquets.length - 1 ? fin : ""}` }),
    );
  };
  const points = b.highlights.map(net).filter(Boolean);
  // La synthèse préparée par l'app redit les chiffres déjà vus : elle ne sert que s'il n'y a rien d'autre.
  const toutePrete = /^\d+ contenus? publiés? par |chiffres à compléter/.test(resume);
  const retient = points.length ? [...(resume && !toutePrete ? [resume] : []), ...points] : resume && !/chiffres à compléter/.test(resume) ? resume.split(/(?<=[.!?])\s+(?=\p{Lu})/u) : [];
  if (retient.length) textes("Ce qu'on retient", retient, "", enDeux);

  // 5. Les captures, preuves des chiffres : jamais recadrées.
  const captures = o.captures ?? [];
  for (let i = 0; i < captures.length; i += 4) {
    const l = captures.slice(i, i + 4);
    const colonnes = l.length === 1 ? 1 : 2;
    pages.push({ classe: "", html: `${i ? "" : "<h2>Les captures</h2>"}<div class="captures" style="grid-template-columns:repeat(${colonnes},minmax(0,1fr));grid-template-rows:repeat(${Math.ceil(l.length / colonnes)},minmax(0,1fr))">${l.map((u) => `<div style="background-image:url('${esc(u).replace(/'/g, "%27")}')"></div>`).join("")}</div>` });
  }

  // 6. La suite : la proposition faite à la marque, sur la dernière page.
  if (!vide(b.renewal)) textes("Et ensuite", net(b.renewal).split(/(?<=[.!?])\s+(?=\p{Lu})/u), "bx", enDeux, `<div class="fin" style="margin:0 0 9mm">${logo(true)}</div>`);

  const bord = (i: number) => (i ? `<p class="bord"><span>${esc([marque, nom].filter(Boolean).join(", "))}</span><span>${i + 1} / ${pages.length}</span></p>` : "");
  return (
    docHead(pdfFileTitle("Bilan", [marque, nom].filter(Boolean).join(" x ")), css()) +
    `<body class="plein">${pages.map((p, i) => `<section class="pg ${p.classe}">${p.html}${bord(i)}</section>`).join("")}</body></html>`
  );
}
