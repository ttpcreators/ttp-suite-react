/*
 * Fiche tarifs d'un créateur, à envoyer à une marque qui demande ses prix (page Tarifs,
 * onglet Grille, bouton « Fiche PDF ») : ses formats Instagram, ses packs, les conditions.
 * Calcul pur, testé dans `ficheTarifs.test.ts`.
 *
 * Ce qui reste dans l'app et n'entre jamais ici : le prix plancher, le détail du calcul et
 * les points « à vérifier ».
 */
import { cleanHandle } from "./igPlanner";
import { formatEuro } from "./money";
import { docHead, esc, pdfFileTitle, ttpLogoImg } from "./pdfDoc";
import { prixPacks, type Grille } from "./prixGrille";
import { fmtCompact } from "./timeSeries";

/** Un format vendu à l'unité (les stories : le lot de trois). */
export type LigneFiche = { id: string; libelle: string; detail: string; prix: number };
/** Un pack : son prix, et ce que coûteraient les mêmes contenus à l'unité. */
export type PackFiche = { id: string; nom: string; contenu: string; prix: number; unitaire: number; remise: number };

const FORMATS: readonly { id: "reel" | "post" | "carrousel" | "stories" | "ugc"; libelle: string; detail: string }[] = [
  { id: "reel", libelle: "Reel", detail: "Vidéo publiée sur son compte" },
  { id: "post", libelle: "Post", detail: "Photo publiée sur son compte" },
  { id: "carrousel", libelle: "Carrousel", detail: "Plusieurs visuels, un seul post" },
  { id: "stories", libelle: "3 stories", detail: "Le lot de trois stories" },
  { id: "ugc", libelle: "Contenu UGC", detail: "Vidéo livrée, sans publication" },
];

/** Tout ce qu'une fiche peut montrer pour cette grille. Les packs portent un id à part (« pack:… »). */
export function lignesFiche(g: Grille): { formats: LigneFiche[]; packs: PackFiche[] } {
  return {
    formats: FORMATS.map((f) => ({ ...f, prix: g.prix[f.id] })),
    packs: prixPacks(g).map((p) => ({ id: `pack:${p.id}`, nom: p.nom, contenu: p.resume, prix: p.prix, unitaire: p.unitaire, remise: p.remise })),
  };
}

/**
 * Nom du fichier (sans « .pdf ») : le titre écrit à la main s'il y en a un, sinon
 * « Tarifs <créateur> », suivi de la marque quand la fiche lui est destinée.
 */
export function titreFiche(nom: string, marque?: string | null, titre?: string | null): string {
  const aLaMain = pdfFileTitle(String(titre ?? "").replace(/\.pdf\s*$/i, ""));
  return aLaMain || pdfFileTitle(`Tarifs ${nom}`, marque) || "Tarifs";
}

export type FicheTarifs = {
  /** Nom du fichier, sans « .pdf » : c'est aussi le titre du document. */
  titre: string;
  nom: string;
  /** « @compte », ou vide. */
  compte: string;
  /** Abonnés Instagram en abrégé (« 86K »), ou vide s'ils sont inconnus. */
  abonnes: string;
  /** Marque à qui la fiche est destinée, ou vide. */
  marque: string;
  date: string;
  formats: LigneFiche[];
  packs: PackFiche[];
  conditions: string[];
};

/** La fiche telle qu'elle sera envoyée : les lignes gardées, dans l'ordre de la grille. */
export function construireFiche(o: {
  nom: string;
  handle?: string | null;
  abonnes?: number | null;
  g: Grille;
  /** Lignes gardées (ids de `lignesFiche`). Absent : toutes. */
  garder?: readonly string[] | null;
  marque?: string | null;
  /** Titre écrit à la main (nom du fichier). Vide : le nom d'office. */
  titre?: string | null;
  /** Agence en franchise de TVA (micro-entreprise) : la mention de l'article 293 B. */
  franchise: boolean;
  /** Date du document, en toutes lettres (« 27 décembre 2026 »). */
  date: string;
}): FicheTarifs {
  const tout = lignesFiche(o.g);
  const garde = o.garder ? new Set(o.garder) : null;
  const nom = o.nom.trim();
  const marque = String(o.marque ?? "").replace(/\s+/g, " ").trim();
  // « @Zoe.Martin », « instagram.com/zoe.martin » → « zoe.martin » ; autre chose : rien.
  const compte = cleanHandle(String(o.handle ?? ""));
  return {
    titre: titreFiche(nom, marque, o.titre),
    nom,
    compte: compte ? `@${compte}` : "",
    abonnes: typeof o.abonnes === "number" && o.abonnes > 0 ? fmtCompact(o.abonnes) : "",
    marque,
    date: o.date,
    formats: tout.formats.filter((f) => !garde || garde.has(f.id)),
    packs: tout.packs.filter((p) => !garde || garde.has(p.id)),
    conditions: [
      o.franchise ? "Prix en euros, hors taxes. TVA non applicable, art. 293 B du CGI." : "Prix en euros, hors taxes.",
      `Tarifs indicatifs au ${o.date}. Le prix définitif est confirmé par un devis, selon le brief.`,
      "En supplément, sur devis : droits d'utilisation des contenus par la marque, diffusion en publicité, exclusivité, publication en urgence.",
      "Inclus dans le prix : lien suivi et code promo au nom du créateur.",
    ],
  };
}

