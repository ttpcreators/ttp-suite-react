// ============================================================================
// _shared/marquesDormantes.ts : les marques qui dorment (demande de Marc, 29 novembre 2026).
// Une marque qui a déjà fait une vraie collab (publiée au moins) et plus rien depuis N mois
// (4 par défaut) : une relance avec les nouveaux chiffres du créateur et le bilan de la
// dernière collab. Lu par l'outil MCP `marques_dormantes` ; rien n'est envoyé.
// Exclues : une collab en cours, une négociation ouverte au pipeline, ou un échange noté
// depuis moins de 30 jours (Gianni ou Marc s'en occupent déjà : pas de doublon).
// Règles PURES, testées par marquesDormantes.test.ts.
// ============================================================================

export type CollabIn = { brand?: unknown; creator?: unknown; step?: unknown; status?: unknown; updated_at?: unknown; created_at?: unknown };
export type ProspectIn = { brand?: unknown; name?: unknown; stage?: unknown };
export type ContactIn = { brand?: unknown; touches?: unknown };
export type MarqueDormante = { marque: string; collabs: number; createurs: string[]; derniere: string; mois: number; pipeline: string };

/** Étape 6 (Publication) : en dessous, la collab n'a rien donné à montrer. */
export const ETAPE_PUBLIEE = 6;
const STEPS = 11;
const ETAPES_OUVERTES = /contact|discussion|n[ée]go|proposition|devis|relance/i;

const cle = (v: unknown) => String(v ?? "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const jour = (v: unknown) => (/^\d{4}-\d{2}-\d{2}/.test(String(v ?? "")) ? String(v).slice(0, 10) : "");
const moisEntre = (a: string, b: string) => Math.floor((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / (30.44 * 86_400_000));
const joursEntre = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86_400_000);

/** Même règle que la page Collabs : arrivée au Bilan, la collab est bouclée. */
const enCours = (c: CollabIn) => String(c.status ?? "") === "active" && Number(c.step) < STEPS;

export function marquesDormantes(
  collabs: CollabIn[],
  { prospects = [], contacts = [], aujourdhui, mois = 4 }: { prospects?: ProspectIn[]; contacts?: ContactIn[]; aujourdhui: string; mois?: number },
): MarqueDormante[] {
  const parMarque = new Map<string, { nom: string; rows: CollabIn[] }>();
  for (const c of collabs) {
    const k = cle(c.brand);
    if (!k) continue;
    const m = parMarque.get(k) ?? { nom: String(c.brand).trim(), rows: [] };
    m.rows.push(c);
    parMarque.set(k, m);
  }
  const pipeline = new Map<string, string>();
  for (const p of prospects) {
    const k = cle(p.brand ?? p.name);
    if (k && String(p.stage ?? "").trim()) pipeline.set(k, String(p.stage).trim());
  }
  const dernierEchange = new Map<string, string>();
  for (const c of contacts) {
    const k = cle(c.brand);
    if (!k) continue;
    for (const t of Array.isArray(c.touches) ? c.touches : []) {
      const d = jour((t as { date?: unknown })?.date);
      if (d && d > (dernierEchange.get(k) ?? "")) dernierEchange.set(k, d);
    }
  }
  const out: MarqueDormante[] = [];
  for (const [k, { nom, rows }] of parMarque) {
    if (rows.some(enCours)) continue;
    const vraies = rows.filter((c) => String(c.status ?? "") !== "perdue" && Number(c.step) >= ETAPE_PUBLIEE);
    if (!vraies.length) continue;
    const derniere = vraies.map((c) => jour(c.updated_at) || jour(c.created_at)).filter(Boolean).sort().pop();
    if (!derniere) continue;
    const m = moisEntre(derniere, aujourdhui);
    if (m < mois) continue;
    const etape = pipeline.get(k) ?? "";
    if (ETAPES_OUVERTES.test(etape)) continue;
    const echange = dernierEchange.get(k);
    if (echange && joursEntre(echange, aujourdhui) < 30) continue;
    const createurs = [...new Set(vraies.map((c) => String(c.creator ?? "").trim()).filter(Boolean))];
    out.push({ marque: nom, collabs: vraies.length, createurs, derniere, mois: m, pipeline: etape });
  }
  // Les plus fidèles d'abord (plusieurs collabs), puis les plus récentes : les plus faciles à réveiller.
  return out.sort((a, b) => b.collabs - a.collabs || b.derniere.localeCompare(a.derniere));
}
