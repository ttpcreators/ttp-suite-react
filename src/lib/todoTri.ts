/*
 * To-do · mode « À trier » (règles pures, testées dans todoTri.test.ts).
 *
 * Les tâches ouvertes en retard, la plus ancienne d'abord, se trient une par une :
 *   • Fait : comme la coche (status « Fait », done, done_at, done_by) ;
 *   • Reporter : l'échéance passe à aujourd'hui + 7 jours ;
 *   • Classer : close sans suite. Aucun statut à part (un statut inconnu casserait les
 *     colonnes, l'espace créateur et le contrôle « tâche cochée, statut … ») : la tâche est
 *     faite comme avec Fait, et le repère est dans le « fait par » (`done_by`), que le
 *     créateur ne lit jamais. Pour lui, rien ne change par rapport à Fait.
 *
 * Relances sans réponse : une tâche de relance (étiquette RELANCE, ou texte qui commence par
 * « Relancer » ou qui dit « classer si pas de réponse ») en retard de plus de 10 jours, sans
 * point d'avancement depuis son échéance, est proposée au classement en un clic. Jamais une
 * tâche que le créateur voit (`visiblePourCreateur`) : celles-là se trient une par une.
 *
 * Dates : jours « AAAA-MM-JJ » (date locale de l'app, `todayISO`), jamais d'heure ni d'UTC.
 */
import { toISODate } from "./dates";
import { parsePoints } from "./todoProgress";
import { visiblePourCreateur } from "./todoVisibility";
import { TAG_RELANCE } from "../../supabase/functions/_shared/controleCreateurs.ts";

/** Report en un clic : aujourd'hui + 7 jours. */
export const JOURS_REPORT = 7;
/** Une relance sans réponse est proposée au classement au-delà de 10 jours de retard. */
export const JOURS_SANS_REPONSE = 10;
/** Repère d'une tâche classée, ajouté au « fait par » (`done_by`). */
export const MARQUE_CLASSEE = "classée sans suite";

/** Ce que le tri lit d'une tâche (sous-ensemble de la ligne `todos`). */
export type TriTodo = {
  id: string;
  text: string;
  descr?: string | null;
  tag?: string | null;
  due?: string | null;
  done?: boolean | null;
  created_at?: string | null;
  source?: string | null;
  visible_createur?: boolean | null;
  progress?: string | null;
};

const JOUR = /^(\d{4})-(\d{2})-(\d{2})$/;
const utc = (iso: string): number => {
  const m = JOUR.exec(iso);
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : NaN;
};

/** Jours de `de` à `a` (« AAAA-MM-JJ »), négatif si `a` est avant ; NaN si une date est illisible. */
export function joursEntre(de: string, a: string): number {
  return Math.round((utc(a) - utc(de)) / 86400000);
}

