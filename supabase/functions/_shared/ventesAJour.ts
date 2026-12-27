// ============================================================================
// _shared/ventesAJour.ts : le pipeline et le carnet de négociation disent la vérité tout seuls
// (demande de Marc, 27 décembre 2026).
// ----------------------------------------------------------------------------
// Pourquoi : des deals signés restaient « en cours » au carnet, sans le prix obtenu (donc aucune
// leçon pour négocier le suivant), des négociations n'existaient pas au pipeline, et des
// lignes muettes depuis des semaines le remplissaient. Règles :
//   • une collab de la même marque et du même créateur, née après la négo, la gagne, au prix du
//     cachet ; une collab perdue, ou une ligne passée « Perdu » depuis, la ferme ;
//   • une négo en cours a sa ligne à « Négociation » ; le créateur la voit : jamais de prix dans
//     les livrables ;
//   • une ligne « Contact » sans rien depuis MUETTE_JOURS (ni mail, ni échange, ni tâche, ni
//     rendez-vous) passe « Perdu », raison « Pas de réponse ». Une ligne en négociation ne se ferme
//     jamais toute seule, et une marque seulement repérée n'a pas pu répondre : on n'y touche pas.
// Au moindre doute (deux collabs possibles), rien. Règles PURES, testées par ventesAJour.test.ts ;
// écritures dans ttp-mcp/ventes.ts.
// ============================================================================

import { lireCachet } from "./cachet.ts";
import { etapeDe, ligneDuDeal, marqueProche, type LignePipeline } from "./dealOuvert.ts";
import { foldName } from "./exclusivites.ts";
import { montantCachet } from "./tableauLundi.ts";

export type NegoVue = {
  id: string; marque: string | null; createur?: string | null; livrables?: string | null; issue?: string | null; collab_id?: string | null;
  prix_demande?: number | string | null; prix_obtenu?: number | string | null; cree_le: string; maj_le?: string | null;
};
export type CollabVue = { id: string; brand: string | null; creator?: string | null; cachet?: string | null; status?: string | null; created_at?: string | null };

/** Jours sans rien avant qu'une ligne « Contact » soit classée sans réponse. */
export const MUETTE_JOURS = 45;
const JOUR_MS = 86_400_000;
const temps = (v: unknown) => Date.parse(String(v ?? "")) || 0;
const memeCreateur = (a: unknown, b: unknown) => !foldName(String(a ?? "")) || foldName(String(a ?? "")) === foldName(String(b ?? ""));
const PRIX_ECRIT = /\d[\d\s.,]*\s?(€|eur\b|euros?\b|k€|\$|£)|[€$£]\s?\d/i;
/** Ce que le créateur peut lire dans son espace : rien, plutôt qu'un prix. */
export const livrablesSansPrix = (v: unknown) => { const t = String(v ?? "").trim(); return PRIX_ECRIT.test(t) ? "" : t; };

/** Le prix obtenu, en euros HT : celui du cachet. null pour un gifting, une affiliation seule ou une autre devise. */
export function prixObtenu(cachet: unknown): number | null {
  const l = lireCachet(cachet);
  if (l.devise !== "EUR") return null;
  return (l.lisible ? l.montant : montantCachet(cachet)) || null;
}

/**
 * La collab née de cette négociation : même marque, même créateur, créée après elle (un jour de
 * marge : la collab se crée parfois avant que la négo soit notée). Déjà reliée : celle là. Sans
 * créateur au carnet, ou à deux collabs possibles : null, on ne devine pas.
 */
export function collabDeLaNego<T extends CollabVue>(n: NegoVue, collabs: readonly T[]): T | null {
  if (n.collab_id) return collabs.find((c) => c.id === n.collab_id) ?? null;
  const siennes = collabs.filter((c) => marqueProche(c.brand, n.marque) && memeCreateur(n.createur, c.creator) && temps(c.created_at) >= temps(n.cree_le) - JOUR_MS);
  return siennes.length === 1 ? siennes[0] : null;
}

/** Ce qui s'écrit au carnet pour cette collab, ou null s'il est déjà à jour. */
export function issueDeLaCollab(n: NegoVue, c: CollabVue): Record<string, unknown> | null {
  const issue = c.status === "perdue" ? "perdue" : "gagnee";
  const prix = issue === "gagnee" ? prixObtenu(c.cachet) : null;
  const patch: Record<string, unknown> = {};
  if (n.issue !== issue) patch.issue = issue;
  if (n.collab_id !== c.id) patch.collab_id = c.id;
  if (prix !== null && !Number(n.prix_obtenu)) patch.prix_obtenu = prix;
  return Object.keys(patch).length ? patch : null;
}

