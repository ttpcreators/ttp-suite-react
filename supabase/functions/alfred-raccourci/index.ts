// ============================================================================
// alfred-raccourci : « Dis Siri, Alfred » (demande de Marc, 2 décembre 2026).
// POST { texte } avec l'en-tête x-alfred-cle = le secret ALFRED_RACCOURCI_SECRET (posé par Marc
// avec supabase secrets set, et une seule fois dans son raccourci). La phrase devient une demande
// à Alfred (agent.demandes, auteur « Marc (Siri) »), qu'il reçoit dans la minute et à laquelle il
// répond sur Telegram, comme à une demande écrite dans l'app. Rien ne part chez personne sans le
// « oui » de Marc : c'est Alfred qui prépare. 30 demandes par heure au plus. verify_jwt = false
// (config.toml) : l'iPhone n'a pas de session, le secret en tient lieu.
// ============================================================================

import { getServiceClient } from "../_shared/google.ts";
import { RACCOURCIS_PAR_HEURE, cleValide, lireRaccourci } from "../_shared/raccourci.ts";

const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false, message: "POST seulement." }, 405);
  if (!cleValide(req.headers.get("x-alfred-cle"), Deno.env.get("ALFRED_RACCOURCI_SECRET"))) return json({ ok: false, message: "Code du raccourci refusé." }, 401);
  const lu = lireRaccourci(await req.json().catch(() => ({})));
  if ("erreur" in lu) return json({ ok: false, message: lu.erreur }, 400);
  const db = getServiceClient().schema("agent");
  const { count } = await db.from("demandes").select("id", { count: "exact", head: true }).eq("auteur", "Marc (Siri)").gte("cree_le", new Date(Date.now() - 3600_000).toISOString());
  if ((count ?? 0) >= RACCOURCIS_PAR_HEURE) return json({ ok: false, message: "Trop de demandes cette heure-ci : écris à Alfred sur Telegram." }, 429);
  const { error } = await db.from("demandes").insert({ texte: lu.texte, contexte: "Siri", auteur: "Marc (Siri)" });
  if (error) return json({ ok: false, message: `Pas envoyé : ${error.message}` }, 500);
  return json({ ok: true, message: "Envoyé à Alfred. Il te répond sur Telegram." });
});
