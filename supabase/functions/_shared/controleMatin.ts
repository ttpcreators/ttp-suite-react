// ============================================================================
// _shared/controleMatin.ts : le contrôle du matin (fonction controle-matin), logique pure,
// testée par controleMatin.test.ts.
// ----------------------------------------------------------------------------
// Demande de Marc du 13 décembre 2026 (idée 6) : chaque matin vers 8 h (heure de Paris), le
// serveur vérifie que l'app, Alfred, Telegram, Instagram et les deux boîtes Gmail répondent.
// Marc n'a un message que si l'un d'eux est en panne. Le résultat du dernier passage est rangé
// dans le blob agence (clé `controleMatin`) et lu par la page Diagnostic.
// « non_regle » : le service n'est pas installé (secret absent), ou rien à en dire encore ; ce
// n'est pas une panne et ça ne déclenche aucun message.
// Et la sauvegarde du mois (2 janvier 2027) : celles du 1er décembre et du 1er janvier s'étaient
// arrêtées en route sans que personne le sache. Pas faite : le contrôle la relance tout seul, et
// Marc n'a un message que si cette relance rate aussi.
// ============================================================================

import { backupMonth } from "./backup.ts";
import { asBackupStatus, backupErrorText, derniereReussie, RUNNING_MAX_MS } from "./backupStatus.ts";
import { parisNow } from "./watchdog.ts";

export const CONTROLE_MATIN_KEY = "controleMatin";

export type Service = "app" | "alfred" | "telegram" | "instagram" | "gmail_partnerships" | "gmail_talent" | "sauvegarde";
export type EtatService = "ok" | "panne" | "non_regle";
export type Verif = { service: Service; etat: EtatService; detail: string };
export type ControleMatin = { at: string; source: "cron" | "manuel"; verifs: Verif[] };

export const SERVICES: readonly Service[] = ["app", "alfred", "telegram", "instagram", "gmail_partnerships", "gmail_talent", "sauvegarde"];

export const NOMS_SERVICES: Record<Service, string> = {
  app: "L'app",
  alfred: "Alfred",
  telegram: "Telegram",
  instagram: "Instagram",
  gmail_partnerships: "Gmail partnerships@",
  gmail_talent: "Gmail talent@",
  sauvegarde: "Sauvegarde du mois",
};

/** Le passage du cron tombe à 8 h à Paris (le cron est doublé, 6 h et 7 h UTC, pour l'heure d'été). */
export function heureDuControle(now: Date): boolean {
  const m = parisNow(now).minutes;
  return m >= 8 * 60 && m < 9 * 60;
}

/** « depuis 6 h 10 » (même jour), « depuis hier 22 h 00 », ou « depuis le 10/12 » (avant). */
export function depuisQuand(iso: string, now: Date): string {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return "depuis longtemps";
  const a = parisNow(t);
  const heure = `${Math.floor(a.minutes / 60)} h ${String(a.minutes % 60).padStart(2, "0")}`;
  if (a.date === parisNow(now).date) return `depuis ${heure}`;
  if (a.date === parisNow(new Date(now.getTime() - 86_400_000)).date) return `depuis hier ${heure}`;
  const [, mois, jour] = a.date.split("-");
  return `depuis le ${jour}/${mois}`;
}

/** Le pouls d'Alfred : l'iMac écrit chaque minute ; muet depuis 20 minutes, c'est une panne. */
export function poulsAlfred(vuLe: string | null | undefined, now: Date): { ok: boolean; detail: string } {
  if (!vuLe) return { ok: false, detail: "l'iMac n'a jamais donné signe de vie" };
  const t = new Date(vuLe).getTime();
  if (Number.isNaN(t)) return { ok: false, detail: "l'iMac n'a jamais donné signe de vie" };
  if (now.getTime() - t <= 20 * 60_000) return { ok: true, detail: "l'iMac répond" };
  return { ok: false, detail: `l'iMac ne répond plus ${depuisQuand(vuLe, now)}` };
}

/**
 * La sauvegarde du mois est-elle faite ? Sinon `relancer` : le contrôle de 8 h la reprend. Une
 * panne (et un message) seulement quand une relance de ce mois-ci a déjà raté.
 * Le 1er, elle part à 6 h UTC, l'heure du contrôle en été : rien à dire avant 6 h 30 UTC.
 */
