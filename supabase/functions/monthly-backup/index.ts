// ============================================================================
// monthly-backup/index.ts : sauvegarde mensuelle envoyée par mail aux fondateurs.
// ----------------------------------------------------------------------------
// Une archive .zip avec :
//   • un CSV par table du travail de l'agence (contacts, roster, collabs, briefs,
//     factures, to-do, mails, DM, liste « ne plus contacter », mémoire d'Alfred…),
//     lisible dans Excel. La liste complète, et les tables exclues exprès (jetons,
//     quotas, journaux, caches) : _shared/backupTables.ts ; une table que la liste ne
//     classe pas est signalée dans le mail (contrôle des tables en base) ;
//   • les réglages de l'agence (blob __app_state__) en JSON, SANS le coffre des mots
//     de passe (credVault) ;
//   • un LISEZMOI.txt, qui dit aussi ce qui n'est pas dans l'archive.
// Les PDF des media kits publiés sur le site n'y sont plus : copiés à part dans Drive, un par un,
// une fois la sauvegarde faite (kits.ts). L'archive est écrite fichier par fichier (_shared/archive.ts) :
// une fonction n'a que 256 Mo de mémoire.
// L'archive est d'abord rangée dans Storage, bucket PRIVÉ « backups » (aucune politique :
// seul le serveur y accède ; les membres de l'agence ne voient pas les factures). Une fois
// rangée dans Google Drive, elle est retirée de Storage et le mail ne porte aucun lien. Sans
// Drive, elle reste dans Storage et le mail porte un lien de téléchargement valable 3 jours
// (LIEN_JOURS). Si l'archive dépasse ATTACH_MAX, elle n'est pas jointe.
//
// Appels :
//   • pg_cron, le 1er de chaque mois : Authorization: Bearer <CRON_SECRET> ;
//   • controle-matin, si celle du mois manque : le même secret, et { relance: true } ;
//   • bouton « Envoyer la sauvegarde maintenant » (Paramètres) : JWT d'un FONDATEUR.
// Google Drive : l'archive est aussi rangée dans « TTP Suite · Sauvegardes » (un .zip par
// mois), avec les contacts à part dans « Contacts » (contacts-AAAA-MM.csv + contacts-a-jour.csv).
// Autorisation « drive.file » (l'app ne voit que ses propres fichiers). Sans elle : le mail
// part quand même et dit quoi faire.
// Destinataires : les comptes fondateurs (adresse de connexion), ou la liste
// `backupRecipients` des réglages si elle existe, limitée à ses adresses de fondateurs ;
// si aucune ne l'est, le mail ne part pas (règles : destinatairesSauvegarde, _shared/backup.ts).
// Envoi : boîte partnerships@ (connexion Google de l'app, droit gmail.send).
// verify_jwt = false (config.toml) : l'appel du cron n'est pas un JWT.
// Sortie : { ok, month, files, bytes, attached, recipients } ou { error }.
// État : chaque passage écrit `backupStatus` dans le blob agence (_shared/backupStatus.ts).
// ============================================================================

import { strToU8, Zip, ZipDeflate } from "npm:fflate@0.8.2";
import { CRON_SECRET, corsHeaders, getAccessToken, getServiceClient, timingSafeEqualStr, waitUntil } from "../_shared/google.ts";
import { readAppState } from "../_shared/appState.ts";
import { Archive, type OutilsZip } from "../_shared/archive.ts";
import { backupMonth, destinatairesSauvegarde, mimeMessage, safeAppState, toCsv } from "../_shared/backup.ts";
import { DriveFail, ensureFolder, putFile, type DriveError } from "../_shared/drive.ts";
import { envoyerMime } from "../_shared/gmailBox.ts";
import { asBackupStatus, BACKUP_STATUS_KEY, derniereReussie, type SourceSauvegarde, statusFromResult, type BackupResult, type BackupStatus } from "../_shared/backupStatus.ts";
import { fichierCsv, type Ligne, lireTable, nomTable, type Schema, TABLES_SAUVEES, tablesDeLApi, tablesNonClassees, type TableSauvee, texteExclusions } from "../_shared/backupTables.ts";
import { copierKits, type Kit, type Kits, kitsPublies } from "./kits.ts";

