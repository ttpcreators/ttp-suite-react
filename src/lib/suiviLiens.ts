import { fmtDay } from "./dates";
import { nomPage, periodeSuivi, tauxSuivi, type BilanSuivi, type LigneSuivi } from "../../supabase/functions/_shared/suiviLiens.ts";

/*
 * Qui a ouvert les media kits et les pages de vente envoyés par mail (Gianni et Marc, 1er janv. 2027).
 * Règles pures ; lectures : suiviLiensDb.ts ; le code dans les liens : _shared/suiviLiens.ts. « Pas ouvert »
 * veut dire que le lien n'a pas été ouvert, pas que le mail n'a pas été lu. Voir docs/suivi-liens.md.
 */
export type { BilanSuivi, LigneSuivi };
export type ContactSuivi = { id: string; email: string | null; brand: string | null; person: string | null };
export type Filtre = "ouverts" | "pas";
export type Periode = "7" | "30" | "90" | "365";

const ms = (v: string | null) => (v ? Date.parse(v) || 0 : 0);

/** « ouvert 3 fois · 5 janv. », « ouvert le 5 janv. », « envoyé le 4 janv. » */
export function phraseSuivi(l: LigneSuivi, jour: (v: string) => string = (v) => fmtDay(v)): string {
  if (!l.ouvertures) return l.dernier_envoi ? `envoyé le ${jour(l.dernier_envoi)}` : "";
  if (l.ouvertures === 1) return `ouvert le ${jour(l.derniere!)}`;
  return `ouvert ${l.ouvertures} fois · ${jour(l.derniere!)}`;
}

/** Les pages d'un contact : les ouvertes d'abord, les plus récentes en haut. */
export const trierPages = (l: readonly LigneSuivi[]): LigneSuivi[] =>
  [...l].sort((a, b) => ms(b.derniere) - ms(a.derniere) || ms(b.dernier_envoi) - ms(a.dernier_envoi) || a.page.localeCompare(b.page));

export type PersonneSuivie = { email: string; contact: ContactSuivi | null; pages: LigneSuivi[]; ouvertures: number; derniere: string | null; envoye: string | null };
/** Une ligne par personne, avec toutes ses pages. */
export function parPersonne(lignes: readonly LigneSuivi[], contacts: readonly ContactSuivi[]): PersonneSuivie[] {
  const fiches = new Map<string, ContactSuivi>();
  for (const c of contacts) { const e = (c.email ?? "").trim().toLowerCase(); if (e && !fiches.has(e)) fiches.set(e, c); }
  const par = new Map<string, LigneSuivi[]>();
  for (const l of lignes) par.set(l.email, [...(par.get(l.email) ?? []), l]);
  return [...par].map(([email, pages]) => {
    const tri = trierPages(pages);
    return {
      email, contact: fiches.get(email) ?? null, pages: tri, ouvertures: pages.reduce((n, p) => n + p.ouvertures, 0), derniere: tri[0].derniere,
      envoye: pages.reduce<string | null>((m, p) => (ms(p.dernier_envoi) > ms(m) ? p.dernier_envoi : m), null),
    };
  }).sort((a, b) => ms(b.derniere) - ms(a.derniere) || ms(b.envoye) - ms(a.envoye));
}

export const nomPersonne = (p: Pick<PersonneSuivie, "contact" | "email">): string => {
  const b = p.contact?.brand?.trim(), n = p.contact?.person?.trim();
  return (b && b !== "—" ? b : "") || (n && n !== "—" ? n : "") || p.email;
};
export { nomPage, periodeSuivi, tauxSuivi };
