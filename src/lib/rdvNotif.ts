/**
 * Rendez-vous déplacé ou annulé par l'agence : qui prévenir et avec quels mots (logique PURE, testée).
 * Un changement de titre, de lieu ou de notes ne prévient personne ; un rendez-vous passé non plus.
 */
export type RdvNotif = { id?: string; title: string | null; date: string | null; time?: string | null; who?: string | null };
export type AvisRdv = { createur: string; genre: "nouveau" | "deplace" | "annule" };

const noms = (who: string | null | undefined) => [...new Set((who ?? "").split(",").map((n) => n.trim()).filter(Boolean))];
const jourDe = (r: RdvNotif) => (r.date ?? "").slice(0, 10);
const heureDe = (r: RdvNotif) => /^\d{1,2}[:hH]\d{0,2}/.exec((r.time ?? "").trim())?.[0] ?? "";

/** `apres` null : supprimé. */
export function avisRdv(avant: RdvNotif, apres: RdvNotif | null, today: string): AvisRdv[] {
  const avantLa = noms(avant.who);
  if (!apres) return jourDe(avant) >= today ? avantLa.map((createur) => ({ createur, genre: "annule" })) : [];
  const apresLa = noms(apres.who);
  const bouge = jourDe(avant) !== jourDe(apres) || heureDe(avant) !== heureDe(apres);
  const avis: AvisRdv[] = [];
  if (jourDe(apres) >= today) {
    for (const createur of apresLa) {
      if (!avantLa.includes(createur)) avis.push({ createur, genre: "nouveau" });
      else if (bouge) avis.push({ createur, genre: "deplace" });
    }
  }
  if (jourDe(avant) >= today) for (const createur of avantLa) if (!apresLa.includes(createur)) avis.push({ createur, genre: "annule" });
  return avis;
}

/** 140 caractères au plus (limite du serveur) : le titre est coupé, jamais la date. */
export function texteAvisRdv(genre: "deplace" | "annule", rdv: RdvNotif, lang: "fr" | "en"): string {
  const jour = jourDe(rdv)
    ? new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${jourDe(rdv)}T12:00:00Z`))
    : "";
  const heure = genre === "deplace" ? heureDe(rdv) : "";
  const debut = lang === "en" ? (genre === "deplace" ? "Appointment moved: " : "Appointment cancelled: ") : genre === "deplace" ? "Rendez-vous déplacé : " : "Rendez-vous annulé : ";
  const fin = [jour, heure].filter(Boolean).join(lang === "en" ? " at " : " à ");
  const place = 140 - debut.length - (fin ? fin.length + 2 : 0);
  const titre = (rdv.title ?? "").trim();
  return `${debut}${titre.length > place ? `${titre.slice(0, place - 1).trimEnd()}…` : titre}${fin ? `, ${fin}` : ""}`;
}
