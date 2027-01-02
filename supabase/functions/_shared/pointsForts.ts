// ============================================================================
// _shared/pointsForts.ts : les chiffres d'un créateur qu'on montre à UNE marque.
// ----------------------------------------------------------------------------
// Demande de Gianni (1er janvier 2027) : montrer un chiffre seulement quand il est à l'avantage du
// créateur, et seulement s'il est prouvé. Chaque point porte donc sa source et sa date ; sans l'une des
// deux, ou trop vieux, il n'existe pas. Un point sous son seuil est MASQUÉ avec sa raison : l'équipe la
// lit, la marque jamais. Si elle demande un chiffre masqué, on lui donne le vrai.
// Deux sources : « relevé » (automatique, ig-sync) et « capture » (statistiques envoyées à Marc par un
// créateur qui n'a pas connecté son compte). Logique pure, testée par pointsForts.test.ts.
// ============================================================================

import { cpm, type VuesHabituelles } from "./vuesReels.ts";
import type { LanguePage } from "./pageVenteLangue.ts";

export const SEUIL = {
  /** € pour 1 000 vues. */ cpm: 25,
  /** % du public dans la cible de la marque. */ cible: 60,
  /** % du public dans une ville. */ ville: 15,
  /** Part des vidéos proches de la médiane. */ regularite: 0.75,
  /** % d'abonnés gagnés en 90 jours. */ croissance: 5,
  /** Vidéos de marque par rapport aux autres. */ marque: 0.9,
  /** Abonnés à partir desquels leur nombre est un argument (Gianni, 1er janvier 2027, 20 h 14 : on le montre). */ abonnes: 10_000,
  /** Vues habituelles : part des abonnés, et nombre, à partir desquels elles se montrent. */ portee: 0.3, vues: 5_000,
  /** Engagement en %, et la limite au-delà de laquelle une vidéo virale le fausse. */ engagement: 3, engagementMax: 12,
  /** % du public en France. */ pays: 60,
} as const;
/** Au-delà, le chiffre ne se montre plus (jours). Une capture sert 30 jours pour les vues, 90 pour le public (Gianni, 1er janvier 2027). */
export const VALABLE = { abonnes: 2, vuesReleve: 7, vuesCapture: 30, public: 90 } as const;
/** Le plus possible, sans noyer : six, dans l'ordre où une marque les cherche. */
export const POINTS_MONTRES = 6;
const ORDRE = ["abonnes", "portee", "cpm", "ages", "genre", "pays", "engagement", "ville", "croissance", "marque", "regularite"];

export type Preuve = { source: "releve" | "capture"; /** AAAA-MM-JJ */ date: string };
export type Part = { nom: string; pct: number };
export type EntreePoints = {
  /** Jour de Paris, AAAA-MM-JJ. */
  jour: string;
  langue?: LanguePage;
  prixReel: number | null;
  /** false : ses abonnés ne se citent jamais (règle de l'agence). */
  abonnesCitables: boolean;
  abonnes?: ({ n: number } & Preuve) | null;
  /** Abonnés il y a 90 jours, relevés par l'app. */
  abonnesAvant?: ({ n: number } & Preuve) | null;
  vues?: (Pick<VuesHabituelles, "mediane"> & Partial<VuesHabituelles> & Preuve) | null;
  vuesMarque?: { mediane: number; reels: number } | null;
  public?: ({ ages: Part[]; villes: Part[]; pays?: Part[]; femmes: number | null; hommes: number | null } & Preuve) | null;
  /** Likes et commentaires ÷ abonnés, lissé sur ses derniers posts. */
  engagement?: ({ pct: number } & Preuve) | null;
  /** Ce que vise la marque. Vide : ses tranches les plus fortes. */
  cible?: { ages?: string[]; ville?: string; genre?: "femmes" | "hommes" } | null;
};
export type PointFort = { cle: string; chiffre: string; texte: string; source: string; date: string; /** Pour choisir les meilleurs : 1 = juste au seuil. */ force: number };
export type Masque = { cle: string; raison: string };

