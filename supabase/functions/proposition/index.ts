// ============================================================================
// proposition/index.ts : la page de vente privée d'une marque (app.ttpcreators.pro/proposition/).
// ----------------------------------------------------------------------------
// GET  ?p=<lien> → { page } : la version mise en ligne, champ par champ (pagePublique). Lien
//        inconnu, brouillon, coupé ou expiré : la même réponse 404, pour ne rien apprendre.
//        Lire la page ne compte RIEN et ne prévient personne.
// POST { p, type, c } : la page ne demande rien à la marque (Gianni, 1er janvier 2027), elle répond par mail.
//   « ouverture » : un lien venu d'un mail porte le code du contact (`c`) : sa visite est comptée, et la page
//        dit comment refuser (docs/suivi-liens.md). Une par demi-heure au plus. Sans code : rien.
//   « retrait »   : il refuse : les ouvertures comptées sont effacées, le contact n'est plus suivi.
// Aucune adresse IP, aucun appareil, aucun cookie : ni gardés, ni écrits dans les journaux.
// AUTH : verify_jwt = false (page publique). Garde-fous : CORS app seulement, lien au hasard (48 bits, page fermée après sa date),
// une ouverture = une ligne (proposition_id, cle), plafond par page et par jour.
// Règles : _shared/pageVente.ts. Page : public/proposition/.
// ============================================================================

import { getServiceClient } from "../_shared/google.ts";
import { APP_ORIGIN, ligneOuvrir } from "../_shared/lienApp.ts";
import { PLAFOND_OUVERTURES, alerteOuverture, cleOuverture, etatPage, lireEnvoi, lireLien, lirePage, pagePublique } from "../_shared/pageVente.ts";
import { makePayload, pushReady, sendTo } from "../_shared/push.ts";
import { couper } from "../_shared/texteSur.ts";
import { envoyerAlerte } from "../_shared/validationBot.ts";

const ORIGINES = [APP_ORIGIN, "http://localhost:5173", "http://localhost:4173"];
const jourParis = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
type Sb = ReturnType<typeof getServiceClient>;
type Ligne = { id: string; marque: string; publie: unknown; publie_le: string | null; coupe_le: string | null };

async function lire(sb: Sb, jeton: string): Promise<Ligne | null | "panne"> {
  const l = lireLien(jeton);
  if (!l) return null;
  const q = sb.from("propositions").select("id, marque, publie, publie_le, coupe_le");
  // Lien court : le début du jeton, qui n'est fait que de 0-9 et a-f.
  const { data, error } = await ("jeton" in l ? q.eq("jeton", l.jeton) : q.like("jeton", `${l.debut}%`)).maybeSingle();
  if (error) return "panne";
  return data && etatPage(data as Ligne, jourParis()) === "en_ligne" ? (data as Ligne) : null;
}

/** Marc et Alfred sont prévenus. Rien ici ne fait échouer la visite de la marque. */
async function prevenir(sb: Sb, l: Ligne, texte: string) {
  const lien = `/?open=view&view=pagesvente&item=${l.id}`;
  await Promise.allSettled([
    envoyerAlerte(`${texte}\n${ligneOuvrir(lien)}`),
    pushReady()
      ? sendTo(sb, { agency: true }, makePayload({ kind: "team", title: `Page de vente : ${couper(l.marque, 60)}`, body: "La marque a ouvert sa page.", url: lien, tag: `ttp-page-${l.id}` }))
      : Promise.resolve(),
    sb.schema("agent").from("evenements").insert({ type: "page_vente", cible: couper(l.marque, 120), detail: couper(texte, 300), lien, silencieux: true }),
  ]);
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  const entetes: Record<string, string> = {
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    Vary: "Origin",
    ...(origin && ORIGINES.includes(origin) ? { "Access-Control-Allow-Origin": origin } : {}),
  };
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...entetes, "Content-Type": "application/json", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: entetes });
  if (origin && !ORIGINES.includes(origin)) return json({ error: "origin" }, 403);
  const sb = getServiceClient();

  if (req.method === "GET") {
    const jeton = new URL(req.url).searchParams.get("p") ?? "";
    const l = await lire(sb, jeton);
    if (l === "panne") return json({ error: "indisponible" }, 503);
    return l ? json({ page: pagePublique(lirePage(l.publie)) }) : json({ error: "fermee" }, 404);
  }
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const brut = await req.text();
  if (brut.length > 8000) return json({ error: "taille" }, 413);
  let corps: unknown = null;
  try { corps = JSON.parse(brut); } catch { /* lireEnvoi refuse */ }
  const lu = lireEnvoi(corps);
  if ("erreur" in lu) return json({ error: lu.erreur }, 400);
  const { e } = lu;
  const l = await lire(sb, lu.jeton);
  if (l === "panne") return json({ error: "indisponible" }, 503);
  if (!l) return json({ error: "fermee" }, 404);

  const suivi = () => sb.from("propositions_suivi");
  // Le contact, pas seulement la page : sans réponse de la base, la page continue comme avant.
  const page12 = `proposition/${lu.jeton.length === 64 ? lu.jeton.slice(0, 12) : lu.jeton.slice(-12)}`;
  if (e.type === "retrait") {
    const { data: connu } = await sb.from("suivi_contacts").select("code").eq("code", e.suivi).maybeSingle();
    if (!connu) return json({ ok: true }); // un code inventé n'efface rien
    const { error: eR } = await sb.rpc("lien_refus", { p_code: e.suivi });
    if (eR) return json({ error: "indisponible" }, 503);
    const { error } = await suivi().delete().eq("proposition_id", l.id).eq("type", "ouverture");
    return error ? json({ error: "indisponible" }, 503) : json({ ok: true });
  }
  // Un code inconnu, une personne qui a refusé, ou un lien jamais envoyé : rien n'est compté, et Marc n'est pas
  // dérangé. La réponse est la même pour tous : la page n'apprend pas si un code existe.
  const [contact, envoi] = await Promise.all([
    sb.from("suivi_contacts").select("code").eq("code", e.suivi).is("refus_le", null).maybeSingle(),
    sb.from("suivi_envois").select("code").eq("code", e.suivi).eq("page", page12).limit(1),
  ]);
  if (!contact.data || !envoi.data?.length) return json({ ok: true });
  await sb.rpc("lien_ouvert", { p_code: e.suivi, p_page: page12 });

  const { count, error: eC } = await suivi().select("id", { count: "exact", head: true }).eq("proposition_id", l.id).eq("type", "ouverture").gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
  if (eC) return json({ error: "indisponible" }, 503);
  if ((count ?? 0) >= PLAFOND_OUVERTURES) return json({ error: "trop" }, 429);
  const { data: neuve, error } = await suivi().upsert({ proposition_id: l.id, type: "ouverture", cle: cleOuverture(Date.now()) }, { onConflict: "proposition_id,cle", ignoreDuplicates: true }).select("id");
  if (error) return json({ error: "indisponible" }, 503);
  if (!neuve?.length) return json({ ok: true }); // deux ouvertures dans la même demi-heure
  const { count: fois } = await suivi().select("id", { count: "exact", head: true }).eq("proposition_id", l.id).eq("type", "ouverture");
  await prevenir(sb, l, alerteOuverture(l.marque, fois ?? 1));
  return json({ ok: true });
});
