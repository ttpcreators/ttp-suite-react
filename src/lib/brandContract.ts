/**
 * Moteur des contrats Marque × Créateur et UGC : clauses, conditions particulières et
 * document HTML. Pur (ni React ni Supabase) : la page Contrats s'en sert pour son aperçu et
 * son PDF, et Alfred (agents/alfred/contrats.mjs, généré depuis contractRender.ts) pour
 * envoyer sur Telegram exactement le contrat que l'app aurait fait.
 */
import { contractArtTitle, contractDocHead, contractHead, contractTitle, docToday, pdfFileTitle } from "./pdfDoc";
import { nbspFr } from "./representationContract";
import { sigImgHtml } from "./agencySignature";
import { parseAmount, parseAmountStrict } from "./money";
import { phraseParties, type Coords } from "./partiesContrat";
import { agenceDe, variablesAgence, type Agence, type ContractSettings } from "../../supabase/functions/_shared/contractSettings.ts";

export * from "../../supabase/functions/_shared/brandClauses.ts";
import {
  COLLAB_OPTS,
  EXCL_OPTS,
  PAYMENT_OPTS,
  TVA_OPTS,
  TYPE_META,
  appliquerModeles,
  buildClauses,
  labelOf,
  objetOf,
  rightsValue,
  sansNumero,
  type CtType,
  type Scenario,
  type Term,
} from "../../supabase/functions/_shared/brandClauses.ts";

const esc = (s: unknown) =>
  String(s ?? "").replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c] ?? c);

/** « 2400 » → « 2 400 € » : un montant tapé sans devise reste clair ; tout le reste est gardé tel quel. */
export function montantEcrit(v: string): string {
  const n = /^[\d\s.,]+$/.test(v.trim()) ? parseAmountStrict(v) : null;
  return nbspFr(n ? `${n.toLocaleString("fr-FR", { minimumFractionDigits: n % 1 ? 2 : 0 })} €` : v);
}

/** Réglages communs (Contrats › Modèles) passés au moteur : la fiche de l'agence et les modèles. */
export type ModelesOpts = { reglages?: ContractSettings | null; agence?: Agence };

/** `ref` : le numéro donné quand le contrat est enregistré dans l'app ; sans lui, c'est un projet. */
export function contractHTML(o: {
  ref: string;
  meta: { label: string; title: string };
  ctName: string;
  brand: string;
  parties: string;
  terms: Term[];
  clauses: Term[];
  agence?: Agence;
}): string {
  const { ref, meta, ctName, brand, parties, terms, clauses } = o;
  const ag = o.agence ?? agenceDe(null);
  const termRows = terms.map((t) => `<div><dt>${esc(t.l)}</dt><dd>${esc(t.v)}</dd></div>`).join("");
  const clauseBlocks = clauses
    // « Art. 3 — Droits d'auteur » → « 3 » en marge + « Droits d'auteur » (numérotation recalculée dans l'ordre).
    .map((c, i) => `<section class="ct-art">${contractArtTitle(String(i + 1), sansNumero(c.l))}<p>${esc(c.v)}</p></section>`)
    .join("");
  // Avec les coordonnées de chacun, un paragraphe par partie. Une adresse mail ne se coupe jamais en fin de ligne.
  const p = parties.split("\n\n");
  const para = (x: string) => `<p>${esc(x.replace(/ (?=[:»])/g, "\u00a0").replace(/([«:]) /g, "$1\u00a0")).replace(/[^\s,]+@[^\s,]+/g, '<span class="nc">$&</span>')}</p>`;
  const intro = p.length > 1 ? `<div class="ct-intro">${p.map(para).join("")}</div>` : `<p class="ct-intro">${esc(parties)}</p>`;
  const kind = meta.label.charAt(0) + meta.label.slice(1).toLowerCase().replace("× créateur", "× Créateur").replace("ugc", "UGC");
  return `${contractDocHead(pdfFileTitle(`Contrat ${ref}`.trim(), [brand, ctName].filter(Boolean).join(" x ")))}<body><div class="wrap ct">
${contractHead(ag.nomCommercial, ag.accroche, [`<b>${esc(kind)}</b>`, `${ref ? `Réf. ${esc(ref)}` : "Projet"} · ${esc(docToday())}`, "Confidentiel"])}
${contractTitle(meta.title, `${ctName} × ${brand || "[Marque]"}`)}
${intro}
<section class="ct-art"><h2>Conditions particulières</h2><dl class="ct-terms">${termRows}</dl></section>
${clauseBlocks}
<div class="ct-sign"><p class="place">Fait à ${esc(ag.villeSignature)}.</p><div class="cols trois">
  <div><div class="who">Pour ${esc(ag.nomCommercial)}</div><div class="box">${sigImgHtml()}</div><div class="cap">Date et signature, précédées de « Lu et approuvé »</div></div>
  <div><div class="who">Pour ${esc(ctName)}</div><div class="box"></div><div class="cap">Date et signature, précédées de « Lu et approuvé »</div></div>
  <div><div class="who">Pour ${esc(brand || "la marque")}</div><div class="box"></div><div class="cap">Nom, fonction, date et signature, précédés de « Lu et approuvé »</div></div>
</div></div>
</div></body></html>`;
}

/** Ce que le formulaire Marque × Créateur / UGC règle (un « cas » sans son nom). */
export type BrandFields = Scenario & {
  ctType: CtType;
  brand: string;
  value: string;
  commission: string;
  duration: string;
  deliverables: string;
  extra: { l: string; v: string }[];
  /** Textes ajustés pour CE contrat : id d'article → texte (`id#titre` → titre). */
  textes?: Record<string, string>;
  /** Adresse, mail, pays de résidence fiscale… de la marque et du créateur (partiesContrat.ts). */
  coords?: Coords;
};

