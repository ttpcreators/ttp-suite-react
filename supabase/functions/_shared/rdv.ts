// ============================================================================
// _shared/rdv.ts : la page publique « Réserver une visio avec Marc » (app.ttpcreators.pro/rdv/).
// ----------------------------------------------------------------------------
// Organisation Gianni / Marc (20/11/2026) : dès qu'un contact montre un vrai intérêt, il
// reçoit un lien pour réserver une visio dans l'agenda de Marc. Réglages : Planning ›
// Créneaux de visio (clé du blob `rdvMarc`). Les créneaux libres tiennent compte de Google
// Agenda (liste des évènements). Demandes de Marc du 2 janvier 2027 : chaque appel prend une
// heure, jamais de 18 h à 20 h (entraînement), jamais sur une visio déjà prise, et chaque
// heure s'ouvre ou se ferme d'un toucher.
// Règles PURES (heure de Paris), testées par rdv.test.ts.
// ============================================================================

import { jourFerie } from "./joursFeries.ts";
import { couper } from "./texteSur.ts";

export const RDV_KEY = "rdvMarc";
export const RDV_URL = "https://app.ttpcreators.pro/rdv/";
export const RDV_ORIGINS = ["https://app.ttpcreators.pro", "capacitor://localhost", "http://localhost:5173", "http://localhost:4173"];
const TZ = "Europe/Paris";

/** Une demi-journée : jour de la semaine (1 = lundi … 7 = dimanche), heures de Paris. */
export type Plage = { jour: number; debut: string; fin: string };
/** Un moment jamais proposé, chaque semaine (l'entraînement du soir). */
export type Indispo = { nom: string; jours: number[]; debut: string; fin: string };
export type RdvConfig = {
  actif: boolean; plages: Plage[]; duree: number; delaiHeures: number; horizonJours: number;
  indispos: Indispo[];
  /** Fermés à la main : un jour (« 2027-01-12 ») ou une heure (« 2027-01-12T15:00 »). */
  fermes: string[];
  /** Heures ouvertes à la main, en dehors des plages de la semaine. */
  ouverts: string[];
};
/** Un appel prend une heure dans l'agenda, au moins. */
export const DUREE_MIN = 60;
const TOUS_LES_JOURS = [1, 2, 3, 4, 5, 6, 7];

export const RDV_DEFAUT: RdvConfig = {
  actif: false,
  plages: [{ jour: 2, debut: "14:00", fin: "18:00" }, { jour: 4, debut: "09:00", fin: "12:30" }],
  duree: DUREE_MIN,
  delaiHeures: 20,
  horizonJours: 14,
  indispos: [{ nom: "Entraînement", jours: TOUS_LES_JOURS, debut: "18:00", fin: "20:00" }],
  fermes: [],
  ouverts: [],
};

const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;
const minutes = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const MOMENT = /^\d{4}-\d{2}-\d{2}(T([01]\d|2[0-3]):[0-5]\d)?$/;
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Réglages lus dans le blob (tolérant), complétés par les valeurs par défaut. */
export function lireRdv(v: unknown): RdvConfig {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const plages = Array.isArray(o.plages)
    ? (o.plages as Record<string, unknown>[])
        .map((p) => ({ jour: Number(p?.jour), debut: String(p?.debut ?? ""), fin: String(p?.fin ?? "") }))
        .filter((p) => p.jour >= 1 && p.jour <= 7 && HEURE.test(p.debut) && HEURE.test(p.fin) && minutes(p.fin) > minutes(p.debut))
        .slice(0, 21)
    : RDV_DEFAUT.plages;
  // Pas encore réglé : l'entraînement. Une liste vide est un choix : aucun moment bloqué.
  const indispos = Array.isArray(o.indispos)
    ? (o.indispos as Record<string, unknown>[])
        .map((p) => ({
          nom: couper(String(p?.nom ?? "").trim(), 40) || "Pas disponible",
          jours: Array.isArray(p?.jours) ? [...new Set(p.jours.map(Number))].filter((j) => TOUS_LES_JOURS.includes(j)).sort() : [],
          debut: String(p?.debut ?? ""), fin: String(p?.fin ?? ""),
        }))
        .filter((p) => p.jours.length && HEURE.test(p.debut) && HEURE.test(p.fin) && minutes(p.fin) > minutes(p.debut))
        .slice(0, 10)
    : RDV_DEFAUT.indispos;
  const moments = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map(String))].filter((x) => MOMENT.test(x)).slice(-400) : []);
  const n = (x: unknown, d: number, min: number, max: number) => {
    const v = Math.round(Number(x));
    return Number.isFinite(v) && v >= min && v <= max ? v : d;
  };
  return {
    actif: o.actif === true,
    plages,
    duree: n(o.duree, DUREE_MIN, DUREE_MIN, 120),
    delaiHeures: n(o.delaiHeures, RDV_DEFAUT.delaiHeures, 0, 96),
    horizonJours: n(o.horizonJours, RDV_DEFAUT.horizonJours, 3, 60),
    indispos,
    fermes: moments(o.fermes),
    ouverts: moments(o.ouverts).filter((x) => x.length > 10),
  };
}

