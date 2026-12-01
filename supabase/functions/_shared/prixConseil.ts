// ============================================================================
// _shared/prixConseil.ts : le prix conseillé à partir des vrais deals (demande de Marc, 1er
// décembre 2026, lot C de la feuille de route d'Alfred). Pour un créateur et un format, les prix
// réellement signés (cachets des collabs, prix obtenus du carnet de négociation) donnent une
// fourchette, la médiane et les trois derniers deals. Logique PURE, testée par prixConseil.test.ts.
// ============================================================================

import { amountOf } from "./reversements.ts";

const plie = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export const FORMATS: Record<string, RegExp> = {
  reel: /\breels?\b/,
  story: /\bstor(y|ies)\b/,
  tiktok: /\btik ?tok\b/,
  post: /\b(post|carrousel|carousel)\b/,
  youtube: /\b(youtube|video longue|integration)\b/,
  ugc: /\bugc\b/,
};

/** Le format d'un texte libre (livrables, titre), ou null s'il en contient plusieurs ou aucun. */
export function formatDe(texte: unknown): string | null {
  const t = plie(texte);
  const trouves = Object.keys(FORMATS).filter((f) => FORMATS[f].test(t));
  return trouves.length === 1 ? trouves[0] : null;
}

export type Deal = { quand: string; marque: string; prix: number; source: string; texte: string };

export function prixConseille(deals: Deal[], format: string): { n: number; min: number; mediane: number; max: number; derniers: Deal[] } | null {
  const memes = deals.filter((d) => d.prix > 0 && formatDe(d.texte) === format).sort((a, b) => b.quand.localeCompare(a.quand));
  if (!memes.length) return null;
  const p = memes.map((d) => d.prix).sort((a, b) => a - b);
  const m = p.length % 2 ? p[(p.length - 1) / 2] : (p[p.length / 2 - 1] + p[p.length / 2]) / 2;
  return { n: memes.length, min: p[0], mediane: Math.round(m), max: p[p.length - 1], derniers: memes.slice(0, 3) };
}

export function dealsDepuis(collabs: Record<string, unknown>[], negos: Record<string, unknown>[]): Deal[] {
  return [
    ...collabs.map((c) => ({ quand: String(c.updated_at ?? c.created_at ?? ""), marque: String(c.brand ?? ""), prix: amountOf(c.cachet) || 0, source: "collab", texte: `${c.deliverables ?? ""} ${c.title ?? ""}` })),
    ...negos.filter((n) => !/perdu|refus/i.test(String(n.issue ?? ""))).map((n) => ({ quand: String(n.maj_le ?? n.cree_le ?? ""), marque: String(n.marque ?? ""), prix: amountOf(n.prix_obtenu) || 0, source: "négociation", texte: String(n.livrables ?? "") })),
  ];
}

export function textePrix(createur: string, format: string, r: ReturnType<typeof prixConseille>): string {
  if (!r) return `Aucun deal signé pour ${createur} au format ${format} : prends le barème (methode_tarif) et dis-le à Marc.`;
  const eur = (n: number) => `${Math.round(n).toLocaleString("fr-FR")} €`;
  return [
    `# Prix conseillé : ${createur}, ${format} (${r.n} deal(s) signé(s))`,
    `Fourchette réelle : ${eur(r.min)} à ${eur(r.max)}, médiane ${eur(r.mediane)} (HT, montants facturés aux marques).`,
    ...r.derniers.map((d) => `- ${d.quand.slice(0, 10)} · ${d.marque} · ${eur(d.prix)} (${d.source})`),
    "À croiser avec methode_tarif (barème, plancher) et la croissance du créateur : ne jamais descendre sous le plancher pour suivre un vieux prix.",
  ].join("\n");
}
