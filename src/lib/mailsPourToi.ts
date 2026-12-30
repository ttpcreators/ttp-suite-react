/*
 * « Mails envoyés pour toi » (accueil du créateur, demande de Marc du 30 déc. 2026) : les nombres rendus
 * par la fonction SQL creator_mails_envoyes, et la place des petits traits. Calcul pur ; la carte est
 * dans src/components/mails-pour-toi.tsx.
 */

export type PeriodeMails = { mails: number; marques: number; reponses: number };
/** Sur 30 jours et sur 7 jours, aujourd'hui compris. */
export type MailsPourToi = { j30: PeriodeMails; j7: PeriodeMails };

/** En dessous, le chiffre ne dit rien du travail fait (créateur qui arrive, ou suivi autrement) : pas de carte. */
export const MAILS_MIN = 5;

function periode(v: unknown): PeriodeMails | null {
  const o = (v ?? {}) as Record<string, unknown>;
  const n = [o.mails, o.marques, o.reponses].map((x) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? Math.floor(x) : null));
  return n.includes(null) ? null : { mails: n[0]!, marques: n[1]!, reponses: n[2]! };
}

/** La réponse du serveur, vérifiée. Rien à montrer (fonction absente, réponse inconnue, trop peu de mails) : null. */
export function lireMailsPourToi(v: unknown): MailsPourToi | null {
  const o = (v ?? {}) as Record<string, unknown>;
  const j30 = periode(o.j30);
  const j7 = periode(o.j7);
  return j30 && j7 && j30.mails >= MAILS_MIN ? { j30, j7 } : null;
}

const PAR_RANG = 60;
const RANGS_MAX = 4;

/**
 * Un trait par mail, les plus récents d'abord ; `vifs` : ceux des 7 derniers jours. Au-delà de quatre
 * rangs pleins, un trait vaut plusieurs mails (`exact` faux) et la part des récents reste juste.
 */
export function rangerTraits(mails: number, recents: number): { traits: number; vifs: number; colonnes: number; rangs: number; exact: boolean } {
  const max = PAR_RANG * RANGS_MAX;
  const exact = mails <= max;
  const traits = exact ? mails : max;
  const r = Math.min(Math.max(0, recents), mails);
  const vifs = exact ? r : r > 0 ? Math.max(1, Math.round((r / mails) * max)) : 0;
  const rangs = Math.max(1, Math.ceil(traits / PAR_RANG));
  // Des rangs aussi pleins que possible, sans traits trop larges quand il y en a peu.
  return { traits, vifs, colonnes: Math.max(40, Math.ceil(traits / rangs)), rangs, exact };
}
