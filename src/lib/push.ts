import { estAppNative } from "@/lib/appNative";
import { activerPushNatif, assurerPushNatif, couperPushNatif, etatPushNatif } from "@/lib/pushNatif";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { changeText, throttlePush, type ActivityWhat } from "@/lib/activityEvents";
import { CLE_RELAIS, gesteRelais, recuesDansApp, surIphone, type AppIphone } from "@/lib/ancienneIcone";
import { lireAppIphone } from "@/lib/appIphoneDb";
import { CLE_NOTIF_COUPEES } from "@/lib/notifIncitation";

/** Clé publique VAPID — sûre à exposer côté client (la privée est un secret Supabase). */
export const VAPID_PUBLIC_KEY =
  "BC1CL1rIGuOMhpgrdJmpR4HF9npc3kO_bIv-8uJDv_zbVkQN9b7oq7XR6x9i8ebo_6vFtx3RQOB3dK8trmFbqas";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

/** Page à ouvrir quand le type de la notification ne suffit pas à la dire (avec `item`). */
export type PageNotif = "collabs" | "planning" | "gifting";
/** `cible` à part de `item` : un serveur pas encore à jour ouvrirait l'objet sur la mauvaise page. */
const objetVise = (item?: string, page?: PageNotif) => (!item ? {} : page ? { page, cible: item } : { item });

/** Signale à l'agence (push immédiat) qu'un créateur a ajouté quelque chose.
 *  Best-effort : ne bloque jamais l'action du créateur en cas d'échec.
 *  `item` : id de l'objet, pour que la notification l'ouvre directement.
 *  « tache-faite » : il a terminé une tâche que l'agence lui demande ; « tache-supprimee » : il a
 *  supprimé une de SES tâches (sans `item`, elle n'existe plus). Ces deux-là suivent le réglage
 *  « Aussi quand il écrit sur une tâche » (pushCreatorUpdates), comme les « -maj ». */
export function notifyAgency(
  kind: "nouvelle" | "tache" | "idee" | "evenement" | "contact" | "gift" | "facture" | "stats" | "mail" | "contenu" | "tache-maj" | "idee-maj" | "brief-maj" | "tache-faite" | "tache-supprimee",
  creator: string,
  text: string,
  item?: string,
  page?: PageNotif,
) {
  try {
    supabase.functions
      .invoke("daily-digest", { body: { event: "creator_activity", kind, creator, text: text.slice(0, 140), ...objetVise(item, page) } })
      .catch(() => {});
  } catch {
    /* jamais bloquant */
  }
}

/** Notifie UN créateur (push immédiat sur ses appareils) quand l'agence lui
 *  ajoute quelque chose (tâche, document…). Best-effort : jamais bloquant.
 *  `objet` (marque, tâche, cadeau) : pour « payout », « brand-paid », « task-closed » et
 *  « gift-update », le serveur compose alors le texte dans la langue du créateur ; `text`
 *  (en français) ne sert que si `objet` manque. Jamais de montant dans une notification. */
export function notifyCreator(
  kind: "message" | "task" | "task-done" | "document" | "brief" | "debrief" | "event" | "mediakit" | "gift" | "idea" | "invoice" | "roadmap" | "mail" | "task-update" | "idea-update" | "brief-update" | "payout" | "brand-paid" | "task-closed" | "gift-update",
  creator: string,
  text: string,
  item?: string,
  objet?: string,
  page?: PageNotif,
) {
  const who = creator.trim();
  if (!who) return;
  const obj = objet?.trim().slice(0, 60);
  try {
    supabase.functions
      .invoke("daily-digest", { body: { event: "agency_activity", kind, creator: who, text: text.slice(0, 140), ...objetVise(item, page), ...(obj ? { title: obj } : {}) } })
      .catch(() => {});
  } catch {
    /* jamais bloquant */
  }
}

