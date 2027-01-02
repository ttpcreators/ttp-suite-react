// ============================================================================
// _shared/visioLibre.ts : quand Marc est libre pour une visio, dit à Alfred et aux Claude de l'équipe.
// ----------------------------------------------------------------------------
// Règles de Marc (2 janvier 2027) : un appel prend une heure, jamais pendant son entraînement (18 h à
// 20 h), jamais sur une visio déjà prise. La page de réservation les suit (_shared/rdv.ts), les mails
// non : deux visios ont été reproposées à 18 h et à moins d'une heure d'une autre. Même réglage
// (Planning › Créneaux de visio) et même calcul ici, pour trois choses : la liste des heures libres
// (outil planning), un rendez-vous qu'on pose ou déplace, les heures écrites dans un brouillon.
// On prévient, on ne bloque pas : Marc peut choisir une heure à lui.
// Règles PURES, testées par visioLibre.test.ts.
// ============================================================================

import { heuresDuBrouillon } from "./dateProposee.ts";
import { jourFerie } from "./joursFeries.ts";
import { genreDe, motsCles } from "./planningDoublon.ts";
import { creneauxLibres, DUREE_MIN, indisponible, type Occupe, paris, quandFr, type RdvApp, type RdvConfig } from "./rdv.ts";
import { couper, texteSur } from "./texteSur.ts";

/** Une ligne du Planning (table `events`), réduite à ce qui sert ici. `duree` en minutes : une heure si on l'ignore. */
export type LignePlanning = RdvApp & { description?: string | null; duree?: number };
type Moment = { jour: string; heure: string; duree?: number };
/** Un mail prêt à partir. `qui` le reçoit (noms, marques, adresses) ; `createurs` : ceux dont il peut parler. */
export type MailHeures = { objet: string; texte: string; qui: readonly string[]; createurs?: readonly string[] };

/** « 14:30 » ou « 14h30 » en minutes depuis minuit, ou null. */
export const minutes = (t: unknown): number | null => {
  const m = /^(\d{1,2})\s*[:hH]\s*(\d{2})?/.exec(String(t ?? "").trim());
  return m && Number(m[1]) < 24 ? Number(m[1]) * 60 + Number(m[2] ?? 0) : null;
};
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const ditHeure = (t: string) => t.replace(/^0/, "").replace(":", " h ").replace(" h 00", " h");
const jourSeul = (jour: string) => quandFr(jour, "00:00").split(" à ")[0];

/**
 * Un appel ou une réunion où Marc est. Le type seul ne suffit pas : un titre que l'app ne reconnaît pas est
 * rangé « call » (« Match de Zoé à Bercy »). Ni un rappel, ni ce qu'un créateur note dans son espace.
 */
export const rdvDeMarc = (e: LignePlanning): boolean =>
  ["call", "reunion"].includes(String(e.type ?? "")) && e.interne !== true && e.source !== "creator" &&
  !/^\s*(annul|t[âa]che\s*:)/i.test(String(e.title ?? "")) && (genreDe(e.title) === "appel" || !e.who?.trim());

// Des mots qui ne disent ni la marque ni la personne : deux rendez-vous qui les partagent restent deux rendez-vous.
const GENERIQUES = new Set(("agency studio contact hello bonjour info influence marketing media medias paris france groupe group brand brands team office " +
  "notre votre echange projet partenariat proposition campagne devis brief contenu video videos reel reels story stories post posts tiktok instagram youtube " +
  "janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre lundi mardi mercredi jeudi vendredi samedi dimanche " +
  "gmail outlook hotmail icloud yahoo").split(" "));
/** Le rendez-vous dont parle ce mail : la même marque ou la même personne. Le créateur seul ne prouve rien (une visio par marque). */
function memeRdv(e: LignePlanning, mail: MailHeures): boolean {
  const createurs = motsCles((mail.createurs ?? []).join(" "));
  const duMail = motsCles(`${mail.objet} ${mail.qui.map((x) => x.replace(/\.[a-z]{2,}$/i, "")).join(" ")}`);
  const ecrit = `${e.title ?? ""} ${e.description ?? ""}`.toLowerCase();
  return [...motsCles(e.title)].some((x) => duMail.has(x) && !createurs.has(x) && !GENERIQUES.has(x)) || mail.qui.some((x) => x.includes("@") && ecrit.includes(x.toLowerCase()));
}

/**
 * Pourquoi Marc n'est pas libre à ce moment, ou "". Le rendez-vous dont parle le mail, déjà au Planning à
 * cette heure là, a été accepté ; à une autre heure, c'est lui qu'on déplace, il ne gêne pas.
 */
