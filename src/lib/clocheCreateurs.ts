import type { NotificationItem } from "@/components/ui/notifications";
import { buildDeepLink, creatorDeepLink } from "./deepLink";
import { changeText, champsModifies, type ActivityWhat } from "./activityEvents";
import { giftStatusMeta } from "./gifting";
import { lireObjectifs } from "./creatorPlus";
import { lireNouvelle, rangerNouvelles, type Nouvelle } from "./nouvelles";
import { titleCase } from "./utils";

/*
 * Tout ce qu'un créateur fait dans son espace arrive dans la cloche de l'agence (Marc, 2 janv.
 * 2027 : « que même si un créateur met un truc, que toutes les informations s'échangent bien »).
 * La notification du téléphone peut être coupée ou manquée : la cloche, elle, garde 7 jours.
 * Lu dans `activity_events`. Une nouvelle tâche, une nouvelle idée et un nouveau rendez-vous ont
 * déjà leur ligne (useNotifications.ts). Logique pure, testée par clocheCreateurs.test.ts.
 */
export type TraceCreateur = {
  id: string;
  updated_at: string;
  creator: string;
  object_type: string;
  object_id: string;
  object_title: string | null;
  what: string;
  excerpt: string | null;
  read_at: string | null;
};

export const COLONNES_TRACE = "id, updated_at, creator, object_type, object_id, object_title, what, excerpt, read_at";

/** Repères qui s'éteignent quand on ouvre l'objet ; les autres restent à lire jusqu'à ce qu'on les efface. */
const S_ETEINT = new Set(["todo", "idea", "brief", "document", "creator"]);
const vue = (view: string, item: string) => buildDeepLink({ open: "view", view, item });
const DEPOT: Record<string, string> = { facture: "Facture déposée", stats: "Captures de stats reçues", contenu: "Contenu reçu" };

type Ligne = { title: string; detail: string; page: string; link?: string };

function ligne(e: TraceCreateur): Ligne | null {
  const id = e.object_id;
  const nom = (e.object_title ?? "").trim();
  const precision = (e.excerpt ?? "").trim();
  switch (e.object_type) {
    case "document":
      return { title: DEPOT[precision.toLowerCase()] ?? "Document reçu", detail: nom, page: "documents", link: vue("documents", id) };
    case "creator":
      return { title: "Infos modifiées", detail: champsModifies([e.excerpt]).join(", "), page: "roster", link: creatorDeepLink(id) };
    case "todo":
      if (e.what === "new") return null;
      return { title: e.what === "done" ? "Tâche terminée" : "Du nouveau sur une tâche", detail: e.what === "done" ? nom : changeText(e.what as ActivityWhat, nom), page: "todo", link: vue("todo", id) };
    case "idea":
      if (e.what === "new") return null;
      return { title: "Du nouveau sur une idée", detail: changeText(e.what as ActivityWhat, nom), page: "ideas", link: vue("ideas", id) };
    case "brief":
      return { title: "Du nouveau sur un brief", detail: nom, page: "briefs", link: vue("briefs", id) };
    case "event":
      if (e.what === "deleted") return { title: "Rendez-vous annulé", detail: [nom, precision].filter(Boolean).join(" · "), page: "planning" };
      return { title: "Rendez-vous modifié", detail: [nom, precision].filter(Boolean).join(" · "), page: "planning", link: vue("planning", id) };
    case "gift":
      return { title: e.what === "new" ? "Cadeau reçu" : `Cadeau : ${giftStatusMeta(precision).label.toLowerCase()}`, detail: nom, page: "gifting", link: vue("gifting", id) };
    case "contact":
      return { title: e.what === "new" ? "Nouveau contact d'un créateur" : "Contact modifié", detail: nom, page: "contacts", link: vue("contacts", id) };
    case "post":
      return { title: e.what === "stats" ? "Chiffres d'un post reçus" : "Post publié", detail: nom, page: "collabs", link: vue("collabs", id) };
    case "roadmap":
      return { title: "Cadence du mois", detail: nom, page: "roster", link: creatorDeepLink(id) };
    default:
      return null;
  }
}

/** Plusieurs fichiers envoyés d'un coup (« Contenu MARQUE · 2 janv. (3) ») : une trace chacun, une seule ligne. */
const sansRang = (nom: string | null) => (nom ?? "").trim().replace(/ \(\d+\)$/, "");
const estLot = (e: TraceCreateur) => e.object_type === "document" && /^(contenu|stats)$/i.test((e.excerpt ?? "").trim());

/** Un rendez-vous déplacé puis annulé ne fait qu'une ligne : la dernière. */
const cleDe = (e: TraceCreateur) =>
  estLot(e) ? `document:${e.creator}:${e.excerpt}:${sansRang(e.object_title)}`
  : e.object_type === "event" || e.object_type === "roadmap" ? `${e.object_type}:${e.object_id}`
  : `${e.object_type}:${e.object_id}:${e.what}`;

