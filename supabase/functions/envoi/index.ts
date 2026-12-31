// ============================================================================
// envoi/index.ts : la page d'un document envoyé par l'agence (app.ttpcreators.pro/recu/).
// ----------------------------------------------------------------------------
// GET  ?ping=1 → { ok } : l'app vérifie que la fonction est là avant de mettre un lien dans un mail.
// GET  ?c=<lien> → le document (adresses signées pour 2 heures), qui l'envoie, et la confirmation s'il
//        y en a une. Lire la page ne compte RIEN, n'écrit RIEN et ne prévient personne.
// POST { c, geste: "confirmer", nom } : le visiteur a choisi « Ouvrir et confirmer ». Nom et heure notés,
//        l'agence est prévenue une seule fois (fondateurs seulement pour une facture, un avoir, un devis).
// POST { c, geste: "annuler" } : le nom et l'heure sont effacés.
// Lien inconnu, fermé ou expiré : la même réponse 404. Aucune adresse IP, aucun appareil, aucun cookie.
// Un lien expiré perd son fichier, une ligne (donc le nom confirmé) est effacée au bout de 12 mois.
// AUTH : verify_jwt = false (page publique). Garde-fous : CORS app seulement, lien au hasard (96 bits),
// date de fin, 30 confirmations au plus par lien.
// Règles : _shared/envoi.ts. Page : public/recu/.
// ============================================================================
import { getServiceClient } from "../_shared/google.ts";
import { APP_ORIGIN } from "../_shared/lienApp.ts";
import { CONFIRMATIONS_MAX, GARDE_MOIS, alerteEnvoi, envoiArgent, lireDemande, lireJeton, objetEnvoi, type TypeEnvoi, type Vers } from "../_shared/envoi.ts";
import { nomTelecharge } from "../_shared/lienCourt.ts";
import { makePayload, pushReady, sendTo } from "../_shared/push.ts";

// L'app iPhone (capacitor://localhost) ne fait que le ping.
const ORIGINES = [APP_ORIGIN, "capacitor://localhost", "http://localhost:5173", "http://localhost:4173"];
const DUREE = 2 * 3600;
type Sb = ReturnType<typeof getServiceClient>;
type Ligne = {
  id: string; type: TypeEnvoi; titre: string; ref: string | null; marque: string | null; createur: string | null; vers: Vers; nom_attendu: string | null;
  langue: "fr" | "en"; expediteur: string; chemin: string; apercu: string | null; expire_le: string; recu_le: string | null; recu_par: string | null; confirmations: number; notifie: boolean;
};
const COLONNES = "id, type, titre, ref, marque, createur, vers, nom_attendu, langue, expediteur, chemin, apercu, expire_le, recu_le, recu_par, confirmations, notifie";

async function lire(sb: Sb, jeton: string): Promise<Ligne | null | "panne"> {
  const { data, error } = await sb.from("envois").select(COLONNES).eq("jeton", jeton).is("ferme_le", null).gt("expire_le", new Date().toISOString()).maybeSingle();
  return error ? "panne" : (data as Ligne | null);
}

