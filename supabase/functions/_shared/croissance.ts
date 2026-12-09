// ============================================================================
// _shared/croissance.ts : trois leviers de croissance pour Alfred (demande de Marc, 1er décembre
// 2026, « va chercher loin ») :
//   • les cas clients : chaque collab réussie devient une preuve courte, citable en prospection ;
//   • les marques autour des créateurs : celles que nos créateurs citent d'eux mêmes dans leurs
//     posts, sans collab avec nous, sont des contacts tièdes ;
//   • la prévision du mois : ce qui rentrera probablement, pondéré par la probabilité.
// Logique PURE, testée par croissance.test.ts.
// ============================================================================

import { amountOf } from "./reversements.ts";
import { kpiDe, vuesDe } from "./statsBilan.ts";

type J = Record<string, unknown>;
const s = (v: unknown, n = 120) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const plie = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const eur = (n: number) => `${Math.round(n).toLocaleString("fr-FR").replace(/ /g, " ")} €`;

// ── 1. Les cas clients ─────────────────────────────────────────────────────
/** Un bilan de campagne (page Bilan) devient un cas client en une ligne, si ses chiffres le méritent. */
export function casClient(b: J): string | null {
  const marque = s(b.brand ?? b.marque, 40);
  const createur = s(b.creator ?? b.createur, 40);
  if (!marque || !createur) return null;
  const ok = (v: unknown) => !!s(v) && s(v) !== "—";
  // La page Bilan range couverture et engagement dans ses indicateurs (kpis « Reach »,
  // « Engagement ») et les vues dans les lignes du calculateur ; les champs à plat restent lus.
  const reach = ok(b.reach) ? b.reach : kpiDe(b, "Reach");
  const engagement = ok(b.engagement) ? b.engagement : kpiDe(b, "Engagement");
  const vues = ok(b.views) ? b.views : vuesDe(b);
  const chiffres = [
    ok(reach) ? `${s(reach, 20)} de couverture` : "",
    ok(engagement) ? `${s(engagement, 10)} d'engagement` : "",
    ok(vues) ? `${s(vues, 20)} vues` : "",
    ok(b.revenue) ? `${s(b.revenue, 20)} de ventes${ok(b.roi) ? ` (${s(b.roi, 10)} le budget)` : ""}` : "",
  ].filter(Boolean);
  if (!chiffres.length) return null;
  const quand = s(b.period, 20);
  const fort = Array.isArray(b.highlights) ? (b.highlights as unknown[]).slice(0, 2).map((x) => s(x, 80)).filter(Boolean).join(" ; ") : s(b.highlights, 140);
  return `- ${marque} × ${createur}${quand ? ` (${quand})` : ""} : ${chiffres.join(", ")}${fort ? `. ${fort}` : ""}`;
}

// ── 2. Les marques autour des créateurs ────────────────────────────────────
const HANDLE = /(^|[^a-z0-9._])@([a-z0-9._]{3,30})/gi;
const SPONSO = /(#ad\b|#pub\b|publicit[ée]|collaboration commerciale|partenariat|sponsoris|code promo|\bcode\b\s+[a-z0-9]{3,})/i;

export type PostCite = { createur: string; caption: string; date: string };
export type Piste = { handle: string; createurs: string[]; fois: number; sponsorise: boolean; dernier: string };

/**
 * Les @ cités dans les posts des créateurs, hors autres créateurs du roster et hors marques déjà
 * suivies (collabs, pipeline, contacts) : les marques qui tournent déjà autour d'eux.
 */
export function marquesAutour(posts: PostCite[], exclus: string[]): Piste[] {
  const non = new Set(exclus.map(plie).filter((x) => x.length >= 3));
  const par = new Map<string, Piste>();
  for (const p of posts) {
    for (const m of String(p.caption ?? "").matchAll(HANDLE)) {
      const h = m[2].toLowerCase().replace(/\.+$/, "");
      if (h.length < 3 || non.has(plie(h)) || [...non].some((x) => x.length >= 4 && plie(h).includes(x))) continue;
      const x = par.get(h) ?? { handle: h, createurs: [], fois: 0, sponsorise: false, dernier: "" };
      x.fois++;
      if (!x.createurs.includes(p.createur)) x.createurs.push(p.createur);
      if (SPONSO.test(p.caption)) x.sponsorise = true;
      if (p.date > x.dernier) x.dernier = p.date;
      par.set(h, x);
    }
  }
  return [...par.values()].sort((a, b) => b.createurs.length - a.createurs.length || b.fois - a.fois || b.dernier.localeCompare(a.dernier));
}

// ── 3. La prévision du mois ────────────────────────────────────────────────
/** Probabilité qu'un deal rapporte ce mois, selon où il en est (réglée d'après l'usage de l'agence). */
export const PROBA: Record<string, number> = { signe: 0.8, negociation: 0.5, devis: 0.4, proposition: 0.4, discussion: 0.25, contact: 0.15, prospection: 0.05, reperee: 0.05, perdu: 0 };

export type Prevision = { encaisse: number; factures: number; aFacturer: number; pipeline: number; total: number; lignes: string[] };

export function previsionMois(o: { payees: J[]; enAttente: J[]; collabsAFacturer: J[]; prospects: J[] }): Prevision {
  const somme = (xs: J[], champ: string) => xs.reduce((t, x) => t + (amountOf(x[champ]) || 0), 0);
  const encaisse = somme(o.payees, "amount");
  const factures = somme(o.enAttente, "amount") * 0.7;
  const aFacturer = somme(o.collabsAFacturer, "cachet") * 0.4;
  let pipeline = 0;
  const lignes: string[] = [];
  for (const p of o.prospects) {
    const pr = PROBA[plie(p.stage)] ?? 0.1;
    const v = amountOf(p.value) || 0;
    if (!v || !pr) continue;
    pipeline += v * pr;
    lignes.push(`${s(p.brand, 40)} (${s(p.stage, 20)}, ${eur(v)} × ${Math.round(pr * 100)} %)`);
  }
  return { encaisse, factures, aFacturer, pipeline, total: encaisse + factures + aFacturer + pipeline, lignes };
}

export function textePrevision(p: Prevision, objectif: number | null, mois: string): string {
  const out = [
    `# Prévision de ${mois} (HT, montants facturés aux marques)`,
    `Déjà encaissé : ${eur(p.encaisse)}`,
    `Factures en attente (70 %) : ${eur(p.factures)}`,
    `Collabs publiées à facturer (40 %, le paiement peut glisser au mois suivant) : ${eur(p.aFacturer)}`,
    `Pipeline pondéré : ${eur(p.pipeline)}`,
    `**Total probable : ${eur(p.total)}**${objectif ? ` sur ${eur(objectif)} d'objectif (${Math.round((p.total / objectif) * 100)} %), écart ${eur(Math.max(0, objectif - p.total))}` : ""}`,
  ];
  if (p.lignes.length) out.push("", "Les deals qui pèsent :", ...p.lignes.slice(0, 6).map((l) => `- ${l}`));
  return out.join("\n");
}
