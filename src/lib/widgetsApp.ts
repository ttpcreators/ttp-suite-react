import { addDaysISO, eventISO, eventTypeLabel, parseTime, localISO, type AujBrief, type AujEvent, type AujTodo } from "./aujourdhui";
import { resultatsMois } from "./apporteurs";
import { colKey } from "./briefStatus";
import { cachetAmount } from "./collabLinks";
import { collabsParEtape, ETAPES_REFONTE } from "./collabs";
import { degrade, teintes } from "./couleurPrincipale";
import { creatorStage, type Mission } from "./creatorMissions";
import type { RealGains } from "./creatorGains";
import { gainsSummary, invoiceTone, type GainInvoice } from "./creatorGains";
import { toISODate } from "./dates";
import { buildDeepLink } from "./deepLink";
import type { MailsPourToi } from "./mailsPourToi";
import { formatEuro } from "./money";
import { publicationEcheances, type PubliCollab } from "./planningEcheances";
import { estAAlfred, tacheDuCreateur, type AvecResponsable } from "./todoResponsable";
import { evenementInterne, pourToi } from "./todoVisibility";

/**
 * Ce que montrent les widgets de l'app iPhone (logique PURE). L'app écrit cet état, le widget le
 * dessine (`ios/App/TTPWidgets/Etat.swift`, mêmes noms de champs). Il ne contient aucune durée :
 * « Dans 49 min » ou « Demain » se calculent dans le widget, à l'heure de l'affichage.
 */
export type EtatWidgets = {
  v: 1;
  role: "agence" | "createur";
  lang: "fr" | "en";
  /** `genre` : le type (« call », « shoot »), qui choisit l'icône sur l'écran verrouillé. */
  rdv: { id: string; titre: string; detail: string; debut: number; journee: boolean; url: string; genre?: string }[];
  /**
   * null : compte sans accès à l'argent (membre), ou rien à montrer. `verse` : jour du dernier
   * versement. `suite` : ce qui arrive encore à un créateur, quand son mois est déjà affiché.
   * `echeance` : jour prévu du prochain paiement, tant que rien n'est versé ce mois.
   */
  argent: { valeur: string; ligne: string; detail: string; ton: "retard" | "ok" | ""; verse?: string; suite?: string; echeance?: string } | null;
  /**
   * null : chiffre inconnu (lecture ratée), ou réservé aux fondateurs (accords). Créateur :
   * `envoyer`, ses contenus à rendre ; `publier`, ceux que la marque a validés.
   */
  compteurs: { mails: number | null; valider: number | null; accords: number | null; taches: number; envoyer?: number; publier?: number };
  /** Créateur : sa prochaine échéance datée, à rendre ou à publier. */
  publier: MissionWidget | null;
  missions: MissionWidget[];
  nbMissions: number;
  taches: { id: string; texte: string; jour: string | null }[];
  nbTaches: number;
  /** Ce qui tombe chaque jour : le type d'un rendez-vous, « publication », « rendu » ou « tache ». */
  semaine: { jour: string; genres: string[] }[];
  /** Fondateurs : le signé du mois face à sa cible. */
  objectif: { mois: string; signe: string; cible: string; part: number } | null;
  /** Agence : collabs en cours par grande étape (contrat, brief, contenu, publication, facture). */
  etapes: number[] | null;
  /** Mails partis sur 30 et 7 jours (à deux personnes : deux) ; créateur : ceux envoyés pour lui. */
  envoyes: { mois: number; semaine: number } | null;
  couleur: { clair: string[]; sombre: string[] } | null;
};
/** `etape` : la dernière faite (`creatorStage`), de -1 (en signature) à 4 (payé). */
export type MissionWidget = { id: string; titre: string; detail: string; jour: string | null; url: string; etape: number };
/** Une collab, telle que les widgets de l'agence la lisent. */
export type CollabWidget = PubliCollab & { cachet?: string | null; created_at?: string | null };

type T = (fr: string, vars?: Record<string, string | number>) => string;
type TacheLue = { id: string; text: string; due: string | null; done: boolean; status?: string | null };

