/*
 * Grille de prix Instagram d'un créateur (logique PURE, testée par prixGrille.test.ts).
 * Méthode validée par Gianni le 11/12/2026 (doc « Audit des prix créateurs TTP »), simulée
 * contre 5 grilles du marché 2026 et 4 400 profils de la Base :
 *
 *   1. Prix de base d'un reel = abonnés × barème PAR TRANCHES (comme l'impôt : chaque tranche
 *      a son prix, aucun saut d'un palier à l'autre). Minimum 100 €.
 *   2. Ajustements, seulement quand la donnée est solide, ±15 % chacun :
 *      - engagement lissé (likes + commentaires ÷ abonnés, posts de plus de 7 jours, sans le
 *        meilleur ni le pire, au moins 6 posts aux likes visibles) comparé aux comptes de même
 *        taille de la Base (quart le plus faible −15 %, quart le plus fort +15 %) ;
 *      - vues médianes d'un reel (compte connecté ou capture) comparées à l'attendu (28 % des
 *        abonnés) : plus de 1,5 fois → +15 %, moins de la moitié → −15 %.
 *   3. Garde-fou : jamais sous la médiane des reels déjà signés par ce créateur (12 mois).
 *   4. Les autres formats suivent le reel ; les packs coûtent moins cher que l'unité.
 *
 * Aucun appel réseau ni React ici : la page Tarifs (src/views/PricingGrille.tsx) lit les
 * données (src/lib/prixGrilleDb.ts) et appelle ces fonctions.
 */

/** Barème d'un reel, en euros pour 1 000 abonnés, tranche par tranche. */
export const TRANCHES: readonly { jusqua: number; eur: number }[] = [
  { jusqua: 10_000, eur: 40 },
  { jusqua: 50_000, eur: 22 },
  { jusqua: 150_000, eur: 16 },
  { jusqua: 500_000, eur: 12 },
  { jusqua: Number.POSITIVE_INFINITY, eur: 10 },
];
/** Prix minimum d'un reel. */
export const PRIX_MIN = 100;
/** Au-delà, les grilles du marché divergent trop : prix « sur devis ». */
export const SUR_DEVIS_DES = 2_000_000;

/**
 * Engagement (moyenne Instagram sur les abonnés) des comptes de la Base, par taille :
 * sous `bas` = quart le plus faible, au-dessus de `haut` = quart le plus fort. Relevé le
 * 11/12/2026 sur 4 500 profils de 1 000 abonnés et plus, hors marques.
 */
export const QUARTILES: readonly { jusqua: number; bas: number; haut: number }[] = [
  { jusqua: 10_000, bas: 2.22, haut: 11.09 },
  { jusqua: 50_000, bas: 0.61, haut: 5.46 },
  { jusqua: 150_000, bas: 0.3, haut: 2.96 },
  { jusqua: 500_000, bas: 0.34, haut: 2.78 },
  { jusqua: Number.POSITIVE_INFINITY, bas: 0.23, haut: 2.61 },
];

/** Ajustement maximum de chaque donnée (engagement, vues). */
export const AJUSTEMENT = 0.15;
/** Vues attendues d'un reel : part des abonnés (médiane observée sur Instagram). */
export const TAUX_VUES = 0.28;
/** Posts mesurables nécessaires pour ajuster sur l'engagement. */
export const POSTS_MIN = 6;
/** Les posts plus récents n'ont pas fini de monter. */
export const RECUL_JOURS = 7;
/** Posts lus au plus pour l'engagement. */
export const POSTS_MAX = 12;

/** Part du prix du reel pour chaque format (recoupée sur 5 sources du marché). */
export const PARTS = { post: 0.6, carrousel: 0.75, stories: 0.35, ugc: 0.6, plancher: 0.75 } as const;
/** UGC (contenu livré sans publication) : forfait borné, il ne dépend pas de l'audience. */
export const UGC_MIN = 150;
export const UGC_MAX = 400;

const JOUR = 86_400_000;
const fini = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** Arrondi commercial : à 10 € sous 1 000 €, à 50 € au-dessus. */
export function arrondi(n: number): number {
  if (!fini(n) || n <= 0) return 0;
  const pas = n < 1000 ? 10 : 50;
  return Math.round(n / pas) * pas;
}

