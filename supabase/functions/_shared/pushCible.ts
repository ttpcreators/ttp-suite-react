// ============================================================================
// _shared/pushCible.ts : ce qu'ouvre une notification entre un créateur et l'agence.
// Règle (Marc, 29 décembre 2026) : toucher une notification mène pile sur ce qu'elle annonce.
// L'app donne l'objet (`item`, dont la page se déduit du type) ou, quand le type ne suffit pas,
// la page et son objet (`page` + `cible` : un post publié mène à sa collab). Code PUR, testé par
// src/lib/pushCible.test.ts.
// ============================================================================
import { creatorPushUrl, deepLinkUrl } from "./pushPayload.ts";

export type CibleRecue = { kind?: unknown; item?: unknown; page?: unknown; cible?: unknown };

const texte = (v: unknown) => String(v ?? "").trim();

/** Pages que l'app peut demander elle-même (miroir de PageNotif, src/lib/push.ts). */
const PAGES_AGENCE = new Set(["collabs", "planning", "gifting"]);
const PAGES_CREATEUR: Record<string, string> = { collabs: "missions", planning: "planning" };

const VUES: Record<string, string> = {
  tache: "todo", "tache-maj": "todo", "tache-faite": "todo", "tache-supprimee": "todo",
  idee: "ideas", "idee-maj": "ideas", "brief-maj": "briefs", evenement: "planning", facture: "documents",
};
/** Types qui n'ont leur page qu'avec l'objet ; sans lui, la fiche du créateur en dit plus. */
const VUES_AVEC_ITEM: Record<string, string> = { contenu: "documents", stats: "documents", gift: "gifting", contact: "contacts", mail: "mails" };

/** Page de l'agence pour l'action d'un créateur ; `vue` vide : la fiche du créateur. */
export function cibleAgence(c: CibleRecue): { vue: string; item: string } {
  const page = texte(c.page);
  const cible = texte(c.cible);
  if (PAGES_AGENCE.has(page) && cible) return { vue: page, item: cible };
  const kind = texte(c.kind) || "tache";
  const item = texte(c.item);
  return { vue: VUES[kind] ?? (item ? VUES_AVEC_ITEM[kind] ?? "" : ""), item };
}

/** Adresse de la notification de l'agence : l'objet, sinon la fiche du créateur, sinon l'accueil. */
export function urlAgence(c: CibleRecue, creatorId: string | null): string {
  return creatorPushUrl({ ...cibleAgence(c), creatorId });
}

const ONGLETS: Record<string, string> = {
  task: "todo", "task-update": "todo", "task-done": "todo", "task-closed": "todo",
  idea: "ideas", "idea-update": "ideas", brief: "missions", "brief-update": "missions",
  event: "planning", document: "documents", gift: "gifting", "gift-update": "gifting",
  invoice: "gains", payout: "gains", "brand-paid": "gains",
  mediakit: "mediakit", debrief: "debrief", roadmap: "roadmap",
};

/** Adresse de la notification d'un créateur : l'onglet et l'objet, l'échange de mail, sinon l'accueil. */
export function urlCreateur(c: CibleRecue): string {
  const kind = texte(c.kind);
  const item = texte(c.item);
  const page = PAGES_CREATEUR[texte(c.page)];
  const cible = texte(c.cible);
  if (page && cible) return deepLinkUrl({ open: "cs-tab", tab: page, item: cible });
  if (kind === "mail") return deepLinkUrl({ open: "cs-mails", ...(item ? { thread: item } : {}) });
  return deepLinkUrl({ open: "cs-tab", tab: ONGLETS[kind] ?? "accueil", ...(item ? { item } : {}) });
}
