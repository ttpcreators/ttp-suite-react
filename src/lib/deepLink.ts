/**
 * Liens d'ouverture des notifications (« deep links »).
 *
 * Une notification porte une adresse interne :
 *   • `/?open=mails&thread=<id>&box=<partnerships|talent>` : Mails de l'agence, sur ce fil ;
 *   • `/?open=cs-mails&thread=<id>` : onglet Mail de l'espace créateur, sur ce fil.
 * Miroir côté serveur : supabase/functions/_shared/pushPayload.ts (deepLinkUrl).
 *
 * Au démarrage, l'adresse est lue UNE fois puis retirée de la barre d'adresse. Quand
 * l'app est déjà ouverte, le service worker lui transmet l'adresse (message
 * « ttp-open ») au lieu de recharger la page. Il demande aussi où l'on se trouve
 * (« ttp-where ») pour ne pas afficher un mail qu'on est en train de regarder.
 */

export type MailBoxName = "partnerships" | "talent";
/**
 * Aussi (2026-10-23, repères « nouveau ») :
 *   • `/?open=view&view=<page>&item=<id>` : une page de l'agence (todo, ideas, briefs…),
 *     sur l'objet visé quand la page sait l'ouvrir ;
 *   • `/?open=cs-tab&tab=<onglet>&item=<id>` : un onglet de l'espace créateur.
 * Et (2026-11-30) `/?open=view&view=roster&item=<creators.id>` : la fiche d'un créateur
 * (creatorDeepLink, bouton « Partager le lien » de la fiche, anniversaires de la cloche).
 */
export type DeepLink =
  | { open: "mails"; thread?: string; box?: MailBoxName }
  | { open: "cs-mails"; thread?: string }
  | { open: "view"; view: string; item?: string; chercher?: string }
  | { open: "cs-tab"; tab: string; item?: string }
  /** Notification sans objet précis : l'accueil de l'espace ouvert. */
  | { open: "accueil" };

