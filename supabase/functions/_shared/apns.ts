// ============================================================================
// _shared/apns.ts : envoi d'une notification à un iPhone, par Apple (APNs).
// ----------------------------------------------------------------------------
// Secrets, à poser par Marc quand le compte Apple de TTP existe :
//   APNS_KEY_ID, APNS_TEAM_ID, APNS_PRIVATE_KEY (contenu du fichier .p8), APNS_TOPIC
//   (identifiant de l'app). Sans eux, rien n'est envoyé et le Web Push ne change pas.
// ============================================================================

import { adresseMorte, chargeApns, collapseId, lireAdresseApns } from "./apnsPayload.ts";
import type { PushPayload } from "./pushPayload.ts";

const KEY_ID = Deno.env.get("APNS_KEY_ID") ?? "";
const TEAM_ID = Deno.env.get("APNS_TEAM_ID") ?? "";
const PRIVATE_KEY = Deno.env.get("APNS_PRIVATE_KEY") ?? "";
const TOPIC = Deno.env.get("APNS_TOPIC") ?? "";

export const apnsPret = (): boolean => !!(KEY_ID && TEAM_ID && PRIVATE_KEY && TOPIC);

const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const texte = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));

let signe: { jeton: string; at: number } | null = null;
/** Jeton signé (ES256), gardé 40 minutes : Apple refuse plus d'une heure, et un renouvellement trop fréquent. */
async function jetonFournisseur(): Promise<string> {
  if (signe && Date.now() - signe.at < 40 * 60_000) return signe.jeton;
  const der = Uint8Array.from(atob(PRIVATE_KEY.replace(/-----[^-]+-----/g, "").replace(/\\n|\s/g, "")), (c) => c.charCodeAt(0));
  const cle = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const corps = `${texte({ alg: "ES256", kid: KEY_ID })}.${texte({ iss: TEAM_ID, iat: Math.floor(Date.now() / 1000) })}`;
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, cle, new TextEncoder().encode(corps));
  signe = { jeton: `${corps}.${b64url(new Uint8Array(sig))}`, at: Date.now() };
  return signe.jeton;
}

export type ResultatApns = { ok: boolean; morte: boolean; erreur: string | null };

export async function envoyerApns(endpoint: string, p: PushPayload): Promise<ResultatApns> {
  const a = lireAdresseApns(endpoint);
  if (!a) return { ok: false, morte: false, erreur: "adresse Apple illisible" };
  if (!apnsPret()) return { ok: false, morte: false, erreur: "secrets Apple absents" };
  const mail = p.kind.includes("mail");
  const r = await fetch(`https://${a.hote}/3/device/${a.jeton}`, {
    method: "POST",
    headers: {
      authorization: `bearer ${await jetonFournisseur()}`,
      "apns-topic": TOPIC,
      "apns-push-type": "alert",
      "apns-priority": mail || p.kind === "test" ? "10" : "5",
      "apns-expiration": String(Math.floor(Date.now() / 1000) + (mail ? 2 * 86400 : 86400)),
      "apns-collapse-id": collapseId(p.tag),
    },
    body: JSON.stringify(chargeApns(p)),
  });
  if (r.ok) {
    await r.body?.cancel();
    return { ok: true, morte: false, erreur: null };
  }
  const raison = ((await r.json().catch(() => null)) as { reason?: string } | null)?.reason ?? "";
  return { ok: false, morte: adresseMorte(r.status, raison), erreur: `${r.status} ${raison}`.trim() };
}
