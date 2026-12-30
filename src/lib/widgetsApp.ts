import { addDaysISO, eventISO, eventTypeLabel, parseTime, localISO, type AujBrief, type AujEvent, type AujTodo } from "./aujourdhui";
import { colKey } from "./briefStatus";
import { creatorStage, type Mission } from "./creatorMissions";
import type { RealGains } from "./creatorGains";
import { gainsSummary, invoiceTone, type GainInvoice } from "./creatorGains";
import { toISODate } from "./dates";
import { buildDeepLink } from "./deepLink";
import { formatEuro } from "./money";
import { pourToi } from "./todoVisibility";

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
  /** null : compte sans accès à l'argent (membre), ou rien à montrer. `verse` : jour du dernier versement. */
  argent: { valeur: string; ligne: string; detail: string; ton: "retard" | "ok" | ""; verse?: string } | null;
  /** null : chiffre inconnu (lecture ratée), ou réservé aux fondateurs (accords). */
  compteurs: { mails: number | null; valider: number | null; accords: number | null; taches: number };
  publier: MissionWidget | null;
  missions: MissionWidget[];
  nbMissions: number;
  taches: { id: string; texte: string; jour: string | null }[];
  nbTaches: number;
};
export type MissionWidget = { id: string; titre: string; detail: string; jour: string | null; url: string };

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

/** Rendez-vous d'aujourd'hui et de demain, dans l'ordre. `t` : côté créateur, dans sa langue et sur son planning. */
function rdvDe(events: readonly Omit<AujEvent, "who">[], now: Date, t?: T): EtatWidgets["rdv"] {
  const jour = localISO(now);
  const fin = addDaysISO(jour, 1);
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
    .slice(0, 8);
}

const VIDE = { v: 1, rdv: [], argent: null, publier: null, missions: [], nbMissions: 0 } as const;

export function etatAgence(x: {
  todos: readonly AujTodo[];
  events: readonly AujEvent[];
  briefs: readonly Pick<AujBrief, "status">[] | null;
  /** null : pas fondateur (l'argent ne sort jamais de la page Facturation pour un membre). */
  invoices: readonly GainInvoice[] | null;
  mails: number | null;
  accords: number | null;
  now: Date;
}): EtatWidgets {
  const jour = localISO(x.now);
  const taches = tachesDe(x.todos);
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
const ETAPES_COURTES: Record<string, string> = { "0": "Contenu à envoyer", "1": "En validation", "2": "Validé" };

export function etatCreateur(x: {
  lang: "fr" | "en";
  missions: readonly Mission[];
  todos: readonly (TacheLue & { source?: string | null; pour_createur?: boolean | null })[];
  events: readonly Omit<AujEvent, "who">[];
  gains: Pick<RealGains, "coming" | "lines"> | null;
  now: Date;
  t: T;
}): EtatWidgets {
  const jour = localISO(x.now);
  const taches = tachesDe(x.todos.filter(pourToi));
  const enCours = x.missions.filter((m) => !m.done && creatorStage(m) < 3);
  const lignes = enCours
    .map((m) => ({ m, stage: creatorStage(m), jour: toISODate(m.brief?.due) || null }))
    .sort((a, b) => (a.jour ?? "9999").localeCompare(b.jour ?? "9999"));
  const vue = (l: (typeof lignes)[number], textes: Record<string, string>): MissionWidget => ({
    id: l.m.id,
    titre: titreMission(l.m),
    detail: x.t(textes[l.stage] ?? ETAPES[l.stage]),
    jour: l.jour,
    url: buildDeepLink({ open: "cs-tab", tab: "missions" }),
  });
  const prochaine = lignes.find((l) => l.stage >= 0 && l.jour && l.jour >= jour);

  let argent: EtatWidgets["argent"] = null;
  if (x.gains) {
    const verses = x.gains.lines.filter((l) => l.status === "verse" && l.date);
    const duMois = verses.filter((l) => toISODate(l.date).slice(0, 7) === jour.slice(0, 7));
    const total = duMois.reduce((s, l) => s + l.amount, 0);
    const mois = x.now.toLocaleDateString(x.lang === "en" ? "en-GB" : "fr-FR", { month: "long" });
    argent = total > 0 || x.gains.coming <= 0
      ? { valeur: formatEuro(Math.round(total)), ligne: x.t("En {mois}", { mois }), detail: "", ton: total > 0 ? "ok" : "", ...(total > 0 ? { verse: duMois.map((l) => toISODate(l.date)).sort().at(-1) } : {}) }
      : { valeur: formatEuro(Math.round(x.gains.coming)), ligne: x.t("À venir"), detail: "", ton: "" };
  }
  return {
    ...VIDE,
    role: "createur",
    lang: x.lang,
    rdv: rdvDe(x.events, x.now, x.t),
    argent,
    compteurs: { mails: null, valider: null, accords: null, taches: taches.filter((t) => t.jour && t.jour <= jour).length },
    publier: prochaine ? vue(prochaine, ETAPES_COURTES) : null,
    missions: lignes.slice(0, 4).map((l) => vue(l, ETAPES)),
    nbMissions: enCours.length,
    taches: taches.slice(0, 6),
    nbTaches: taches.length,
  };
}
