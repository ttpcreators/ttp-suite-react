/**
 * Google Drive, juste ce qu'il faut pour ranger les sauvegardes : un dossier, des fichiers.
 * Autorisation « drive.file » : l'app ne voit QUE les fichiers qu'elle a créés elle-même,
 * jamais le reste du Drive.
 */
const API = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const FOLDER = "application/vnd.google-apps.folder";

export type DriveError = "autorisation_manquante" | "api_desactivee" | "drive_indisponible";

export class DriveFail extends Error {
  constructor(public code: DriveError, detail = "", public statut = 0) {
    super(`${code}${detail ? `: ${detail}` : ""}`);
  }
}

/** Code d'erreur lisible à partir d'une réponse Drive en échec. */
export function driveErrorOf(status: number, body: string): DriveError {
  if (status === 403 && /accessNotConfigured|has not been used|is disabled/i.test(body)) return "api_desactivee";
  if (status === 401 || (status === 403 && /insufficient|scope|permission/i.test(body))) return "autorisation_manquante";
  return "drive_indisponible";
}

async function call(token: string, url: string, init: RequestInit = {}): Promise<Record<string, unknown>> {
  const r = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) }, signal: AbortSignal.timeout(60_000) });
  const text = await r.text();
  if (!r.ok) throw new DriveFail(driveErrorOf(r.status, text), `${r.status} ${text.slice(0, 200)}`, r.status);
  return text ? JSON.parse(text) : {};
}

const q = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

/** Fichier (ou dossier) créé par l'app, par nom, dans `parent` (racine sinon). */
async function find(token: string, name: string, parent: string | null, folder: boolean): Promise<string | null> {
  const where = [`name = '${q(name)}'`, "trashed = false", folder ? `mimeType = '${FOLDER}'` : `mimeType != '${FOLDER}'`, `'${parent ?? "root"}' in parents`];
  const res = await call(token, `${API}?${new URLSearchParams({ q: where.join(" and "), fields: "files(id)", pageSize: "1", spaces: "drive" })}`);
  const files = (res.files ?? []) as { id: string }[];
  return files[0]?.id ?? null;
}

/** Dossier `name` dans `parent` (créé s'il n'existe pas). */
export async function ensureFolder(token: string, name: string, parent: string | null = null): Promise<string> {
  const found = await find(token, name, parent, true);
  if (found) return found;
  const res = await call(token, `${API}?fields=id`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, mimeType: FOLDER, ...(parent ? { parents: [parent] } : {}) }),
  });
  return String(res.id);
}

/** Au-delà, l'envoi en une fois n'est plus prévu par Drive : il se fait en deux temps. */
const ENVOI_SIMPLE_MAX = 5 * 1024 * 1024;

/** Envoi en deux temps : la fiche, puis les octets tels quels. */
async function envoiEnDeuxTemps(token: string, methode: "POST" | "PATCH", chemin: string, fiche: Record<string, unknown>, mime: string, octets: Uint8Array): Promise<string> {
  const r = await fetch(`${UPLOAD}${chemin}?uploadType=resumable&fields=id&supportsAllDrives=true`, {
    method: methode,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": mime, "X-Upload-Content-Length": String(octets.length) },
    body: JSON.stringify(fiche),
    signal: AbortSignal.timeout(30_000),
  });
  const texte = await r.text();
  if (!r.ok) throw new DriveFail(driveErrorOf(r.status, texte), `${r.status} ${texte.slice(0, 200)}`, r.status);
  const lieu = r.headers.get("location") ?? "";
  if (!lieu.startsWith("https://www.googleapis.com/")) throw new DriveFail("drive_indisponible", "adresse d'envoi absente");
  const res = await call(token, lieu, { method: "PUT", headers: { "Content-Type": mime }, body: octets as BodyInit });
  return String(res.id);
}

/**
 * Envoie un fichier dans `folder`. S'il existe déjà sous ce nom, il est REMPLACÉ (même
 * fichier, nouvelle version) : relancer la sauvegarde du mois ne crée pas de doublon.
 */
