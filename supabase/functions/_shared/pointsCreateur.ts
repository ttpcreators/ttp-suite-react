// ============================================================================
// _shared/pointsCreateur.ts : de ce que l'app sait d'un créateur à ses trois points forts.
// ----------------------------------------------------------------------------
// Les sources : la relève quotidienne (`creators.ig`, ig-sync), les chiffres lus sur ses captures
// (`releves_createurs`), et le PUBLIC du media kit (âge, genre, pays, villes) quand une capture de
// statistiques y est déposée depuis moins de 90 jours : sa date de dépôt fait foi (Gianni, 1er janvier
// 2027, 20 h 14). Aucun autre chiffre du kit : ses vues et son engagement n'ont pas de date. Logique pure, testée par pointsCreateur.test.ts.
// ============================================================================

import { pointsForts, type EntreePoints, type Masque, type Part, type PointFort } from "./pointsForts.ts";
import { engagementLisse, type PostIg } from "./prixGrille.ts";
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
export type Donnees = { jour: string; ig: unknown; mediakit?: unknown; releves?: readonly ReleveLu[] | null; prixReel: number | null; sansAbonnes?: boolean; cible?: EntreePoints["cible"]; langue?: LanguePage };

/** Le public du media kit, daté par la dernière capture de statistiques déposée avec lui (l'heure est dans son nom). */
export function publicDuKit(mediakit: unknown): EntreePoints["public"] {
  const mk = obj(mediakit), a = obj(mk.audience), g = obj(a.gender);
  const depots = (Array.isArray(mk.statsShots) ? mk.statsShots : []).map((u) => Number(/stat-\d+-(\d{13})\.\w+$/.exec(String(u))?.[1] ?? 0)).filter(Boolean);
  if (!depots.length) return null;
  const lire = (x: unknown, k: string) => parts((Array.isArray(x) ? x : []).map((y) => ({ nom: obj(y)[k], pct: num(obj(y).pct) })));
  const p = { ages: lire(a.age, "label"), villes: lire(a.villes, "name"), pays: lire(a.pays, "name"), femmes: num(g.femmes), hommes: num(g.hommes) };
  return p.ages.length || p.femmes || p.hommes ? { ...p, source: "capture", date: new Date(Math.max(...depots)).toISOString().slice(0, 10) } : null;
}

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
  const lu: EntreePoints["public"] = pub ? { ages: parts(det.ages), villes: parts(det.villes), pays: parts(det.pays), femmes: num(det.femmes), hommes: num(det.hommes), source: "capture", date: jourDe(pub.releve_le) } : null;
  const publics = [connecte, lu, publicDuKit(d.mediakit)].filter((x) => x && x.date <= d.jour).sort((a, b) => b!.date.localeCompare(a!.date));
  const eng = engagementLisse(ig.posts as PostIg[] | null, abonnes, Date.parse(`${d.jour}T12:00:00Z`));
  return {
    jour: d.jour, prixReel: d.prixReel, abonnesCitables: !d.sansAbonnes, cible: d.cible, langue: d.langue,
    abonnes: abonnes && le ? { n: abonnes, source: "releve", date: le } : null,
    abonnesAvant: avant ? { ...avant, source: "releve" } : null,
    // La relève du jour d'abord ; sinon la capture du créateur.
    vues: auto ?? (capture && num(capture.valeur) ? { mediane: num(capture.valeur)!, source: "capture", date: jourDe(capture.releve_le) } : null),
    vuesMarque: auto && num(vm.mediane) ? { mediane: num(vm.mediane)!, reels: num(vm.reels) ?? 0 } : null,
    public: publics[0] ?? null,
    engagement: eng.er !== null && le ? { pct: eng.er, source: "releve", date: le } : null,
  };
}
export const pointsDuCreateur = (d: Donnees): { montres: PointFort[]; reserve: PointFort[]; masques: Masque[] } => pointsForts(entreePoints(d));