/** Prix de base d'un reel (avant ajustements). null si les abonnés sont inconnus. */
export function prixBaseReel(abonnes: number | null | undefined): number | null {
  if (!fini(abonnes) || abonnes <= 0) return null;
  let prix = 0;
  let avant = 0;
  for (const t of TRANCHES) {
    if (abonnes > avant) prix += ((Math.min(abonnes, t.jusqua) - avant) / 1000) * t.eur;
    avant = t.jusqua;
  }
  return Math.max(PRIX_MIN, prix);
}

/** Détail du calcul de base, tranche par tranche (pour l'affichage). */
export function detailTranches(abonnes: number): { de: number; a: number; eur: number; montant: number }[] {
  const out: { de: number; a: number; eur: number; montant: number }[] = [];
  if (!fini(abonnes) || abonnes <= 0) return out;
  let avant = 0;
  for (const t of TRANCHES) {
    if (abonnes > avant) {
      const a = Math.min(abonnes, t.jusqua);
      out.push({ de: avant, a, eur: t.eur, montant: ((a - avant) / 1000) * t.eur });
    }
    avant = t.jusqua;
  }
  return out;
}

export type PostIg = { at?: string | null; likes?: number | null; comments?: number | null };
export type Lisse = { er: number | null; posts: number; raison: string | null };

/**
 * Engagement lissé : (likes + commentaires) ÷ abonnés, en %, sur les 12 derniers posts de plus
 * de 7 jours aux likes visibles, sans le meilleur ni le pire. null + raison s'il manque de quoi.
 */
export function engagementLisse(posts: readonly PostIg[] | null | undefined, abonnes: number | null | undefined, maintenant: number): Lisse {
  if (!fini(abonnes) || abonnes <= 0) return { er: null, posts: 0, raison: "abonnés inconnus" };
  const liste = Array.isArray(posts) ? posts : [];
  const visibles = liste.filter((p) => p && fini(p.likes) && (p.likes as number) >= 0);
  const murs = visibles
    .map((p) => ({ p, t: p.at ? Date.parse(p.at) : NaN }))
    .filter((x) => !Number.isNaN(x.t) && maintenant - x.t >= RECUL_JOURS * JOUR)
    .sort((a, b) => b.t - a.t)
    .slice(0, POSTS_MAX);
  if (murs.length < POSTS_MIN) {
    const raison = !liste.length ? "aucun post relu" : visibles.length < POSTS_MIN ? "likes masqués" : "posts trop récents";
    return { er: null, posts: murs.length, raison };
  }
  const inter = murs.map(({ p }) => (p.likes as number) + (fini(p.comments) && p.comments > 0 ? p.comments : 0)).sort((a, b) => a - b);
  const garde = inter.slice(1, -1);
  const moyenne = garde.reduce((s, n) => s + n, 0) / garde.length;
  return { er: Math.round((moyenne / abonnes) * 10000) / 100, posts: murs.length, raison: null };
}

const palier = <T extends { jusqua: number }>(liste: readonly T[], abonnes: number): T => liste.find((x) => abonnes <= x.jusqua) ?? liste[liste.length - 1];

export type Position = "faible" | "moyen" | "fort";
/** Coefficient d'engagement : comparé aux comptes de même taille de la Base. */
export function coefEngagement(er: number | null | undefined, abonnes: number): { coef: number; position: Position | null } {
  if (!fini(er) || er < 0 || !fini(abonnes) || abonnes <= 0) return { coef: 1, position: null };
  const q = palier(QUARTILES, abonnes);
  if (er < q.bas) return { coef: 1 - AJUSTEMENT, position: "faible" };
  if (er > q.haut) return { coef: 1 + AJUSTEMENT, position: "fort" };
  return { coef: 1, position: "moyen" };
}

/** Coefficient de vues : vues médianes d'un reel comparées à l'attendu pour cette taille. */
export function coefVues(vues: number | null | undefined, abonnes: number): { coef: number; ratio: number | null } {
  if (!fini(vues) || vues <= 0 || !fini(abonnes) || abonnes <= 0) return { coef: 1, ratio: null };
  const ratio = vues / (abonnes * TAUX_VUES);
  return { coef: ratio > 1.5 ? 1 + AJUSTEMENT : ratio < 0.5 ? 1 - AJUSTEMENT : 1, ratio: Math.round(ratio * 100) / 100 };
}