const couper = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const propre = (s: string | null | undefined) => {
  const v = String(s ?? "").replace(/\s+/g, " ").trim();
  return v === "—" ? "" : v;
};
const ouverte = (t: TacheLue) => !t.done && t.status !== "Fait";

/** Tâches ouvertes, la plus urgente d'abord, celles sans date à la fin. */
function tachesDe(todos: readonly TacheLue[]) {
  return todos
    .filter((t) => ouverte(t) && propre(t.text))
    .map((t) => ({ id: t.id, texte: couper(propre(t.text), 70), jour: toISODate(t.due) || null }))
    .sort((a, b) => (a.jour ?? "9999").localeCompare(b.jour ?? "9999"));
}

/** Rendez-vous des sept prochains jours, dans l'ordre. `t` : côté créateur, dans sa langue et sur son planning. */
function rdvDe(events: readonly Omit<AujEvent, "who">[], now: Date, t?: T): EtatWidgets["rdv"] {
  const jour = localISO(now);
  const fin = addDaysISO(jour, 6);
  return events
    .flatMap((e) => {
      const iso = eventISO({ who: null, ...e }, now);
      if (!iso || iso < jour || iso > fin) return [];
      const min = parseTime(e.time);
      const [a, m, d] = iso.split("-").map(Number);
      const type = t ? t(eventTypeLabel(e.type)) : eventTypeLabel(e.type);
      return [{
        id: e.id,
        titre: couper(propre(e.title) || type, 60),
        detail: propre(e.title) ? type : "",
        debut: new Date(a, m - 1, d, 0, min ?? 0).getTime(),
        journee: min == null,
        url: buildDeepLink(t ? { open: "cs-tab", tab: "planning", item: e.id } : { open: "view", view: "planning", item: e.id }),
        ...(e.type ? { genre: e.type } : {}),
      }];
    })
    .sort((a, b) => a.debut - b.debut || Number(b.journee) - Number(a.journee))
    .slice(0, 12);
}

/**
 * Deux semaines, pour que le widget en montre toujours une entière quand l'app n'a pas été ouverte
 * depuis quelques jours. Une tâche en retard compte pour aujourd'hui, comme un contenu pas encore
 * rendu ; un rendez-vous recopié d'une tâche (« Tâche : … ») ne compte pas deux fois.
 */
function semaineDe(now: Date, events: readonly Omit<AujEvent, "who">[], dates: readonly { jour: string; genre: string }[], taches: readonly { jour: string | null }[]): EtatWidgets["semaine"] {
  const jour = localISO(now);
  const tout = [
    ...events.filter((e) => !evenementInterne(e)).sort((a, b) => (parseTime(a.time) ?? -1) - (parseTime(b.time) ?? -1))
      .map((e) => ({ jour: eventISO({ who: null, ...e }, now) ?? "", genre: e.type || "event" })),
    ...dates,
    ...taches.flatMap((x) => (x.jour ? [{ jour: x.jour < jour ? jour : x.jour, genre: "tache" }] : [])),
  ];
  return Array.from({ length: 14 }, (_, i) => addDaysISO(jour, i)).map((j) => ({ jour: j, genres: tout.filter((x) => x.jour === j).map((x) => x.genre) }));
}

/** La couleur principale choisie dans l'app, en clair et en sombre : l'accent, le texte posé dessus, les deux bouts de la jauge. */
export function couleurWidgets(choix: string): EtatWidgets["couleur"] {
  const une = (theme: "studio" | "noir") => {
    const c = teintes(choix, theme);
    if (!c) return null;
    const [ombre, , lumiere] = degrade(c.fond, theme);
    return [c.fond, c.sur, ombre, lumiere];
  };
  const clair = une("studio");
  const sombre = une("noir");
  return clair && sombre ? { clair, sombre } : null;
}

const VIDE = { v: 1, rdv: [], argent: null, publier: null, missions: [], nbMissions: 0, objectif: null, etapes: null, envoyes: null } as const;