/**
 * Copie des trois listes de `rdvMarc`. L'appli iPhone d'avant le 2 janvier 2027 réécrit cette clé sans elles :
 * un toucher dans son ancien écran rouvrait les jours fermés et effaçait les moments bloqués.
 */
export const RDV_LISTES = "rdvListes";
/** Les réglages des visios lus dans le blob de l'agence. Une liste absente de `rdvMarc` vient de sa copie. */
export const reglageRdv = (s: Record<string, unknown>): RdvConfig =>
  lireRdv({ ...(s[RDV_LISTES] as object | null | undefined), ...(s[RDV_KEY] as object | null | undefined) });

/** Jour (AAAA-MM-JJ), jour de la semaine (1-7) et heure à Paris d'un instant. */
export function paris(d: Date): { jour: string; semaine: number; heure: string } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" })
      .formatToParts(d).map((x) => [x.type, x.value]),
  );
  const semaine = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(String(p.weekday)) + 1;
  return { jour: `${p.year}-${p.month}-${p.day}`, semaine, heure: `${p.hour}:${p.minute}` };
}

/** L'instant (ms) qui correspond à « jour heure » à Paris (heure d'été comprise). */
export function instantParis(jour: string, heure: string): number {
  const naif = Date.parse(`${jour}T${heure}:00Z`);
  // Décalage de Paris à cet instant : on corrige une fois, puis on revérifie (changement d'heure).
  let t = naif;
  for (let i = 0; i < 2; i++) {
    const p = paris(new Date(t));
    const vu = Date.parse(`${p.jour}T${p.heure}:00Z`);
    t += naif - vu;
  }
  return t;
}

function addDays(jour: string, n: number): string {
  const d = new Date(jour + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export type Occupe = { debut: number; fin: number };

/** Un évènement de Google Agenda, réduit à ce qui dit s'il occupe l'agenda. */
export type EvenementAgenda = {
  id?: string;
  status?: string;
  transparency?: string;
  eventType?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  attendees?: { self?: boolean; responseStatus?: string }[];
};

/**
 * Les moments occupés d'après la liste des évènements de l'agenda (events.list), avec les
 * règles de freeBusy : annulé, marqué « disponible », refusé par Marc ou simple lieu de
 * travail = libre. Une journée entière compte de minuit à minuit, heure de Paris, sauf une simple
 * échéance de l'app (`echeances`, leurs identifiants Google) : « Relancer X » à faire ce jour-là
 * fermait toute la journée, et la page n'avait plus que quatre jours ouverts sur deux semaines.
 */
export function occupeDepuisEvenements(items: readonly EvenementAgenda[] | null | undefined, echeances: ReadonlySet<string> = new Set()): Occupe[] {
  const out: Occupe[] = [];
  const instant = (x?: { date?: string; dateTime?: string }) =>
    x?.dateTime ? Date.parse(x.dateTime) : x?.date && /^\d{4}-\d{2}-\d{2}$/.test(x.date) ? instantParis(x.date, "00:00") : NaN;
  for (const e of items ?? []) {
    if (!e || e.status === "cancelled" || e.transparency === "transparent" || e.eventType === "workingLocation") continue;
    if (e.id && !e.start?.dateTime && echeances.has(e.id)) continue;
    if ((e.attendees ?? []).some((p) => p?.self && p.responseStatus === "declined")) continue;
    const debut = instant(e.start), fin = instant(e.end);
    if (Number.isFinite(debut) && Number.isFinite(fin) && fin > debut) out.push({ debut, fin });
  }
  return out;
}

/** Un rendez-vous du Planning de l'app (table `events`), réduit à ce qui occupe l'agenda. */
export type RdvApp = { date?: string | null; time?: string | null; type?: string | null; interne?: boolean | null; source?: string | null; who?: string | null; title?: string | null };
/** Un tournage ou un voyage prend la journée de Marc, même rangé en échéance (« Tournage reel Nova » l'est). */
const PREND_LA_JOURNEE = /(?<!\p{L})(tournage|shoot|voyage|d[ée]placement)/iu;
/**
 * Une journée entière qui ne prend pas celle de Marc : une échéance de l'app (« Tâche : … », « Poster pour… »), ou
 * la date d'un créateur (ce qu'il note dans son espace, « Absent » compris, sa publication, son voyage).
 */
export const estEcheance = (e: RdvApp): boolean =>
  e.interne === true || e.source === "creator" || (!!e.who?.trim() && (e.type === "collab" || e.type === "voyage")) ||
  (e.type === "deadline" && !PREND_LA_JOURNEE.test(e.title ?? ""));

/** Les moments occupés d'après le Planning de l'app : une heure par rendez-vous, la journée sans heure. */
export function occupeDepuisApp(evs: readonly RdvApp[]): Occupe[] {
  const out: Occupe[] = [];
  for (const e of evs) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date ?? "")) continue;
    const h = /^(\d{1,2})\s*[:hH]\s*(\d{2})?/.exec((e.time ?? "").trim());
    if (h && Number(h[1]) < 24) {
      const debut = instantParis(e.date!, `${h[1].padStart(2, "0")}:${h[2] ?? "00"}`);
      out.push({ debut, fin: debut + DUREE_MIN * 60_000 });
    } else if (!estEcheance(e)) {
      out.push({ debut: instantParis(e.date!, "00:00"), fin: instantParis(addDays(e.date!, 1), "00:00") });
    }
  }
  return out;
}

