// ============================================================================
// _shared/lienApp.ts : liens vers TTP Suite dans les messages d'Alfred (règles pures).
// ----------------------------------------------------------------------------
// Une ligne « Ouvrir dans l'app : <lien> » devient un bouton sous le message d'Alfred
// (agents/alfred/telegram.mjs, extraireLiens). Les adresses internes viennent de
// pushPayload.ts (deepLinkUrl, creatorFicheUrl), miroir de src/lib/deepLink.ts.
// Sans réseau ni API Deno : testé par _shared/lienApp.test.ts.
// ============================================================================

import { creatorFicheUrl, deepLinkUrl, safeUrl } from "./pushPayload.ts";

export const APP_ORIGIN = "https://app.ttpcreators.pro";

/** Adresse complète d'une adresse interne de l'app (« /… ») ; autre chose donne l'accueil. */
export function lienAbsolu(path: string): string {
  return `${APP_ORIGIN}${safeUrl(path)}`;
}

/** « Ouvrir dans l'app : … » sur une adresse interne. */
export function ligneOuvrir(path: string): string {
  return `Ouvrir dans l'app : ${lienAbsolu(path)}`;
}

/** Ligne vers une page de l'agence, sur l'objet quand il est donné (todo, collabs…). */
export function lignePage(view: string, item?: string): string {
  return ligneOuvrir(deepLinkUrl({ open: "view", view, ...(item ? { item } : {}) }));
}

/** Ligne vers la fiche d'un créateur (creators.id), ou "" sans identifiant valable. */
export function ligneFicheCreateur(id: unknown): string {
  const path = creatorFicheUrl(id);
  return path ? ligneOuvrir(path) : "";
}
