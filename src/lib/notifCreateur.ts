/*
 * Le centre de notifications d'un créateur (Marc, 30/12/2026). Logique PURE, testée par
 * notifCreateur.test.ts ; l'affichage est dans components/cloche-createur.tsx.
 *
 * Rien de neuf n'est lu en base pour lui : tout vient de ce que son espace a déjà chargé, donc de
 * ce que ses droits lui laissent voir (ses tâches, ses briefs, ses documents, ses versements).
 * Une ligne = un objet : dix changements sur une tâche ne font pas dix notifications.
 */
import { buildDeepLink } from "./deepLink";
import { activityKey, type ActivityEvent } from "./activityEvents";
import { toISODate } from "./dates";
import type { Vars } from "./i18n";

export type GenreCreateur = "tache" | "idee" | "brief" | "mail" | "document" | "versement" | "rdv";

export type NotifCreateur = {
  /** Stable (contenu, pas position) : « lu » est retenu sur cet identifiant. */
  id: string;
  genre: GenreCreateur;
  titre: string;
  texte: string;
  /** Moment, pour le tri et l'affichage (date seule permise). "" : sans moment. */
  quand: string;
  lien: string;
  /** Repère « nouveau » de la base à marquer lu avec la ligne. */
  repere?: { type: string; id: string };
};

type Repere = Pick<ActivityEvent, "object_type" | "object_id" | "object_title" | "what" | "excerpt" | "updated_at">;
export type SourcesCreateur = {
  t: (fr: string, vars?: Vars) => string;
  /** AAAA-MM-JJ, heure de l'appareil. */
  aujourdhui: string;
  reperes: readonly Repere[];
  /** Fils de mail qui ont bougé depuis qu'il les a ouverts. */
  mails: readonly string[];
  documents: readonly { id: string; name: string; path: string | null; created_at: string | null }[];
  /** `amount` : le montant déjà écrit pour l'écran. */
  versements: readonly { date: string; amount: string }[];
  rendezVous: readonly { id: string; date: string | null; time: string | null; title: string | null }[];
};

/** Ses documents et ses versements restent dans la liste deux semaines. */
const JOURS = 14;

const plusJours = (iso: string, n: number): string => {
  const [a, m, j] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, j + n)).toISOString().slice(0, 10);
};

/** Ce qui vient de changer, dans les mots du créateur. `null` : rien qui le concerne. */
function duRepere(r: Repere, t: SourcesCreateur["t"]): Pick<NotifCreateur, "genre" | "titre" | "lien"> | null {
  const mot = r.what === "progress" || r.what === "note";
  switch (r.object_type) {
    case "todo":
      return {
        genre: "tache",
        titre: r.what === "new" ? t("Nouvelle tâche") : mot ? t("Nouveau message") : r.what === "subtask" ? t("Nouvelle sous-tâche") : t("Tâche modifiée"),
        lien: buildDeepLink({ open: "cs-tab", tab: "todo", item: r.object_id }),
      };
    case "idea":
      return {
        genre: "idee",
        titre: r.what === "new" ? t("Nouvelle idée") : mot ? t("Nouveau message") : t("Idée modifiée"),
        lien: buildDeepLink({ open: "cs-tab", tab: "ideas", item: r.object_id }),
      };
    case "brief":
      return {
        genre: "brief",
        titre: r.what === "new" ? t("Nouveau brief") : t("Brief modifié"),
        lien: buildDeepLink({ open: "cs-tab", tab: "missions", item: r.object_id }),
      };
    case "mail":
      return { genre: "mail", titre: mot ? t("Nouveau message") : t("Du nouveau sur un échange"), lien: buildDeepLink({ open: "cs-mails", thread: r.object_id }) };
    default:
      return null;
  }
}

/** Les notifications d'un créateur, la plus récente d'abord. */
export function notifsCreateur(s: SourcesCreateur): NotifCreateur[] {
  const { t } = s;
  const out: NotifCreateur[] = [];
  const vus = new Set<string>();
  for (const r of [...s.reperes].sort((a, b) => b.updated_at.localeCompare(a.updated_at))) {
    const cle = activityKey(r.object_type, r.object_id);
    if (vus.has(cle)) continue;
    const d = duRepere(r, t);
    if (!d) continue;
    vus.add(cle);
    out.push({ ...d, id: `cs:${cle}:${r.updated_at}`, texte: (r.object_title ?? r.excerpt ?? "").trim(), quand: r.updated_at, repere: { type: r.object_type, id: r.object_id } });
  }
  // Mails : les fils sans repère de l'agence tiennent sur une seule ligne (leur titre n'est pas connu ici).
  const fils = s.mails.filter((id) => !vus.has(activityKey("mail", id)));
  if (fils.length) {
    out.push({
      id: `cs:mails:${[...fils].sort().join(",").slice(0, 200)}`,
      genre: "mail",
      titre: fils.length > 1 ? t("{n} échanges à lire", { n: fils.length }) : t("Un échange à lire"),
      texte: t("Dans ta boîte mail"),
      quand: "",
      lien: buildDeepLink({ open: "cs-mails", ...(fils.length === 1 ? { thread: fils[0] } : {}) }),
    });
  }
  const depuis = plusJours(s.aujourdhui, -JOURS);
  for (const d of s.documents) {
    // Ce qu'il a déposé lui-même n'est pas une nouvelle pour lui.
    if (!d.created_at || toISODate(d.created_at) < depuis || (d.path ?? "").startsWith("creator-uploads/")) continue;
    out.push({ id: `cs:doc:${d.id}`, genre: "document", titre: t("Nouveau document"), texte: d.name, quand: d.created_at, lien: buildDeepLink({ open: "cs-tab", tab: "documents", item: d.id }) });
  }
  for (const v of s.versements) {
    const jour = toISODate(v.date);
    if (!jour || jour < depuis || jour > s.aujourdhui) continue;
    out.push({ id: `cs:versement:${jour}:${v.amount}`, genre: "versement", titre: t("Versement envoyé"), texte: v.amount, quand: jour, lien: buildDeepLink({ open: "cs-tab", tab: "gains" }) });
  }
  const demain = plusJours(s.aujourdhui, 1);
  for (const e of s.rendezVous) {
    const jour = toISODate(e.date ?? "");
    if (jour !== s.aujourdhui && jour !== demain) continue;
    out.push({
      id: `cs:rdv:${e.id}:${jour}`,
      genre: "rdv",
      titre: jour === demain ? t("Rendez-vous demain") : t("Rendez-vous aujourd'hui"),
      texte: [(e.title ?? "").trim(), (e.time ?? "").trim()].filter(Boolean).join(" · "),
      quand: "",
      lien: buildDeepLink({ open: "cs-tab", tab: "planning", item: e.id }),
    });
  }
  // Sans moment (mails, rendez-vous) : en tête, c'est maintenant que ça compte.
  return out.sort((a, b) => (a.quand === "" ? "9" : a.quand).localeCompare(b.quand === "" ? "9" : b.quand) * -1);
}
