import type { OwedLine } from "./creatorOwed";

/*
 * Accueil, Collabs et Gains du créateur dans l'app iPhone (pistes choisies par Marc le 29 déc. 2026).
 * Calculs purs ; le dessin est dans src/components/createur-iphone.tsx.
 */

const jour = (iso: string) => Date.parse(`${iso.slice(0, 10)}T12:00:00Z`) / 86_400_000;
/** Jours entre deux dates AAAA-MM-JJ (négatif : passée). */
const ecart = (de: string, a: string) => Math.round(jour(a) - jour(de));

export type GroupeJour<T> = { quand: "aujourdhui" | "demain" | "ensuite"; items: T[] };

/**
 * Ses tâches et ses rendez-vous mélangés : aujourd'hui, demain, puis la suite par date (un titre par
 * jour ferait une page bien trop longue). Une échéance passée compte pour aujourd'hui ; sans date,
 * c'est en dernier, sauf ce qui attend déjà une réponse (`urgent`).
 */
export function parJour<T extends { date: string | null; urgent?: boolean }>(items: readonly T[], today: string): GroupeJour<T>[] {
  const dans = (x: T) => (x.date ? Math.max(0, ecart(today, x.date)) : x.urgent ? 0 : Infinity);
  const tri = [...items].sort((a, b) => (dans(a) === dans(b) ? 0 : dans(a) - dans(b)));
  const groupes: GroupeJour<T>[] = [
    { quand: "aujourdhui", items: tri.filter((x) => dans(x) === 0) },
    { quand: "demain", items: tri.filter((x) => dans(x) === 1) },
    { quand: "ensuite", items: tri.filter((x) => dans(x) > 1) },
  ];
  return groupes.filter((g) => g.items.length > 0);
}

/** Le jour à droite d'une ligne : son nom dans les 6 jours qui viennent, sinon sa date. */
export function jourProche(iso: string, today: string, locale: string): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  const n = ecart(today, iso);
  return new Intl.DateTimeFormat(locale, n > 0 && n < 7 ? { weekday: "long", timeZone: "UTC" } : { day: "numeric", month: "short", timeZone: "UTC" }).format(d);
}

/** Les rendez-vous qui restent : celui commencé depuis plus d'une heure est passé. */
export function rdvRestants<T extends { date: string | null; time?: string | null }>(rdv: readonly T[], today: string, minutes: number): T[] {
  return rdv.filter((e) => {
    if (e.date?.slice(0, 10) !== today) return true;
    const h = /^(\d{1,2})\s*[:hH]\s*(\d{2})?/.exec((e.time ?? "").trim());
    return !h || Number(h[1]) * 60 + Number(h[2] ?? 0) + 60 > minutes;
  });
}

export type AttenteGains = {
  /** Nombre de paiements attendus. */
  n: number;
  /** Combien ont une échéance passée. */
  retards: number;
  /** Marque du prochain. */
  marque: string;
  /** « arrive » : la marque a payé. « retard » : son échéance est passée. « echeance » : elle a encore le temps. */
  etat: "arrive" | "retard" | "echeance" | "sansdate";
  date: string | null;
};

/** Le prochain paiement attendu : celui qui est en route, sinon l'échéance la plus proche. */
export function attenteGains(lignes: readonly OwedLine[] | null | undefined, today: string): AttenteGains | null {
  const attendus = (lignes ?? []).filter((l) => l.status !== "verse");
  if (!attendus.length) return null;
  const rang = (l: OwedLine) => (l.status === "arrive" ? "0" : l.date ? `1${l.date}` : "2");
  const p = [...attendus].sort((a, b) => rang(a).localeCompare(rang(b)))[0];
  return {
    n: attendus.length,
    retards: attendus.filter((l) => l.status === "marque" && !!l.date && l.date < today).length,
    marque: p.brand,
    etat: p.status === "arrive" ? "arrive" : !p.date ? "sansdate" : p.date < today ? "retard" : "echeance",
    date: p.date,
  };
}

/** Où en est une collab, en une phrase (clé française) : ce qui est fait, puis ce qu'on attend. */
export function phraseCollab(etape: number, x: { finie: boolean; payante: boolean }): string {
  if (x.finie) return etape >= 4 ? "Payé" : "Terminée";
  if (etape < 0) return "Brief bientôt";
  if (etape === 0) return "Contenu à envoyer";
  if (etape === 1) return "Contenu envoyé, à valider";
  if (etape === 2) return "Validé, à publier";
  if (etape === 3) return x.payante ? "Publié, paiement attendu" : "Publié";
  return "Payé";
}