export function etatAgence(x: {
  todos: readonly (AujTodo & AvecResponsable)[];
  /** Le compte connecté : ses tâches et les libres, jamais celles confiées à quelqu'un d'autre. */
  moi: string | null;
  events: readonly AujEvent[];
  briefs: readonly Pick<AujBrief, "status">[] | null;
  /** null : pas fondateur (l'argent ne sort jamais de la page Facturation pour un membre). */
  invoices: readonly GainInvoice[] | null;
  mails: number | null;
  accords: number | null;
  /** null : lecture ratée. */
  collabs: readonly CollabWidget[] | null;
  envoyes: EtatWidgets["envoyes"];
  /** `couleurChoisie()` : « » pour le bleu. */
  couleur: string;
  now: Date;
}): EtatWidgets {
  const jour = localISO(x.now);
  const taches = tachesDe(x.todos.filter((t) => !tacheDuCreateur(t) && !estAAlfred(t) && (!x.moi || !t.assignee || t.assignee === x.moi)));
  let argent: EtatWidgets["argent"] = null;
  if (x.invoices) {
    const dues = x.invoices.filter((i) => ["wait", "late"].includes(invoiceTone(i, x.now).tone));
    const retard = dues.filter((i) => invoiceTone(i, x.now).tone === "late").length;
    argent = {
      valeur: formatEuro(Math.round(gainsSummary([...x.invoices], x.now).toReceive)),
      ligne: dues.length === 0 ? "Aucune facture" : `${dues.length} facture${dues.length > 1 ? "s" : ""}`,
      detail: retard ? `${retard} en retard` : "",
      ton: retard ? "retard" : "",
    };
  }
  // Même calcul que la carte « Signé en décembre » de l'accueil, réservé ici aux fondateurs.
  const mois = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(x.now).slice(0, 7);
  const signe = x.invoices && x.collabs ? resultatsMois(x.collabs.map((c) => ({ id: c.id, brand: c.brand, ht: cachetAmount(c.cachet), created_at: c.created_at ?? null, status: c.status })), null, mois) : null;
  const parEtape = x.collabs && collabsParEtape([...x.collabs]);
  return {
    ...VIDE,
    role: "agence",
    lang: "fr",
    rdv: rdvDe(x.events, x.now),
    argent,
    compteurs: {
      mails: x.mails,
      valider: x.briefs ? x.briefs.filter((b) => colKey(b.status) === "valider").length : null,
      accords: x.accords,
      taches: taches.filter((t) => t.jour && t.jour <= jour).length,
    },
    missions: [],
    taches: taches.slice(0, 6),
    nbTaches: taches.length,
    semaine: semaineDe(x.now, x.events, publicationEcheances(x.collabs ?? []).map((p) => ({ jour: p.date, genre: "publication" })), taches),
    objectif: signe?.cible
      ? {
          mois: new Date(`${mois}-15T12:00:00`).toLocaleDateString("fr-FR", { month: "long" }),
          signe: formatEuro(signe.signeHt),
          cible: formatEuro(signe.cible),
          part: signe.signeHt / signe.cible,
        }
      : null,
    etapes: parEtape ? ETAPES_REFONTE.map((e) => parEtape[e.key]) : null,
    envoyes: x.envoyes,
    couleur: couleurWidgets(x.couleur),
  };
}

/** « Reel Nordik » : le titre court et la marque, sans la répéter. */
export function titreMission(m: Pick<Mission, "title" | "brand">): string {
  const marque = propre(m.brand);
  const titre = propre(m.title);
  if (!titre || titre.length > 26) return couper(marque || titre || "—", 60);
  return !marque || titre.toLowerCase().includes(marque.toLowerCase()) ? titre : couper(`${titre} ${marque}`, 60);
}

/** Où en est la mission, en mots du créateur (étapes de `creatorStage`). */
const ETAPES: Record<string, string> = {
  "-1": "Signature en cours",
  "0": "Brief reçu · contenu à envoyer",
  "1": "Contenu envoyé · en validation",
  "2": "Validé · à publier",
  "3": "Publié",
  "4": "Payé",
};
/** Version courte, pour le petit widget et l'écran verrouillé. */
const ETAPES_COURTES: Record<string, string> = { "0": "Brief reçu", "1": "En validation", "2": "Validé" };

