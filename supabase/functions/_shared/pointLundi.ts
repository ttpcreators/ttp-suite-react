// ============================================================================
// _shared/pointLundi.ts : le point du lundi commun de Marc et Gianni (idée 17 du 13 décembre 2026).
// ----------------------------------------------------------------------------
// Le lundi du point : aujourd'hui si on est lundi (à Paris), sinon le lundi qui vient.
// « À se dire », calculé depuis le blob agence, sur la semaine qui précède (depuis le lundi
// d'avant) :
//   - à closer : les marques passées à Marc (`prospectRelais`, avec la marque) et pas encore
//     signées ni perdues (`prospectIssue`) ;
//   - signés et perdus : `prospectIssue` de la semaine, avec la raison de la perte (`prospectPerte`) ;
//   - les sujets : le fil du point (`commentaires`, cible « lundi:<date> »), où Marc et Gianni
//     ajoutent ce dont ils veulent parler.
// Alfred le prépare : il lit cette partie dans `tableau_lundi` et note son point au journal des
// agents, titre « Point du lundi » (fiche agents/alfred/fiches/semaine.md) ; l'app l'affiche en
// tête, pour les deux (Objectifs, src/components/point-lundi.tsx). Règles PURES, testées par
// pointLundi.test.ts.
// ============================================================================

import { cibleLundi, filDe, jourMois, texteFil, type CommentaireId } from "./commentaires.ts";
import { noteRelais } from "./dealsEquipe.ts";

export type PointLundi = {
  /** AAAA-MM-JJ : le jour du point. */
  lundi: string;
  /** AAAA-MM-JJ : le lundi d'avant, début de la semaine racontée. */
  depuis: string;
  aCloser: { id: string; brand: string; par: string; at: string; note: string }[];
  signes: { id: string; brand: string; par: string; at: string }[];
  perdus: { id: string; brand: string; par: string; at: string; raison: string; detail: string }[];
  sujets: CommentaireId[];
};

/** Le titre que la fiche d'Alfred donne à sa note du journal, et que l'app y cherche. */
export const TITRE_NOTE_ALFRED = "Point du lundi";

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

const JOURS: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

/** Le jour à Paris, « AAAA-MM-JJ », et son rang dans la semaine (1 lundi, 7 dimanche). */
export function jourParis(ms: number): { jour: string; rang: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).formatToParts(new Date(ms));
  const v = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
  return { jour: `${v("year")}-${v("month")}-${v("day")}`, rang: JOURS[v("weekday")] ?? 1 };
}

/** « AAAA-MM-JJ » décalé de n jours. */
export function plusJours(jour: string, n: number): string {
  const d = new Date(`${jour}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Le lundi du point : aujourd'hui si on est lundi (à Paris), sinon le lundi qui vient. */
export function lundiDuPoint(nowMs: number): string {
  const { jour, rang } = jourParis(nowMs);
  return rang === 1 ? jour : plusJours(jour, 8 - rang);
}

/** « À se dire » au point du lundi, depuis le blob agence. */
export function pointLundi(st: unknown, nowMs: number): PointLundi {
  const s = obj(st);
  const lundi = lundiDuPoint(nowMs);
  const depuis = plusJours(lundi, -7);
  const issues = obj(s.prospectIssue);
  const perte = obj(s.prospectPerte);
  const recent = (at: string) => {
    const t = Date.parse(at);
    return Number.isFinite(t) && t - nowMs <= 86_400_000 && jourParis(t).jour >= depuis;
  };
  const parDateDesc = (a: { at: string }, b: { at: string }) => b.at.localeCompare(a.at);

  const aCloser = Object.entries(obj(s.prospectRelais))
    .map(([id, brut]) => ({ id, r: obj(brut) }))
    .filter(({ id, r }) => txt(r.brand, 80) && !obj(issues[id]).resultat)
    .map(({ id, r }) => ({
      id,
      brand: txt(r.brand, 80),
      par: txt(r.par, 40),
      at: txt(r.at, 40),
      note: noteRelais(r) || txt(r.note, 300),
    }))
    .sort(parDateDesc);

  const signes: PointLundi["signes"] = [];
  const perdus: PointLundi["perdus"] = [];
  for (const [id, brut] of Object.entries(issues)) {
    const i = obj(brut);
    const at = txt(i.at, 40);
    if (!recent(at)) continue;
    const base = { id, brand: txt(i.brand, 80) || "Une marque", par: txt(i.par, 40), at };
    if (i.resultat === "signe") signes.push(base);
    else if (i.resultat === "perdu") perdus.push({ ...base, raison: txt(perte[id], 40), detail: txt(i.detail, 160) });
  }
  signes.sort(parDateDesc);
  perdus.sort(parDateDesc);

  return { lundi, depuis, aCloser, signes, perdus, sujets: filDe(s.commentaires, cibleLundi(lundi)) };
}

const jm = (jour: string) => jourMois(`${jour}T12:00:00Z`);

/** Pour Alfred (`tableau_lundi`) : la partie « À se dire » du point. */
export function pointLundiTexte(p: PointLundi): string {
  const liste = (lignes: string[], vide: string) => (lignes.length ? lignes.map((l) => `- ${l}`).join("\n") : `- ${vide}`);
  return [
    `## Point du lundi ${jm(p.lundi)} : à se dire (depuis le lundi ${jm(p.depuis)})`,
    `Le point commun de Marc et Gianni. Ta note pour le point va au journal des agents (noter_journal, titre « ${TITRE_NOTE_ALFRED} ») : l'app l'affiche en tête du point, pour les deux.`,
    "### À closer (passées à Marc, pas encore signées ni perdues)",
    liste(
      p.aCloser.map((r) => `${r.brand}${r.par ? `, passée par ${r.par}` : ""}${r.at ? ` le ${jourMois(r.at)}` : ""}${r.note ? ` : ${r.note}` : ""}`),
      "Aucune.",
    ),
    "### Signés",
    liste(p.signes.map((d) => `${d.brand} le ${jourMois(d.at)}${d.par ? ` (${d.par})` : ""}`), "Aucun."),
    "### Perdus",
    liste(
      p.perdus.map(
        (d) => `${d.brand} le ${jourMois(d.at)} : ${d.raison || "raison pas notée"}${d.detail ? ` (${d.detail})` : ""}${d.par ? `, noté par ${d.par}` : ""}`,
      ),
      "Aucun.",
    ),
    "### Sujets ajoutés par Marc et Gianni (fil du point)",
    p.sujets.length ? texteFil(p.sujets, 20) : "- Aucun pour l'instant.",
  ].join("\n");
}
