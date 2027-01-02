// ============================================================================
// _shared/candidature.ts : les créateurs qui demandent à nous rejoindre (logique PURE, sans IO).
// ----------------------------------------------------------------------------
// Demande de Marc, 1er janvier 2027 : « tant que j'ai pas mis non ou oui, intéressé, pas intéressé,
// que ça me le remette. Comme ça, je suis sûr de pas passer à côté », et « pas du spam tous les
// jours ». Ce jour là, 12 candidatures sur 15 n'avaient aucune décision notée.
//
// Une candidature est une fiche du Scouting (creator_pool) dont la note dit « Candidature via le
// site » ou « Candidature reçue par mail le … », ou dont le suivi a une entrée `cand`. Ce suivi vit
// dans poolTracking[id].cand (blob agence), à côté du statut affiché dans l'app :
//   - la lecture du profil par Alfred, et son avis ;
//   - combien de fois Marc l'a vue, et le prochain jour où la lui remontrer ;
//   - sa décision, et la prochaine chose à faire quand elle l'intéresse.
// Le programme de l'iMac la présente au bon moment (agents/alfred/candidatures.mjs) : elle revient
// même si Alfred l'oublie. Un statut changé dans l'app vaut décision (À contacter, En discussion,
// Signé, Pas intéressé). Base : candidatureDb.ts.
// ============================================================================

import { jourOuvre, plusOuvres } from "./joursFeries.ts";

export type Avis = "oui" | "a_revoir" | "non";
export type Decision = "oui" | "non";
export const CANAUX = ["site", "mail", "dm", "whatsapp", "recommandation"] as const;
export type Canal = (typeof CANAUX)[number];

export type SuiviCand = {
  /** Jour de réception (AAAA-MM-JJ). */
  recue: string;
  canal: Canal;
  abonnes?: number;
  /** Le profil analysé par Alfred, quelques lignes. */
  lecture?: string;
  avis?: Avis;
  /** Son avis en une ligne. */
  raison?: string;
  /** « À revoir » : le jour où ça vaudra le coup de regarder à nouveau. */
  revoir?: string;
  montrees: number;
  dernier: string | null;
  /** Le prochain jour où la remontrer à Marc ; null : dès que possible. */
  prochain: string | null;
  decision?: Decision;
  decideLe?: string;
  /** La raison de Marc. */
  pourquoi?: string;
  /** Après un oui : la prochaine chose à faire, et quand. */
  suite?: { quoi: string; le: string };
  /** Il nous a réécrit après un refus : ce qu'on lui avait répondu (« refusée le 20 novembre : trop tôt »). */
  avant?: string;
};

export type Candidat = {
  id: string;
  nom: string;
  /** « @zoe », et la page de ce compte (Instagram ou TikTok). */
  compte: string;
  lien: string;
  email: string;
  niche: string;
  note: string;
  status: string;
  cand: SuiviCand;
  abonnes: number | null;
};

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const jour = (v: unknown) => (typeof v === "string" && JOUR.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);
const texte = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "") || undefined;
const unDe = <T extends string>(v: unknown, liste: readonly T[]) => (liste.includes(v as T) ? (v as T) : undefined);
export const LECTURE_MAX = 1200;

/** Le suivi enregistré, null s'il est absent ou abîmé. */
export function lireCand(v: unknown): SuiviCand | null {
  const s = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const recue = jour(s.recue);
  if (!recue) return null;
  const suite = (s.suite && typeof s.suite === "object" ? s.suite : {}) as Record<string, unknown>;
  const quoi = texte(suite.quoi, 200);
  const le = jour(suite.le);
  const abonnes = Number(s.abonnes);
  const c: SuiviCand = {
    recue,
    canal: unDe(s.canal, CANAUX) ?? "mail",
    abonnes: s.abonnes != null && Number.isFinite(abonnes) && abonnes >= 0 ? Math.round(abonnes) : undefined,
    lecture: texte(s.lecture, LECTURE_MAX),
    avis: unDe(s.avis, ["oui", "a_revoir", "non"] as const),
    raison: texte(s.raison, 200),
    revoir: jour(s.revoir) ?? undefined,
    montrees: Math.max(0, Math.floor(Number(s.montrees) || 0)),
    dernier: jour(s.dernier),
    prochain: jour(s.prochain),
    decision: unDe(s.decision, ["oui", "non"] as const),
    decideLe: jour(s.decideLe) ?? undefined,
    pourquoi: texte(s.pourquoi, 200),
    suite: quoi && le ? { quoi, le } : undefined,
    avant: texte(s.avant, 240),
  };
  return Object.fromEntries(Object.entries(c).filter(([, x]) => x !== undefined)) as SuiviCand;
}