/** Le ménage, quelques lignes à la fois : fichiers des liens finis, mails jamais partis, noms trop vieux. */
async function ranger(sb: Sb) {
  const il_y_a = (jours: number) => new Date(Date.now() - jours * 86_400_000).toISOString();
  const effacer = async (l: { chemin: string; apercu: string | null }[]) => {
    const chemins = l.flatMap((x) => [x.chemin, x.apercu]).filter((x): x is string => !!x);
    return !chemins.length || !(await sb.storage.from("envois").remove(chemins)).error;
  };
  const { data: vieux } = await sb.from("envois").select("id, chemin, apercu").or(`created_at.lt.${il_y_a(GARDE_MOIS * 30.5)},and(envoye_le.is.null,created_at.lt.${il_y_a(30)})`).limit(20);
  if (vieux?.length && await effacer(vieux)) await sb.from("envois").delete().in("id", vieux.map((x) => x.id));
  const { data: finis } = await sb.from("envois").select("id, chemin, apercu").is("efface_le", null).lt("expire_le", new Date().toISOString()).limit(20);
  if (finis?.length && await effacer(finis)) await sb.from("envois").update({ efface_le: new Date().toISOString() }).in("id", finis.map((x) => x.id));
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  const entetes: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    Vary: "Origin",
    ...(origin && ORIGINES.includes(origin) ? { "Access-Control-Allow-Origin": origin } : {}),
  };
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...entetes, "Content-Type": "application/json", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: entetes });
  if (origin && !ORIGINES.includes(origin)) return json({ error: "origin" }, 403);
  const sb = getServiceClient();

  if (req.method === "GET") {
    const q = new URL(req.url).searchParams;
    if (q.has("ping")) {
      const { error } = await sb.from("envois").select("id").limit(1);
      if (error) return json({ error: "table" }, 503);
      await ranger(sb).catch(() => undefined);
      return json({ ok: true });
    }
    const jeton = lireJeton(q.get("c"));
    const l = jeton ? await lire(sb, jeton) : null;
    if (l === "panne") return json({ error: "indisponible" }, 503);
    if (!l) return json({ error: "ferme" }, 404);
    const depot = sb.storage.from("envois");
    const [vue, tele, apercu] = await Promise.all([
      depot.createSignedUrl(l.chemin, DUREE),
      depot.createSignedUrl(l.chemin, DUREE, { download: nomTelecharge(l.titre, l.chemin) }),
      l.apercu ? depot.createSignedUrl(l.apercu, DUREE) : Promise.resolve(null),
    ]);
    if (!vue.data?.signedUrl || !tele.data?.signedUrl) return json({ error: "ferme" }, 404);
    return json({
      type: l.type, fr: objetEnvoi(l, false), en: objetEnvoi(l, true), langue: l.langue, expediteur: l.expediteur, nom: l.nom_attendu ?? "",
      vue: vue.data.signedUrl, telecharger: tele.data.signedUrl, apercu: apercu?.data?.signedUrl ?? null, expire: l.expire_le,
      recu: l.recu_le ? { le: l.recu_le, par: l.recu_par ?? "" } : null,
    });
  }
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const brut = await req.text();
  if (brut.length > 2000) return json({ error: "taille" }, 413);
  let corps: unknown = null;
  try { corps = JSON.parse(brut); } catch { /* lireDemande refuse */ }
  const d = lireDemande(corps);
  if ("erreur" in d) return json({ error: d.erreur }, 400);
  const l = await lire(sb, d.jeton);
  if (l === "panne") return json({ error: "indisponible" }, 503);
  if (!l) return json({ error: "ferme" }, 404);

  if (d.geste === "annuler") {
    const { error } = await sb.from("envois").update({ recu_le: null, recu_par: null }).eq("id", l.id);
    return error ? json({ error: "indisponible" }, 503) : json({ ok: true });
  }
  if (l.recu_le) return json({ ok: true, recu: { le: l.recu_le, par: l.recu_par ?? "" } }); // déjà confirmé : le premier nom reste
  if (l.confirmations >= CONFIRMATIONS_MAX) return json({ error: "trop" }, 429);
  const le = new Date().toISOString();
  const { data: neuve, error } = await sb.from("envois").update({ recu_le: le, recu_par: d.nom, confirmations: l.confirmations + 1, notifie: true }).eq("id", l.id).is("recu_le", null).select("id");
  if (error) return json({ error: "indisponible" }, 503);
  // Prévenue une seule fois, même si la confirmation est annulée puis refaite. Un raté ne change rien pour la marque.
  if (neuve?.length && !l.notifie && pushReady()) {
    await sendTo(sb, { agency: true, ...(envoiArgent(l.type) ? { audience: "founders" as const } : {}) }, makePayload({ kind: "team", ...alerteEnvoi(l), url: `/?open=view&view=envois&item=${l.id}`, tag: `ttp-envoi-${l.id}` })).catch(() => undefined);
  }
  return json({ ok: true, recu: { le, par: d.nom } });
});
