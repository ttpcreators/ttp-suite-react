// ============================================================================
// lien/index.ts : ouvre un lien court envoyé par l'agence (table liens_courts).
// ----------------------------------------------------------------------------
// GET ?c=<lien> →
//   fichier (page /document/) : { type, titre, genre, url, telecharger, expire } ; `url` et
//     `telecharger` sont des adresses signées pour 2 heures, refaites à chaque ouverture.
//   gmail, instagram (page /relier/) : { type, url } ; `url` mène à la connexion.
// Lien inconnu ou expiré : la même réponse 404. Rien n'est compté, rien n'est gardé du visiteur.
// AUTH : verify_jwt = false (page publique). Garde-fous : CORS app seulement, code au hasard de
// 48 bits, date de fin obligatoire (31 jours au plus), chemin écrit par l'agence seulement.
// Règles : _shared/lienCourt.ts.
// ============================================================================
import { getServiceClient } from "../_shared/google.ts";
import { PROJECT_URL } from "../_shared/creatorBox.ts";
import { urlLien } from "../_shared/igConnexion.ts";
import { APP_ORIGIN } from "../_shared/lienApp.ts";
import { genreLien, lireCode, nomTelecharge } from "../_shared/lienCourt.ts";

const ORIGINES = [APP_ORIGIN, "http://localhost:5173", "http://localhost:4173"];
const DUREE = 2 * 3600;

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  const entetes: Record<string, string> = {
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    Vary: "Origin",
    ...(origin && ORIGINES.includes(origin) ? { "Access-Control-Allow-Origin": origin } : {}),
  };
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...entetes, "Content-Type": "application/json", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: entetes });
  if (origin && !ORIGINES.includes(origin)) return json({ error: "origin" }, 403);
  if (req.method !== "GET") return json({ error: "method" }, 405);

  const code = lireCode(new URL(req.url).searchParams.get("c"));
  if (!code) return json({ error: "ferme" }, 404);
  const sb = getServiceClient();
  const { data: l, error } = await sb.from("liens_courts").select("type, titre, bucket, cible, expire_le").eq("code", code).gt("expire_le", new Date().toISOString()).maybeSingle();
  if (error) return json({ error: "indisponible" }, 503);
  if (!l) return json({ error: "ferme" }, 404);

  if (l.type === "gmail") return json({ type: l.type, url: `${PROJECT_URL}/functions/v1/creator-box-callback?t=${encodeURIComponent(l.cible)}` });
  if (l.type === "instagram") return json({ type: l.type, url: urlLien(l.cible) });

  const depot = sb.storage.from(l.bucket);
  const [vue, tele] = await Promise.all([
    depot.createSignedUrl(l.cible, DUREE),
    depot.createSignedUrl(l.cible, DUREE, { download: nomTelecharge(l.titre, l.cible) }),
  ]);
  // Fichier supprimé depuis : la même réponse qu'un lien fermé.
  if (vue.error || tele.error || !vue.data?.signedUrl || !tele.data?.signedUrl) return json({ error: "ferme" }, 404);
  return json({ type: "fichier", titre: l.titre, genre: genreLien(l.bucket, l.cible), url: vue.data.signedUrl, telecharger: tele.data.signedUrl, expire: l.expire_le });
});