/*
 * Mise en page : tout en Instrument Sans (regular et semi-gras, les deux graisses que le
 * fichier PDF embarque), l'important en noir et le reste en gris, comme dans l'app. Pas de
 * serif de titre ni d'italique (retirés des contrats le 22/12/2026, PR 604), pas de petit
 * libellé au-dessus du nom. Une liste de prix à filets fins (format, ce que c'est, prix,
 * sur une ligne), et un seul aplat : les packs. Le tout tient sur une page A4.
 * Classes préfixées `tf-` : rien ne déborde sur la facture, le brief ou les contrats.
 * Limites du moteur (htmlPdf.ts) : pas de pseudo-élément, pas de texte barré, pas de SVG.
 */
const FICHE_CSS = `
.tf{font-size:9.6pt;line-height:1.45}
.tf b{font-weight:600}
.tf-mast{display:flex;align-items:center;justify-content:space-between;gap:8mm;padding-bottom:4.5mm;border-bottom:.5pt solid var(--soft)}
.tf-mast .id{display:flex;align-items:center;gap:2.8mm}
.tf-mast .wm{display:block;font-size:11.5pt;font-weight:600;line-height:1.2}
.tf-mast .tl{display:block;font-size:7.8pt;line-height:1.4;color:var(--grey)}
.tf-mast .r{text-align:right;font-size:7.8pt;line-height:1.4;color:var(--grey)}
.tf-mast .r b{display:block;font-size:9.4pt;line-height:1.3;color:var(--ink)}
.tf-hero{display:flex;align-items:center;gap:6.5mm;margin-top:10mm}
.tf-photo,.tf-ini{flex:none;width:26mm;height:26mm;border-radius:5.2mm}
.tf-photo{display:block}
.tf-ini{display:flex;align-items:center;justify-content:center;background:#f1f1ed;font-size:19pt;font-weight:600;color:var(--grey)}
.tf-hero h1{font-family:var(--sans);font-weight:600;font-size:26pt;line-height:1.08;letter-spacing:-.015em;margin:0}
.tf-who{margin:2.2mm 0 0;font-size:11pt;line-height:1.4;color:var(--grey)}
.tf-who b{color:var(--ink)}
.tf-pour{margin:1mm 0 0;font-size:9.6pt;line-height:1.4;color:var(--grey)}
.tf-pour b{color:var(--ink)}
.tf-sec{margin-top:9.5mm}
.tf-sec>h2{display:flex;align-items:baseline;justify-content:space-between;gap:4mm;margin:0 0 2.2mm;font-size:11.5pt;font-weight:600;line-height:1.3;letter-spacing:0;text-transform:none;color:var(--ink);break-after:avoid}
.tf-sec>h2 span{font-size:8.4pt;font-weight:400;color:var(--grey)}
.tf-list{border-bottom:.5pt solid var(--soft)}
.tf-row{display:flex;align-items:center;justify-content:space-between;gap:8mm;padding:2.7mm 0;border-top:.5pt solid var(--soft);break-inside:avoid}
.tf-row .n{display:block;font-size:11pt;font-weight:600;line-height:1.3}
.tf-row .d{display:block;font-size:8.6pt;line-height:1.4;color:var(--grey)}
.tf-row .r{flex:none;text-align:right}
.tf-row .p{display:block;font-size:14pt;font-weight:600;line-height:1.1;letter-spacing:-.01em;white-space:nowrap}
.tf-list .tf-row{align-items:baseline}
.tf-u{display:flex;align-items:baseline;gap:4mm;min-width:0}
.tf-u .n{flex:none;width:36mm}
.tf-u .d{font-size:9.4pt}
.tf-row .s{display:block;margin-top:.7mm;font-size:8.2pt;line-height:1.35;color:var(--grey);white-space:nowrap}
.tf-packs{padding:.8mm 5mm;border-radius:4.5mm;background:#f5f5f2}
.tf-packs .tf-row{border-top-color:#e1e1dc}
.tf-packs .tf-row:first-child{border-top:0}
.tf-packs .p{font-size:13pt}
.tf-cond{margin-top:7.5mm;padding-top:3.6mm;border-top:.5pt solid var(--soft);break-inside:avoid}
.tf-cond p{margin:0 0 1mm;font-size:7.8pt;line-height:1.45;color:var(--grey)}
.tf-foot{margin:4.5mm 0 0;font-size:8.6pt;line-height:1.4;color:var(--grey);break-inside:avoid}
.tf-foot b{color:var(--ink)}
`;