// ── Du nouveau sur un objet partagé (texte, sous-tâche, avancement…) ─────────
// Le repère « nouveau » dans l'app est écrit par la base (activity_events) ; ici, le
// push sur le téléphone, une seule fois par objet et par changement toutes les 10 min.
const THROTTLE_KEY = "ttp:push-throttle";
let throttleMem: Record<string, number> = {};
function allowPush(key: string): boolean {
  let last = throttleMem;
  try {
    last = { ...JSON.parse(localStorage.getItem(THROTTLE_KEY) || "{}"), ...throttleMem };
  } catch {
    /* stockage indisponible : mémoire de la session */
  }
  const next = throttlePush(last, key, Date.now());
  if (!next) return false;
  throttleMem = next;
  try {
    localStorage.setItem(THROTTLE_KEY, JSON.stringify(next));
  } catch {
    /* sans gravité */
  }
  return true;
}
const CREATOR_KIND = { todo: "task-update", idea: "idea-update", brief: "brief-update" } as const;
const AGENCY_KIND = { todo: "tache-maj", idea: "idee-maj", brief: "brief-maj" } as const;

/** Un mot de l'agence, écrit dans la langue de l'espace du créateur. */
export async function notifyCreatorMot(creator: string, texte: (lang: "fr" | "en") => string, item?: string, page?: PageNotif): Promise<void> {
  const { data } = await supabase.from("creators").select("lang").eq("name", creator).maybeSingle();
  notifyCreator("message", creator, texte((data as { lang?: string } | null)?.lang === "en" ? "en" : "fr"), item, undefined, page);
}

/** L'agence a écrit du nouveau sur un objet partagé : push aux créateurs concernés. */
export function notifyCreatorsChange(object: "todo" | "idea" | "brief", creators: readonly string[], what: ActivityWhat, title: string, item: string) {
  for (const name of creators) {
    if (!name.trim() || !allowPush(`c:${name}:${object}:${item}:${what}`)) continue;
    // `change` + `title` : le serveur recompose le texte dans la langue du créateur.
    supabase.functions
      .invoke("daily-digest", {
        body: { event: "agency_activity", kind: CREATOR_KIND[object], creator: name.trim(), text: changeText(what, title), item, change: what, title: title.slice(0, 60) },
      })
      .catch(() => {});
  }
}

/** Un créateur a écrit du nouveau sur un objet partagé : push à l'agence. */
export function notifyAgencyChange(object: "todo" | "idea" | "brief", creator: string, what: ActivityWhat, title: string, item: string) {
  if (creator.trim() && allowPush(`a:${creator}:${object}:${item}:${what}`)) notifyAgency(AGENCY_KIND[object], creator, changeText(what, title), item);
}

export function pushSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    "serviceWorker" in navigator &&
    typeof window !== "undefined" &&
    "PushManager" in window &&
    "Notification" in window
  );
}

/** iOS n'autorise le push que si l'app est lancée depuis l'écran d'accueil (mode standalone). */
export function isStandalone(): boolean {
  return (
    (typeof window !== "undefined" && window.matchMedia?.("(display-mode: standalone)").matches === true) ||
    (typeof navigator !== "undefined" && (navigator as Navigator & { standalone?: boolean }).standalone === true)
  );
}
export function isIOS(): boolean {
  return typeof navigator !== "undefined" && /iP(hone|ad|od)/.test(navigator.userAgent);
}

async function getReg(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing?.active) return existing;
  // Service worker pas encore actif (premier lancement, clic très rapide) : l'abonnement
  // échouerait (« no active Service Worker »). On attend qu'il le soit, 10 s au plus.
  const reg = existing ?? (await navigator.serviceWorker.register("/sw.js"));
  const ready = await Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 10_000))]);
  return ready ?? reg;
}

/** Notifications coupées exprès (« Désactiver ») sur cet appareil : gardé en localStorage pour
 *  que la carte « Active les notifications » de l'Accueil créateur ne les repropose pas. */
function noterChoixDesactive(off: boolean): void {
  try {
    if (off) localStorage.setItem(CLE_NOTIF_COUPEES, "1");
    else localStorage.removeItem(CLE_NOTIF_COUPEES);
  } catch {
    /* stockage indisponible : la carte pourra revenir, sans gravité */
  }
}

export function notifsCoupeesExpres(): boolean {
  try {
    return localStorage.getItem(CLE_NOTIF_COUPEES) === "1";
  } catch {
    return false;
  }
}

export type PushState =
  | "unsupported" // navigateur incompatible
  | "needs-install" // iOS : à ouvrir depuis l'écran d'accueil
  | "default" // supporté, pas encore activé
  | "denied" // permission refusée
  | "enabled" // abonné ✓
  | "disabled" // permission accordée mais désabonné
  | "discret" // app iPhone : abonné, mais rangées sans bruit tant qu'il n'a pas dit oui
  | "dans-app"; // site sur un iPhone dont le compte a aussi l'app : c'est elle qui les reçoit

