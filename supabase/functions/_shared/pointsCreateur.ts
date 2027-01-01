// ============================================================================
// _shared/pointsCreateur.ts : de ce que l'app sait d'un créateur à ses trois points forts.
// ----------------------------------------------------------------------------
// Deux sources, rien d'autre : la relève quotidienne (`creators.ig`, ig-sync) et les chiffres lus sur
// ses captures (`releves_createurs`). Jamais le media kit : ses chiffres n'ont pas de date, et le
// corriger ne doit changer ni une page de vente ni un prix. Logique pure, testée par pointsCreateur.test.ts.
// ============================================================================

import { pointsForts, type EntreePoints, type Masque, type Part, type PointFort } from "./pointsForts.ts";
import type { LanguePage } from "./pageVenteLangue.ts";

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\s*\d+(?:[.,]\d+)?\s*%?\s*$/.test(v) ? parseFloat(v.replace(",", ".")) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const jourDe = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : "");
const parts = (v: unknown): Part[] => (Array.isArray(v) ? v : []).map((x) => ({ nom: String(obj(x).nom ?? "").trim(), pct: num(obj(x).pct) ?? 0 })).filter((x) => x.nom && x.pct > 0 && x.pct <= 100);

export type ReleveLu = { reseau: string; chiffre: string; valeur: number | string | null; detail?: unknown; releve_le: string };
export type Donnees = { jour: string; ig: unknown; releves?: readonly ReleveLu[] | null; prixReel: number | null; sansAbonnes?: boolean; cible?: EntreePoints["cible"]; langue?: LanguePage };

export function entreePoints(d: Donnees): EntreePoints {
  const ig = obj(d.ig), v = obj(ig.vues), vm = obj(ig.vuesMarque), le = jourDe(ig.ok) || jourDe(ig.at);
  const dernier = (c: string) => [...(d.releves ?? [])].filter((r) => r.reseau === "instagram" && r.chiffre === c && jourDe(r.releve_le)).sort((a, b) => b.releve_le.localeCompare(a.releve_le))[0];
  const abonnes = num(ig.followers), capture = dernier("vues_habituelles"), pub = dernier("public"), det = obj(pub?.detail);
  // Le relevé d'il y a 90 jours, ou le plus proche.
  const visee = Date.parse(`${d.jour}T12:00:00Z`) - 90 * 864e5;
  const avant = (Array.isArray(ig.history) ? ig.history : []).map(obj).map((h) => ({ n: num(h.f) ?? 0, date: jourDe(h.d) })).filter((h) => h.n > 0 && h.date)
    .sort((a, b) => Math.abs(Date.parse(a.date) - visee) - Math.abs(Date.parse(b.date) - visee))[0];
  const auto = num(v.mediane) && jourDe(v.le) ? { mediane: num(v.mediane)!, reels: num(v.reels) ?? undefined, semaines: num(v.semaines) ?? undefined, proches: num(v.proches) ?? undefined, source: "releve" as const, date: jourDe(v.le) } : null;
  // Compte connecté : Meta donne son public, sans capture. Sinon la capture la plus récente.
  const ins = obj(ig.insights), sexe = (k: string) => num(obj((Array.isArray(ins.gender) ? ins.gender : []).find((x) => obj(x).label === k)).pct);
  const enParts = (x: unknown) => parts((Array.isArray(x) ? x : []).map((y) => ({ nom: String(obj(y).label ?? "").split(",")[0], pct: obj(y).pct })));
  const connecte: EntreePoints["public"] = Array.isArray(ins.age) && ins.age.length && jourDe(ins.at) ? { ages: enParts(ins.age), villes: enParts(ins.city), femmes: sexe("F"), hommes: sexe("M"), source: "releve", date: jourDe(ins.at) } : null;
  return {
    jour: d.jour, prixReel: d.prixReel, abonnesCitables: !d.sansAbonnes, cible: d.cible, langue: d.langue,
    abonnes: abonnes && le ? { n: abonnes, source: "releve", date: le } : null,
    abonnesAvant: avant ? { ...avant, source: "releve" } : null,
    // La relève du jour d'abord ; sinon la capture du créateur.
    vues: auto ?? (capture && num(capture.valeur) ? { mediane: num(capture.valeur)!, source: "capture", date: jourDe(capture.releve_le) } : null),
    vuesMarque: auto && num(vm.mediane) ? { mediane: num(vm.mediane)!, reels: num(vm.reels) ?? 0 } : null,
    public: connecte && (!pub || connecte.date >= jourDe(pub.releve_le)) ? connecte : pub ? { ages: parts(det.ages), villes: parts(det.villes), femmes: num(det.femmes), hommes: num(det.hommes), source: "capture", date: jourDe(pub.releve_le) } : null,
  };
}
export const pointsDuCreateur = (d: Donnees): { montres: PointFort[]; reserve: PointFort[]; masques: Masque[] } => pointsForts(entreePoints(d));