const SITE = "https://ttpcreators.pro";
const AGENCY_DOMAIN = (Deno.env.get("AGENCY_MAIL_DOMAIN") ?? "ttpcreators.pro").toLowerCase();
/** Plus lourde, l'archive n'est pas jointe : écrire le mail prend sept à huit fois son poids en mémoire. */
const ATTACH_MAX = 12 * 1024 * 1024;
/** Durée du lien de téléchargement mis dans le mail (archive restée dans Storage). */
const LIEN_JOURS = 3;

type Sb = ReturnType<typeof getServiceClient>;

/** Lignes d'une table (schéma public ou agent), page par page dans l'ordre de sa clé
 *  (règles : lireTable, _shared/backupTables.ts). `partial` : la lecture s'est arrêtée
 *  (table absente, illisible, coupée en route ou trop grosse) : la sauvegarde le dit au
 *  lieu de passer pour complète. */
function allRows(sb: Sb, t: TableSauvee): Promise<{ rows: Ligne[]; partial: boolean }> {
  return lireTable(t, async ({ apres, depuis, taille }) => {
    let q = (t.schema === "public" ? sb.from(t.table) : sb.schema(t.schema).from(t.table)).select(t.colonnes ?? "*");
    if (apres !== undefined) q = q.gt(t.cle[0], apres);
    for (const c of t.cle) q = q.order(c, { ascending: true });
    const { data, error } = await q.range(depuis, depuis + taille - 1);
    // Colonnes choisies à l'exécution : le type déduit par supabase-js ne veut rien dire ici.
    return { data: data as unknown as Ligne[] | null, error };
  });
}

/**
 * Tables réellement en base dans un schéma (description OpenAPI de l'API, clé service),
 * au format de nomTable. null si l'API ne répond pas comme prévu : le contrôle est sauté.
 */
async function tablesEnBase(schema: Schema): Promise<string[] | null> {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return null;
  try {
    const r = await fetch(`${url}/rest/v1/`, {
      headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: "application/openapi+json", ...(schema === "public" ? {} : { "Accept-Profile": schema }) },
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) return null;
    const noms = tablesDeLApi(await r.json());
    return noms ? noms.map((table) => nomTable({ schema, table })) : null;
  } catch {
    return null;
  }
}

async function founderEmails(sb: Sb): Promise<string[]> {
  const { data } = await sb.from("profiles").select("user_id").eq("role", "agency").eq("agency_role", "founder");
  const emails: string[] = [];
  for (const p of (data ?? []) as { user_id: string }[]) {
    const { data: u } = await sb.auth.admin.getUserById(p.user_id);
    const e = u?.user?.email?.trim().toLowerCase();
    if (e && !emails.includes(e)) emails.push(e);
  }
  return emails;
}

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

/**
 * État du passage dans le blob agence (clé `backupStatus`, lue par Paramètres). UNE clé
 * via app_state_set (jsonb_set sous verrou de ligne), jamais le blob entier : si la
 * fonction SQL manque ou que l'écriture rate, la sauvegarde continue sans état.
 */
async function recordStatus(sb: Sb, status: BackupStatus): Promise<void> {
  try {
    const { error } = await sb.rpc("app_state_set", { p_key: BACKUP_STATUS_KEY, p_value: status });
    if (error) console.error("monthly-backup app_state_set", error.message);
  } catch (e) {
    console.error("monthly-backup app_state_set", String(e).slice(0, 200));
  }
}

/** `drive` : jeton et dossier de Drive où l'archive est rangée, pour y copier ensuite les media kits. */
type Out = { status: number; body: BackupResult & Record<string, unknown>; drive?: { token: string; dossier: string } };