/** Les négos en cours de cette marque (et de ce créateur, s'il est connu des deux côtés). */
export const negosDe = <T extends NegoVue>(negos: readonly T[], marque: unknown, createur: unknown): T[] =>
  negos.filter((n) => (n.issue ?? "en_cours") === "en_cours" && marqueProche(n.marque, marque) && (!foldName(String(createur ?? "")) || memeCreateur(n.createur, createur)));

export type ARanger<L extends LignePipeline = LignePipeline> = {
  fermees: { nego: NegoVue; patch: Record<string, unknown>; collab: CollabVue | null }[];
  avancees: { ligne: L; nego: NegoVue }[];
  neuves: NegoVue[];
};

/** Ce que le carnet et le pipeline ont de faux aujourd'hui. */
export function ventesARanger<L extends LignePipeline>(o: { negos: readonly NegoVue[]; lignes: readonly L[]; collabs: readonly CollabVue[]; maintenant: number }): ARanger<L> {
  const out: ARanger<L> = { fermees: [], avancees: [], neuves: [] };
  // Une collab ne gagne qu'une négo : la plus récente (une négo notée deux fois ne compte pas double).
  const prises = new Set(o.negos.filter((n) => n.issue === "gagnee").map((n) => n.collab_id).filter(Boolean));
  for (const n of [...o.negos].sort((a, b) => temps(b.cree_le) - temps(a.cree_le))) {
    if ((n.issue ?? "en_cours") !== "en_cours" || !String(n.marque ?? "").trim()) continue;
    const collab = collabDeLaNego(n, o.collabs);
    if (collab) {
      if (prises.has(collab.id)) continue;
      prises.add(collab.id);
      const patch = issueDeLaCollab(n, collab);
      if (patch) out.fermees.push({ nego: n, patch, collab });
      continue;
    }
    // Plusieurs collabs possibles : ni gagnée, ni remise au pipeline, quelqu'un doit regarder.
    if (o.collabs.some((c) => marqueProche(c.brand, n.marque) && memeCreateur(n.createur, c.creator) && temps(c.created_at) >= temps(n.cree_le) - JOUR_MS)) continue;
    const dernier = Math.max(temps(n.maj_le), temps(n.cree_le));
    const ligne = ligneDuDeal(o.lignes, String(n.marque), String(n.createur ?? ""));
    if (!ligne) {
      const perdue = o.lignes.some((l) => etapeDe(l.stage) === "Perdu" && marqueProche(l.brand, n.marque) && memeCreateur(n.createur, l.creator) && temps(l.updated_at) > dernier);
      if (perdue) out.fermees.push({ nego: n, patch: { issue: "perdue" }, collab: null });
      else if (dernier >= o.maintenant - MUETTE_JOURS * JOUR_MS) out.neuves.push(n);
    } else if (["Prospection", "Contact"].includes(etapeDe(ligne.stage) ?? "Prospection") && dernier >= o.maintenant - MUETTE_JOURS * JOUR_MS) out.avancees.push({ ligne, nego: n });
  }
  return out;
}

/** Les lignes « Contact » que rien n'a touchées depuis MUETTE_JOURS, avant de vérifier les mails. */
export function lignesAnciennes<L extends LignePipeline>(lignes: readonly L[], maintenant: number): L[] {
  const limite = maintenant - MUETTE_JOURS * JOUR_MS;
  return lignes.filter((l) => !l.collab_id && etapeDe(l.stage) === "Contact" && temps(l.created_at) > 0 && Math.max(temps(l.created_at), temps(l.updated_at)) < limite)
    .sort((a, b) => temps(a.created_at) - temps(b.created_at));
}

/**
 * Les mots à chercher dans les mails pour une marque : les deux premiers mots de son nom (« Nova
 * France (groupe X) » → « Nova France »), et ce nom collé, comme dans une adresse. Large exprès :
 * au doute, la ligne reste ouverte.
 */
export function motifsMarque(brand: unknown): { objet: string; adresse: string } {
  const nom = String(brand ?? "").replace(/\(.*?\)/g, " ").replace(/\s+/g, " ").trim();
  const objet = nom.split(" ").slice(0, 2).join(" ");
  const adresse = foldName(objet).replace(/[^a-z0-9]/g, "");
  return { objet: objet.length >= 3 ? objet : "", adresse: adresse.length >= 4 ? adresse : "" };
}

/** La marque est-elle citée dans ce texte (titre d'une tâche, d'un rendez-vous) ? Mots entiers. */
export function citeMarque(texte: unknown, brand: unknown): boolean {
  const mots = (s: unknown) => foldName(String(s ?? "")).replace(/[^a-z0-9]+/g, " ").trim();
  const m = mots(motifsMarque(brand).objet || brand);
  return m.length >= 3 && ` ${mots(texte)} `.includes(` ${m} `);
}