/** Un rendez-vous par heure au plus (demande de Gianni, 30 décembre 2026) : minutes entre deux débuts. */
export const ECART_MIN = 60;
export type Creneau = { jour: string; heure: string; debut: number };
/** Pourquoi une heure n'est pas proposée. `tot` : avant le délai demandé. */
export type EtatHeure = "libre" | "ferme" | "pris" | "indispo" | "ferie" | "tot";
export type Case = Creneau & { etat: EtatHeure; nom?: string };

/** Le moment bloqué chaque semaine que touche cet appel (« Entraînement »), ou null. */
export function indisponible(c: Pick<RdvConfig, "indispos">, jour: string, heure: string, duree = DUREE_MIN): Indispo | null {
  const semaine = new Date(`${jour}T12:00:00Z`).getUTCDay() || 7;
  const m = minutes(heure);
  return c.indispos.find((x) => x.jours.includes(semaine) && m < minutes(x.fin) && m + duree > minutes(x.debut)) ?? null;
}

/** Les heures montrées dans l'app pour ouvrir un créneau de plus : de 8 h à 21 h. */
const PREMIERE = 8, DERNIERE = 21;

/**
 * Chaque heure d'un jour et son état : les plages de la semaine, les heures ouvertes à la main, et les
 * heures pleines qu'on peut encore ouvrir. C'est la seule règle : la page publique propose les « libre »,
 * l'app montre tout. Ni deux créneaux, ni un créneau et un rendez-vous de l'agenda à moins de ECART_MIN
 * minutes l'un de l'autre (de début à début). Un moment bloqué gagne toujours sur une heure ouverte.
 */
