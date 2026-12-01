// ============================================================================
// ig-deauth/index.ts : « URL de rappel pour les annulations d'autorisation ».
// Connexion actuelle (décembre 2026) : app Meta › Facebook Login for Business ›
// Paramètres › « Annuler l'autorisation de l'URL de rappel ». (Ancienne app Instagram :
// Instagram › Paramètres de connexion professionnelle, même adresse.)
// ----------------------------------------------------------------------------
// Meta appelle cette adresse quand une créatrice retire TTP Creators de son compte
// (Facebook › Paramètres › Intégrations professionnelles, ou Instagram › Sites web et
// apps) : POST formulaire `signed_request`.
// 1. Signature vérifiée avec META_APP_SECRET (app Meta, connexion Facebook Login for
//    Business), sinon IG_APP_SECRET (ancienne app Instagram) en secours
//    (_shared/metaSignedRequest.ts) : invalide → 400, rien n'est fait ni noté.
// 2. Créatrice(s) retrouvée(s) (_shared/igSuppressionDb.ts) : par l'identifiant Facebook
//    noté « (fb_user_id <id>) » à la connexion réussie, sinon par ig_accounts.ig_user_id
//    (ancienne connexion). Ligne de ig_accounts supprimée (le jeton ne sert plus),
//    creators.ig.link mis à null (le reste de creators.ig gardé).
// 3. Une ligne dans ig_connexions (étape « annulation ») par créatrice, ou une seule si
//    personne n'est trouvé. Son message porte « (user_id <id>) » : ig-data-deletion s'en
//    sert pour retrouver la créatrice quand la demande de suppression arrive après
//    (format à garder).
// 4. Réponse 200 (Meta ne demande rien d'autre).
// La suppression des chiffres déjà relevés passe par ig-data-deletion.
//
// AUTH : verify_jwt = false (appel de Meta, sans JWT) ; l'authenticité tient à la
// signature HMAC du signed_request.
// ============================================================================

import { getServiceClient } from "../_shared/google.ts";
import { tidySecret } from "../_shared/instagram.ts";
import { lireSignedRequestCles, signedRequestDuCorps } from "../_shared/metaSignedRequest.ts";
import { igSansLien } from "../_shared/igSuppression.ts";
import { retrouverCreatrices } from "../_shared/igSuppressionDb.ts";

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
const CLES = ["META_APP_SECRET", "IG_APP_SECRET"] as const;

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "methode" }, 405);
  const body = await req.text().catch(() => "");
  const lu = await lireSignedRequestCles(CLES.map((k) => tidySecret(Deno.env.get(k))), signedRequestDuCorps(body, req.headers.get("Content-Type") ?? ""));
  if (!lu.ok) {
    console.error("ig-deauth signed_request refusé", lu.raison);
    return json({ error: "signed_request_invalide" }, 400);
  }

  const sb = getServiceClient();
  const t = await retrouverCreatrices(sb, lu.userId);
  if (t.erreur) console.error("ig-deauth recherche", t.erreur);
  const base = `Accès retiré par la créatrice depuis Meta (user_id ${lu.userId})`;

  const lignes: { creator_id: string | null; ok: boolean; message: string; ig_username: string | null }[] = [];
  for (const creatorId of t.ids) {
    let message = `${base}, retrouvée par ${t.par}`;
    const { data: acc } = await sb.from("ig_accounts").select("username").eq("creator_id", creatorId).maybeSingle<{ username: string | null }>();
    const { error: delErr } = await sb.from("ig_accounts").delete().eq("creator_id", creatorId);
    if (delErr) message += ` ; jeton NON supprimé : ${delErr.message}`;
    const { data: c } = await sb.from("creators").select("ig").eq("id", creatorId).maybeSingle<{ ig: unknown }>();
    if (c) {
      const { error: upErr } = await sb.from("creators").update({ ig: igSansLien(c.ig) }).eq("id", creatorId);
      if (upErr) message += ` ; lien NON retiré : ${upErr.message}`;
    }
    lignes.push({ creator_id: creatorId, ok: true, message, ig_username: acc?.username ?? null });
  }
  if (!lignes.length) {
    lignes.push({ creator_id: null, ok: false, ig_username: null, message: t.erreur ? `${base} ; À REPRENDRE : recherche impossible (${t.erreur})` : `${base} ; aucun compte connecté avec cet identifiant` });
  }

  const { error: logErr } = await sb.from("ig_connexions").insert(lignes.map((l) => ({
    creator_id: l.creator_id, via: "meta", etape: "annulation", ok: l.ok, raison: null,
    message: l.message.slice(0, 400), ig_username: l.ig_username, account_type: null,
  })));
  if (logErr) console.error("ig-deauth ig_connexions", logErr.message);
  console.log("ig-deauth", JSON.stringify({ creators: t.ids, par: t.par, cle: CLES[lu.cle ?? 0] }));
  return json({ ok: true });
});