/**
 * Abonne cet appareil (autorisation déjà donnée) et range son adresse au nom du compte connecté.
 * « refuse » : la base n'en veut pas ; « panne » : réseau ou serveur, l'abonnement reste en place.
 */
async function abonnerAppareil(): Promise<"ok" | "refuse" | "panne"> {
  const reg = await getReg();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return "panne";
  for (let essai = 0; essai < 2; essai++) {
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as BufferSource,
    });
    const j = sub.toJSON();
    const { error } = await supabase.from("push_subscriptions").upsert(
      { endpoint: j.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth, user_id: auth.user.id, ua: navigator.userAgent.slice(0, 300) },
      { onConflict: "endpoint" },
    );
    if (!error) return "ok";
    // 42501 : cette adresse est au nom d'un autre compte du même téléphone. On en demande une neuve.
    if (error.code !== "42501") return "panne";
    await sub.unsubscribe().catch(() => {});
  }
  return "refuse";
}

async function desabonnerAppareil(): Promise<void> {
  const reg = await getReg();
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return;
  await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
  await sub.unsubscribe();
}

/** Ouverte depuis une icône ajoutée par Safari sur un iPhone, et pas depuis l'app de l'App Store. */
const ancienneIcone = () => !estAppNative() && surIphone(navigator.userAgent) && isStandalone();

function relaisPris(): boolean {
  try {
    return localStorage.getItem(CLE_RELAIS) === "1";
  } catch {
    return false;
  }
}
function noterRelais(pris: boolean): void {
  try {
    if (pris) localStorage.setItem(CLE_RELAIS, "1");
    else localStorage.removeItem(CLE_RELAIS);
  } catch {
    /* stockage indisponible : la règle se rejouera à la prochaine ouverture */
  }
}

/**
 * Ancienne icône : se tait quand l'app iPhone affiche les notifications à sa place, et reprend si
 * l'app n'y est plus (règles dans ancienneIcone.ts). Rend l'état de l'app, null partout ailleurs.
 */
export function accorderAvecApp(): Promise<AppIphone | null> {
  // L'accueil et l'espace créateur le demandent en même temps : un seul passage, jamais croisé.
  return (accord ??= accorder().finally(() => (accord = null)));
}
let accord: Promise<AppIphone | null> | null = null;

async function accorder(): Promise<AppIphone | null> {
  if (!ancienneIcone()) return null;
  const app = await lireAppIphone();
  try {
    const reg = pushSupported() ? await navigator.serviceWorker.getRegistration() : undefined;
    const geste = gesteRelais({ app, relais: relaisPris(), abonnee: !!(await reg?.pushManager.getSubscription()) });
    if (geste === "taire") {
      await desabonnerAppareil();
      noterRelais(true);
    } else if (geste === "reprendre") {
      noterRelais(false);
      if (Notification.permission === "granted") await abonnerAppareil();
    }
  } catch {
    /* la règle se rejouera au prochain passage */
  }
  return app;
}

/** Site ouvert sur un iPhone dont le compte a aussi l'app ? */
const appPrendLeRelais = async (): Promise<boolean> => surIphone(navigator.userAgent) && recuesDansApp(await lireAppIphone().catch(() => null), relaisPris());

/**
 * Se déconnecter de CET appareil seulement : se déconnecter du site laisse l'app iPhone connectée
 * (Marc, 30 déc. 2026). App iPhone : son adresse n'est plus au nom de ce compte (2 s au plus).
 */
export async function seDeconnecter(): Promise<void> {
  if (estAppNative()) await Promise.race([couperPushNatif().catch(() => {}), new Promise((r) => setTimeout(r, 2000))]);
  await supabase.auth.signOut({ scope: "local" });
}

