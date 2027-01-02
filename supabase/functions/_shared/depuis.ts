// ============================================================================
// _shared/depuis.ts : ce qui a bougé pendant que Marc n'était pas là (logique PURE, sans IO).
// ----------------------------------------------------------------------------
// Demande de Marc, 1er janvier 2027 : « imaginons que pendant 6 heures j'ai pas été disponible, que
// tu puisses vite me remettre dans le bain, afin que je sois pas hors sujet ». Seulement ce qui compte :
// les marques qui ont répondu, les créateurs qui ont écrit, ce qui attend son oui, ce qui est parti.
// Ni newsletter, ni répondeur, ni compte de tout ce qui est arrivé. Les noms viennent de nos fiches,
// jamais de l'expéditeur du mail. Lecture : _shared/depuisDb.ts ; message : agents/alfred/retour.mjs.
// ============================================================================

import { reponsesSansSuite, type FicheVue, type MailVu } from "./dealOuvert.ts";

export type Depuis = {
  /** Les marques qui ont répondu, les intéressées d'abord. */
  marques: { nom: string; interessee: boolean }[];
  /** Les créateurs du roster qui ont écrit (mail ou DM), par leur prénom. */
  createurs: string[];
  /** Ce qui attend son oui, et ce qui s'y est ajouté depuis. */
  oui: number;
  nouveaux: number;
  /** Les mails partis pendant ce temps. */
  partis: number;
};
export type CreateurVu = { name: string | null; email?: string | null; email_pro?: string | null; instagram?: string | null };

const bas = (v: unknown) => String(v ?? "").trim().toLowerCase();
const compte = (v: unknown) => bas(v).replace(/^.*instagram\.com\//, "").replace(/^@/, "").replace(/[/?].*$/, "");

/** « LÉA MARTIN » → « Léa » ; deux Léa : le nom entier. */
function prenoms(roster: readonly CreateurVu[]): (nom: string) => string {
  const titre = (s: string) => s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase());
  const premier = (s: string) => titre(s.trim()).split(/\s+/)[0];
  const n = new Map<string, number>();
  for (const c of roster) if (c.name) n.set(premier(c.name), (n.get(premier(c.name)) ?? 0) + 1);
  return (nom) => ((n.get(premier(nom)) ?? 0) > 1 ? titre(nom.trim()) : premier(nom));
}

export function resumerDepuis(o: {
  mails: readonly MailVu[]; fiches: readonly FicheVue[]; roster: readonly CreateurVu[];
  /** Les adresses des créateurs qu'on recrute : jamais des marques. */
  candidats: readonly (string | null | undefined)[];
  /** Les comptes Instagram qui ont écrit en dernier. */
  dms: readonly (string | null | undefined)[];
  oui: number; nouveaux: number; partis: number; domaine: string;
}): Depuis {
  const fiche = new Map(o.fiches.map((f) => [bas(f.email), String(f.brand ?? "").trim()]));
  const { interessees, aLire } = reponsesSansSuite({
    mails: o.mails, fiches: o.fiches, createurs: [...o.roster.flatMap((c) => [c.email, c.email_pro]), ...o.candidats],
    lignes: [], devis: [], collabs: [], traites: [], domaineAgence: o.domaine,
  });
  const marques = new Map<string, boolean>();
  for (const [liste, interessee] of [[interessees, true], [aLire, false]] as const) {
    for (const r of liste) {
      // Pas encore de fiche : son domaine, jamais le nom écrit par l'expéditeur.
      const nom = fiche.get(r.email) || (r.email.split("@")[1] ?? "").replace(/[^a-z0-9.-]/g, "").slice(0, 60);
      if (nom) marques.set(nom, marques.get(nom) || interessee);
    }
  }
  const court = prenoms(o.roster);
  const adresses = new Set(o.mails.map((m) => bas(m.contact_email)));
  const comptes = new Set(o.dms.map(compte).filter(Boolean));
  const createurs = o.roster.filter((c) => c.name && ([c.email, c.email_pro].some((e) => bas(e) && adresses.has(bas(e))) || (compte(c.instagram) && comptes.has(compte(c.instagram))))).map((c) => court(String(c.name)));
  return {
    marques: [...marques].map(([nom, interessee]) => ({ nom, interessee })).sort((a, b) => Number(b.interessee) - Number(a.interessee)),
    createurs: [...new Set(createurs)], oui: o.oui, nouveaux: o.nouveaux, partis: o.partis,
  };
}

/** Rien qui vaille un message : les cartes qui l'attendaient déjà et les mails partis n'en sont pas un. */
export const rienDeNeuf = (d: Depuis): boolean => !d.marques.length && !d.createurs.length && !d.nouveaux;

/** Pour Alfred, dans l'outil a_faire. */
export function lignesDepuis(d: Depuis): string[] {
  const s = (n: number) => (n > 1 ? "s" : "");
  return [
    ...(d.marques.length ? [`- Ont répondu : ${d.marques.slice(0, 12).map((m) => `${m.nom}${m.interessee ? " (intéressée)" : ""}`).join(", ")}${d.marques.length > 12 ? `, et ${d.marques.length - 12} autres` : ""}`] : []),
    ...(d.createurs.length ? [`- Nos créateurs qui ont écrit : ${d.createurs.join(", ")}`] : []),
    ...(d.nouveaux ? [`- ${d.nouveaux} nouvelle${s(d.nouveaux)} carte${s(d.nouveaux)} à valider`] : []),
    ...(d.partis ? [`- ${d.partis} mail${s(d.partis)} parti${s(d.partis)}`] : []),
  ];
}