export function heuresDuJour(c: RdvConfig, now: Date, occupe: readonly Occupe[], jour: string): Case[] {
  const semaine = new Date(`${jour}T12:00:00Z`).getUTCDay() || 7;
  const prevues = new Set<number>();
  for (const p of c.plages.filter((x) => x.jour === semaine)) {
    for (let m = minutes(p.debut); m + c.duree <= minutes(p.fin); m += Math.max(c.duree, ECART_MIN)) prevues.add(m);
  }
  const jourFerme = c.fermes.includes(jour) || !!jourFerie(jour);
  const ouverts = new Set(c.ouverts.filter((x) => x.startsWith(`${jour}T`)).map((x) => minutes(x.slice(11))));
  // Une heure ouverte à la main passe avant les plages, puis les heures pleines comblent les trous.
  const tous: number[] = [];
  const pleines = Array.from({ length: DERNIERE - PREMIERE + 1 }, (_, i) => (PREMIERE + i) * 60);
  for (const m of [...ouverts, ...prevues, ...pleines]) {
    if (m + c.duree <= 1440 && tous.every((x) => Math.abs(x - m) >= ECART_MIN)) tous.push(m);
  }
  const min = now.getTime() + c.delaiHeures * 3_600_000;
  return tous.sort((a, b) => a - b).map((m): Case => {
    const heure = hhmm(m), debut = instantParis(jour, heure), fin = debut + c.duree * 60_000;
    const bloque = indisponible(c, jour, heure, c.duree);
    // Une heure fermée le reste si la semaine glisse d'une demi-heure (15 h fermée, puis 14 h 30 et 15 h 30 proposées).
    const ferme = c.fermes.some((x) => x.startsWith(`${jour}T`) && Math.abs(minutes(x.slice(11)) - m) < ECART_MIN);
    const ouvert = ouverts.has(m) || (prevues.has(m) && !jourFerme && !ferme);
    const etat: EtatHeure = bloque ? "indispo"
      : occupe.some((o) => (o.debut < fin && o.fin > debut) || Math.abs(o.debut - debut) < ECART_MIN * 60_000) ? "pris"
        : debut < min ? "tot" : ouvert ? "libre" : jourFerie(jour) ? "ferie" : "ferme";
    return { jour, heure, debut, etat, ...(bloque ? { nom: bloque.nom } : {}) };
  });
}

/** Les jours qu'on peut réserver, d'aujourd'hui (Paris) à l'horizon. */
export function joursOuverts(c: RdvConfig, now: Date): string[] {
  const auj = paris(now).jour;
  return Array.from({ length: c.horizonJours + 1 }, (_, i) => addDays(auj, i));
}

/** Créneaux libres de `now + délai` à l'horizon, dans l'ordre. */
export function creneauxLibres(c: RdvConfig, now: Date, occupe: readonly Occupe[]): Creneau[] {
  return joursOuverts(c, now)
    .flatMap((jour) => heuresDuJour(c, now, occupe, jour))
    .filter((x) => x.etat === "libre")
    .map(({ jour, heure, debut }) => ({ jour, heure, debut }));
}

/** Ouvre ou ferme une heure. Les jours passés s'effacent au passage. */
export function basculerHeure(c: RdvConfig, now: Date, jour: string, heure: string, ouvrir: boolean): RdvConfig {
  const cle = `${jour}T${heure}`, auj = paris(now).jour;
  const garde = (l: string[]) => l.filter((x) => x !== cle && x.slice(0, 10) >= auj);
  const sans = { ...c, fermes: garde(c.fermes), ouverts: garde(c.ouverts) };
  const libre = (x: RdvConfig) => heuresDuJour(x, new Date(0), [], jour).some((h) => h.heure === heure && h.etat === "libre");
  if (ouvrir) return libre(sans) ? sans : { ...sans, ouverts: [...sans.ouverts, cle] };
  return libre(sans) ? { ...sans, fermes: [...sans.fermes, cle] } : sans;
}

/** Ferme un jour entier, ou lui rend ses heures de la semaine. */
export function basculerJour(c: RdvConfig, now: Date, jour: string, ouvrir: boolean): RdvConfig {
  const auj = paris(now).jour;
  const garde = (l: string[]) => l.filter((x) => x.slice(0, 10) !== jour && x.slice(0, 10) >= auj);
  return { ...c, fermes: ouvrir ? garde(c.fermes) : [...garde(c.fermes), jour], ouverts: garde(c.ouverts) };
}

export type Reservation = { jour: string; heure: string; nom: string; email: string; marque: string; message: string };

// Coupe sans casser d'emoji (couper, _shared/texteSur.ts) : le texte va en base (contact, tâche).
const propre = (v: unknown, max: number) => couper(String(v ?? "").replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim(), max);
// « * » refusé, comme dans _shared/siteLead.ts : dans un filtre ilike, PostgREST le lit comme un
// joker et rien ne peut l'échapper.
const EMAIL_RE = /^[^@\s<>"',;:*]{1,64}@[^@\s<>"',;:*]{1,190}\.[a-z]{2,24}$/i;

/** Demande de réservation lue et nettoyée, ou la raison du refus. `site` rempli = robot. */
export function lireReservation(body: unknown): { r: Reservation } | { robot: true } | { erreur: string } {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  if (propre(b.site, 200)) return { robot: true };
  const jour = propre(b.jour, 10), heure = propre(b.heure, 5);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(jour) || !HEURE.test(heure)) return { erreur: "creneau" };
  const email = propre(b.email, 254).toLowerCase();
  if (!EMAIL_RE.test(email)) return { erreur: "email" };
  const nom = propre(b.nom, 80);
  if (!nom) return { erreur: "nom" };
  const marque = propre(b.marque, 80);
  if (!marque) return { erreur: "marque" };
  return { r: { jour, heure, nom, email, marque, message: couper(String(b.message ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f<>]/g, " ").trim(), 1500) } };
}