/** À jour égal ou sans date : ce qu'il peut publier, puis ce qu'il doit rendre, puis ce qui attend quelqu'un d'autre. */
const PRESSE: Record<string, number> = { "2": 0, "0": 1, "1": 2, "-1": 3 };

export function etatCreateur(x: {
  lang: "fr" | "en";
  missions: readonly Mission[];
  todos: readonly (TacheLue & { source?: string | null; pour_createur?: boolean | null })[];
  events: readonly Omit<AujEvent, "who">[];
  gains: Pick<RealGains, "coming" | "lines"> | null;
  /** Mails envoyés pour lui ; null : trop peu pour en parler. */
  mails: MailsPourToi | null;
  couleur: string;
  now: Date;
  t: T;
}): EtatWidgets {
  const jour = localISO(x.now);
  const taches = tachesDe(x.todos.filter(pourToi));
  const enCours = x.missions.filter((m) => !m.done && creatorStage(m) < 3);
  const lignes = enCours
    .map((m) => {
      const stage = creatorStage(m);
      // Le jour qui compte : rendre le contenu tant qu'il n'est pas envoyé, puis le publier.
      return { m, stage, jour: (stage <= 0 ? toISODate(m.brief?.due) : m.publication) || null };
    })
    .sort((a, b) => (a.jour ?? "9999").localeCompare(b.jour ?? "9999") || PRESSE[a.stage] - PRESSE[b.stage]);
  const vue = (l: (typeof lignes)[number], textes: Record<string, string>): MissionWidget => ({
    id: l.m.id,
    titre: titreMission(l.m),
    detail: x.t(textes[l.stage] ?? ETAPES[l.stage]),
    jour: l.jour,
    url: buildDeepLink({ open: "cs-tab", tab: "missions" }),
    etape: l.stage,
  });
  const prochaine = lignes.find((l) => l.stage >= 0 && l.jour && l.jour >= jour);

  let argent: EtatWidgets["argent"] = null;
  if (x.gains) {
    const verses = x.gains.lines.filter((l) => l.status === "verse" && l.date);
    const duMois = verses.filter((l) => toISODate(l.date).slice(0, 7) === jour.slice(0, 7));
    const total = duMois.reduce((s, l) => s + l.amount, 0);
    const mois = x.now.toLocaleDateString(x.lang === "en" ? "en-GB" : "fr-FR", { month: "long" });
    const echeance = x.gains.lines.filter((l) => l.status === "avenir").map((l) => toISODate(l.date)).filter((d) => d >= jour).sort()[0];
    argent = total > 0 || x.gains.coming <= 0
      ? { valeur: formatEuro(Math.round(total)), ligne: x.t("En {mois}", { mois }), detail: "", ton: total > 0 ? "ok" : "", suite: formatEuro(Math.round(x.gains.coming)), ...(total > 0 ? { verse: duMois.map((l) => toISODate(l.date)).sort().at(-1) } : {}) }
      : { valeur: formatEuro(Math.round(x.gains.coming)), ligne: x.t("À venir"), detail: "", ton: "", ...(echeance ? { echeance } : {}) };
  }
  return {
    ...VIDE,
    role: "createur",
    lang: x.lang,
    rdv: rdvDe(x.events, x.now, x.t),
    argent,
    compteurs: {
      mails: null,
      valider: null,
      accords: null,
      taches: taches.filter((t) => t.jour && t.jour <= jour).length,
      envoyer: lignes.filter((l) => l.stage === 0).length,
      publier: lignes.filter((l) => l.stage === 2).length,
    },
    publier: prochaine ? vue(prochaine, ETAPES_COURTES) : null,
    missions: lignes.slice(0, 4).map((l) => vue(l, ETAPES)),
    nbMissions: enCours.length,
    taches: taches.slice(0, 6),
    nbTaches: taches.length,
    semaine: semaineDe(x.now, x.events, lignes.flatMap((l) => (l.jour ? [{ jour: l.jour < jour ? jour : l.jour, genre: l.stage <= 0 ? "rendu" : "publication" }] : [])), taches),
    envoyes: x.mails && { mois: x.mails.j30.mails, semaine: x.mails.j7.mails },
    couleur: couleurWidgets(x.couleur),
  };
}