/** Médiane d'une liste de montants positifs (null si vide). */
export function mediane(montants: readonly number[]): number | null {
  const v = montants.filter((n) => fini(n) && n > 0).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** Livrables d'une collab = exactement un reel (« 1 reel », « 1 Réels », « 1 reel Instagram »). */
export function estUnReelSeul(livrables: string | null | undefined): boolean {
  return /^\s*1\s*r[ée]els?\s*(?:ig|insta|instagram)?\s*\.?\s*$/i.test(livrables ?? "");
}

/** Une collab telle que lue en base (colonnes utiles). */
export type CollabPrix = { creator: string | null; deliverables: string | null; cachet: string | null; created_at: string | null; status: string | null };

/** Nom comparable : sans accents, sans majuscules, espaces réduits. */
export const nomCle = (s: string | null | undefined) =>
  (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Reels seuls déjà signés, par créateur (clé = nomCle du nom) : collabs des 12 derniers mois
 * dont les livrables sont exactement un reel et dont le cachet est un montant en euros lisible
 * (ni gifting, ni affiliation). Les collabs perdues ou annulées ne comptent pas.
 */
export function reelsSignes(collabs: readonly CollabPrix[], maintenant: number, lire: (cachet: string) => { montant: number | null; devise: string; affiliation: boolean; lisible: boolean; gifting?: boolean }): Map<string, number[]> {
  const out = new Map<string, number[]>();
  const depuis = maintenant - 365 * JOUR;
  for (const c of collabs) {
    const cle = nomCle(c.creator);
    if (!cle || !estUnReelSeul(c.deliverables)) continue;
    if (/perd|annul|refus/i.test(c.status ?? "")) continue;
    const t = c.created_at ? Date.parse(c.created_at) : NaN;
    if (Number.isNaN(t) || t < depuis) continue;
    const l = lire(c.cachet ?? "");
    if (!l.lisible || l.affiliation || l.gifting || l.devise !== "EUR" || !fini(l.montant) || l.montant <= 0) continue;
    out.set(cle, [...(out.get(cle) ?? []), l.montant]);
  }
  return out;
}

export type EntreeGrille = {
  abonnes: number | null | undefined;
  /** Derniers posts relus (roster) : l'engagement est alors lissé. */
  posts?: readonly PostIg[] | null;
  /** Engagement moyen déjà calculé (scouting, sans posts) : comparé tel quel. */
  erMoyen?: number | null;
  /** Vues médianes d'un reel, d'une source sûre (compte connecté, capture). */
  vues?: number | null;
  /** Prix HT des reels seuls déjà signés (12 mois). */
  deals?: readonly number[];
  maintenant: number;
};

export type Grille = {
  abonnes: number;
  base: number;
  engagement: { er: number | null; source: "lisse" | "moyen" | null; posts: number; raison: string | null; position: Position | null; coef: number };
  vues: { ratio: number | null; coef: number };
  dealMediane: number | null;
  /** Le garde-fou des deals a relevé le prix. */
  releveParDeals: boolean;
  /** Prix d'un reel avant arrondi (les autres formats en partent). */
  reelExact: number;
  prix: { reel: number; post: number; carrousel: number; stories: number; ugc: number; plancher: number };
  surDevis: boolean;
  /** Raisons de vérifier le prix avant de le donner (vide = calcul complet). */
  aVerifier: string[];
};

/** Grille complète d'un créateur. null si ses abonnés Instagram sont inconnus. */
export function grillePrix(e: EntreeGrille): Grille | null {
  const base = prixBaseReel(e.abonnes);
  if (base === null) return null;
  const abonnes = e.abonnes as number;
  const aVerifier: string[] = [];

  let er: number | null = null;
  let source: "lisse" | "moyen" | null = null;
  let posts = 0;
  let raison: string | null = null;
  if (e.posts != null) {
    const l = engagementLisse(e.posts, abonnes, e.maintenant);
    er = l.er;
    posts = l.posts;
    raison = l.raison;
    if (er !== null) source = "lisse";
  } else if (fini(e.erMoyen) && e.erMoyen >= 0) {
    er = e.erMoyen;
    source = "moyen";
  } else {
    raison = "engagement inconnu";
  }
  const eng = coefEngagement(er, abonnes);
  if (er === null) aVerifier.push(`Engagement non mesuré (${raison}) : prix sur les abonnés seuls`);

  const vues = coefVues(e.vues, abonnes);
  const dealMediane = mediane(e.deals ?? []);
  const calcule = base * eng.coef * vues.coef;
  const releveParDeals = dealMediane !== null && dealMediane > calcule;
  const reelExact = releveParDeals ? (dealMediane as number) : calcule;
  const surDevis = abonnes > SUR_DEVIS_DES;
  if (surDevis) aVerifier.push("Plus de 2 millions d'abonnés : prix sur devis, les grilles du marché divergent");

  const prix = {
    reel: arrondi(reelExact),
    post: arrondi(reelExact * PARTS.post),
    carrousel: arrondi(reelExact * PARTS.carrousel),
    stories: arrondi(reelExact * PARTS.stories),
    ugc: arrondi(Math.min(UGC_MAX, Math.max(UGC_MIN, reelExact * PARTS.ugc))),
    plancher: arrondi(reelExact * PARTS.plancher),
  };
  return {
    abonnes, base,
    engagement: { er, source, posts, raison, position: eng.position, coef: eng.coef },
    vues, dealMediane, releveParDeals, reelExact, prix, surDevis, aVerifier,
  };
}

export type FormatPack = "reel" | "post" | "carrousel" | "stories";
export type Pack = { id: string; nom: string; contenu: Partial<Record<FormatPack, number>>; remise: number; resume: string };

/** Packs proposés aux marques : toujours moins chers que les mêmes contenus à l'unité. */
export const PACKS: readonly Pack[] = [
  { id: "visibilite", nom: "Visibilité", contenu: { reel: 1, stories: 1 }, remise: 15, resume: "1 reel + 3 stories" },
  { id: "carrousel", nom: "Carrousel", contenu: { carrousel: 1, stories: 1 }, remise: 15, resume: "1 carrousel + 3 stories" },
  { id: "double", nom: "Double visibilité", contenu: { reel: 2, stories: 2 }, remise: 20, resume: "2 reels + 6 stories" },
  { id: "lancement", nom: "Lancement", contenu: { reel: 1, carrousel: 1, stories: 1 }, remise: 20, resume: "1 reel + 1 carrousel + 3 stories" },
  { id: "ambassadeur", nom: "Ambassadeur 3 mois", contenu: { reel: 3, stories: 3 }, remise: 25, resume: "1 reel + 3 stories par mois, pendant 3 mois" },
];

export type PrixPack = Pack & { unitaire: number; prix: number; economie: number };

/** Texte copié (à valider par Marc avant tout envoi) : formats, packs et points à vérifier. */
export function texteGrille(nom: string, g: Grille, packs: readonly PrixPack[], eur: (n: number) => string): string {
  const l = [
    `Grille Instagram : ${nom}, montants HT, à valider par Marc`,
    "",
    `• Reel : ${eur(g.prix.reel)}`,
    `• Post : ${eur(g.prix.post)}`,
    `• Carrousel : ${eur(g.prix.carrousel)}`,
    `• Lot de 3 stories : ${eur(g.prix.stories)}`,
    `• UGC (sans publication) : ${eur(g.prix.ugc)}`,
    "",
    "Packs :",
    ...packs.map((p) => `• ${p.nom} (${p.resume}) : ${eur(p.prix)} au lieu de ${eur(p.unitaire)}, −${p.remise} %`),
    "",
    `Plancher d'un reel : ${eur(g.prix.plancher)}`,
  ];
  if (g.aVerifier.length) l.push("", "À vérifier :", ...g.aVerifier.map((x) => `• ${x}`));
  return l.join("\n");
}

/** Prix de chaque pack : somme des contenus à l'unité, moins la remise du pack. */
export function prixPacks(g: Grille): PrixPack[] {
  return PACKS.map((p) => {
    const unitaire = (Object.entries(p.contenu) as [FormatPack, number][]).reduce((s, [f, n]) => s + g.prix[f] * n, 0);
    const prix = Math.min(arrondi(unitaire * (1 - p.remise / 100)), unitaire - 10);
    return { ...p, unitaire, prix, economie: unitaire - prix };
  });
}