const MOIS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];
const iso = (a: number, m: number, j: number) => {
  const t = new Date(Date.UTC(a, m - 1, j));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === j ? t.toISOString().slice(0, 10) : null;
};
const plus = (j: string, n: number) => new Date(Date.parse(`${j}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** « le 2026-12-20 », « le 31/12/2026 », « le 29/12 », « du 1er janvier 2027 » ; `cree` : le jour de la fiche. Jamais un jour à venir. */
function dateDite(s: string, cree: string, aujourdhui: string): string | null {
  const plat = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const i = /(\d{4}-\d{2}-\d{2})/.exec(plat);
  const passe = (r: string | null) => (r && r <= aujourdhui ? r : null);
  if (i) return passe(jour(i[1]));
  const d = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/.exec(plat);
  const t = d ? null : new RegExp(`\\b(\\d{1,2})(?:er)? (${MOIS.join("|")})(?: (\\d{4}))?\\b`).exec(plat);
  const m = d ?? t;
  if (!m) return null;
  const mois = d ? Number(m[2]) : MOIS.indexOf(m[2]) + 1;
  const annee = Number(cree.slice(0, 4));
  if (m[3]) return passe(iso(Number(m[3]), mois, Number(m[1])));
  // Sans l'année : à partir de deux mois avant la fiche (29/12 lu le 2 janvier), la ligne a pu être ajoutée bien après.
  const r = [annee - 1, annee, annee + 1].map((a) => iso(a, mois, Number(m[1]))).find((x) => x && x >= plus(cree, -60));
  return r ? passe(r) ?? iso(Number(r.slice(0, 4)) - 1, mois, Number(m[1])) : null;
}

/** Les mots qui disent qu'il nous a écrit. « la candidature de X » dans une fiche démarchée ne compte pas. */
const DIT = /Candidature (?:via |par |re[çc]ue|spontan[ée]e|sur |du |le )[^\n]{0,90}/g;

/** La note d'une fiche dit-elle que ce créateur nous a écrit ? Quand (la dernière fois, s'il l'a fait plusieurs fois), et par où. */
export function candDeLaNote(note: unknown, creeLe: string, aujourdhui: string): SuiviCand | null {
  const cree = jour(creeLe.slice(0, 10)) ?? aujourdhui;
  const fois = [...String(note ?? "").matchAll(DIT)].map(([dit]) => ({ dit, recue: dateDite(dit, cree, aujourdhui) ?? cree }));
  if (!fois.length) return null;
  const { dit, recue } = fois.reduce((a, b) => (b.recue > a.recue ? b : a));
  const canal: Canal = /(?:via|par) le site/.test(dit) ? "site" : /whatsapp/i.test(dit) ? "whatsapp" : /\bdm\b|sur instagram/i.test(dit) ? "dm" : /recommand/i.test(dit) ? "recommandation" : "mail";
  return { recue, canal, montrees: 0, dernier: null, prochain: null };
}

export type EtatCand = "a_decider" | "interesse" | "refusee";

/** Où elle en est. Le statut de l'app passe devant : Marc ou Gianni a pu le changer là bas (« À contacter », c'est un oui). */
export function etatCand(status: string, c: SuiviCand): EtatCand {
  if (status === "ecarte") return "refusee";
  if (["contacter", "discussion", "signe"].includes(status)) return "interesse";
  return c.decision === "oui" ? "interesse" : c.decision === "non" ? "refusee" : "a_decider";
}

/** Un refus tient un mois : la même demande, refaite quinze jours après, ne revient pas à Marc. */
const REFUS_JOURS = 30;
/**
 * Il nous réécrit alors qu'on l'avait refusé, ou écarté du Scouting : sa demande redevient à trancher, avec
 * ce qu'on lui avait répondu. null : rien à rouvrir. `c` : son ancienne candidature, s'il en a une.
 */
export function rouvrirCand(c: SuiviCand | null, status: string, recue: string, canal: Canal): SuiviCand | null {
  if (c ? etatCand(status, c) !== "refusee" : status !== "ecarte") return null;
  const depuis = c?.decideLe ?? c?.recue;
  if (depuis && recue < plus(depuis, REFUS_JOURS)) return null;
  const le = c?.decideLe;
  const avant = `${le ? `refusée le ${frJour(le)}${le.slice(0, 4) === recue.slice(0, 4) ? "" : ` ${le.slice(0, 4)}`}` : "écartée du Scouting"}${c?.pourquoi ? ` : ${c.pourquoi}` : ""}`;
  return { recue, canal, montrees: 0, dernier: null, prochain: null, avant };
}

/** Jours ouvrés avant de la remontrer : après la 1re fois, la 2e, la 3e, puis chaque semaine. Jamais tous les jours. */
export const ECARTS = [2, 3, 4, 5] as const;
export const MAX_PAR_JOUR = 3;

/** Le suivi après l'avoir montrée à Marc ce jour là. */
export const montree = (c: SuiviCand, le: string): SuiviCand =>
  c.dernier === le ? c : { ...c, montrees: c.montrees + 1, dernier: le, prochain: plusOuvres(le, ECARTS[Math.min(c.montrees, ECARTS.length - 1)]) };

/** « Plus tard » : le jour qu'il donne, sinon celui de l'avis d'Alfred, sinon dans une semaine. */
export function jourPlusTard(c: SuiviCand, le: string, voulu?: string | null): string {
  const d = [voulu, c.revoir].find((x) => jour(x) && x! > le);
  return plusOuvres(d ?? plusOuvres(le, 5), 0);
}

const AVIS_ORDRE: Record<Avis, number> = { oui: 0, a_revoir: 1, non: 3 };
const rang = (c: SuiviCand) => (c.avis ? AVIS_ORDRE[c.avis] : 2);

/**
 * Ce qu'on montre aujourd'hui (trois au plus : les nouvelles d'abord, puis les plus prometteuses, puis les
 * plus anciennes) et les profils qu'Alfred doit d'abord lire. `sansAttendre` : sa lecture n'est pas venue,
 * on montre ce que l'app sait.
 */
export function choisirCand(liste: readonly Candidat[], le: string, sansAttendre = false): { aMontrer: Candidat[]; aLire: Candidat[] } {
  if (!jourOuvre(le)) return { aMontrer: [], aLire: [] };
  const dues = liste
    .filter((x) => etatCand(x.status, x.cand) === "a_decider" && (!x.cand.prochain || x.cand.prochain <= le) && x.cand.dernier !== le)
    .sort((a, b) => Number(a.cand.montrees > 0) - Number(b.cand.montrees > 0) || rang(a.cand) - rang(b.cand) || a.cand.recue.localeCompare(b.cand.recue));
  const prete = (x: Candidat) => !!x.cand.lecture || sansAttendre;
  const aMontrer = dues.filter(prete).slice(0, MAX_PAR_JOUR);
  return { aMontrer, aLire: dues.filter((x) => !x.cand.lecture && !aMontrer.includes(x)).slice(0, MAX_PAR_JOUR) };
}

export const AVIS_DIT: Record<Avis, string> = { oui: "oui", a_revoir: "à revoir", non: "non" };
export const CANAL_DIT: Record<Canal, string> = { site: "par le site", mail: "par mail", dm: "en DM", whatsapp: "sur WhatsApp", recommandation: "sur recommandation" };
export const frJour = (j: string) => new Date(`${j}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" }).replace(/^1 /, "1er ");

/**
 * « Zoé Test (@zoe.test) » : Marc touche le @ et voit qui c'est (sa demande du 2 janvier 2027). TikTok se
 * dit, pour que le lien ouvre le bon profil (miseEnPageTelegram.ts et mise-en-page.mjs).
 */
export const nomEtCompte = (x: { nom: string; compte: string; lien: string }): string =>
  `${x.nom}${x.compte ? ` (${x.compte}${x.lien.includes("tiktok.com") ? ", TikTok" : ""})` : ""}`;
const mots = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
/** « Nino » et « Nino Test » : la même personne. « Zoé Test » et « Nino Test », à la même adresse : un agent, deux créateurs. */
export function memeNom(a: unknown, b: unknown): boolean {
  const [x, y] = [mots(a), mots(b)];
  return !x.length || !y.length || x[0] === y[0] || x.every((m) => y.includes(m)) || y.every((m) => x.includes(m));
}
/** Ce qu'Alfred lit quand le @ manque sur la fiche. */
export const SANS_COMPTE = "Son @ manque : cherche le (sa signature, ses pièces jointes, le web), puis noter_candidature avec `profil` (son nom ou son adresse) et `compte`. Marc veut ouvrir son profil d'un toucher. Introuvable, dis le lui.";

/** Une ligne pour Alfred : qui, depuis quand, son avis, où ça en est. */
export function ligneCand(x: Candidat): string {
  const c = x.cand;
  const e = etatCand(x.status, c);
  const suivi = e === "a_decider"
    ? c.montrees ? `montrée ${c.montrees} fois, revient le ${frJour(c.prochain ?? c.dernier ?? c.recue)}` : c.prochain ? `à montrer le ${frJour(c.prochain)}` : "pas encore montrée"
    : e === "interesse"
      ? c.suite ? `${c.suite.quoi}, le ${frJour(c.suite.le)}` : x.status === "signe" ? "signé" : "aucune prochaine étape notée"
      : `refusée${c.decideLe ? ` le ${frJour(c.decideLe)}` : ""}${c.pourquoi ? ` : ${c.pourquoi}` : ""}`;
  return [
    nomEtCompte(x) + (x.compte || e === "refusee" ? "" : " (son @ manque)"),
    x.abonnes != null ? `${x.abonnes.toLocaleString("fr-FR")} abonnés` : "",
    x.niche,
    `reçue le ${frJour(c.recue)} ${CANAL_DIT[c.canal]}${c.avant ? ` (déjà ${c.avant})` : ""}`,
    c.avis ? `avis ${AVIS_DIT[c.avis]}` : c.lecture ? "" : "pas encore lue",
    suivi,
  ].filter(Boolean).join(" · ") + ` [scouting ${x.id}]`;
}
