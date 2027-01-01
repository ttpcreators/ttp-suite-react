// ============================================================================
// _shared/appels.ts : le résumé d'un appel de Marc (Duo Calls App, 1er janvier 2027).
// ----------------------------------------------------------------------------
// Règles PURES, lues par le connecteur (ttp-mcp/appels.ts) et par l'app (src/views/Appels.tsx).
// Testées par appels.test.ts. Le résumé n'est lu que par deux comptes (sql/2027-01-01-appels.sql).
// ============================================================================

import { str } from "./texteSur.ts";

export type Moment = { a: string; texte: string };
export type Promesse = { qui: string; quoi: string; pour: string };
export type Appel = {
  id: string; contact: string; type: "createur" | "marque"; creator_id: string | null; contact_id: string | null; marque: string | null;
  jour: string; heure: string | null; duree_min: number | null; resume: string;
  moments: Moment[]; promesses: Promesse[]; a_verifier: string[]; partiel: boolean;
};
export const COLONNES_APPEL = "id, contact, type, creator_id, contact_id, marque, jour, heure, duree_min, resume, moments, promesses, a_verifier, partiel";

export const ID_APPEL = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Ces outils ne laissent dans le journal du connecteur que l'identifiant de l'appel : trois fondateurs le lisent. */
export const OUTILS_APPELS = ["deposer_appel", "retirer_appel", "lire_appels"] as const;
export const REFUS_JOURNAL = "Refusé (détail gardé hors du journal : appels).";

const liste = (v: unknown, max: number): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object" && !Array.isArray(x)).slice(0, max) : []);
const minute = (v: unknown) => { const t = str(v, 8); return /^\d{1,2}(:\d{2}){1,2}$/.test(t) ? t : ""; };
const jourValide = (j: string) => /^\d{4}-\d{2}-\d{2}$/.test(j) && !Number.isNaN(Date.parse(j));

/** Ce qu'Alfred dépose, vérifié. Une phrase dit ce qui manque ; rien n'est complété à sa place. */
export function lireDepot(a: Record<string, unknown>, aujourdhui: string): Omit<Appel, "creator_id" | "contact_id"> | { erreur: string } {
  const id = str(a.id, 40).toLowerCase(), type = str(a.type, 20).toLowerCase();
  if (!ID_APPEL.test(id)) return { erreur: "Donne l'identifiant de l'appel (node duo.mjs)." };
  if (type === "interne") return { erreur: "Un appel interne ne va pas dans TTP Suite : le résumé à Marc seulement." };
  const contact = str(a.contact, 120);
  if (!contact || (type !== "createur" && type !== "marque")) return { erreur: "Appel pas encore nommé : rien dans TTP Suite avant que Marc lui donne un nom et un type." };
  const jour = str(a.date, 10), heure = str(a.heure, 5), resume = str(a.resume, 4000);
  if (!jourValide(jour) || jour > aujourdhui) return { erreur: "La date de l'appel est illisible ou dans le futur (AAAA-MM-JJ)." };
  if (heure && !/^([01]\d|2[0-3]):[0-5]\d$/.test(heure)) return { erreur: "L'heure de l'appel s'écrit HH:MM." };
  if (!resume) return { erreur: "Il manque le résumé." };
  const duree = Number(a.duree_min);
  return {
    id, contact, type, jour, heure: heure || null, resume,
    marque: str(a.marque, 120) || null,
    duree_min: Number.isFinite(duree) && duree >= 0 && duree <= 1440 ? Math.round(duree) : null,
    moments: liste(a.moments, 20).map((m) => ({ a: minute(m.a), texte: str(m.texte, 300) })).filter((m) => m.texte),
    promesses: liste(a.promesses, 20).map((p) => ({ qui: str(p.qui, 80), quoi: str(p.quoi, 300), pour: str(p.pour, 60) })).filter((p) => p.quoi),
    a_verifier: (Array.isArray(a.a_verifier) ? a.a_verifier : []).map((x) => str(x, 300)).filter(Boolean).slice(0, 15),
    partiel: a.partiel === true,
  };
}

/** Une ligne de la base, relue sans lui faire confiance (l'app l'affiche). */
export function lireAppel(l: Record<string, unknown>): Appel {
  return {
    id: String(l.id ?? ""), contact: str(l.contact, 120), type: l.type === "marque" ? "marque" : "createur",
    creator_id: l.creator_id ? String(l.creator_id) : null, contact_id: l.contact_id ? String(l.contact_id) : null, marque: str(l.marque, 120) || null,
    jour: str(l.jour, 10), heure: str(l.heure, 5) || null, duree_min: typeof l.duree_min === "number" ? l.duree_min : null, resume: str(l.resume, 4000),
    moments: liste(l.moments, 20).map((m) => ({ a: str(m.a, 8), texte: str(m.texte, 300) })),
    promesses: liste(l.promesses, 20).map((p) => ({ qui: str(p.qui, 80), quoi: str(p.quoi, 300), pour: str(p.pour, 60) })),
    a_verifier: Array.isArray(l.a_verifier) ? l.a_verifier.map((x) => str(x, 300)).filter(Boolean) : [], partiel: l.partiel === true,
  };
}

/** L'appel en texte, pour un assistant. */
export const texteAppel = (a: Appel): string => [
  `## ${a.contact}, ${a.jour}${a.heure ? ` à ${a.heure}` : ""}${a.duree_min ? `, ${a.duree_min} min` : ""}${a.partiel ? " (INCOMPLET)" : ""} [appel ${a.id}]`,
  a.resume,
  ...(a.moments.length ? ["Moments clés :", ...a.moments.map((m) => `- ${m.a ? `${m.a} : ` : ""}${m.texte}`)] : []),
  ...(a.promesses.length ? ["Promis :", ...a.promesses.map((p) => `- ${p.qui ? `${p.qui} : ` : ""}${p.quoi}${p.pour ? ` (${p.pour})` : ""}`)] : []),
  ...(a.a_verifier.length ? ["À vérifier :", ...a.a_verifier.map((x) => `- ${x}`)] : []),
].join("\n");

const plat = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Les appels d'une marque ou d'un contact : reliés à une de ces fiches, ou à la marque écrite pareil. */
export const appelsDeLaMarque = (l: readonly Appel[], marque: string | null | undefined, contacts: readonly string[]): Appel[] =>
  l.filter((a) => (!!a.contact_id && contacts.includes(a.contact_id)) || (!!plat(marque) && a.type === "marque" && (plat(a.marque) === plat(marque) || plat(a.contact) === plat(marque))));
/** Ceux qui contiennent ces mots : le nom, la marque ou le texte. */
export function chercherAppels(l: readonly Appel[], mots: string): Appel[] {
  const m = plat(mots).split(" ").filter(Boolean);
  return m.length ? l.filter((a) => { const t = plat(texteAppel(a) + " " + (a.marque ?? "")); return m.every((x) => t.includes(x)); }) : [...l];
}