/**
 * « 2 450 € » avec de vraies espaces : l'espace fine des montants de l'app (« 2 450 € ») se
 * voit à peine une fois imprimée, et le chiffre se lit « 2450 ».
 */
const euro = (n: number): string => formatEuro(n).replace(/[\u202f\u00a0]/g, " ");

/** « Zoé Martin » → « ZM » (à la place de la photo quand elle manque). */
function initiales(nom: string): string {
  const mots = nom.split(/\s+/).filter(Boolean);
  return [mots[0], mots.length > 1 ? mots[mots.length - 1] : ""].map((m) => Array.from(m ?? "")[0] ?? "").join("").toUpperCase();
}

/**
 * HTML du document (pour htmlToPdfAttachment ou printHtml). `photo` : la photo du créateur,
 * carrée et déjà chargée en data URL (le fichier PDF ne lit pas une image d'une autre
 * origine) ; sans photo, ses initiales.
 */
export function ficheTarifsHtml(f: FicheTarifs, photo: string | null = null): string {
  const portrait = photo ? `<img class="tf-photo" src="${esc(photo)}" alt="">` : `<span class="tf-ini">${esc(initiales(f.nom))}</span>`;
  const qui = [f.compte ? esc(f.compte) : "", f.abonnes ? `<b>${esc(f.abonnes)} abonnés</b> sur Instagram` : ""].filter(Boolean).join(" · ");
  const hero =
    `<section class="tf-hero">${portrait}<div><h1>${esc(f.nom)}</h1>` +
    (qui ? `<p class="tf-who">${qui}</p>` : "") +
    (f.marque ? `<p class="tf-pour">Préparé pour <b>${esc(f.marque)}</b></p>` : "") +
    `</div></section>`;

  const formats = f.formats.length
    ? `<section class="tf-sec"><h2>Tarifs à l'unité <span>Prix HT</span></h2><div class="tf-list">` +
      f.formats
        .map((l) => `<div class="tf-row"><div class="tf-u"><span class="n">${esc(l.libelle)}</span><span class="d">${esc(l.detail)}</span></div><div class="r"><span class="p">${esc(euro(l.prix))}</span></div></div>`)
        .join("") +
      `</div></section>`
    : "";

  const packs = f.packs.length
    ? `<section class="tf-sec"><h2>Packs <span>Plusieurs contenus, à prix réduit</span></h2><div class="tf-packs">` +
      f.packs
        .map(
          (p) =>
            `<div class="tf-row"><div><span class="n">${esc(p.nom)}</span><span class="d">${esc(p.contenu)}</span></div>` +
            `<div class="r"><span class="p">${esc(euro(p.prix))}</span>` +
            (p.remise > 0 && p.unitaire > p.prix ? `<span class="s">−${esc(p.remise)} %, au lieu de ${esc(euro(p.unitaire))}</span>` : "") +
            `</div></div>`,
        )
        .join("") +
      `</div></section>`
    : "";

  return (
    docHead(f.titre, FICHE_CSS) +
    `<body><div class="wrap tf">` +
    `<header class="tf-mast"><span class="id">${ttpLogoImg(30)}<span><span class="wm">TTP Creators</span><span class="tl">Talent management · Lyon et Genève</span></span></span>` +
    `<span class="r"><b>Tarifs Instagram</b>${esc(f.date)}</span></header>` +
    hero +
    formats +
    packs +
    `<section class="tf-cond">${f.conditions.map((c) => `<p>${esc(c)}</p>`).join("")}</section>` +
    `<p class="tf-foot">Pour un devis ou une question : <b>partnerships@ttpcreators.pro</b></p>` +
    `</div></body></html>`
  );
}

/**
 * Objet et texte du mail qui accompagne la fiche (« Envoyer par mail ») : le même ton que
 * l'envoi d'un devis. Aucun prix dans le texte : ils sont dans le PDF joint.
 */
export function mailFiche(f: FicheTarifs): { subject: string; body: string } {
  return {
    subject: `Tarifs de ${f.nom} · TTP Creators`,
    body: [
      "Bonjour,",
      "",
      `Voici les tarifs de ${f.nom} sur Instagram, en pièce jointe.`,
      "Dites-moi ce que vous avez en tête, je vous prépare un devis selon votre brief.",
      "",
      "Merci,",
      "TTP Creators",
    ].join("\n"),
  };
}

/**
 * Clé du brouillon de ce mail : un par créateur et par marque. Un brouillon gardé pour une
 * marque (avec son destinataire) n'est jamais repris pour la fiche d'une autre.
 */
export function cleMailFiche(profil: string, marque: string): string {
  return `tarifs:${profil}:${marque.replace(/\s+/g, " ").trim().toLowerCase()}`;
}
