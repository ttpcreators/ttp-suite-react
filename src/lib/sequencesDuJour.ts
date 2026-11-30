/**
 * « Séquences du jour » de la page À contacter : les relances J+5 et J+12 des séquences de
 * prospection (colonne `contacts.sequence`) dues aujourd'hui ou en retard, avec le créateur
 * proposé et la demande à Claude pour préparer le mail.
 *
 * Mêmes règles qu'Alfred et que la relève : `aRelancer` (outil contacts_a_relancer),
 * `mailsDuJournal` et `mailCompte` (relève gmail-reconcile, `avancerParJournal`), importées de
 * supabase/functions/_shared/sequence.ts, jamais recopiées. Une relance déjà notée au journal
 * de la fiche (par l'app à l'envoi, par la relève, ou à la main) est marquée « partie » : la
 * relève, qui lit le même journal avec la même règle, fait avancer la séquence à son passage
 * suivant. Si elle ne l'a pas fait après ATTENTE_RELEVE_MS (relève pas encore déployée, ou en
 * panne), « Fait » l'avance à la main (src/lib/sequenceDb.ts).
 * Logique PURE, testée par sequencesDuJour.test.ts.
 */
import { aRelancer, ETAPES, mailCompte, mailsDuJournal, type Sequence } from "../../supabase/functions/_shared/sequence.ts";

/**
 * La relève passe toutes les heures (à :12) : une relance notée depuis plus de 75 minutes a
 * connu au moins un passage. Au-delà, une ligne restée « Envoyé » propose « Fait ».
 */
export const ATTENTE_RELEVE_MS = 75 * 60_000;

export type RelanceDue<T> = {
  r: T;
  seq: Sequence;
  /** Jours de retard sur la date prévue (0 : aujourd'hui). */
  retard: number;
  /** Un mail est déjà noté pour cette étape : la séquence avancera à la prochaine relève. */
  partie: boolean;
  /** Instant (ms) du premier mail noté qui compte pour l'étape, null si aucun. */
  partieLe: number | null;
};

const joursEntre = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86_400_000);

/** Relances par mail dues jusqu'à `aujourdhui` (AAAA-MM-JJ, Paris) : les plus en retard d'abord, celles déjà parties à la fin. */
export function sequencesDuJour<T extends { sequence?: unknown; email_check?: unknown; touches?: unknown }>(
  rows: readonly T[],
  aujourdhui: string,
): RelanceDue<T>[] {
  const dues = aRelancer(rows, aujourdhui, { canal: "email" }).map((x) => {
    const mails = mailsDuJournal(x.touches);
    const partieLe = mails.find((ms) => mailCompte(x.seq, ms, mails)) ?? null;
    return { r: x as T, seq: x.seq, retard: Math.max(0, joursEntre(x.seq.prochaine!, aujourdhui)), partie: partieLe !== null, partieLe };
  });
  // Tri stable : l'ordre d'aRelancer (date prévue) est gardé à l'intérieur de chaque groupe.
  return [...dues.filter((d) => !d.partie), ...dues.filter((d) => d.partie)];
}

/** « Envoyé » depuis plus d'un passage de la relève : « Fait » avance la séquence à la main. */
export function faitPossible(x: Pick<RelanceDue<unknown>, "partie" | "partieLe">, now: number): boolean {
  return x.partie && x.partieLe !== null && now - x.partieLe >= ATTENTE_RELEVE_MS;
}

/** Nom court de l'étape : « Relance J+5 », « Dernière relance J+12 ». */
export function etapeLabel(etape: string | null): string {
  if (etape === "J+12") return "Dernière relance J+12";
  if (etape === "J+20") return "Clôture J+20";
  return `Relance ${etape ?? ""}`.trim();
}

/** Demande à Claude (connecteur TTP Suite) pour préparer la relance en brouillon, dans le fil du premier mail. Rien n'est envoyé. */
export function promptRelance(c: { brand?: string | null; person?: string | null; email?: string | null }, seq: Sequence): string {
  const marque = (c.brand ?? "").trim() || (c.email ?? "");
  const personne = (c.person ?? "").trim();
  const quoi = ETAPES.find((e) => e.etape === seq.etape)?.quoi ?? "relance";
  return [
    `Prépare la relance ${seq.etape ?? ""} de la séquence de prospection de ${marque}${personne && personne !== "—" ? ` (${personne})` : ""}, ${c.email ?? ""}.`,
    `À écrire : ${quoi}.`,
    seq.createur ? `Créateur proposé dans la séquence : ${seq.createur}.` : "",
    `Avec le connecteur TTP Suite : vérifie d'abord qu'aucune relance n'est déjà partie (rechercher_mails, boîte « partout », requête « to:${c.email ?? ""} »), retrouve le fil du premier mail, puis prépare la relance dans ce même fil avec creer_brouillon_mail (paramètre fil).`,
    "Écris pour la personne, court et naturel, sans insister. N'envoie rien : le brouillon attend dans Gmail, je le relis et je l'envoie.",
  ].filter(Boolean).join("\n");
}
