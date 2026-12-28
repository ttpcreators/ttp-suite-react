// ============================================================================
// _shared/apnsPayload.ts : la même notification, au format d'Apple (règles pures).
// ----------------------------------------------------------------------------
// Entrée : la charge unique de l'app (pushPayload.ts). Sortie : la charge APNs lue par
// l'app iPhone (ios/App/App/TTPNatif.swift) : `url` et `tag` en plus du texte, et la
// catégorie qui donne les boutons de l'appui long (TTP_MAIL, TTP_CONTENU, TTP_TACHE).
// Sans réseau ni API Deno : testé par src/lib/apnsPayload.test.ts.
// ============================================================================

import type { PushPayload } from "./pushPayload.ts";

/** Adresse d'un iPhone dans push_subscriptions.endpoint : « apns:<test|prod>:<jeton> ». */
export function lireAdresseApns(endpoint: string): { hote: string; jeton: string } | null {
  const m = /^apns:(test|prod):([0-9a-f]{64,200})$/i.exec(endpoint);
  if (!m) return null;
  return { hote: m[1].toLowerCase() === "test" ? "api.sandbox.push.apple.com" : "api.push.apple.com", jeton: m[2].toLowerCase() };
}

/** Boutons de l'appui long. Un mail de créateur n'en a pas : ses gestes ne passent pas par la boîte de l'agence. */
export function categorieApns(p: Pick<PushPayload, "kind" | "url" | "tag">): string | null {
  const q = new URLSearchParams(p.url.split("?")[1] ?? "");
  if (p.kind === "mail" && q.get("thread")) return "TTP_MAIL";
  if (p.kind === "creator-activity" && p.tag.endsWith("-contenu") && q.get("item")) return "TTP_CONTENU";
  if (p.kind === "team" && q.get("view") === "todo" && q.get("item")) return "TTP_TACHE";
  return null;
}

/** apns-collapse-id : 64 octets au plus ; deux envois au même id se remplacent, comme le `tag` du site. */
export function collapseId(tag: string): string {
  const o = new TextEncoder();
  let s = tag;
  while (o.encode(s).length > 64) s = s.slice(0, -1);
  return s;
}

export function chargeApns(p: PushPayload): Record<string, unknown> {
  const categorie = categorieApns(p);
  // Mail : objet, puis extrait, sur deux lignes comme la maquette.
  const [objet, ...suite] = p.kind === "mail" ? p.body.split("\n") : [p.body];
  const alerte = suite.length ? { title: p.title, subtitle: objet, body: suite.join("\n") } : { title: p.title, body: p.body };
  return {
    aps: {
      alert: alerte,
      sound: "default",
      ...(categorie ? { category: categorie } : {}),
      ...(p.threadId ? { "thread-id": p.threadId } : {}),
    },
    url: p.url,
    tag: p.tag,
  };
}

/** Réponses d'Apple qui disent « cet iPhone n'a plus l'app » : l'adresse est à retirer. */
export function adresseMorte(statut: number, raison: string): boolean {
  return statut === 410 || (statut === 400 && raison === "BadDeviceToken");
}