export function sauvegardeDuMois(valeur: unknown, now: Date): { verif: Verif; relancer: boolean } {
  const s = asBackupStatus(valeur);
  if (!s) return { verif: verif("sauvegarde", "non_regle", "aucune encore"), relancer: false };
  const t = new Date(s.at);
  const jour = parisNow(t).date.split("-");
  if (s.running && now.getTime() - t.getTime() < RUNNING_MAX_MS) return { verif: verif("sauvegarde", "ok", "en cours"), relancer: false };
  const duMois = backupMonth(t) === backupMonth(now);
  if (s.ok && !s.running && duMois) return { verif: verif("sauvegarde", "ok", `faite le ${jour[2]}/${jour[1]}`), relancer: false };
  if (now.getUTCDate() === 1 && now.getUTCHours() * 60 + now.getUTCMinutes() < 6 * 60 + 30) return { verif: verif("sauvegarde", "non_regle", "prévue ce matin"), relancer: false };
  // Réussie ce mois-ci, puis « Envoyer maintenant » a raté : le mois reste fait, rien à refaire.
  const reussie = derniereReussie(s);
  if (reussie && backupMonth(new Date(reussie)) === backupMonth(now)) {
    const [, m, j] = parisNow(new Date(reussie)).date.split("-");
    return { verif: verif("sauvegarde", "ok", `faite le ${j}/${m}`), relancer: false };
  }
  const mois = new Intl.DateTimeFormat("fr-FR", { month: "long", timeZone: "Europe/Paris" }).format(now);
  const pourquoi = !duMois ? "pas partie le 1er" : backupErrorText(s.running ? "interrompue" : s.error);
  const dejaRelancee = duMois && s.source === "relance";
  return {
    verif: dejaRelancee
      ? verif("sauvegarde", "panne", `pas faite en ${mois} malgré une relance, ${pourquoi}`)
      : verif("sauvegarde", "non_regle", `pas faite en ${mois} (${pourquoi}), relance au contrôle de 8 h`),
    relancer: true,
  };
}

/** Une vérification sûre : un texte court, sans retour à la ligne ni « : » qui casserait l'alerte. */
export function verif(service: Service, etat: EtatService, detail: string): Verif {
  return { service, etat, detail: String(detail ?? "").replace(/\s+/g, " ").replace(/ : /g, ", ").trim().slice(0, 160) };
}

/**
 * Une vérification qui ne lève jamais : une erreur inattendue devient une panne. Une panne se vérifie une
 * seconde fois, cinq secondes après : le 1er janvier 2027, un seul appel raté a fait dire « TTP Validation ne
 * répond pas » par TTP Validation lui-même. `essais` à 1 pour ce qui ne doit pas être refait.
 */
export async function sur(service: Service, f: () => Promise<Verif>, essais = 2, pauseMs = 5_000): Promise<Verif> {
  let v: Verif;
  try {
    v = await f();
  } catch (e) {
    const m = String((e as Error)?.message ?? e);
    v = verif(service, "panne", /timeout|aborted/i.test(m) ? "pas de réponse en 10 secondes" : "injoignable");
  }
  if (v.etat !== "panne" || essais < 2) return v;
  await new Promise((r) => setTimeout(r, pauseMs));
  return await sur(service, f, essais - 1, pauseMs);
}

/** Les vérifications en panne, dans l'ordre des services. */
export function pannes(verifs: readonly Verif[]): Verif[] {
  return SERVICES.flatMap((s) => verifs.filter((v) => v.service === s && v.etat === "panne"));
}

/**
 * Le message de Marc, une ligne au format « Titre : texte » de l'alerte Telegram (alerteHtml),
 * ou null si rien n'est en panne.
 */
export function messageControle(verifs: readonly Verif[]): string | null {
  const p = pannes(verifs);
  if (!p.length) return null;
  const liste = p.map((v) => `${NOMS_SERVICES[v.service]} (${v.detail || "ne répond pas"})`).join(" ; ");
  const reste = verifs.some((v) => v.etat === "ok") ? " Le reste répond." : "";
  return `Contrôle du matin : ${p.length === 1 ? "un service en panne" : `${p.length} services en panne`}, ${liste}.${reste} Détail dans Diagnostic.`;
}

/** Lecture défensive de la clé du blob, pour la page Diagnostic. */
export function lireControle(v: unknown): ControleMatin | null {
  if (!v || typeof v !== "object") return null;
  const c = v as Partial<ControleMatin>;
  if (typeof c.at !== "string" || !Array.isArray(c.verifs)) return null;
  const verifs = c.verifs.filter(
    (x): x is Verif => !!x && typeof x === "object" && SERVICES.includes((x as Verif).service) && ["ok", "panne", "non_regle"].includes((x as Verif).etat),
  );
  return { at: c.at, source: c.source === "manuel" ? "manuel" : "cron", verifs };
}
