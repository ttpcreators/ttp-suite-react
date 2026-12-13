// ============================================================================
// sauvegarde-semaine/index.ts : chaque lundi, un fichier Excel lisible (créateurs, collabs,
// factures) rangé dans le Google Drive de l'agence. Demande de Marc du 13 décembre 2026
// (idée 7) ; complète la sauvegarde mensuelle (monthly-backup), qui garde tout, en brut.
// ----------------------------------------------------------------------------
// Appels :
//   • pg_cron, le lundi matin : Authorization: Bearer <CRON_SECRET>. Le fichier part dans
//     Drive, « TTP Suite · Sauvegardes › Chaque semaine » : un fichier daté et
//     « ttp-lisible-a-jour.xlsx ». S'il n'est pas rangé : alerte Telegram (groupe TTP
//     Validation, _shared/validationBot.ts). L'état du passage va dans le blob agence (clé
//     `sauvegardeSemaine`, lue par Paramètres).
//   • bouton « Télécharger » de Paramètres : JWT d'un FONDATEUR. Le fichier revient
//     directement dans la réponse (application/octet-stream) ; rien n'est rangé.
// Le fichier contient des montants et des coordonnées : il ne passe ni par Storage ni par un
// lien public, et ne va jamais dans le dépôt.
// verify_jwt = false (config.toml) : l'appel du cron n'est pas un JWT.
// Contenu des onglets : _shared/sauvegardeLisible.ts ; écriture du classeur : _shared/xlsx.ts.
// ============================================================================

import { zipSync, strToU8 } from "npm:fflate@0.8.2";
import { CRON_SECRET, corsHeaders, getAccessToken, getServiceClient, timingSafeEqualStr } from "../_shared/google.ts";
import { DriveFail, ensureFolder, putFile } from "../_shared/drive.ts";
import { type Ligne, lireTable } from "../_shared/backupTables.ts";
import { COLONNES, DOSSIER_SEMAINE, type EtatSemaine, FICHIER_A_JOUR, feuillesLisibles, nomFichierSemaine, SAUVEGARDE_SEMAINE_KEY } from "../_shared/sauvegardeLisible.ts";
import { XLSX_MIME, xlsxFichiers } from "../_shared/xlsx.ts";
import { envoyerAlerte } from "../_shared/validationBot.ts";

type Sb = ReturnType<typeof getServiceClient>;
type Table = keyof typeof COLONNES;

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

/** Toutes les lignes d'une table, page par page dans l'ordre de l'id (règles de lireTable). */
function lire(sb: Sb, table: Table): Promise<{ rows: Ligne[]; partial: boolean }> {
  return lireTable({ cle: ["id"] }, async ({ apres, depuis, taille }) => {
    let q = sb.from(table).select(COLONNES[table]);
    if (apres !== undefined) q = q.gt("id", apres);
    const { data, error } = await q.order("id", { ascending: true }).range(depuis, depuis + taille - 1);
    return { data: data as unknown as Ligne[] | null, error };
  });
}

/** Jour à Paris, « AAAA-MM-JJ ». */
const jourParis = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get("Origin"));
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const sb = getServiceClient();
  const who = await authorize(req, sb);
  if (!who) return json({ error: "unauthorized" }, 401);
  const body = (await req.json().catch(() => ({}))) as { telecharger?: unknown };
  const telecharger = who === "founder" && body.telecharger === true;
  if (who === "founder" && !telecharger) return json({ error: "telecharger_seulement" }, 400);

  // 1) Les trois listes
  const [createurs, collabs, factures] = await Promise.all([lire(sb, "creators"), lire(sb, "collabs"), lire(sb, "invoices")]);
  const incompletes = [
    createurs.partial ? "créateurs" : "",
    collabs.partial ? "collabs" : "",
    factures.partial ? "factures" : "",
  ].filter(Boolean);
  if (!createurs.rows.length && !collabs.rows.length && !factures.rows.length) return json({ error: "lecture_impossible" }, 500);

  // 2) Le classeur
  const parties = xlsxFichiers(feuillesLisibles({ createurs: createurs.rows, collabs: collabs.rows, factures: factures.rows }));
  const zip = zipSync(Object.fromEntries(Object.entries(parties).map(([k, v]) => [k, strToU8(v)])), { level: 6 });
  const jour = jourParis(new Date());
  const nom = nomFichierSemaine(jour);

  if (telecharger) {
    return new Response(new Uint8Array(zip), {
      status: 200,
      headers: {
        ...cors,
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${nom}"`,
        "Cache-Control": "no-store",
      },
    });
  }

  // 3) Rangé dans Google Drive (même connexion Google que la sauvegarde mensuelle)
  let drive = "google_non_connecte";
  let token = "";
  try {
    token = await getAccessToken(sb);
  } catch {
    token = "";
  }
  if (token) {
    try {
      const racine = await ensureFolder(token, "TTP Suite · Sauvegardes");
      const dossier = await ensureFolder(token, DOSSIER_SEMAINE, racine);
      await putFile(token, dossier, nom, XLSX_MIME, zip);
      await putFile(token, dossier, FICHIER_A_JOUR, XLSX_MIME, zip);
      drive = "ok";
    } catch (e) {
      drive = e instanceof DriveFail ? e.code : "drive_indisponible";
      console.error("sauvegarde-semaine drive", String(e).slice(0, 300));
    }
  }

  const etat: EtatSemaine = {
    at: new Date().toISOString(),
    ok: drive === "ok",
    drive,
    lignes: { createurs: createurs.rows.length, collabs: collabs.rows.length, factures: factures.rows.length },
    ...(incompletes.length ? { incompletes } : {}),
  };
  try {
    const { error } = await sb.rpc("app_state_set", { p_key: SAUVEGARDE_SEMAINE_KEY, p_value: etat });
    if (error) console.error("sauvegarde-semaine app_state_set", error.message);
  } catch (e) {
    console.error("sauvegarde-semaine app_state_set", String(e).slice(0, 200));
  }

  // 4) Marc n'a un message que si le fichier n'est pas rangé, ou rangé incomplet.
  if (!etat.ok || incompletes.length) {
    const pourquoi = !etat.ok
      ? drive === "google_non_connecte" ? "Google n'est pas connecté (Planning, Google)" : drive === "autorisation_manquante" ? "Drive n'est pas autorisé (reconnecter Google)" : "Drive n'a pas répondu"
      : `listes lues en partie : ${incompletes.join(", ")}`;
    await envoyerAlerte(`Sauvegarde de la semaine : ${!etat.ok ? "fichier pas rangé dans Drive" : "fichier rangé mais incomplet"}, ${pourquoi}. Il se télécharge dans Paramètres, Sauvegarde de la semaine.`).catch(() => false);
  }
  return json({ ok: etat.ok, drive, lignes: etat.lignes, incompletes, octets: zip.length });
});
