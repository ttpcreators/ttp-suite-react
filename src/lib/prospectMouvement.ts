/**
 * Pipeline des marques (onglet Négociations de Collabs, ancienne page Pipeline) : depuis quand
 * une marque n'a pas bougé, et les anciennes clientes qui dorment.
 *
 * - « Dernier mouvement » : le plus récent entre le dernier échange NOTÉ avec la marque (journal
 *   `touches` et `last_contacted` de sa fiche contact, ou des fiches du même nom de marque) et le
 *   dernier changement de la ligne du pipeline (`prospects.updated_at`, posé par la base à chaque
 *   modification, SQL 2026-11-27-discussions-createur). Le libellé dit lequel des deux : un
 *   changement de fiche n'est pas un échange.
 * - « Immobile » : piste ouverte (ni signée, ni perdue) sans mouvement depuis IMMOBILE_JOURS.
 * - « Clientes qui dorment » : EXACTEMENT la règle d'Alfred (outil `marques_dormantes`,
 *   supabase/functions/ttp-mcp/tools.ts, PR #287), importée de
 *   supabase/functions/_shared/marquesDormantes.ts plutôt que recopiée : l'app et Alfred ne
 *   peuvent pas diverger. prospectMouvement.test.ts fige le même résultat que l'outil.
 * Logique PURE, testée par prospectMouvement.test.ts.
 */
import { marquesDormantes, type CollabIn, type MarqueDormante } from "../../supabase/functions/_shared/marquesDormantes.ts";
import { stageEnregistre } from "./collabTabs";

/** Seuil du badge « Immobile depuis X j » (jours sans mouvement). */
export const IMMOBILE_JOURS = 14;

export type ContactEchanges = { id: string; brand?: string | null; touches?: unknown; last_contacted?: string | null };
export type ProspectMouvement = { brand: string; stage?: string | null; contact_id?: string | null; updated_at?: string | null };
export type Mouvement = { date: string; source: "echange" | "fiche" };

/** Clé de marque : casse, accents et ponctuation ignorés (même pli que marquesDormantes). */
export const cleMarque = (v: unknown) =>
  String(v ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Instant d'une date (ISO, ou « AAAA-MM-JJ » lu à midi UTC), NaN si illisible. */
function instant(v: unknown): number {
  const s = String(v ?? "").trim();
  if (!s) return NaN;
  return Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T12:00:00Z` : s);
}

export type Touche = { date?: unknown; kind?: unknown; canal?: unknown };

/** Journal `touches` d'une fiche : un tableau, ou le même tableau rangé en texte par certains outils. */
export function lireTouches(v: unknown): Touche[] {
  let l = v;
  if (typeof l === "string") {
    try {
      l = JSON.parse(l);
    } catch {
      return [];
    }
  }
  return Array.isArray(l) ? (l.filter((t) => t && typeof t === "object") as Touche[]) : [];
}

/** Dernier échange noté avec la marque (fiche liée, ou fiches du même nom), ISO ou null. */
export function dernierEchange(p: Pick<ProspectMouvement, "brand" | "contact_id">, contacts: readonly ContactEchanges[]): string | null {
  const k = cleMarque(p.brand);
  let best = NaN;
  for (const c of contacts) {
    if (!(p.contact_id && c.id === p.contact_id) && !(k && cleMarque(c.brand) === k)) continue;
    const dates = [c.last_contacted, ...lireTouches(c.touches).map((t) => t.date)];
    for (const d of dates) {
      const t = instant(d);
      if (Number.isFinite(t) && (!Number.isFinite(best) || t > best)) best = t;
    }
  }
  return Number.isFinite(best) ? new Date(best).toISOString() : null;
}

/** Dernier mouvement de la marque : le plus récent entre l'échange noté et le changement de la ligne. */
export function dernierMouvement(p: ProspectMouvement, contacts: readonly ContactEchanges[]): Mouvement | null {
  const echange = dernierEchange(p, contacts);
  const f = instant(p.updated_at);
  const fiche = Number.isFinite(f) ? new Date(f).toISOString() : null;
  if (echange && (!fiche || echange >= fiche)) return { date: echange, source: "echange" };
  return fiche ? { date: fiche, source: "fiche" } : null;
}

/** Piste ouverte : ni signée, ni perdue (un libellé écrit par le connecteur compte comme sa valeur). */
export function pisteOuverte(stage: string | null | undefined): boolean {
  const s = stageEnregistre(stage) ?? stage;
  return s !== "Signé" && s !== "Perdu";
}

/** Jours pleins écoulés depuis une date ISO (0 au plus bas). */
export function joursDepuis(iso: string, now: number): number {
  return Math.max(0, Math.floor((now - Date.parse(iso)) / 86_400_000));
}

/** Jours sans mouvement à signaler sur une piste ouverte (au moins `seuil`), sinon null. */
export function joursImmobile(p: ProspectMouvement, contacts: readonly ContactEchanges[], now: number, seuil = IMMOBILE_JOURS): number | null {
  if (!pisteOuverte(p.stage)) return null;
  const m = dernierMouvement(p, contacts);
  if (!m) return null;
  const d = joursDepuis(m.date, now);
  return d >= seuil ? d : null;
}

/** « Les plus anciennes d'abord » : dernier mouvement le plus ancien en tête, sans date à la fin, ordre d'origine à égalité. */
export function plusAnciennesDabord<T>(rows: readonly T[], dateOf: (r: T) => string | null | undefined): T[] {
  return rows
    .map((r, i) => ({ r, i, t: instant(dateOf(r)) }))
    .sort((a, b) => {
      const fa = Number.isFinite(a.t);
      const fb = Number.isFinite(b.t);
      if (fa && fb && a.t !== b.t) return a.t - b.t;
      if (fa !== fb) return fa ? -1 : 1;
      return a.i - b.i;
    })
    .map((x) => x.r);
}

/** Ce que dit la date, sans mentir : un échange noté, ou seulement un changement de la fiche. */
export function quelMouvement(m: Mouvement): string {
  return m.source === "echange" ? "Échange noté" : "Fiche modifiée";
}

/** Colonne `prospects.updated_at` absente (SQL 2026-11-27 pas lancé) : on recharge sans elle. */
export function updatedAtAbsente(e: { code?: string | null; message?: string | null } | null | undefined): boolean {
  return !!e && (e.code === "42703" || e.code === "PGRST204" || /updated_at/i.test(e.message ?? ""));
}

/**
 * Clientes qui dorment : la liste d'Alfred (outil `marques_dormantes`, mêmes entrées : les
 * collabs, tous les prospects avec leur étape, les contacts avec leur journal), 4 mois par défaut.
 */
export function clientesQuiDorment(
  collabs: readonly CollabIn[],
  prospects: readonly { brand?: unknown; stage?: unknown }[],
  contacts: readonly { brand?: unknown; touches?: unknown }[],
  aujourdhui: string,
): MarqueDormante[] {
  return marquesDormantes([...collabs], { prospects: [...prospects], contacts: [...contacts], aujourdhui });
}

export type { MarqueDormante };
