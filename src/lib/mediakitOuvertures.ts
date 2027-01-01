/**
 * Ouvertures des media kits (compteur anonyme du site, table `mediakit_ouvertures`) : un nombre
 * par créateur et par jour, rien sur le visiteur. Ne jamais rapprocher ces nombres des envois à
 * une marque : ce ne serait plus une statistique anonyme (CNIL). Qui a ouvert, contact par contact, c'est à
 * part, avec ses propres règles : suiviLiens.ts.
 */
import { titleCase } from "./utils";

export type Ouverture = { creator_id: string; jour: string; n: number };

/** « 2026-12-16 », 1 → « 2026-12-15 ». */
export function ilYAJours(jour: string, n: number): string {
  const d = new Date(`${jour}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/** Total par créateur. */
export function ouverturesParCreateur(rows: Ouverture[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of rows) out.set(r.creator_id, (out.get(r.creator_id) ?? 0) + r.n);
  return out;
}

export const texteOuvertures = (n: number) => `${n} ouverture${n > 1 ? "s" : ""}`;

/** « Lina Test 4 · Noa Exemple 1 · et 2 autres », les plus ouverts d'abord ; null si aucun. */
export function kitsOuvertsHier(rows: Ouverture[], createurs: { id: string; name: string }[], hier: string): string | null {
  const noms = new Map(createurs.map((c) => [c.id, titleCase(c.name)]));
  const kits = [...ouverturesParCreateur(rows.filter((r) => r.jour === hier))]
    .filter(([id, n]) => n > 0 && noms.has(id))
    .sort((a, b) => b[1] - a[1] || noms.get(a[0])!.localeCompare(noms.get(b[0])!, "fr"));
  if (!kits.length) return null;
  const reste = kits.length - 3;
  return [...kits.slice(0, 3).map(([id, n]) => `${noms.get(id)} ${n}`), ...(reste > 0 ? [`et ${reste} autre${reste > 1 ? "s" : ""}`] : [])].join(" · ");
}