async function etatSite(): Promise<PushState> {
  if (isIOS() && !isStandalone()) return "needs-install";
  if (!pushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  try {
    const reg = await getReg();
    const sub = await reg.pushManager.getSubscription();
    return sub ? "enabled" : Notification.permission === "granted" ? "disabled" : "default";
  } catch {
    return "default";
  }
}

/** Autorisation déjà donnée sur cet appareil ? (`Notification` n'existe pas dans l'app iPhone.) */
export function notifsAutorisees(): boolean {
  return typeof Notification !== "undefined" && Notification.permission === "granted";
}

export function usePush() {
  const [state, setState] = useState<PushState>("default");
  const [busy, setBusy] = useState(false);
  // `ready` : l'état de l'appareil est lu (avant, `state` vaut « default » par défaut). La carte
  // de l'Accueil l'attend pour ne pas s'afficher un instant sur un téléphone déjà abonné.
  const [ready, setReady] = useState(false);

  const read = useCallback(async () => {
    // App iPhone : les notifications passent par Apple (src/lib/pushNatif.ts).
    if (estAppNative()) return setState(await etatPushNatif());
    const etat = await etatSite();
    // Pas actives ici mais reçues dans l'app iPhone : on ne propose pas de les activer en double.
    setState(etat !== "enabled" && etat !== "unsupported" && (await appPrendLeRelais()) ? "dans-app" : etat);
  }, []);
  const refresh = useCallback(async () => {
    try {
      await read();
    } finally {
      setReady(true);
    }
  }, [read]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  /** Doit être appelé depuis un clic utilisateur (exigence iOS).
   *  Renvoie true si l'abonnement est bien enregistré côté serveur. */
  const enable = useCallback(async (): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    try {
      if (estAppNative()) {
        const etat = await activerPushNatif();
        setState(etat);
        if (etat === "enabled") noterChoixDesactive(false);
        return etat === "enabled";
      }
      const reg = await getReg();
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setState(perm === "denied" ? "denied" : "default");
        return false;
      }
      if ((await abonnerAppareil()) !== "ok") {
        // Le serveur n'a jamais reçu l'abonnement → ne pas afficher « Activées ».
        await (await reg.pushManager.getSubscription())?.unsubscribe().catch(() => {});
        setState("default");
        return false;
      }
      setState("enabled");
      noterChoixDesactive(false);
      return true;
    } catch {
      setState("default");
      return false;
    } finally {
      setBusy(false);
    }
  }, [busy]);

  const disable = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (estAppNative()) {
        await couperPushNatif();
        setState("disabled");
        noterChoixDesactive(true);
        return;
      }
      await desabonnerAppareil();
      setState("disabled");
      // Coupées exprès sur cet appareil : la carte de l'Accueil ne les repropose pas.
      noterChoixDesactive(true);
    } finally {
      setBusy(false);
    }
  }, [busy]);

  /** Ancienne icône : coupées ici, l'app iPhone les reçoit. Vrai si c'est fait. */
  const passerALApp = useCallback(async (): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    try {
      await desabonnerAppareil();
      noterRelais(true);
      setState("dans-app");
      return true;
    } catch {
      return false;
    } finally {
      setBusy(false);
    }
  }, [busy]);

  /**
   * À chaque ouverture de l'espace créateur, sans rien demander : un appareil déjà autorisé se
   * (ré)abonne au nom du compte connecté (abonnement expiré, autre compte passé par ce téléphone).
   * Jamais après « Désactiver ».
   */
  const assurer = useCallback(async () => {
    if (notifsCoupeesExpres()) return;
    try {
      if (estAppNative()) return setState(await assurerPushNatif());
      if (!pushSupported() || (isIOS() && !isStandalone()) || Notification.permission !== "granted") return;
      await accorderAvecApp();
      if (relaisPris()) return;
      if ((await abonnerAppareil()) === "ok") setState("enabled");
    } catch {
      /* la carte de l'Accueil reste là pour le proposer */
    }
  }, []);

  /** Déclenche une notification de test vers SES propres appareils (agence ou créateur). */
  const sendTest = useCallback(async (): Promise<{ ok: boolean; sent: number; total: number; detail: string | null }> => {
    const { data, error } = await supabase.functions.invoke("daily-digest", { body: { event: "self_test" } });
    if (error) return { ok: false, sent: 0, total: 0, detail: error.message ?? null };
    const d = (data as { sent?: number; total?: number; firstError?: string | null } | null) ?? {};
    return { ok: true, sent: d.sent ?? 0, total: d.total ?? 0, detail: d.firstError ?? null };
  }, []);

  return { state, ready, busy, enable, disable, assurer, refresh, sendTest, passerALApp };
}