/** Les media kits, une fois la sauvegarde faite et son état écrit. L'état dit combien sont copiés. */
async function rangerKits(sb: Sb, etat: BackupStatus, { token, dossier }: { token: string; dossier: string }): Promise<void> {
  // Un passage plus récent (second clic) a déjà écrit son état : le sien reste.
  const noter = async (kits: Kits) => {
    const enBase = asBackupStatus((await readAppState(sb).catch((): Record<string, unknown> => ({})))[BACKUP_STATUS_KEY]);
    if (enBase?.at === etat.at) await recordStatus(sb, { ...etat, kits });
  };
  const kits = await kitsPublies(SITE).catch((e): Kit[] => {
    console.error("monthly-backup media kits", String(e).slice(0, 200));
    return [];
  });
  await noter({ copies: 0, total: kits.length });
  if (kits.length) await noter(await copierKits(token, dossier, kits));
}

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get("Origin"));
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const sb = getServiceClient();
  const who = await authorize(req, sb);
  if (!who) return json({ error: "unauthorized" }, 401);

  // Chaque passage (cron ou bouton) laisse son état : « en cours » au départ, puis le
  // résultat. Un passage coupé net (limite de temps) reste « en cours » : Paramètres
  // l'affiche comme interrompu au bout de 15 minutes.
  const { relance } = (await req.json().catch(() => ({}))) as { relance?: unknown };
  const source: SourceSauvegarde = who !== "cron" ? "manuel" : relance === true ? "relance" : "cron";
  const startedAt = new Date();
  const okLe = derniereReussie(asBackupStatus((await readAppState(sb).catch((): Record<string, unknown> => ({})))[BACKUP_STATUS_KEY]));
  await recordStatus(sb, { at: startedAt.toISOString(), running: true, source, ...(okLe ? { okLe } : {}) });
  let out: Out;
  try {
    out = await runBackup(sb, startedAt);
  } catch (e) {
    console.error("monthly-backup", String(e).slice(0, 300));
    out = { status: 500, body: { error: "erreur_inattendue" } };
  }
  const etat = statusFromResult(startedAt, new Date(), source, out.body);
  if (!etat.ok && okLe) etat.okLe = okLe;
  await recordStatus(sb, etat);
  if (out.drive) waitUntil(rangerKits(sb, etat, out.drive));
  return json(out.body, out.status);
});

