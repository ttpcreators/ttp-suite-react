/**
 * Suivi des créateurs, lot 1 (23 déc. 2026) : ce que la fiche d'un créateur dit en 30 secondes.
 * Le bloc « Où on en est » est CALCULÉ par l'app (aucune IA) avec ce qu'elle sait déjà : ses
 * collabs en cours, ce que l'agence lui doit, le journal d'accompagnement, ses tâches ouvertes,
 * sa fin de contrat. Ce fichier donne aussi aux alertes (creatorTracking.ts, computeAlerts) ce
 * qu'elles lisent des collabs et des reversements.
 * Logique PURE, testée par suiviCreateur.test.ts : l'écran (components/suivi-createur.tsx) ne
 * fait qu'afficher.
 */
import { contractEnd } from "./anticipation";
import { depuis } from "./collabAction";
import { QUI_LABEL, prochaineAction } from "./collabQui";
import { isInProgress, stepDef } from "./collabs";
import {
  DU_JOURS, EXCHANGE_META, SILENCE_JOURS, computeAlerts, joursEntre, lastMonthOf, nextPoint, norm, normProfile, pointEnAttente,
  type Alert, type EditorialProfile, type JournalEntry, type MonthEntry,
} from "./creatorTracking";
import { fmtDay, todayISO } from "./dates";
import { formatEuro } from "./money";
import { owesMoney, type RevLine, type RevRow } from "./reversements";

/** Une collab telle que les pages Collabs et Aujourd'hui la lisent déjà. */
export type CollabSuivi = {
  id: string; brand: string | null; creator: string | null; step: number; status: string | null;
  updated_at: string | null; created_at?: string | null;
};

/** Une ligne de l'historique des étapes (`collab_steps`). */
export type EtapeSuivi = { collab_id: string; step: number; reached_at: string };

const jour = (v: string | null | undefined): string | null => /^\d{4}-\d{2}-\d{2}/.exec(String(v ?? ""))?.[0] ?? null;