/** « AAAA-MM-JJ » + n jours (n négatif : en arrière). Date illisible : "". */
export function plusJours(iso: string, n: number): string {
  const t = utc(iso);
  if (Number.isNaN(t)) return "";
  const d = new Date(t + n * 86400000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

/** Nouvelle échéance de « Reporter » : aujourd'hui + 7 jours (pas l'ancienne échéance + 7). */
export const dateReport = (aujourdhui: string): string => plusJours(aujourdhui, JOURS_REPORT);

/** Jours de retard d'une tâche ouverte dont l'échéance est passée ; 0 sinon (faite, sans date, texte libre). */
export function joursDeRetard(t: Pick<TriTodo, "done" | "due">, aujourdhui: string): number {
  if (t.done === true) return 0;
  const due = toISODate(t.due);
  if (!due) return 0;
  const n = joursEntre(due, aujourdhui);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Tâches à trier : ouvertes et en retard, la plus ancienne échéance d'abord, puis la plus
 * ancienne créée (sans date de création : après), puis par texte. Ne modifie pas la liste reçue.
 */
export function aTrier<T extends TriTodo>(rows: readonly T[], aujourdhui: string): T[] {
  return rows
    .filter((r) => joursDeRetard(r, aujourdhui) > 0)
    .sort((a, b) => {
      const da = toISODate(a.due);
      const db = toISODate(b.due);
      if (da !== db) return da < db ? -1 : 1;
      const ca = a.created_at ?? "";
      const cb = b.created_at ?? "";
      if (ca !== cb) return !ca ? 1 : !cb ? -1 : ca < cb ? -1 : 1;
      return a.text.localeCompare(b.text, "fr");
    });
}

/** Minuscules, sans accents ni espaces en trop (« Réponse » = « reponse »). */
const plat = (s: string | null | undefined): string =>
  (s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Tâche de relance : étiquette RELANCE (tâches des missions figées, _shared/relanceFigees.ts),
 * ou texte qui commence par « Relancer », ou qui contient « classer si pas de réponse »
 * (dans le texte ou la description).
 */
export function estTacheRelance(t: Pick<TriTodo, "text" | "descr" | "tag">): boolean {
  if ((t.tag ?? "").trim().toUpperCase() === TAG_RELANCE) return true;
  const texte = plat(t.text);
  if (/^relancer\b/.test(texte)) return true;
  return texte.includes("classer si pas de reponse") || plat(t.descr).includes("classer si pas de reponse");
}

/** « 21/10/2026 » → « 2026-10-21 » (point d'avancement daté), "" sinon. */
const isoDePoint = (date: string | null): string => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(date ?? "");
  return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
};

/**
 * Activité depuis l'échéance : un point d'avancement daté APRÈS l'échéance (agence ou
 * créateur). Les anciens points sans date ne comptent pas ; sans échéance lisible : non.
 */
export function activiteDepuisEcheance(t: Pick<TriTodo, "due" | "progress">): boolean {
  const due = toISODate(t.due);
  if (!due) return false;
  return parsePoints(t.progress).some((p) => {
    const jour = isoDePoint(p.date);
    return !!jour && jour > due;
  });
}

/**
 * Relance sans réponse, à classer : ouverte, tâche de relance, plus de 10 jours de retard,
 * aucune activité depuis l'échéance (ni point d'avancement, ni repère « nouveau » d'un
 * créateur : `nouveau`), et jamais une tâche que le créateur voit.
 */
export function relanceSansReponse(t: TriTodo, aujourdhui: string, nouveau = false): boolean {
  if (t.done === true || nouveau) return false;
  if (visiblePourCreateur(t)) return false;
  if (!estTacheRelance(t)) return false;
  if (joursDeRetard(t, aujourdhui) <= JOURS_SANS_REPONSE) return false;
  return !activiteDepuisEcheance(t);
}

/** Les relances sans réponse d'une liste, dans l'ordre du tri (la plus ancienne d'abord). */
export function relancesSansReponse<T extends TriTodo>(rows: readonly T[], aujourdhui: string, nouveau: (id: string) => boolean = () => false): T[] {
  return aTrier(rows, aujourdhui).filter((r) => relanceSansReponse(r, aujourdhui, nouveau(r.id)));
}

/** « Fait par » d'une tâche classée : « Alex · classée sans suite » (sans nom : le repère seul, en capitale). */
export function doneByClassee(nom: string | null | undefined): string {
  const n = (nom ?? "").trim();
  return n ? `${n} · ${MARQUE_CLASSEE}` : "Classée sans suite";
}

/** La tâche a été classée (faite avec le repère « classée sans suite »). */
export function estClassee(t: { done?: boolean | null; done_by?: string | null }): boolean {
  return t.done === true && plat(t.done_by).includes(plat(MARQUE_CLASSEE));
}

/** Le nom du « fait par », sans le repère (« Alex · classée sans suite » → « Alex »). */
export function faitParSansMarque(doneBy: string | null | undefined): string {
  return (doneBy ?? "")
    .replace(/\s*·?\s*class[ée]e sans suite\s*$/i, "")
    .trim();
}

export type GesteTri = "fait" | "reporter" | "classer" | "passer" | "revenir" | "quitter";

/**
 * Raccourcis du mode « À trier » : F fait, R reporter, C classer, flèche droite (ou J) pour
 * passer, flèche gauche (ou K) pour revenir à la dernière passée, Échap pour sortir. Rien quand
 * on écrit dans un champ, avec Ctrl, Cmd, Alt ou Maj, ni pour une touche maintenue.
 */
export function gesteTri(e: { key: string; shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; repeat?: boolean; dansUnChamp?: boolean }): GesteTri | null {
  if (e.dansUnChamp || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat) return null;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  switch (k) {
    case "f": return "fait";
    case "r": return "reporter";
    case "c": return "classer";
    case "ArrowRight": case "j": return "passer";
    case "ArrowLeft": case "k": return "revenir";
    case "Escape": return "quitter";
    default: return null;
  }
}

/** Mode de vue de la page To-do (mémorisé sur l'appareil). */
export type VueTodo = "liste" | "colonnes";

/**
 * Vue affichée : le tri se montre en liste (fiche à droite sur ordinateur) sans toucher au mode
 * mémorisé, pour que « Colonnes » revienne à la sortie du tri.
 */
export const vueAAfficher = (triOuvert: boolean, vue: VueTodo): VueTodo => (triOuvert ? "liste" : vue);

/**
 * Ouvrir une tâche. Depuis un lien (notification, Alfred, « À corriger ») : le tri se ferme,
 * sinon la fiche resterait sur la tâche du tri. Depuis l'écran (une ligne, « Fiche » du tri sur
 * téléphone) : le tri reste ouvert. `feuille` : la fiche s'ouvre en feuille (téléphone, ou vue
 * Colonnes) et pas dans le panneau de droite.
 */
export function ouvrirTache(
  origine: "lien" | "ecran",
  e: { triOuvert: boolean; vue: VueTodo; ordinateur: boolean },
): { triOuvert: boolean; feuille: boolean } {
  const triOuvert = origine === "lien" ? false : e.triOuvert;
  return { triOuvert, feuille: !e.ordinateur || vueAAfficher(triOuvert, e.vue) === "colonnes" };
}

/**
 * Brouillons de la fiche (« Où en es-tu ? », « Ajouter une sous-tâche… ») : à vider quand la
 * fiche montre une autre tâche que la dernière affichée (le tri avance, un lien en ouvre une),
 * sinon le texte en cours partirait sur la mauvaise tâche. Fiche refermée (null) : on garde le
 * texte, et rouvrir la même tâche le retrouve.
 */
export const autreTacheDansFiche = (derniere: string | null, affichee: string | null): boolean =>
  affichee !== null && derniere !== null && affichee !== derniere;