async function runBackup(sb: Sb, now: Date): Promise<Out> {
  const month = backupMonth(now);
  const archive = new Archive({ Zip, ZipDeflate } as unknown as OutilsZip);
  let contacts: Uint8Array | null = null; // rangés aussi à part dans Drive
  const counts: { name: string; n: string }[] = [];

  // 1) Tables → CSV (liste complète : _shared/backupTables.ts)
  const missing: string[] = []; // ce qui manque ou est incomplet dans cette sauvegarde
  for (const t of TABLES_SAUVEES) {
    const nom = nomTable(t);
    const { rows, partial } = await allRows(sb, t);
    if (partial) missing.push(rows.length ? `${nom} (incomplète)` : nom);
    if (partial && !rows.length) continue;
    const csv = strToU8(toCsv(rows));
    archive.ajouter(fichierCsv(t), csv);
    if (nom === "contacts") contacts = csv;
    counts.push({ name: nom, n: `${rows.length} ligne${rows.length > 1 ? "s" : ""}${partial ? " · incomplète" : ""}` });
  }

  // 1 bis) Contrôle : une table en base que la liste ne classe pas (ni sauvegardée, ni exclue
  // exprès) n'est pas dans l'archive : le mail et l'état de la sauvegarde le disent.
  const nonClassees: string[] = [];
  let controle = true;
  for (const schema of ["public", "agent"] as const) {
    const enBase = await tablesEnBase(schema);
    if (!enBase) {
      controle = false;
      console.error("monthly-backup contrôle des tables illisible", schema);
      continue;
    }
    nonClassees.push(...tablesNonClassees(enBase));
  }

  // 2) Réglages de l'agence (sans le coffre)
  let state: Record<string, unknown> = {};
  let reglagesLus = true; // sinon on ne sait pas à qui envoyer (backupRecipients) : pas de mail
  try {
    state = await readAppState(sb, "tout"); // ligne commune, ligne argent des fondateurs et clés à part
  } catch {
    state = {};
    reglagesLus = false;
    missing.push("réglages de l'agence");
  }
  archive.ajouter("reglages-agence.json", strToU8(JSON.stringify(safeAppState(state), null, 2)));

  // 3) Le LISEZMOI, puis l'archive
  archive.ajouter("LISEZMOI.txt", strToU8(
    `Sauvegarde TTP Suite de ${month}.\r\n\r\n` +
      "donnees/ : un fichier CSV par liste de l'app (ouvrir avec Excel ou Numbers ; séparateur point-virgule).\r\n" +
      "donnees/agent/ : la mémoire, les leçons et le travail d'Alfred.\r\n" +
      "reglages-agence.json : réglages de l'agence (factures, contrats, notes…), sans le coffre des mots de passe.\r\n\r\n" +
      `${texteExclusions()}\r\n` +
      (nonClassees.length ? `\r\nAttention : tables nouvelles en base, pas encore classées, donc pas sauvegardées : ${nonClassees.join(", ")}.\r\n` : "") +
      "\r\nDocument confidentiel : coordonnées de contacts et données de facturation.\r\n",
  ));
  const zip = archive.finir();
  const name = `sauvegarde-ttp-${month}.zip`;

  // 4) Rangée dans Storage (le lien éventuel est créé après Drive, étape 5 bis)
  const path = name;
  let link = "";
  const up = await sb.storage.from("backups").upload(path, zip, { contentType: "application/zip", upsert: true });

  // 5) Google Drive (même jeton Google que l'envoi du mail)
  let token = "";
  try {
    token = await getAccessToken(sb);
  } catch {
    token = "";
  }
  let drive: "ok" | DriveError | "google_non_connecte" = "google_non_connecte";
  let dossier = "";
  if (token) {
    try {
      const root = await ensureFolder(token, "TTP Suite · Sauvegardes");
      dossier = root;
      await putFile(token, root, name, "application/zip", zip);
      if (contacts) {
        const dir = await ensureFolder(token, "Contacts", root);
        await putFile(token, dir, `contacts-${month}.csv`, "text/csv", contacts);
        await putFile(token, dir, "contacts-a-jour.csv", "text/csv", contacts);
      }
      drive = "ok";
    } catch (e) {
      drive = e instanceof DriveFail ? e.code : "drive_indisponible";
      console.error("monthly-backup drive", String(e).slice(0, 300));
    }
  }
  // 5 bis) Rangée dans Drive : retirée de Storage, aucun lien dans le mail. Sinon, lien court.
  let stored = !up.error;
  if (stored && drive === "ok") {
    const { error: rmErr } = await sb.storage.from("backups").remove([path]);
    if (rmErr) console.error("monthly-backup retrait de Storage", rmErr.message.slice(0, 200));
    else stored = false;
  }
  if (stored) {
    const { data: s } = await sb.storage.from("backups").createSignedUrl(path, LIEN_JOURS * 86400);
    link = s?.signedUrl ?? "";
  }
  const driveNote =
    drive === "ok"
      ? `<p>Rangée aussi dans ton Google Drive : dossier « TTP Suite · Sauvegardes » (les contacts à part dans « Contacts » ; les media kits suivent dans « Media kits »).</p>`
      : drive === "api_desactivee"
        ? `<p style="color:#b00020">Pas rangée dans Google Drive : l'API Google Drive n'est pas activée pour l'app (console Google Cloud).</p>`
        : drive === "autorisation_manquante"
          ? `<p style="color:#b00020">Pas rangée dans Google Drive : reconnecte Google dans Paramètres pour autoriser Drive.</p>`
          : `<p style="color:#b00020">Pas rangée dans Google Drive cette fois (Drive injoignable).</p>`;

  // 6) Mail aux fondateurs. Une sauvegarde contient tout l'argent de l'agence : elle ne part
  // que chez des fondateurs ; `backupRecipients` sert seulement à en choisir certains. Sans
  // destinataire sûr, pas de mail : l'archive est déjà dans Storage (et Drive).
  const dest = destinatairesSauvegarde(state.backupRecipients, await founderEmails(sb), reglagesLus);
  const suite = drive === "ok" ? { drive: { token, dossier } } : {};
  if ("error" in dest) return { status: 409, body: { error: dest.error, stored, link: Boolean(link), drive }, ...suite };
  const to = dest.to;
  const ecartees = dest.ignorees
    ? `<p style="color:#b00020">Pas envoyée à ${dest.ignorees === 1 ? "1 adresse" : `${dest.ignorees} adresses`} de la liste des destinataires (réglage backupRecipients) : ce ne sont pas des adresses de connexion de fondateurs.</p>`
    : "";
  const attach = zip.length <= ATTACH_MAX;
  const mb = (zip.length / 1024 / 1024).toFixed(1).replace(".", ",");
  // État de la sauvegarde : ce qui n'a pas pu être lu, et les tables pas classées.
  const manque = [...missing, ...nonClassees.map((n) => `${n} (table pas classée)`)];
  const html =
    `<p>Bonjour,</p><p>Voici la sauvegarde mensuelle de TTP Suite (${month}).` +
    (attach
      ? " L'archive est jointe à ce mail."
      : link
        ? ` L'archive fait ${mb} Mo : trop lourde pour être jointe, elle est à télécharger avec le lien ci-dessous.`
        : ` L'archive fait ${mb} Mo : trop lourde pour être jointe.`) +
    `</p>` +
    (missing.length ? `<p style="color:#b00020"><b>Sauvegarde incomplète.</b> Non lu ce jour-là : ${missing.join(", ")}. Relance « Envoyer maintenant » dans Paramètres.</p>` : "") +
    (nonClassees.length ? `<p style="color:#b00020"><b>Tables pas sauvegardées.</b> Nouvelles en base, pas encore classées : ${nonClassees.join(", ")}. À ajouter à la liste de la sauvegarde (_shared/backupTables.ts).</p>` : "") +
    (controle ? "" : `<p style="color:#777;font-size:12px">Contrôle des tables en base impossible ce jour-là : la liste de l'app fait foi.</p>`) +
    ecartees +
    (link ? `<p><a href="${link}">Télécharger la sauvegarde (${mb} Mo)</a> · lien valable ${LIEN_JOURS} jours.</p>` : "") +
    driveNote +
    `<table style="border-collapse:collapse;font-size:13px">${counts.map((c) => `<tr><td style="padding:2px 12px 2px 0">${c.name}</td><td style="padding:2px 0;color:#555">${c.n}</td></tr>`).join("")}</table>` +
    `<p style="color:#777;font-size:12px">Le coffre des mots de passe n'est jamais inclus. Garde ce mail en lieu sûr.</p>`;
  const raw = mimeMessage({
    from: `TTP Suite <partnerships@${AGENCY_DOMAIN}>`,
    to,
    subject: `Sauvegarde TTP Suite · ${month}${manque.length ? " · incomplète" : ""}`,
    html,
    attachments: attach ? [{ filename: name, mimeType: "application/zip", bytes: zip }] : [],
  });
  if (!token) return { status: 409, body: { error: "google_non_connecte", stored, link: Boolean(link), drive } };
  const sent = await envoyerMime(token, raw, 60_000);
  if (!sent.ok) {
    console.error("monthly-backup send", sent.status, (await sent.text()).slice(0, 300));
    return { status: 502, body: { error: "envoi_echoue", stored, link: Boolean(link), drive }, ...suite };
  }
  return { status: 200, body: { ok: true, month, files: archive.noms.length, bytes: zip.length, attached: attach, stored, link: Boolean(link), recipients: to.length, missing: manque, drive }, ...suite };
}
