import { createContext, createElement, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { signalBell } from "./bellRefresh";
import { apresDefilement, marquerRappel, suivreDefilement } from "./defilement";

/**
 * Synchronisation temps quasi-réel, sans backend supplémentaire.
 *
 * Toutes les données de l'app vivent dans la même base Supabase : une saisie
 * faite sur mobile / ordinateur / espace créateur est donc *déjà* partagée. Le
 * seul souci est l'affichage : une page ouverte charge les données une fois et
 * devient périmée. Ce module déclenche un rafraîchissement global :
 *   - quand la fenêtre reprend le focus (on revient sur l'onglet / l'app) ;
 *   - quand l'onglet redevient visible (mobile : retour depuis l'arrière-plan) ;
 *   - à la reconnexion réseau ;
 *   - périodiquement (poll léger) tant qu'on s'en sert : fenêtre au premier plan ET
 *     activité (souris, clavier, toucher) depuis moins de 2 min. Une appli Chrome
 *     ouverte toute la journée derrière d'autres fenêtres reste « visible » : sans
 *     cette garde, elle relisait toute la base toutes les 20 s, du matin au soir.
 *     Au retour (fenêtre reprise, premier geste après une pause), UNE resynchro.
 *
 * Depuis le 30/12/2026, un tick ne réveille les pages que si la base a bougé (`brancherNouveau`,
 * src/lib/lectures.ts) : relire et redessiner toute l'app pour rien la faisait saccader. Au plus une
 * minute sans tick, pour ce qui ne vient pas de la base (les mails non lus, dans Gmail). La question
 * ne coûte presque rien : elle est posée toutes les 10 secondes, et dès qu'une notification arrive.
 *
 * Résultat : ce qu'un créateur ajoute apparaît côté agence (et inversement)
 * en quelques secondes, sur tous les appareils.
 */

type Listener = () => void;
const listeners = new Set<Listener>();
let started = false;
const POLL_MS = 10_000;
/** Sans les compteurs de la base, tout serait relu : pas plus souvent qu'avant. */
const SANS_COMPTEURS_MS = 19_000;
// Anti-rebond : au retour d'onglet, `focus` ET `visibilitychange` se déclenchent
// coup sur coup → sans garde, chaque vue re-fetchait DEUX fois. On ignore tout tick
// qui suit le précédent de moins de MIN_GAP_MS (le poll de 10 s n'est pas affecté).
const MIN_GAP_MS = 5000;
/** L'ouverture vient de tout lire : elle compte pour un tick. */
let lastFire = Date.now();
/** Sans geste depuis IDLE_MS, l'app est « au repos » : plus de poll. */
export const IDLE_MS = 2 * 60_000;
let lastActivity = Date.now();

/** Le poll périodique ne tourne que si on se sert de l'app (fenêtre au premier plan, geste récent). */
export function pollAllowed(s: { visible: boolean; focused: boolean; lastActivity: number; now: number }): boolean {
  return s.visible && s.focused && s.now - s.lastActivity < IDLE_MS;
}

/** true si on se sert de l'app en ce moment (pour les sondages propres à une page). */
export function appInUse(): boolean {
  if (typeof document === "undefined") return false;
  return pollAllowed({ visible: document.visibilityState === "visible", focused: document.hasFocus(), lastActivity, now: Date.now() });
}

/** Le temps qu'une page finisse de glisser (src/lib/glisser.ts). */
const APRES_GLISSE_MS = 450;
/** Un tick complet au moins chaque minute, même si la base n'a pas bougé. */
const PLEIN_MS = 60_000;
/** La base a-t-elle bougé, et comment tout relire (branché par src/main.tsx). */
let base: { duNouveau: () => Promise<boolean | null>; oublier: () => void } | null = null;
export function brancherNouveau(b: typeof base): void {
  base = b;
}
/** On peut faire défiler longtemps, d'un geste à l'autre : la mise à jour attend une pause, pas plus que cela. */
const GESTE_MAX_MS = 15_000;
let regarde = false;
/** Du nouveau vu pendant que l'écran était caché : à montrer au retour, jamais perdu. */
let enRetard = false;

/** Un tick, seulement s'il y a du nouveau. */
export async function fireSiNouveau(): Promise<void> {
  if (!base || Date.now() - lastFire >= PLEIN_MS) return fireAll();
  if (regarde || (typeof document !== "undefined" && document.visibilityState === "hidden") || Date.now() - lastFire < MIN_GAP_MS) return;
  regarde = true;
  try {
    const n = await base.duNouveau();
    if (n) enRetard = true;
    if (enRetard || (n === null && Date.now() - lastFire >= SANS_COMPTEURS_MS)) apresDefilement(fireAll, GESTE_MAX_MS);
  } finally {
    regarde = false;
  }
}

function pollTick() {
  // Jamais sous un défilement : la page se redessinerait pendant qu'elle glisse.
  if (appInUse()) apresDefilement(() => void fireSiNouveau(), GESTE_MAX_MS);
}

/** Une notification vient d'arriver, app ouverte : ce qu'elle annonce s'affiche sans attendre. */
export function nouvelleRecue(): void {
  void fireSiNouveau();
}

/** Geste de l'utilisateur : premier geste après une pause → une resynchro. */
function onActivity() {
  const now = Date.now();
  const wasIdle = now - lastActivity >= IDLE_MS;
  lastActivity = now;
  if (wasIdle) void fireSiNouveau();
}

function fireAll() {
  // On ne rafraîchit que si l'onglet est visible (économise la bande passante).
  if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
  const now = Date.now();
  if (now - lastFire < MIN_GAP_MS) return;
  lastFire = now;
  enRetard = false;
  marquerRappel();
  listeners.forEach((l) => {
    try {
      l();
    } catch {
      /* une vue en erreur ne doit pas casser les autres */
    }
  });
}

/** Rafraîchit tout de suite toutes les vues (ex. « tirer pour actualiser » sur iPhone). */
export function refreshNow() {
  lastFire = 0;
  base?.oublier(); // demandé exprès : on relit vraiment
  fireAll();
  signalBell(); // la cloche aussi, sans attendre sa minute (src/lib/bellRefresh.ts)
}

function ensureStarted() {
  if (started || typeof window === "undefined") return;
  started = true;
  suivreDefilement();
  const back = () => {
    lastActivity = Date.now();
    void fireSiNouveau();
  };
  window.addEventListener("focus", back);
  window.addEventListener("online", fireAll);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") back();
  });
  for (const ev of ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"]) {
    window.addEventListener(ev, onActivity, { passive: true, capture: true });
  }
  navigator.serviceWorker?.addEventListener("message", (e: MessageEvent) => {
    if ((e.data as { type?: string } | null)?.type === "ttp-nouveau") nouvelleRecue();
  });
  setInterval(pollTick, POLL_MS);
}