/** Le jour LOCAL d'un horodatage (« 2026-12-14T23:30:00Z » est déjà le 15 à Paris). */
function jourLocal(v: string | null | undefined): string | null {
  if (!v) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Les collabs d'un créateur (même nom, casse et espaces autour ignorés). */
export function collabsDe<C extends { creator: string | null }>(collabs: readonly C[] | null | undefined, name: string): C[] {
  const k = norm(name);
  return k ? (collabs ?? []).filter((c) => norm(c.creator ?? "") === k) : [];
}

/**
 * Quand une collab est arrivée sur son étape courante : l'historique (`collab_steps`), sinon sa
 * dernière modification, comme la page Collabs. `updated_at` seul ne dit pas quand elle a bougé :
 * la base le remet à maintenant à chaque écriture de la ligne, et les relevés Instagram, TikTok
 * et YouTube la réécrivent deux fois par jour.
 */
function arriveeEtape(c: CollabSuivi, etapes: Record<string, EtapeSuivi[] | undefined>): string | null {
  return [...(etapes[c.id] ?? [])].reverse().find((e) => e.step === c.step)?.reached_at ?? c.updated_at;
}

/**
 * Ce que l'alerte « aucune collab » lit : combien de collabs en cours, et le jour où la
 * dernière a bougé (une collab perdue n'en est pas une : elle ne compte pas). `undefined` tant
 * que les collabs ne sont pas lues (pas d'alerte à tort). `etapes` : l'historique des étapes,
 * par collab.
 */
export function signalCollabs(
  collabs: readonly CollabSuivi[] | null | undefined,
  name: string,
  etapes: Record<string, EtapeSuivi[] | undefined> = {},
): { enCours: number; derniere: string | null } | undefined {
  if (!collabs) return undefined;
  const siennes = collabsDe(collabs, name);
  const jours = siennes.filter((c) => c.status !== "perdue").map((c) => jour(arriveeEtape(c, etapes)) ?? jour(c.created_at)).filter((d): d is string => !!d).sort();
  return { enCours: siennes.filter((c) => isInProgress(c.status, c.step)).length, derniere: jours[jours.length - 1] ?? null };
}

/**
 * Les créateurs sortis du roster (fiche au statut « inactif »), par leur nom en minuscules. On
 * n'attend plus d'eux ni échange ni collab : pas d'alerte ni de rouge là-dessus, comme le rappel
 * « Point avec … » d'Aujourd'hui (aujourdhui.ts, pointItems).
 */
export function nomsInactifs(creators: readonly { name: string; status?: string | null }[] | null | undefined): Set<string> {
  return new Set((creators ?? []).filter((c) => norm(c.status ?? "") === "inactif").map((c) => norm(c.name)).filter(Boolean));
}

// ── Argent : ce que l'agence lui doit (page Reversements, même règle) ───────────

/** La ligne « Reversements » d'un créateur (nom de la fiche, ou une graphie de ses virements). */
export function ligneReversement<R extends Pick<RevRow, "creator" | "keys">>(rows: readonly R[] | null | undefined, name: string): R | undefined {
  const k = norm(name);
  return k ? (rows ?? []).find((r) => norm(r.creator) === k || r.keys.some((x) => norm(x) === k)) : undefined;
}

/**
 * Jour où la marque a payé la plus ancienne facture dont sa part n'est pas encore versée en
 * entier ; null s'il ne reste rien à verser.
 */
export function duDepuis(row: { reste: number; lines: Pick<RevLine, "paidOn" | "state">[] } | null | undefined): string | null {
  if (!row || !owesMoney(row)) return null;
  const jours = row.lines.filter((l) => l.state !== "reverse").map((l) => jour(l.paidOn)).filter((d): d is string => !!d).sort();
  return jours[0] ?? null;
}

// ── Contrat ─────────────────────────────────────────────────────────────────────

/** Le dernier jour du contrat le plus tardif du créateur (blob `contractDeadlines`), ou null. */
export function finDeContrat(deadlines: readonly { creator?: string; start?: string; months?: number }[] | null | undefined, name: string): string | null {
  const k = norm(name);
  if (!k) return null;
  const fins = (deadlines ?? [])
    .filter((d) => norm(d.creator ?? "") === k)
    .map((d) => contractEnd(d.start ?? "", Number(d.months) || 0))
    .filter((d): d is string => !!d)
    .sort();
  return fins[fins.length - 1] ?? null;
}

// ── Alertes : tout ce que l'app sait d'un créateur ──────────────────────────────

/** Ce que l'état partagé de l'agence dit du suivi (profils, mois suivis, journaux, contrats). */
export type BlobsSuivi = {
  profiles: Record<string, Partial<EditorialProfile> | undefined>;
  monthly: Record<string, MonthEntry[] | undefined>;
  journal: Record<string, JournalEntry[] | undefined>;
  deadlines: readonly { creator?: string; start?: string; months?: number }[];
};

/** Une ligne « Reversements », réduite à ce que le suivi en lit. */
export type ReversementSuivi = Pick<RevRow, "creator" | "keys" | "reste"> & { lines: Pick<RevLine, "paidOn" | "state">[] };

/**
 * Les alertes d'un créateur (fiche et tableau Accompagnement du roster) : sa fiche éditoriale, son
 * dernier mois et son contrat, puis ce que disent son journal, ses collabs et ses reversements.
 * `collabs` ou `reversements` à null : pas encore lus, ou réservés aux fondateurs ; pas d'alerte.
 * `inactifs` (nomsInactifs) : un créateur sorti du roster ne reçoit ni « aucun échange noté » ni
 * « aucune collab », qui ne pourraient plus s'éteindre ; son contrat et l'argent dû restent dits.
 */
export function alertesCreateur(
  name: string,
  blobs: BlobsSuivi,
  signaux: {
    collabs: readonly CollabSuivi[] | null;
    reversements: readonly ReversementSuivi[] | null;
    /** Historique des étapes, par collab : il date la dernière collab. */
    etapes?: Record<string, EtapeSuivi[] | undefined>;
    inactifs?: ReadonlySet<string>;
  },
  today: string = todayISO(),
): Alert[] {
  const k = norm(name);
  const sorti = signaux.inactifs?.has(k) ?? false;
  return computeAlerts({
    profile: normProfile(blobs.profiles[k]),
    lastMonth: lastMonthOf(blobs.monthly[k]),
    // Jours jusqu'au DERNIER jour du contrat (règle des Échéances), le même compte que la ligne « Contrat ».
    deadlineInDays: joursEntre(today, finDeContrat(blobs.deadlines, name)),
    today,
    journal: sorti ? undefined : blobs.journal[k],
    collabs: sorti ? undefined : signalCollabs(signaux.collabs, name, signaux.etapes),
    duDepuis: duDepuis(ligneReversement(signaux.reversements, name)),
  });
}

// ── « Où on en est » : le résumé en haut de la fiche ────────────────────────────

/** Combien de collabs et de tâches le résumé détaille ; le reste est compté (« et 2 autres »). */
export const SUIVI_MAX_POINTS = 3;
/** La fin de contrat entre dans le résumé à 60 jours (comme la carte « Contrat » de la fiche). */
export const CONTRAT_FENETRE_JOURS = 60;
/** Longueur du résumé du dernier échange repris dans le bloc. */
export const RESUME_MAX = 140;

export type PointSuivi = {
  texte: string;
  /** Précision, en gris. */
  note?: string;
  /** Depuis quand (« depuis 9 j ») ; en rouge quand `retard`. */
  delai?: string;
  retard?: boolean;
};

export type LigneSuivi = {
  cle: "collabs" | "argent" | "echange" | "point" | "taches" | "contrat";
  /** Le sujet de la ligne, à gauche. */
  libelle: string;
  /** Ce qu'il faut savoir. */
  texte: string;
  /** Le temps (« il y a 11 j », « dans 23 j ») ; en rouge quand `retard`. */
  delai?: string;
  /** Précision, en gris. */
  note?: string;
  /** C'est en retard : le délai passe en rouge. */
  retard?: boolean;
  /** Rien à signaler : la ligne est dite en gris. */
  vide?: boolean;
  points?: PointSuivi[];
  /** Ceux qui ne sont pas détaillés. */
  reste?: number;
};

/** « 12 déc. », avec l'année si ce n'est pas celle d'aujourd'hui. */
const leJour = (iso: string, today: string): string => fmtDay(iso, "fr-FR", new Date(`${today}T12:00:00`));

const pluriel = (n: number) => (n > 1 ? "s" : "");
/** « aujourd'hui », « hier », « il y a 11 j ». */
const ilYA = (jours: number) => (jours <= 0 ? "aujourd'hui" : jours === 1 ? "hier" : `il y a ${jours} j`);
/** « demain », « dans 13 j ». */
const dans = (jours: number) => (jours === 1 ? "demain" : `dans ${jours} j`);

/** Un texte sur une ligne, coupé sur un mot au-delà de `max` caractères. */
function court(texte: string | null | undefined, max = RESUME_MAX): string {
  const t = String(texte ?? "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const coupe = t.slice(0, max);
  const mot = coupe.lastIndexOf(" ");
  return `${(mot > max * 0.6 ? coupe.slice(0, mot) : coupe).replace(/[\s,;:.]+$/, "")}…`;
}

/** Garde les premiers points et compte les autres. */
function limiter(ligne: LigneSuivi, points: PointSuivi[]): LigneSuivi {
  ligne.points = points.slice(0, SUIVI_MAX_POINTS);
  if (points.length > SUIVI_MAX_POINTS) ligne.reste = points.length - SUIVI_MAX_POINTS;
  return ligne;
}

/** Ses collabs en cours : l'étape à venir, qui doit la faire, depuis quand. En retard d'abord. */
function ligneCollabs(collabs: readonly CollabSuivi[], etapes: Record<string, EtapeSuivi[] | undefined>, today: string): LigneSuivi {
  const points = collabs
    .filter((c) => isInProgress(c.status, c.step))
    .map((c) => {
      const jours = joursEntre(jourLocal(arriveeEtape(c, etapes)), today);
      const suite = prochaineAction(c.step, jours);
      const point: PointSuivi = { texte: (c.brand ?? "").trim() || "Collab" };
      if (suite) point.note = `${stepDef(suite.step).short}, à faire par ${QUI_LABEL[suite.qui]}`;
      if (jours != null) point.delai = depuis(jours);
      if (suite?.enRetard) point.retard = true;
      return { point, jours: jours ?? -1 };
    })
    .sort((a, b) => Number(!!b.point.retard) - Number(!!a.point.retard) || b.jours - a.jours)
    .map((x) => x.point);
  if (points.length > 0) return limiter({ cle: "collabs", libelle: "Collabs", texte: `${points.length} en cours` }, points);
  // Aucune en cours : la dernière qui a bougé, s'il y en a eu une (même date que l'alerte).
  const derniere = signalCollabs(collabs, collabs[0]?.creator ?? "", etapes)?.derniere;
  if (!derniere) return { cle: "collabs", libelle: "Collabs", texte: "Aucune pour le moment", vide: true };
  return { cle: "collabs", libelle: "Collabs", texte: "Aucune en cours", note: `la dernière date du ${leJour(derniere, today)}`, vide: true };
}

/** Ce que l'agence lui doit : le montant, et le jour où la marque a payé. Rouge après DU_JOURS. */
function ligneArgent(argent: { reste: number; depuis: string | null }, today: string): LigneSuivi | null {
  if (!owesMoney(argent)) return null;
  const l: LigneSuivi = { cle: "argent", libelle: "À lui verser", texte: formatEuro(argent.reste) };
  const attente = joursEntre(argent.depuis, today);
  if (argent.depuis && attente != null) {
    l.note = `la marque a payé le ${leJour(argent.depuis, today)}`;
    l.delai = ilYA(attente);
    if (attente > DU_JOURS) l.retard = true;
  }
  return l;
}

/** La fin de son contrat, quand elle approche ou qu'elle est passée. */
function ligneContrat(fin: string, today: string): LigneSuivi | null {
  const reste = joursEntre(today, fin);
  if (reste == null || reste > CONTRAT_FENETRE_JOURS) return null;
  if (reste < 0) return { cle: "contrat", libelle: "Contrat", texte: `Terminé le ${leJour(fin, today)}`, delai: `depuis ${-reste} j`, retard: true };
  if (reste === 0) return { cle: "contrat", libelle: "Contrat", texte: "Se termine aujourd'hui" };
  return { cle: "contrat", libelle: "Contrat", texte: `Se termine le ${leJour(fin, today)}`, delai: dans(reste) };
}

/** Le dernier échange noté au journal : son type, son jour, son résumé. Rouge quand l'alerte de silence vaut. */
function ligneEchange(journal: readonly JournalEntry[], today: string, sorti: boolean): LigneSuivi {
  const dernier = journal.filter((e) => jour(e.date)).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!dernier) return { cle: "echange", libelle: "Dernier échange", texte: "Aucun échange noté", vide: true };
  const l: LigneSuivi = { cle: "echange", libelle: "Dernier échange", texte: `${EXCHANGE_META[dernier.type]?.label ?? "Échange"} du ${leJour(dernier.date, today)}` };
  const passe = joursEntre(dernier.date, today);
  if (passe != null && passe >= 0) l.delai = ilYA(passe);
  const resume = court(dernier.resume);
  if (resume) l.note = resume;
  // Même règle que l'alerte « aucun échange noté » (computeAlerts, alertesCreateur) : pas pour un créateur sorti du roster.
  if (!sorti && passe != null && passe > SILENCE_JOURS && !nextPoint([...journal], today)) l.retard = true;
  return l;
}

/**
 * Le prochain point : celui prévu et pas encore noté (rouge), sinon le prochain à venir. Un point
 * resté en attente avec un créateur sorti du roster n'est plus rappelé (comme dans Aujourd'hui).
 */
function lignePoint(journal: readonly JournalEntry[], today: string, sorti: boolean): LigneSuivi | null {
  const attente = pointEnAttente([...journal], today);
  if (attente?.retard === 0) return { cle: "point", libelle: "Prochain point", texte: "Aujourd'hui" };
  if (attente && sorti) return null;
  if (attente) return { cle: "point", libelle: "Prochain point", texte: `Prévu le ${leJour(attente.date, today)}, pas encore noté`, delai: `${attente.retard} j de retard`, retard: true };
  // Celui d'aujourd'hui, s'il y en avait un, est tenu : le suivant est après aujourd'hui.
  const suivant = journal.map((e) => jour(e.prochainPoint)).filter((d): d is string => !!d && d > today).sort()[0];
  if (!suivant) return null;
  return { cle: "point", libelle: "Prochain point", texte: leJour(suivant, today), delai: dans(joursEntre(today, suivant) ?? 0) };
}

/** Ses tâches encore ouvertes. */
function ligneTaches(taches: readonly { text: string; done: boolean }[]): LigneSuivi | null {
  const ouvertes = taches.filter((t) => !t.done && String(t.text ?? "").trim());
  if (ouvertes.length === 0) return null;
  return limiter({ cle: "taches", libelle: "Tâches", texte: `${ouvertes.length} ouverte${pluriel(ouvertes.length)}` }, ouvertes.map((t) => ({ texte: t.text.trim() })));
}

/**
 * Les lignes du résumé, dans l'ordre d'affichage. Une ligne qui n'a rien à dire n'est pas
 * rendue ; une donnée pas encore lue (collabs à `null`) non plus.
 */
export function ouOnEnEst(input: {
  /** Jour local AAAA-MM-JJ. */
  today: string;
  /** Les collabs DU créateur (collabsDe) ; null tant qu'elles ne sont pas lues. */
  collabs?: readonly CollabSuivi[] | null;
  /** Historique des étapes, par collab. */
  etapes?: Record<string, EtapeSuivi[] | undefined>;
  /** Ce que l'agence lui doit et depuis quand (duDepuis) ; null : rien, ou réservé aux fondateurs. */
  argent?: { reste: number; depuis: string | null } | null;
  /** Son journal d'accompagnement ; absent tant qu'il n'est pas lu. */
  journal?: readonly JournalEntry[];
  /** Ses tâches (ouvertes ou non). */
  taches?: readonly { text: string; done: boolean }[];
  /** Dernier jour de son contrat (AAAA-MM-JJ). */
  finContrat?: string | null;
  /** Il est sorti du roster (statut « inactif ») : plus de rouge sur l'échange ni sur le point. */
  inactif?: boolean;
}): LigneSuivi[] {
  const { today } = input;
  const sorti = input.inactif === true;
  const out: (LigneSuivi | null)[] = [];
  if (input.collabs) out.push(ligneCollabs(input.collabs, input.etapes ?? {}, today));
  if (input.argent) out.push(ligneArgent(input.argent, today));
  if (input.journal) out.push(ligneEchange(input.journal, today, sorti), lignePoint(input.journal, today, sorti));
  if (input.taches) out.push(ligneTaches(input.taches));
  if (input.finContrat) out.push(ligneContrat(input.finContrat, today));
  return out.filter((l): l is LigneSuivi => l !== null);
}
