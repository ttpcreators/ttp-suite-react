// ============================================================================
// copie-fichiers/index.ts : chaque nuit, les fichiers de l'agence copiés dans son Google Drive
// (demande de Marc, 29 décembre 2026).
// ----------------------------------------------------------------------------
// Copiés : les fichiers de l'app (contrats, factures, captures, briefs…) et les PDF et Word des mails
// reçus et envoyés des deux boîtes. Pas les vidéos. Rangés « TTP Suite · Fichiers › créateur › type ».
// Un fichier supprimé dans l'app reste dans Drive : c'est une sauvegarde, jamais un miroir.
// Appels :
//   • pg_cron, toutes les 10 minutes la nuit : Authorization: Bearer <CRON_SECRET>. Chaque passage
//     avance d'un morceau ; une fois tout copié, les suivants s'arrêtent aussitôt.
//   • bouton « Copier maintenant » de Paramètres : JWT d'un FONDATEUR.
// L'état va dans le blob agence (clé `copieFichiers`, lue par Paramètres). Alerte Telegram si rien
// n'a marché depuis plus d'un jour, une fois par jour au plus.
// Droit Google : « drive.file », l'app ne voit que les fichiers qu'elle a créés elle-même.
// verify_jwt = false (config.toml) : l'appel du cron n'est pas un JWT.
// Le travail : passage.ts ; les règles : _shared/copieFichiers.ts ; la base : sql/2026-12-29-copie-fichiers.sql.
// ============================================================================

import { CRON_SECRET, corsHeaders, getAccessToken, getServiceClient, timingSafeEqualStr } from "../_shared/google.ts";
import { readAppState } from "../_shared/appState.ts";
import { aAlerter, COPIE_FICHIERS_KEY, dejaFait, type EtatCopie, raisonArret } from "../_shared/copieFichiers.ts";
import { readExclusivites } from "../_shared/exclusivites.ts";
import { boxToken, talentAddress } from "../_shared/gmailBox.ts";
import { envoyerAlerte } from "../_shared/validationBot.ts";
import { type Base, passage } from "./passage.ts";

type Sb = ReturnType<typeof getServiceClient>;
const DOMAINE = (Deno.env.get("AGENCY_MAIL_DOMAIN") ?? "ttpcreators.pro").toLowerCase();

async function authorize(req: Request, sb: Sb): Promise<"cron" | "founder" | null> {
  const authz = req.headers.get("Authorization") ?? "";
  const token = authz.startsWith("Bearer ") ? authz.slice(7).trim() : "";
  if (!token) return null;
  if (timingSafeEqualStr(token, CRON_SECRET)) return "cron";
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data?.user) return null;
  const { data: prof } = await sb.from("profiles").select("role, agency_role").eq("user_id", data.user.id).maybeSingle<{ role: string; agency_role: string | null }>();
  return prof?.role === "agency" && prof.agency_role === "founder" ? "founder" : null;
}

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get("Origin"));
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const sb = getServiceClient();
  const who = await authorize(req, sb);
  if (!who) return json({ error: "unauthorized" }, 401);

  const { data: bilan, error } = await sb.rpc("copie_fichiers_bilan");
  if (error) return json({ error: "sql_a_appliquer", detail: error.message }, 503); // sql/2026-12-29-copie-fichiers.sql
  const avant = ((bilan as { etat?: Partial<EtatCopie> | null } | null)?.etat ?? null) as Partial<EtatCopie> | null;
  if (who === "cron" && dejaFait(avant, new Date())) return json({ ok: true, deja: true });

  let etat: EtatCopie;
  try {
    const contrats = new Map(readExclusivites((await readAppState(sb)).exclusivites).filter((e) => e.docPath).map((e) => [e.docPath as string, { createur: e.creator, marque: e.brand }]));
    etat = await passage({
      sb: sb as unknown as Base,
      drive: await getAccessToken(sb).catch(() => ""),
      boites: { partnerships: () => boxToken(sb, "partnerships", "read"), ...(talentAddress() ? { talent: () => boxToken(sb, "talent", "read") } : {}) },
      domaine: DOMAINE,
      contrats,
    }, avant);
  } catch (e) {
    console.error("copie-fichiers", String(e).slice(0, 300));
    etat = { fichiers: 0, videos: 0, videosOctets: 0, echecs: 0, restants: 0, ...avant, at: new Date().toISOString(), ok: false, drive: "lecture_impossible" };
    delete etat.complet;
  }

  const maintenant = new Date();
  if (who === "cron" && aAlerter(etat, maintenant)) {
    const pourquoi = etat.ok ? `la boîte ${etat.boitesEnPanne!.join(" et ")}@ n'a pas répondu` : raisonArret(etat.drive);
    if (await envoyerAlerte(`Copie des fichiers dans Drive : à l'arrêt depuis plus d'un jour, ${pourquoi}. Rien n'est perdu, la copie reprendra où elle en était.`)) etat.alerte = maintenant.toISOString();
  }
  const ecrit = await sb.rpc("app_state_set", { p_key: COPIE_FICHIERS_KEY, p_value: etat });
  if (ecrit.error) console.error("copie-fichiers app_state_set", ecrit.error.message);
  return json({ ok: etat.ok, etat });
});