const THREAD_RE = /^[A-Za-z0-9_-]{1,64}$/;
/** Un objet : uuid, fil Gmail, ou conversation Instagram (longue, parfois finie par « = »). */
const ITEM_RE = /^[A-Za-z0-9_-]{1,300}={0,2}$/;
const PAGE_RE = /^[a-z][a-z-]{1,24}$/;
const PARAMS = ["open", "thread", "box", "view", "tab", "item", "chercher"];
/** Une marque à chercher dans « Trouver des contacts » (lien d'Alfred, 1er décembre 2026) : lettres, chiffres, espaces, . & ' -. */
const CHERCHER_RE = /^[\p{L}\d][\p{L}\d .&'’-]{0,59}$/u;

/** Lit un lien (adresse complète, chemin ou simple « ?… »). null si ce n'en est pas un. */
export function parseDeepLink(input: string): DeepLink | null {
  let q: URLSearchParams;
  try {
    const s = String(input ?? "");
    const i = s.indexOf("?");
    q = new URLSearchParams(i >= 0 ? s.slice(i + 1).split("#")[0] : "");
  } catch {
    return null;
  }
  const open = q.get("open");
  const t = q.get("thread") ?? "";
  const thread = THREAD_RE.test(t) ? t : undefined;
  if (open === "mails") {
    const b = q.get("box");
    const box: MailBoxName | undefined = b === "talent" || b === "partnerships" ? b : undefined;
    return { open, ...(thread ? { thread } : {}), ...(thread && box ? { box } : {}) };
  }
  if (open === "cs-mails") return { open, ...(thread ? { thread } : {}) };
  if (open === "accueil") return { open };
  const it = q.get("item") ?? "";
  const item = ITEM_RE.test(it) ? it : undefined;
  if (open === "view") {
    const view = q.get("view") ?? "";
    const c = (q.get("chercher") ?? "").trim();
    const chercher = view === "contacts" && CHERCHER_RE.test(c) ? c : undefined;
    return PAGE_RE.test(view) ? { open, view, ...(item ? { item } : {}), ...(chercher ? { chercher } : {}) } : null;
  }
  if (open === "cs-tab") {
    const tab = q.get("tab") ?? "";
    return PAGE_RE.test(tab) ? { open, tab, ...(item ? { item } : {}) } : null;
  }
  return null;
}

/** Adresse d'un lien (même forme que le serveur). */
export function buildDeepLink(l: DeepLink): string {
  const q = new URLSearchParams({ open: l.open });
  if (l.open === "view" || l.open === "cs-tab") {
    q.set(l.open === "view" ? "view" : "tab", l.open === "view" ? l.view : l.tab);
    if (l.item && ITEM_RE.test(l.item)) q.set("item", l.item);
    return `/?${q.toString()}`;
  }
  if (l.open === "accueil") return `/?${q.toString()}`;
  if (l.thread && THREAD_RE.test(l.thread)) q.set("thread", l.thread);
  if (l.open === "mails" && l.thread && l.box) q.set("box", l.box);
  return `/?${q.toString()}`;
}

/** Lien d'une collab (sa fiche dans Collabs). Aussi la clé des demandes à Alfred sur ce dossier. */
export function collabDeepLink(id: string): string {
  return buildDeepLink({ open: "view", view: "collabs", item: id });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Lien d'une fiche créateur, par son identifiant (creators.id, un uuid) :
 * `/?open=view&view=roster&item=<id>`. L'agence arrive sur la fiche, par-dessus le Roster ;
 * une ancienne version de l'app ouvre le Roster ; un créateur reste sur son espace (seule
 * la coque de l'agence prend les liens « view »). Ni nom ni donnée dans l'adresse.
 */
export function creatorDeepLink(id: string): string {
  return buildDeepLink({ open: "view", view: "roster", item: id });
}

/** L'identifiant de fiche créateur porté par un lien, ou null (pas un lien de fiche). */
export function creatorIdOf(l: DeepLink | null): string | null {
  return l?.open === "view" && l.view === "roster" && l.item && UUID_RE.test(l.item) ? l.item : null;
}

/** Adresse complète d'un lien de l'app (« /?open=… »), à partager hors de l'app. */
export function absoluteDeepLink(path: string, origin: string): string {
  return new URL(path, origin).toString();
}

/** Adresse d'une notification : « / » seul (sans objet précis) mène à l'accueil, pas à la dernière page vue. */
export function lienNotif(url: string): string {
  return url === "/" ? buildDeepLink({ open: "accueil" }) : url;
}

/** L'adresse sans les paramètres du lien (le reste est gardé). */
export function stripDeepLink(href: string): string {
  const u = new URL(href, "https://x.invalid");
  for (const p of PARAMS) u.searchParams.delete(p);
  const qs = u.searchParams.toString();
  return `${u.pathname}${qs ? `?${qs}` : ""}${u.hash}`;
}

// ─── Branchement dans l'app (navigateur) ─────────────────────────────────────
const EVENT = "ttp-deeplink";
let pending: DeepLink | null = null;
let started = false;
let place = ""; // page affichée, pour le service worker (« mails », « cs-mails »…)

function deliver(l: DeepLink) {
  pending = l;
  window.dispatchEvent(new CustomEvent<DeepLink>(EVENT, { detail: l }));
}

/** À appeler une fois au démarrage : lit le lien de l'adresse, écoute le service worker. */
export function initDeepLinks(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  const first = parseDeepLink(window.location.search);
  if (first) {
    pending = first;
    try {
      window.history.replaceState(window.history.state, "", stripDeepLink(window.location.href));
    } catch {
      /* adresse non modifiable : sans gravité */
    }
  }
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.addEventListener("message", (e: MessageEvent) => {
    const d = e.data as { type?: string; url?: string } | null;
    const port = e.ports?.[0];
    if (d?.type === "ttp-open") {
      const l = parseDeepLink(d.url ?? "");
      if (l) deliver(l);
      port?.postMessage({ ok: !!l });
    } else if (d?.type === "ttp-where") {
      port?.postMessage({ place: document.visibilityState === "visible" ? place : "" });
    }
  });
}

/** Ouvre un lien depuis l'app elle-même (ligne de la cloche), comme une notification. false si ce n'en est pas un. */
export function openDeepLink(href: string): boolean {
  const l = parseDeepLink(href);
  if (!l || typeof window === "undefined") return false;
  deliver(l);
  return true;
}

/** Page affichée (agence : id de la vue ; créateur : « cs-<onglet> »). */
export function setCurrentPlace(p: string): void {
  place = p;
}

/** Prend le lien en attente (une seule fois), s'il correspond au filtre. */
export function takeDeepLink(accept: (l: DeepLink) => boolean): DeepLink | null {
  if (!pending || !accept(pending)) return null;
  const l = pending;
  pending = null;
  return l;
}

/** S'abonne aux liens qui arrivent pendant que l'app est ouverte. */
export function onDeepLink(cb: () => void): () => void {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}