/** Les lignes de la cloche, la plus récente d'abord. Un même objet changé deux fois n'en fait qu'une. */
export function lignesCreateurs(traces: readonly TraceCreateur[], quand: (iso: string) => string): NotificationItem[] {
  const vus = new Map<string, { item: NotificationItem; n: number }>();
  // Des chiffres envoyés avec leur capture : la ligne des chiffres suffit (les captures du mois gardent la leur).
  const chiffres = traces.filter((e) => e.object_type === "post" && e.what === "stats");
  const avecChiffres = (e: TraceCreateur) => chiffres.some((c) => c.creator === e.creator
    && (e.object_title ?? "").startsWith(`Stats ${(c.object_title ?? "").trim()} ·`)
    && Math.abs(Date.parse(c.updated_at) - Date.parse(e.updated_at)) < 600_000);
  const out: NotificationItem[] = [];
  for (const e of traces) {
    const lot = estLot(e);
    if (lot && avecChiffres(e)) continue;
    const cle = cleDe(e);
    const deja = vus.get(cle);
    if (deja) {
      if (lot) {
        deja.item.description = [titleCase(e.creator), sansRang(e.object_title), `${++deja.n} fichiers`].filter(Boolean).join(" · ");
        deja.item.read = deja.item.read && !!e.read_at;
      }
      continue;
    }
    const l = ligne(e);
    if (!l) continue;
    const item: NotificationItem = {
      // L'heure est dans l'id : effacer la ligne ne cache pas le prochain changement du même objet.
      id: `cre:${e.id}:${e.updated_at}`,
      title: l.title,
      description: [titleCase(e.creator), l.detail].filter(Boolean).join(" · "),
      time: quand(e.updated_at),
      kind: "creator",
      page: l.page,
      ...(l.link ? { link: l.link } : {}),
      ...(S_ETEINT.has(e.object_type) ? { read: !!e.read_at } : {}),
    };
    vus.set(cle, { item, n: 1 });
    out.push(item);
  }
  return out;
}

type Createur = { id: string; name: string };
const fiche = (creators: readonly Createur[], nom: string) => {
  const id = creators.find((c) => c.name.trim().toLowerCase() === nom.trim().toLowerCase())?.id;
  return id ? { link: creatorDeepLink(id) } : {};
};

/**
 * « Donner des nouvelles » : une ligne par créateur, son dernier mot, tant que l'agence n'a pas répondu. Une absence a
 * déjà sa ligne (elle arrive au planning) : `rendezVous`, ceux qu'il vient de poser.
 */
export function lignesNouvelles(messages: readonly Nouvelle[], creators: readonly Createur[], rendezVous: readonly { who: string | null; created_at: string | null }[], quand: (iso: string) => string): NotificationItem[] {
  const auPlanning = (n: Nouvelle) => lireNouvelle(n.body).etat === "absent" && rendezVous.some((e) =>
    (e.who ?? "").trim().toLowerCase() === (n.creator ?? "").trim().toLowerCase() && Math.abs(Date.parse(e.created_at ?? "") - Date.parse(n.created_at)) < 120_000);
  return rangerNouvelles(messages).filter((f) => !auPlanning(f.derniere)).map((f) => ({
    id: `nouv:${f.derniere.id}`,
    title: f.attend ? "Un créateur attend ta réponse" : "Nouvelles d'un créateur",
    description: `${titleCase(f.creator)} · ${f.derniere.body.replace(/\s+/g, " ").slice(0, 120)}`,
    time: quand(f.derniere.created_at),
    kind: "creator",
    page: "roster",
    ...fiche(creators, f.creator),
  }));
}

/** L'avis du trimestre sur l'agence, pour les fondateurs seulement (c'est ce que le créateur a lu avant de noter). */
export function lignesAvis(creators: readonly (Createur & { objectifs?: unknown })[], depuis: string, quand: (iso: string) => string): NotificationItem[] {
  return creators.flatMap((c) => Object.entries(lireObjectifs(c.objectifs).avis ?? {})
    .filter(([, a]) => typeof a?.at === "string" && a.at >= depuis)
    .map(([t, a]): NotificationItem => ({
      id: `avis:${c.id}:${t}`,
      title: "Avis sur l'agence",
      description: [titleCase(c.name), `${a.note} sur 5`, a.commentaire ? `« ${a.commentaire.replace(/\s+/g, " ").slice(0, 100)} »` : ""].filter(Boolean).join(" · "),
      time: quand(a.at),
      kind: "creator",
      page: "roster",
      link: creatorDeepLink(c.id),
    })));
}
