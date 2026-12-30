import { uaAppIphone } from "./ancienneIcone";
import { roleDemo } from "./demo/role";
import { natif } from "./natif";
import type { EtatPush } from "./notifIncitation";
import { supabase } from "./supabase";

/**
 * Notifications de l'app iPhone (par Apple). L'adresse de l'iPhone se range dans la même table que
 * les abonnements du site, sous la forme « apns:<test|prod>:<jeton> » : aucune colonne en plus.
 * Éteintes tant que `VITE_NOTIFS_IPHONE` ne vaut pas « 1 » au moment du build : il faut d'abord le
 * compte Apple et la fonction serveur (docs/app-iphone.md).
 */
export const NOTIFS_IPHONE = import.meta.env.VITE_NOTIFS_IPHONE === "1";
const CLE = "ttp:push:iphone";

export function adresseApns(milieu: "test" | "prod", jeton: string): string {
  return `apns:${milieu}:${jeton}`;
}

const lire = () => {
  try {
    return localStorage.getItem(CLE);
  } catch {
    return null;
  }
};
const noter = (v: string | null) => {
  try {
    if (v) localStorage.setItem(CLE, v);
    else localStorage.removeItem(CLE);
  } catch {
    /* stockage indisponible : l'état se relira au prochain toucher */
  }
};

export async function etatPushNatif(): Promise<EtatPush> {
  // La démonstration n'a pas de compte : aucune notification n'y arriverait, on ne les demande pas.
  if (!NOTIFS_IPHONE || roleDemo()) return "unsupported";
  const r = await natif((p) => p.etatNotifs());
  if (!r) return "unsupported";
  if (r.etat === "denied") return "denied";
  if (r.etat === "default") return "default";
  if (!lire()) return "disabled";
  return r.etat === "provisional" ? "discret" : "enabled";
}

const langue = () => document.documentElement.lang || "fr";

export async function activerPushNatif(): Promise<EtatPush> {
  const r = await natif((p) => p.demanderNotifs({ lang: langue() }));
  if (r?.etat !== "granted") return r?.etat === "denied" ? "denied" : "default";
  return (await inscrire()) ? "enabled" : "disabled";
}

/**
 * Au démarrage, sans rien demander : iOS accepte des notifications « sans bruit » (rangées dans le
 * centre de notifications) en attendant le vrai accord, et l'adresse de l'iPhone est mise à jour.
 */
export async function assurerPushNatif(): Promise<EtatPush> {
  const etat = await etatPushNatif();
  if (etat === "unsupported" || etat === "denied") return etat;
  if (etat === "default") {
    const r = await natif((p) => p.demanderNotifs({ lang: langue(), discret: true }));
    if (r?.etat !== "granted") return "default";
  }
  await inscrire();
  return etatPushNatif();
}

/** Bloquées : la page « Notifications » de l'app dans les Réglages de l'iPhone. */
export const reglagesNotifsIphone = (): void => void natif((p) => p.reglagesNotifs());

/** L'adresse de cet iPhone, rangée au nom du compte connecté. */
async function inscrire(): Promise<boolean> {
  const j = await natif((p) => p.jetonNotifs());
  if (!j) return false;
  const endpoint = adresseApns(j.milieu, j.jeton);
  // Un simulateur ne s'inscrit jamais dans la vraie base.
  if (!j.simulateur) {
    const { data } = await supabase.auth.getUser();
    // L'ancienne icône du même iPhone attend ce signe pour se taire (ancienneIcone.ts).
    const affiche = (await natif((p) => p.etatNotifs()))?.etat === "granted";
    const { error } = await supabase
      .from("push_subscriptions")
      .upsert({ endpoint, p256dh: "", auth: "", user_id: data.user?.id ?? null, ua: uaAppIphone(affiche) }, { onConflict: "endpoint" });
    if (error) return false;
  }
  noter(endpoint);
  return true;
}

/** Aussi à la déconnexion : l'adresse d'un iPhone ne peut être qu'au nom d'un seul compte. */
export async function couperPushNatif(): Promise<void> {
  const endpoint = lire();
  if (endpoint) await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  noter(null);
}
