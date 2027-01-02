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

import { rdvProposes } from "./dateProposee.ts";
import { jourFerie } from "./joursFeries.ts";
import { doublonPlanning } from "./planningDoublon.ts";
import { creneauxLibres, DUREE_MIN, indisponible, occupeDepuisApp, quandFr, type RdvApp, type RdvConfig } from "./rdv.ts";
import { couper, texteSur } from "./texteSur.ts";

/** Une ligne du Planning (table `events`), réduite à ce qui sert ici. */
export type LignePlanning = RdvApp & { description?: string | null };
type Moment = { jour: string; heure: string };
/** De quoi parle le rendez-vous : son titre, et qui y est (noms, marques, adresses). */
export type Sujet = { titre: string; qui?: readonly string[] };

const minutes = (t: unknown): number | null => {
  const m = /^(\d{1,2})\s*[:hH]\s*(\d{2})?/.exec(String(t ?? "").trim());
  return m && Number(m[1]) < 24 ? Number(m[1]) * 60 + Number(m[2] ?? 0) : null;
};
const ditHeure = (t: string) => t.replace(/^0/, "").replace(":", " h ").replace(" h 00", " h");
const jourSeul = (jour: string) => quandFr(jour, "00:00").split(" à ")[0];

/**
 * Pourquoi Marc n'est pas libre à ce moment, ou "". Le même rendez-vous déjà au Planning à cette heure
 * ne gêne pas : elle a été acceptée. Seuls les appels et les réunions se gênent entre eux.
 */
export function pasLibre(c: RdvConfig, agenda: readonly LignePlanning[], m: Moment, sujet: Sujet): string {
  const t = minutes(m.heure);
  if (t == null) return "";
  const proches = agenda.filter((e) => {
    const x = minutes(e.time);
    return e.date === m.jour && x != null && Math.abs(x - t) < DUREE_MIN;
  });
  const emails = (sujet.qui ?? []).filter((x) => x.includes("@"));
  // « visio » : un mail sur le reel d'une marque et la visio avec elle parlent bien du même rendez-vous.
  const titre = `visio ${sujet.titre} ${(sujet.qui ?? []).map((x) => x.replace(/\.[a-z]{2,}$/i, "")).join(" ")}`;
  const lignes = proches.map((e, i) => ({ id: String(i), date: m.jour, time: `${String(Math.floor(minutes(e.time)! / 60)).padStart(2, "0")}:${String(minutes(e.time)! % 60).padStart(2, "0")}`, title: e.title, who: e.who, description: e.description }));
  if (doublonPlanning(lignes, { date: m.jour, time: m.heure, title: titre, emails }).doublon) return "";
  const bloque = indisponible(c, m.jour, m.heure);
  if (bloque) return `« ${bloque.nom} », de ${ditHeure(bloque.debut)} à ${ditHeure(bloque.fin)}`;
  const ferie = jourFerie(m.jour);
  if (ferie) return `jour férié, ${ferie}`;
  if (c.fermes.includes(m.jour)) return "jour fermé dans ses créneaux";
  if (c.fermes.some((x) => x.startsWith(`${m.jour}T`) && Math.abs(minutes(x.slice(11))! - t) < DUREE_MIN)) return "heure fermée dans ses créneaux";
  const i = proches.findIndex((e) => ["call", "reunion"].includes(String(e.type ?? "")) && !/^\s*(annul|t[âa]che\s*:)/i.test(String(e.title ?? "")));
  return i < 0 ? "" : `moins d'une heure entre les deux avec « ${couper(texteSur(String(proches[i].title ?? "")).trim(), 60)} », à ${ditHeure(lignes[i].time)}`;
}

/** Ses heures libres, jour par jour, du plus proche au plus loin : les mêmes que sur la page de réservation. */
export function joursLibres(c: RdvConfig, now: Date, agenda: readonly LignePlanning[]): { jour: string; heures: string[] }[] {
  const out = new Map<string, string[]>();
  for (const x of creneauxLibres(c, now, occupeDepuisApp(agenda))) out.set(x.jour, [...(out.get(x.jour) ?? []), x.heure]);
  return [...out].map(([jour, heures]) => ({ jour, heures }));
}

/** Les heures libres pour l'outil planning : celles de la période demandée, sinon les trois premiers jours libres. */
export function texteHeuresLibres(c: RdvConfig, now: Date, agenda: readonly LignePlanning[], du: string, au: string): string[] {
  const tous = joursLibres(c, now, agenda);
  const voulus = tous.filter((x) => x.jour >= du && x.jour <= au);
  const sauf = c.indispos.map((x) => `« ${x.nom} » (${ditHeure(x.debut)} à ${ditHeure(x.fin)})`).join(", ");
  return [
    "## Heures libres de Marc pour une visio",
    `Déjà calculées : une heure par appel, jamais ${sauf ? `pendant ${sauf}, ni ` : ""}sur un autre rendez-vous, pas avant ${Math.ceil(c.delaiHeures / 24)} jour(s).`,
    ...(voulus.length || !tous.length ? [] : ["Rien de libre dans cette période. Les premières ensuite :"]),
    ...(tous.length ? (voulus.length ? voulus : tous.slice(0, 3)).map((x) => `- ${jourSeul(x.jour)} : ${x.heures.map(ditHeure).join(", ")}`) : [`Aucune dans les ${c.horizonJours} prochains jours : demande à Marc.`]),
    "",
  ];
}

/** Un mail prêt à partir, et qui le reçoit (noms, marques, adresses). */
export type MailHeures = { objet: string; texte: string; qui: readonly string[] };
/** Les heures de rendez-vous écrites dans un mail. */
export const heuresProposees = (mail: MailHeures, now: Date): Moment[] =>
  (rdvProposes({ subject: mail.objet, body: mail.texte, receivedAt: now.getTime() })?.options ?? []).filter((o) => o.heure);

/**
 * Les heures qu'un brouillon propose et où Marc n'est pas libre, avec deux heures libres à la place
 * (deux jours, l'après-midi d'abord). "" : rien à dire.
 */
export function noteHeures(c: RdvConfig, agenda: readonly LignePlanning[], mail: MailHeures, now: Date): string {
  const genes = heuresProposees(mail, now).flatMap((o) => {
    const p = pasLibre(c, agenda, o, { titre: mail.objet, qui: mail.qui });
    return p ? [`${quandFr(o.jour, o.heure)} (${p})`] : [];
  });
  if (!genes.length) return "";
  const libres = joursLibres(c, now, agenda).slice(0, 2).map((x) => quandFr(x.jour, x.heures.find((h) => h >= "14:00") ?? x.heures.at(-1)!));
  return `⚠ Marc n'est pas libre ${genes.join(" ; ")}. ${libres.length ? `Libre : ${libres.join(", ")}. Change l'heure avant de lui montrer le mail` : "Demande lui une heure avant de lui montrer le mail"}. Tu la laisses seulement s'il l'a choisie lui même, ou s'il n'est pas à ce rendez-vous.`;
}