/** Les parties et les conditions particulières du contrat. */
export function brandTerms(f: Omit<BrandFields, "extra">, ctDisplay: string, agence?: Agence): { parties: string; terms: Term[] } {
  const { ctType, brand, deliverables, value, duration, collab, territory, defraiement } = f;
  const ag = agence ?? agenceDe(null);
  const nomAg = ag.nomCommercial;
  const exclLabel = labelOf(EXCL_OPTS, f.exclScope);
  const commClean = String(f.commission).replace(/[^0-9.]/g, "") || "20";
  const payTerms: Term[] = [
    { l: "Modalités", v: labelOf(PAYMENT_OPTS, f.payment) },
    { l: "TVA", v: labelOf(TVA_OPTS, f.tva) },
  ];
  if (ctType === "marque") {
    return {
      parties: phraseParties({ ugc: false, marque: brand, createur: ctDisplay, coords: f.coords, agence: ag }),
      terms: [
        { l: "Objet", v: objetOf(collab, brand) },
        { l: "Nature", v: labelOf(COLLAB_OPTS, collab) },
        { l: "Livrables", v: deliverables || "—" },
        { l: "Montant", v: montantEcrit(value || "—") },
        { l: "Cession de droits", v: rightsValue(f) },
        { l: "Territoire", v: territory },
        { l: "Exclusivité", v: exclLabel },
        { l: "Durée", v: duration || "—" },
        { l: "Commission TTP", v: `${commClean}% du montant` },
        ...(defraiement ? [{ l: "Frais et produits", v: "Pris en charge par l'Annonceur" }] : []),
        ...payTerms,
      ],
    };
  }
  if (ctType === "repr") {
    return {
      parties: `Entre ${ctDisplay} (le Créateur) et ${nomAg} (l'Agent), pour la gestion de sa carrière.`,
      terms: [
        { l: "Objet", v: "Représentation exclusive" },
        { l: "Commission", v: `${commClean}%` },
        { l: "Exclusivité", v: exclLabel },
        { l: "Durée", v: duration || "—" },
        { l: "Périmètre", v: "Négo · contrats · facturation" },
        ...payTerms,
      ],
    };
  }
  return {
    parties: phraseParties({ ugc: true, marque: brand, createur: ctDisplay, coords: f.coords, agence: ag }),
    terms: [
      { l: "Objet", v: `Contenus UGC pour ${brand || "—"}` },
      { l: "Livrables", v: deliverables || "—" },
      { l: "Montant", v: montantEcrit(value || "—") },
      { l: "Cession de droits", v: rightsValue(f) },
      { l: "Territoire", v: territory },
      { l: "Exclusivité", v: exclLabel },
      { l: "Durée", v: duration || "—" },
      ...(defraiement ? [{ l: "Frais et produits", v: "Pris en charge par l'Annonceur" }] : []),
      ...payTerms,
    ],
  };
}

/** Valeurs des variables ({marque}, {montant}…) pour ce contrat. */
export function brandVars(f: Omit<BrandFields, "extra">, ctDisplay: string, agence: Agence): Record<string, string> {
  return {
    ...variablesAgence(agence),
    marque: f.brand || "[Marque]",
    createur: ctDisplay,
    montant: montantEcrit(f.value || "[montant]"),
    livrables: f.deliverables || "[livrables]",
    duree: f.duration || "[durée]",
    duree_droits: f.rightsDuration,
    territoire: f.territory,
    commission: String(f.commission).replace(/[^0-9.]/g, "") || "20",
  };
}

/**
 * Toutes les clauses : socle adapté au cas de figure, modèles de l'agence et ajustements de ce
 * contrat, articles ajoutés à tous les contrats, puis clauses ajoutées au contrat ; espaces insécables posées.
 */
export function brandClauses(
  s: Scenario,
  value: string,
  extra: { l: string; v: string }[],
  o: { type?: "marque" | "ugc"; reglages?: ContractSettings | null; vars?: Record<string, string>; propres?: Record<string, string> } = {},
): Term[] {
  const vars = o.vars ?? variablesAgence(agenceDe(o.reglages));
  const base = appliquerModeles(buildClauses(s, parseAmount(value)), o.type ?? "marque", o.reglages, vars, o.propres);
  return [...base, ...extra.map((e) => ({ l: e.l, v: e.v }))].map((c) => ({ ...c, v: nbspFr(c.v) }));
}

/** Nom du créateur tel qu'il s'affiche dans le contrat (« léa martin » → « Léa Martin »). */
export function ctDisplayName(ctName: string): string {
  if (ctName === "[Créateur]") return ctName;
  return String(ctName ?? "")
    .toLowerCase()
    .replace(/(^|[\s'’-])([a-zà-ÿ])/g, (_m, a, b) => a + b.toUpperCase());
}

/** Le contrat complet (HTML du PDF) pour ces réglages : le même que dans l'app, sans numéro (« Projet »). */
export function brandContractDoc(f: BrandFields, ctName: string, o: ModelesOpts = {}): { title: string; html: string } {
  const ctDisplay = ctDisplayName(ctName);
  const agence = o.agence ?? agenceDe(o.reglages);
  const meta = TYPE_META[f.ctType];
  const { parties, terms } = brandTerms(f, ctDisplay, agence);
  const type = f.ctType === "ugc" ? "ugc" : "marque";
  const clauses = brandClauses(f, f.value, f.extra, { type, reglages: o.reglages, vars: brandVars(f, ctDisplay, agence), propres: f.textes });
  const html = contractHTML({ ref: "", meta, ctName: ctDisplay, brand: f.brand, parties, terms, clauses, agence });
  return { title: meta.title, html };
}