/**
 * false pour une page gardée en mémoire mais masquée (onglet non affiché, fiche ouverte
 * par-dessus) : ses rafraîchissements attendent qu'elle redevienne visible.
 */
const PageActiveContext = createContext(true);

/** La même chose, sans redessiner : un objet qui ne change jamais, à interroger ou à écouter. */
type Presence = { active: boolean; ecoutes: Set<() => void> };
const PresenceContext = createContext<Presence>({ active: true, ecoutes: new Set() });

/**
 * Autour d'une page gardée ouverte. Se montrer ou se cacher ne la redessine pas (31/12/2026) : Contacts refaisait
 * tous ses calculs à chaque retour au Menu, en plein glissement. Seuls les petits blocs qui lisent
 * `usePageActive` (animations, feuilles) sont prévenus par React.
 */
export function PageActive({ active, children }: { active: boolean; children: ReactNode }) {
  const [presence] = useState<Presence>(() => ({ active, ecoutes: new Set() }));
  useLayoutEffect(() => {
    if (presence.active === active) return;
    presence.active = active;
    for (const e of presence.ecoutes) e();
  }, [active, presence]);
  return createElement(PresenceContext.Provider, { value: presence }, createElement(PageActiveContext.Provider, { value: active }, children));
}

/**
 * false dans une page gardée en mémoire mais cachée (iPhone : onglet du bas quitté ; ordinateur :
 * onglet en arrière-plan) : ses sondages, animations et feuilles attendent qu'elle réapparaisse.
 */
export function usePageActive(): boolean {
  return useContext(PageActiveContext);
}

/**
 * Enregistre `cb` pour qu'il s'exécute à chaque « tick » de rafraîchissement.
 * `cb` peut changer à chaque rendu sans se ré-abonner (on garde la dernière
 * version via une ref). Dans une page masquée, les ticks sont mis de côté et
 * rejoués UNE fois quand elle réapparaît.
 */
export function useLive(cb: () => void) {
  const presence = useContext(PresenceContext);
  const ref = useRef(cb);
  ref.current = cb;
  useEffect(() => {
    ensureStarted();
    let missed = false;
    let attente: ReturnType<typeof setTimeout> | undefined;
    const l = () => {
      if (presence.active) ref.current();
      else missed = true;
    };
    // La page revient : ce qu'elle a manqué est lu une fois qu'elle a fini de glisser.
    const retour = () => {
      clearTimeout(attente);
      if (!presence.active || !missed) return;
      attente = setTimeout(() => {
        if (!presence.active) return;
        missed = false;
        ref.current();
      }, APRES_GLISSE_MS);
    };
    listeners.add(l);
    presence.ecoutes.add(retour);
    return () => {
      clearTimeout(attente);
      listeners.delete(l);
      presence.ecoutes.delete(retour);
    };
  }, [presence]);
}

/**
 * Renvoie un compteur qui s'incrémente à chaque rafraîchissement global.
 * À ajouter dans le tableau de dépendances d'un `useEffect` de chargement pour
 * re-fetch automatiquement les données. Ex :
 *
 *   const live = useLiveKey();
 *   useEffect(() => { fetchData(); }, [live]);
 */
export function useLiveKey(): number {
  const [k, setK] = useState(0);
  useLive(() => setK((x) => x + 1));
  return k;
}
