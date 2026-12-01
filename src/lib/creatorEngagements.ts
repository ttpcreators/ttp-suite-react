/**
 * « Ce que tu ne peux pas faire en ce moment » (espace créateur, page Collabs, demande de
 * Marc 2026-12-01) : ses exclusivités et les droits d'utilisation accordés aux marques,
 * EN COURS aujourd'hui. Données de la fonction `creator_echeances` (exclusivités confirmées,
 * droits pas clos ; ni prix ni note interne). Logique PURE, testée.
 */
export type ExcluRow = { id: string; brand: string | null; scope?: string | null; competitors?: unknown; start?: string | null; end: string | null };
export type DroitRow = { id: string; brand: string | null; type?: string | null; start?: string | null; end?: string | null; content?: string | null };

export type Engagement =
  | { kind: "exclu"; id: string; brand: string; avoid: string[]; scope: string | null; end: string | null }
  | { kind: "droit"; id: string; brand: string; type: string | null; content: string | null; end: string | null };

const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
const enCours = (start: unknown, end: unknown, today: string) => {
  const s = day(start);
  const e = day(end);
  return (!s || s <= today) && (!e || e >= today);
};

export function engagementsEnCours(x: { exclusivites?: ExcluRow[] | null; droits?: DroitRow[] | null }, today: string): Engagement[] {
  const out: Engagement[] = [];
  for (const r of x.exclusivites ?? []) {
    const brand = String(r.brand ?? "").trim();
    if (!brand || !enCours(r.start, r.end, today)) continue;
    const avoid = Array.isArray(r.competitors) ? r.competitors.map((c) => String(c ?? "").trim()).filter(Boolean) : [];
    out.push({ kind: "exclu", id: r.id, brand, avoid, scope: String(r.scope ?? "").trim() || null, end: day(r.end) });
  }
  for (const r of x.droits ?? []) {
    const brand = String(r.brand ?? "").trim();
    if (!brand || !enCours(r.start, r.end, today)) continue;
    out.push({ kind: "droit", id: r.id, brand, type: String(r.type ?? "").trim() || null, content: String(r.content ?? "").trim() || null, end: day(r.end) });
  }
  // Exclusivités d'abord (ce qui interdit), puis la fin la plus proche ; sans fin en dernier.
  return out.sort((a, b) => (a.kind !== b.kind ? (a.kind === "exclu" ? -1 : 1) : String(a.end ?? "9999").localeCompare(String(b.end ?? "9999"))));
}
