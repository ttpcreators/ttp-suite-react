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
  if (!NOTIFS_IPHONE) return "unsupported";
  const r = await natif((p) => p.etatNotifs());
  if (!r) return "unsupported";
  if (r.etat === "denied") return "denied";
  if (r.etat === "default") return "default";
  return lire() ? "enabled" : "disabled";
}

export async function activerPushNatif(): Promise<EtatPush> {
  const r = await natif((p) => p.demanderNotifs({ lang: document.documentElement.lang || "fr" }));
  if (r?.etat !== "granted") return r?.etat === "denied" ? "denied" : "default";
  const j = await natif((p) => p.jetonNotifs());
  if (!j) return "disabled";
  const endpoint = adresseApns(j.milieu, j.jeton);
  // Un simulateur ne s'inscrit jamais dans la vraie base.
  if (!j.simulateur) {
    const { data } = await supabase.auth.getUser();
    const { error } = await supabase
      .from("push_subscriptions")
      .upsert({ endpoint, p256dh: "", auth: "", user_id: data.user?.id ?? null, ua: "TTP Suite iPhone" }, { onConflict: "endpoint" });
    if (error) return "disabled";
  }
  noter(endpoint);
  return "enabled";
}

export async function couperPushNatif(): Promise<void> {
  const endpoint = lire();
  if (endpoint) await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  noter(null);
}