/**
 * L'invitation Google envoyée à l'adresse saisie : titre et texte fixes. Rien de ce que le
 * visiteur a écrit (nom, marque, message) n'y figure : ces textes restent dans la tâche interne
 * et le mail à l'agence. Google ajoute lui-même le lien Meet à l'invitation.
 */
export const INVITATION_RDV = {
  titre: "Visio TTP Creators",
  texte: "Visio avec TTP Creators. Le lien Google Meet est dans cette invitation.",
} as const;
/** La même, quand la page a été lue en anglais. */
export const INVITATION_RDV_EN = {
  titre: "Video call with TTP Creators",
  texte: "Video call with TTP Creators. The Google Meet link is in this invitation.",
} as const;

const COMPTE_RE = /^[a-z0-9_](?:[a-z0-9_.]{0,28}[a-z0-9_])?$/;
/** Un compte Instagram lu dans un champ (« @nova », « instagram.com/nova »), sans @, ou "". */
export function compteInsta(v: unknown): string {
  const s = String(v ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^(www\.)?instagram\.com\//, "").replace(/^@/, "").replace(/[/?#].*$/, "");
  return COMPTE_RE.test(s) ? s : "";
}

/** Les comptes possibles d'un nom saisi (« Les Secrets de Nova » : lessecretsdenova, les.secrets.de.nova…), cherchés au scouting. */
export function comptesPossibles(nom: string): string[] {
  const brut = String(nom ?? "").trim();
  if (brut.startsWith("@")) return [compteInsta(brut)].filter(Boolean);
  const mots = brut.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const colle = mots.join("");
  // Trop court : « nova » tomberait sur quelqu'un d'autre.
  if (colle.length < 6) return [];
  return [...new Set([colle, mots.join("."), mots.join("_")])].filter((x) => COMPTE_RE.test(x));
}

// Lettres, chiffres, espaces, apostrophe, tiret et « & » : ni lien, ni adresse, ni mise en page.
const motTitre = (v: string, max: number) => couper(String(v ?? "").replace(/[^\p{L}\p{M}\p{N} '’&-]/gu, " ").replace(/\s+/g, " ").trim(), max);

/**
 * Le titre du rendez-vous dans l'agenda, qui dit avec qui Marc a rendez-vous (demande de Gianni,
 * 30 décembre 2026) : « Visio @compte (Prénom Nom) · TTP Creators », ou la marque sans compte connu.
 * Posé après l'invitation, sans nouveau mail : l'invitation garde son titre fixe. Le nom et la
 * marque viennent d'une page publique : réduits à des lettres et des chiffres, 40 caractères.
 */
export function titreRdv(o: { nom: string; marque: string; compte?: string }): string {
  const compte = compteInsta(o.compte) || (o.marque.trim().startsWith("@") ? compteInsta(o.marque) : "");
  const nom = motTitre(o.nom, 40);
  const marque = motTitre(o.marque, 40);
  const qui = compte ? `@${compte}` : marque || nom;
  if (!qui) return INVITATION_RDV.titre;
  return `Visio ${qui}${nom && nom.toLowerCase() !== qui.toLowerCase() ? ` (${nom})` : ""} · TTP Creators`;
}

/** Ce que le carnet de contacts a fait de l'adresse saisie : fiche existante (jamais modifiée), nouveau contact, ou rien (lecture ou écriture ratée). */
export type CarnetRdv =
  | { etat: "fiche"; marque: string; historique: string; sequenceEnCours: boolean }
  | { etat: "nouveau" }
  | { etat: "rate" };

/**
 * La tâche interne d'une réservation : titre et description. Rangée tout de suite avec les tâches terminées (Gianni,
 * 2 janvier 2027 : « une visio déjà dans l'agenda n'a pas besoin d'une tâche en plus »), elle garde la fiche du
 * contact et compte dans le tableau du lundi, sans rester des jours dans la to-do de Marc. L'adresse saisie n'est pas confirmée
 * par mail, donc une fiche existante n'est pas modifiée (la description dit quoi vérifier), et une
 * tâche « Visio : marque » déjà ouverte n'est jamais réécrite : la réservation fait alors sa propre
 * tâche « Réservation : marque » (`visioOuverte`).
 */
export function tacheRdv(o: { r: Reservation; duree: number; meet?: string; carnet: CarnetRdv; visioOuverte: boolean }): { text: string; descr: string } {
  const { r, carnet } = o;
  const marque = couper(r.marque, 80);
  const fiche = carnet.etat === "fiche"
    ? `Déjà au carnet (${carnet.marque || "sans marque"}) : fiche non modifiée, l'adresse n'a pas été confirmée par mail.${carnet.sequenceEnCours ? " Sa séquence de prospection continue : l'arrêter (sequence_contact) si c'est bien ce contact." : ""}`
    : carnet.etat === "nouveau"
      ? "Nouveau contact (ajouté au carnet, étiquette « Lead site »)."
      : "Contact pas ajouté au carnet (lecture ou écriture ratée) : à vérifier.";
  return {
    text: o.visioOuverte ? `Réservation : ${marque}` : `Visio : ${marque}`,
    descr: [
      `Visio réservée par ${r.nom} (${r.email}) pour le ${quandFr(r.jour, r.heure)} (${o.duree} min).`,
      o.meet ? `Lien Meet : ${o.meet}` : "",
      r.message ? `Son besoin : ${r.message}` : "",
      fiche,
      carnet.etat === "fiche" && carnet.historique ? `Historique :\n${carnet.historique}` : "",
      o.visioOuverte ? `Une tâche « Visio : ${marque} » était déjà ouverte : elle n'a pas été modifiée.` : "",
      "La visio en 5 points : ce qu'elle veut obtenir, où elle utilisera les vidéos et combien de temps, qui décide, notre proposition (sa page de vente sous les yeux), et le devis le jour même.",
    ].filter(Boolean).join("\n"),
  };
}

/** Le créneau demandé est-il toujours libre et dans les règles ? */
export function creneauOk(c: RdvConfig, now: Date, occupe: readonly Occupe[], jour: string, heure: string): boolean {
  return creneauxLibres(c, now, occupe).some((x) => x.jour === jour && x.heure === heure);
}

/** « mardi 24 novembre à 14:30 » */
export function quandFr(jour: string, heure: string): string {
  const d = new Date(jour + "T12:00:00Z").toLocaleDateString("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
  return `${d} à ${heure.replace(":", " h ")}`.replace(" h 00", " h");
}

/**
 * Message Telegram envoyé à Marc quand une visio est réservée : le jour, l'heure et la durée.
 * Aucun texte du visiteur (nom, marque, besoin), comme pour le push : la page est publique.
 */
export function texteTelegramRdv(jour: string, heure: string, duree: number): string {
  return `Visio réservée : ${quandFr(jour, heure)} (${duree} min). La fiche du contact est dans la to-do de l'app, avec les tâches terminées.`;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const uneLigne = (s: string) => s.replace(/[\r\n]+/g, " ").trim();

/**
 * Mail envoyé à la boîte de l'agence quand une visio est réservée : qui, quand, le lien Meet
 * et le message du contact. Tout ce que le visiteur a écrit est échappé, l'objet tient sur
 * une ligne.
 */
export function mailRdv(o: { nom: string; email: string; marque: string; message?: string; jour: string; heure: string; duree: number; meet?: string }): { subject: string; html: string } {
  const quand = quandFr(o.jour, o.heure);
  const html = [
    `<p><b>Visio réservée : ${esc(quand)} (${o.duree} min)</b></p>`,
    `<p>${esc(uneLigne(o.nom))}, ${esc(uneLigne(o.marque))}<br>${esc(uneLigne(o.email))}</p>`,
    o.meet ? `<p>Lien Meet : <a href="${esc(o.meet)}">${esc(o.meet)}</a></p>` : "",
    o.message ? `<p>Son message (écrit par le contact) :<br>${esc(o.message).replace(/\r?\n/g, "<br>")}</p>` : "",
    `<p style="color:#777;font-size:12px">Envoyé par la page de rendez-vous de TTP Suite. La fiche complète est dans la to-do de l'app, avec les tâches terminées ; le rendez-vous est dans Google Agenda.</p>`,
  ].filter(Boolean).join("");
  return { subject: `Visio réservée : ${uneLigne(o.marque).slice(0, 60)}, ${quand}`, html };
}
