/**
 * Scouting et prospection (lot 8 de la feuille de route, 2026-12-01). Logique PURE, testée :
 *   - `signalTalent` : potentiel d'un talent repéré (0 à 100) et signaux d'alerte (abonnés
 *     achetés possibles, groupes d'engagement, croissance brutale), à partir de ses abonnés,
 *     de son engagement public et de sa régularité ;
 *   - `nichesQuiRapportent` : HT payé par niche du roster et par créateur, pour savoir où recruter.
 * Les seuils sont des repères d'agence, pas une preuve : un signal se vérifie sur le profil.
 */

/** Engagement public minimum attendu (%) selon la taille du compte. */
export function engagementMin(followers: number): number {
  if (followers < 10_000) return 2;
  if (followers < 100_000) return 1.2;
  return 0.7;
}

export function signalTalent(t: { followers: number | null; er: number | null; perWeek?: number | null; growth?: number | null }): { score: number | null; alertes: string[] } {
  const alertes: string[] = [];
  const f = t.followers ?? 0;
  if (!f || t.er == null) return { score: null, alertes };
  const min = engagementMin(f);
  if (t.er < min * 0.5) alertes.push("Engagement très bas pour sa taille : abonnés achetés possibles");
  if (t.er > 15 && f > 20_000) alertes.push("Engagement inhabituellement haut : groupes d'engagement possibles");
  if (t.growth != null && t.growth > 0 && f > 0 && t.growth / Math.max(1, f - t.growth) > 0.25) alertes.push("Croissance brutale depuis le dernier relevé : à vérifier");
  // Potentiel : engagement face au minimum attendu (60 pts), régularité (25 pts), taille (15 pts).
  const eng = Math.min(60, Math.round((t.er / (min * 2)) * 60));
  const pw = t.perWeek ?? null;
  const reg = pw == null ? 12 : pw >= 2 && pw <= 7 ? 25 : pw >= 1 ? 15 : 5;
  const taille = f >= 100_000 ? 15 : f >= 30_000 ? 12 : f >= 10_000 ? 9 : 5;
  const score = Math.max(0, Math.min(100, eng + reg + taille - alertes.length * 20));
  return { score, alertes };
}

export type NicheLigne = { niche: string; createurs: number; ht: number; parCreateur: number };

/** HT payé (12 mois) par niche, rapporté au nombre de créateurs de la niche : où recruter en priorité. */
export function nichesQuiRapportent(creators: { name: string; niche: string | null }[], htParCreateur: Map<string, number>): NicheLigne[] {
  const m = new Map<string, { createurs: number; ht: number }>();
  for (const c of creators) {
    const niche = String(c.niche ?? "").trim() || "Sans niche";
    const cur = m.get(niche) ?? { createurs: 0, ht: 0 };
    cur.createurs += 1;
    cur.ht += htParCreateur.get(c.name.trim().toLowerCase()) ?? 0;
    m.set(niche, cur);
  }
  return [...m.entries()]
    .map(([niche, v]) => ({ niche, createurs: v.createurs, ht: Math.round(v.ht), parCreateur: Math.round(v.ht / v.createurs) }))
    .filter((l) => l.ht > 0)
    .sort((a, b) => b.parCreateur - a.parCreateur);
}