const age = (jour: string, date: string) => Math.round((Date.parse(`${jour}T12:00:00Z`) - Date.parse(`${date}T12:00:00Z`)) / 864e5);
/** Une preuve lisible, pas dans le futur, et assez récente. */
export const fraiche = (p: Preuve | null | undefined, jour: string, max: number): boolean => {
  if (!p || !/^\d{4}-\d{2}-\d{2}$/.test(p.date)) return false;
  const a = age(jour, p.date);
  return a >= 0 && a <= max;
};
const dec = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const SOURCES = { fr: { releve: "relevé Instagram", capture: "statistiques de son compte" }, en: { releve: "read on Instagram", capture: "the account's own statistics" } } as const;
const jourLong = (iso: string, en: boolean) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(en ? "en-GB" : "fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).replace(/^1 /, en ? "1 " : "1er ");
/** « 25-34 ans », « 25 - 34 » → « 25-34 ». */
const tranche = (s: string) => /(\d{2})\s*(?:-|à)\s*(\d{2})/.exec(s)?.slice(1).join("-") ?? "";

/** Deux tranches d'âge qui se suivent : la plus forte paire, ou celles que vise la marque. */
function paireDAges(ages: Part[], visees: string[] | undefined): { de: string; a: string; pct: number } | null {
  const t = ages.map((x) => ({ t: tranche(x.nom), pct: x.pct })).filter((x) => x.t && x.pct > 0).sort((a, b) => a.t.localeCompare(b.t));
  if (visees?.length) {
    const v = t.filter((x) => visees.map(tranche).includes(x.t));
    return v.length ? { de: v[0].t.slice(0, 2), a: v[v.length - 1].t.slice(3), pct: v.reduce((s, x) => s + x.pct, 0) } : null;
  }
  let mieux: { de: string; a: string; pct: number } | null = null;
  for (let i = 0; i + 1 < t.length; i++) {
    if (Number(t[i].t.slice(3)) + 1 !== Number(t[i + 1].t.slice(0, 2))) continue;
    const pct = t[i].pct + t[i + 1].pct;
    if (!mieux || pct > mieux.pct) mieux = { de: t[i].t.slice(0, 2), a: t[i + 1].t.slice(3), pct };
  }
  return mieux;
}

export function pointsForts(e: EntreePoints): { montres: PointFort[]; reserve: PointFort[]; masques: Masque[] } {
  const bons: PointFort[] = [], masques: Masque[] = [], en = e.langue === "en";
  const nb = (n: number) => Math.round(n).toLocaleString(en ? "en-GB" : "fr-FR").replace(/\s/g, "\u00a0");
  const pc = (n: number) => `${Math.floor(n)}${en ? "%" : "\u00a0%"}`;
  const vuesOk = !!e.vues && fraiche(e.vues, e.jour, e.vues.source === "capture" ? VALABLE.vuesCapture : VALABLE.vuesReleve);
  const abonnesOk = fraiche(e.abonnes, e.jour, VALABLE.abonnes);
  const publicOk = fraiche(e.public, e.jour, VALABLE.public);
  const point = (cle: string, p: Preuve, bon: boolean, force: number, chiffre: string, texte: string, raison: string) =>
    bon ? void bons.push({ cle, chiffre, texte, source: SOURCES[en ? "en" : "fr"][p.source], date: p.date, force }) : void masques.push({ cle, raison });

  if (!vuesOk) masques.push({ cle: "cpm", raison: e.vues ? `Vues relevées le ${e.vues.date} : trop anciennes` : "Pas de vues prouvées" });
  else {
    const v = e.vues!, c = cpm(e.prixReel, v.mediane);
    if (c === null) masques.push({ cle: "cpm", raison: "Pas de prix de Reel" });
    else point("cpm", v, c <= SEUIL.cpm, SEUIL.cpm / c, en ? `€${c.toFixed(2)} per 1,000 views` : `${dec(c)}\u00a0€ pour 1\u00a0000 vues`, v.reels && v.semaines ? (en ? `an estimate, smoothed over ${v.reels} Reels in ${v.semaines} weeks` : `une estimation, lissée sur ${v.reels} Reels en ${v.semaines} semaines`) : en ? "an estimate, from the usual views" : "une estimation, à partir de ses vues habituelles", `${dec(c)} € pour 1 000 vues, au-dessus de ${SEUIL.cpm} €`);
    if (abonnesOk) {
      const r = v.mediane / e.abonnes!.n;
      point("portee", v, r >= SEUIL.portee && v.mediane >= SEUIL.vues, r, `${nb(v.mediane)} ${en ? "views" : "vues"}`, r > 1 ? (en ? "per Reel as a rule, more than the number of followers" : "par Reel d'habitude, plus que son nombre d'abonnés") : en ? "per Reel as a rule" : "par Reel d'habitude", `Vues habituelles : ${Math.round(r * 100)} % de ses abonnés`);
    }
    if (v.reels && v.proches !== undefined) {
      const r = v.proches / v.reels;
      point("regularite", v, r >= SEUIL.regularite, r / SEUIL.regularite, en ? `${v.proches} videos out of ${v.reels}` : `${v.proches} vidéos sur ${v.reels}`, en ? "stay close to the usual views" : "tournent autour de ses vues habituelles", `${v.proches} vidéos sur ${v.reels} seulement autour de ses vues habituelles`);
    }
    if (e.vuesMarque) {
      const r = e.vuesMarque.mediane / v.mediane;
      point("marque", v, r >= (r >= 1 ? 1 : SEUIL.marque), r, en ? "Brand videos that work" : "Une publicité bien reçue", r >= 1 ? (en ? "videos for brands get at least as many views as the others" : "ses vidéos pour des marques sont vues autant que les autres, ou plus") : (en ? "videos for brands get nearly as many views as the others" : "ses vidéos pour des marques sont vues presque autant que les autres"), `Ses vidéos de marque font ${Math.round(r * 100)} % de ses vues habituelles`);
    }
  }

  if (abonnesOk) {
    const n = e.abonnes!.n;
    if (!e.abonnesCitables) masques.push({ cle: "abonnes", raison: "Son nombre d'abonnés ne se cite jamais" });
    else point("abonnes", e.abonnes!, n >= SEUIL.abonnes, Math.min(1.5, n / SEUIL.abonnes), `${nb(n)} ${en ? "followers" : "abonnés"}`, en ? "on Instagram" : "sur Instagram", `${nb(n)} abonnés`);
  }
  if (abonnesOk && e.abonnesAvant && e.abonnesAvant.n > 0) {
    const jours = age(e.abonnes!.date, e.abonnesAvant.date), g = ((e.abonnes!.n - e.abonnesAvant.n) / e.abonnesAvant.n) * 100;
    if (jours < 60 || jours > 120) masques.push({ cle: "croissance", raison: "Pas de relevé à 90 jours" });
    else point("croissance", e.abonnes!, g >= SEUIL.croissance, g / SEUIL.croissance, en ? `+${pc(g)} followers` : `+\u00a0${pc(g)} d'abonnés`, `${en ? "since" : "depuis le"} ${jourLong(e.abonnesAvant.date, en)}`, `${g >= 0 ? "+" : ""}${g.toFixed(1).replace(".", ",")} % d'abonnés en ${jours} jours`);
  }

  if (e.engagement && fraiche(e.engagement, e.jour, VALABLE.abonnes)) {
    const g = e.engagement.pct;
    point("engagement", e.engagement, g >= SEUIL.engagement && g <= SEUIL.engagementMax, g / SEUIL.engagement, en ? `${g.toFixed(1)}% engagement` : `${g.toFixed(1).replace(".", ",")}\u00a0% d'engagement`, en ? "likes and comments on the latest posts" : "likes et commentaires sur ses derniers posts", g > SEUIL.engagementMax ? `Engagement à ${g.toFixed(1)} % : faussé par une vidéo virale` : `Engagement à ${g.toFixed(1)} %`);
  }

  if (!publicOk) masques.push({ cle: "public", raison: e.public ? `Statistiques du ${e.public.date} : trop anciennes, demander une capture` : "Pas de capture récente de son public : en demander une" });
  else {
    const p = e.public!, a = paireDAges(p.ages, e.cible?.ages);
    if (a) point("ages", p, a.pct >= SEUIL.cible, a.pct / SEUIL.cible, en ? `${pc(a.pct)} are aged ${a.de} to ${a.a}` : `${pc(a.pct)} ont entre ${a.de} et ${a.a} ans`, en ? "among the audience" : "dans son public", `${Math.floor(a.pct)} % entre ${a.de} et ${a.a} ans`);
    const g = e.cible?.genre ?? ((p.femmes ?? 0) >= (p.hommes ?? 0) ? "femmes" : "hommes"), part = p[g] ?? 0;
    if (part) point("genre", p, part >= 70, part / 70, en ? `${pc(part)} ${g === "femmes" ? "women" : "men"}` : `${pc(part)} ${g === "femmes" ? "de femmes" : "d'hommes"}`, en ? "among the audience" : "dans son public", `${Math.floor(part)} % ${g === "femmes" ? "de femmes" : "d'hommes"}`);
    const fr = (p.pays ?? []).find((x) => x.nom.trim().toLowerCase() === "france");
    if (fr) point("pays", p, fr.pct >= SEUIL.pays, fr.pct / SEUIL.pays, `${pc(fr.pct)} ${en ? "in France" : "en France"}`, en ? "among the audience" : "dans son public", `${Math.floor(fr.pct)} % en France`);
    const v = e.cible?.ville ? p.villes.find((x) => x.nom.toLowerCase() === e.cible!.ville!.toLowerCase()) : [...p.villes].sort((x, y) => y.pct - x.pct)[0];
    if (v) point("ville", p, v.pct >= SEUIL.ville, (v.pct / SEUIL.ville) * (e.cible?.ville ? 1.5 : 0.8), `${pc(v.pct)} ${en ? "in" : "à"} ${v.nom}`, en ? "useful for a shop or an event there" : "utile pour une boutique ou un événement sur place", `${Math.floor(v.pct)} % à ${v.nom}`);
  }

  bons.sort((x, y) => ORDRE.indexOf(x.cle) - ORDRE.indexOf(y.cle));
  const montres = bons.slice(0, POINTS_MONTRES);
  return { montres, reserve: bons.filter((b) => !montres.includes(b)), masques };
}