export function pasLibre(c: RdvConfig, agenda: readonly LignePlanning[], m: Moment, mail?: MailHeures): string {
  const t = minutes(m.heure), duree = Math.max(m.duree ?? 0, DUREE_MIN);
  if (t == null) return "";
  const duJour = agenda.filter((e) => e.date === m.jour && minutes(e.time) != null);
  const meme = mail ? duJour.filter((e) => memeRdv(e, mail)) : [];
  if (meme.some((e) => minutes(e.time) === t)) return "";
  const bloque = indisponible(c, m.jour, hhmm(t), duree);
  if (bloque) return `« ${bloque.nom} », de ${ditHeure(bloque.debut)} à ${ditHeure(bloque.fin)}`;
  // Une heure ouverte à la main passe avant un jour férié ou fermé, comme sur la page de réservation.
  if (!c.ouverts.includes(`${m.jour}T${hhmm(t)}`)) {
    const ferie = jourFerie(m.jour);
    if (ferie) return `jour férié, ${ferie}`;
    if (c.fermes.includes(m.jour)) return "jour fermé dans ses créneaux";
    if (c.fermes.some((x) => x.startsWith(`${m.jour}T`) && Math.abs(minutes(x.slice(11))! - t) < DUREE_MIN)) return "heure fermée dans ses créneaux";
  }
  for (const e of duJour) {
    const x = minutes(e.time)!, fin = x + Math.max(e.duree ?? 0, DUREE_MIN);
    if (meme.includes(e) || !rdvDeMarc(e) || x >= t + duree || fin <= t) continue;
    const nom = `« ${couper(texteSur(String(e.title ?? "")).trim(), 60)} »`;
    return Math.abs(x - t) < DUREE_MIN ? `moins d'une heure entre les deux avec ${nom}, à ${ditHeure(hhmm(x))}`
      : x < t ? `${nom} dure jusqu'à ${ditHeure(hhmm(fin % 1440))}` : `l'appel déborde sur ${nom}, à ${ditHeure(hhmm(x))}`;
  }
  return "";
}

/** Ses heures libres, jour par jour, du plus proche au plus loin : les mêmes que sur la page de réservation. */
export function joursLibres(c: RdvConfig, now: Date, occupe: readonly Occupe[]): { jour: string; heures: string[] }[] {
  const out = new Map<string, string[]>();
  for (const x of creneauxLibres(c, now, occupe)) out.set(x.jour, [...(out.get(x.jour) ?? []), x.heure]);
  return [...out].map(([jour, heures]) => ({ jour, heures }));
}

/** Combien de jours calculer pour répondre jusqu'à `au` : la page s'arrête à deux semaines, lui peut viser plus loin (quatre mois). */
export const horizonPour = (c: RdvConfig, now: Date, au: string): number =>
  Math.min(121, Math.max(c.horizonJours, Math.round((Date.parse(au) - Date.parse(paris(now).jour)) / 86_400_000) + 7));
const JOURS_MAX = 14;

/** Les heures libres pour l'outil planning : celles de la période demandée, sinon les trois premiers jours libres après elle. */
export function texteHeuresLibres(reglage: RdvConfig, now: Date, occupe: readonly Occupe[], du: string, au: string): string[] {
  const c = { ...reglage, horizonJours: horizonPour(reglage, now, au) };
  const tous = joursLibres(c, now, occupe);
  const voulus = tous.filter((x) => x.jour >= du && x.jour <= au), ensuite = tous.filter((x) => x.jour > au).slice(0, 3);
  const sauf = c.indispos.map((x) => `« ${x.nom} » (${ditHeure(x.debut)} à ${ditHeure(x.fin)})`).join(", ");
  const ligne = (x: { jour: string; heures: string[] }) => `- ${jourSeul(x.jour)} : ${x.heures.map(ditHeure).join(", ")}`;
  return [
    "## Heures libres de Marc pour une visio",
    `Déjà calculées : une heure par appel, jamais ${sauf ? `pendant ${sauf}, ni ` : ""}sur un autre rendez-vous, pas avant ${Math.ceil(c.delaiHeures / 24)} jour(s).`,
    ...voulus.slice(0, JOURS_MAX).map(ligne),
    ...(voulus.length > JOURS_MAX ? [`(${voulus.length - JOURS_MAX} autres jours libres ensuite, jusqu'au ${jourSeul(voulus.at(-1)!.jour)}.)`] : []),
    ...(voulus.length ? [] : ensuite.length ? ["Rien de libre dans cette période. Les premières ensuite :", ...ensuite.map(ligne)] : ["Aucune trouvée dans cette période ni juste après : demande à Marc."]),
    "",
  ];
}

/** Les heures de rendez-vous qu'un mail propose. */
export const heuresProposees = (mail: MailHeures, now: Date): Moment[] => heuresDuBrouillon({ subject: mail.objet, body: mail.texte, at: now.getTime() });

/**
 * Les heures qu'un brouillon propose et où Marc n'est pas libre, avec deux heures libres à la place
 * (deux jours, l'après-midi d'abord). "" : rien à dire.
 */
export function noteHeures(c: RdvConfig, agenda: { lignes: readonly LignePlanning[]; occupe: readonly Occupe[] }, mail: MailHeures, now: Date): string {
  const genes = heuresProposees(mail, now).flatMap((o) => {
    const p = pasLibre(c, agenda.lignes, o, mail);
    return p ? [`${quandFr(o.jour, o.heure)} (${p})`] : [];
  });
  if (!genes.length) return "";
  const libres = joursLibres(c, now, agenda.occupe).slice(0, 2).map((x) => quandFr(x.jour, x.heures.find((h) => h >= "14:00") ?? x.heures.at(-1)!));
  return `⚠ Marc n'est pas libre ${genes.slice(0, 3).join(" ; ")}${genes.length > 3 ? `, ni à ${genes.length - 3} autre(s) heure(s) de ce mail` : ""}. ${libres.length ? `Libre : ${libres.join(", ")}. Change l'heure avant de lui montrer le mail` : "Demande lui une heure avant de lui montrer le mail"}, sauf si le mail la refuse, si Marc l'a choisie lui même ou s'il n'est pas à ce rendez-vous.`;
}