export async function putFile(token: string, folder: string, name: string, mimeType: string, bytes: Uint8Array): Promise<string> {
  const existing = await find(token, name, folder, false);
  if (bytes.length > ENVOI_SIMPLE_MAX) {
    return existing
      ? await envoiEnDeuxTemps(token, "PATCH", `/${existing}`, {}, mimeType, bytes)
      : await envoiEnDeuxTemps(token, "POST", "", { name, mimeType, parents: [folder] }, mimeType, bytes);
  }
  if (existing) {
    await call(token, `${UPLOAD}/${existing}?uploadType=media&fields=id`, { method: "PATCH", headers: { "Content-Type": mimeType }, body: new Blob([bytes as BlobPart], { type: mimeType }) });
    return existing;
  }
  const boundary = `ttp${crypto.randomUUID().replace(/-/g, "")}`;
  const meta = JSON.stringify({ name, parents: [folder], mimeType });
  const enc = new TextEncoder();
  const head = enc.encode(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`);
  const tail = enc.encode(`\r\n--${boundary}--`);
  const body = new Uint8Array(head.length + bytes.length + tail.length);
  body.set(head, 0);
  body.set(bytes, head.length);
  body.set(tail, head.length + bytes.length);
  const res = await call(token, `${UPLOAD}?uploadType=multipart&fields=id`, {
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body: new Blob([body as BlobPart]),
  });
  return String(res.id);
}

// Un dossier déplacé dans un Drive partagé reste à sa place pour l'app.
const PARTAGES = { supportsAllDrives: "true", includeItemsFromAllDrives: "true" };

/** Un fichier ou un dossier de l'app, retrouvé par sa marque invisible : où qu'il soit rangé, quel que soit son nom. */
async function parMarque(token: string, cle: string): Promise<string | null> {
  const where = `appProperties has { key='ttp' and value='${q(cle)}' } and trashed = false`;
  const res = await call(token, `${API}?${new URLSearchParams({ q: where, fields: "files(id)", pageSize: "1", spaces: "drive", ...PARTAGES })}`);
  return ((res.files ?? []) as { id: string }[])[0]?.id ?? null;
}

/** Le dossier qui porte la marque `cle`, créé dans `parent` (racine sinon) s'il n'existe pas. Le déplacer ou le renommer dans Drive ne le perd pas. */
export async function dossierMarque(token: string, nom: string, parent: string | null, cle: string): Promise<string> {
  const connu = await parMarque(token, cle);
  if (connu) return connu;
  const res = await call(token, `${API}?fields=id&supportsAllDrives=true`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: nom, mimeType: FOLDER, ...(parent ? { parents: [parent] } : {}), appProperties: { ttp: cle } }),
  });
  return String(res.id);
}

/**
 * Crée un NOUVEAU fichier : à la différence de putFile, il n'en remplace jamais un autre, même du
 * même nom. S'il en existe déjà un avec la marque `cle` (passage coupé juste après l'envoi), c'est
 * lui qui est rendu, sans doublon.
 */
export async function creerFichier(token: string, f: { dossier: string; nom: string; mime: string; octets: Uint8Array; cle: string }): Promise<string> {
  const connu = await parMarque(token, f.cle);
  if (connu) return connu;
  return await envoiEnDeuxTemps(token, "POST", "", { name: f.nom, mimeType: f.mime, parents: [f.dossier], appProperties: { ttp: f.cle } }, f.mime, f.octets);
}

/** Les octets d'un fichier créé par l'app (null s'il n'est plus dans Drive). */
export async function lireFichier(token: string, id: string): Promise<Uint8Array | null> {
  const r = await fetch(`${API}/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(60_000) });
  if (r.status === 404) return null;
  if (!r.ok) {
    const texte = await r.text();
    throw new DriveFail(driveErrorOf(r.status, texte), `${r.status} ${texte.slice(0, 200)}`, r.status);
  }
  return new Uint8Array(await r.arrayBuffer());
}
