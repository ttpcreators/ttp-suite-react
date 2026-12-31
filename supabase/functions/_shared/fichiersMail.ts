// Tout ce qu'on peut sortir d'un mail (demande de Marc, 31 décembre 2026 : « si je lui demande d'extraire
// un document, une photo vue par mail, qu'il le fasse »). Avant, seuls les fichiers joints qui portent un nom
// étaient vus : une photo collée dans le texte ou un bouton « Télécharger » passaient pour « pas de pièce jointe ».
// Logique pure, testée par fichiersMail.test.ts.

export type Partie = { mimeType?: string; filename?: string; headers?: { name: string; value: string }[]; body?: { data?: string; size?: number; attachmentId?: string }; parts?: Partie[] };
/** `decor` : sans doute un logo de signature. `piece` : l'identifiant Gmail ; absent, le contenu est déjà dans `data`. */
export type FichierMail = { nom: string; type: string; octets: number; genre: "joint" | "photo" | "decor"; piece?: string; data?: string };

const EXT: Record<string, string> = {
  "image/jpeg": "jpg", "image/jpg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp", "image/heic": "heic", "image/heif": "heic", "image/tiff": "tiff", "image/avif": "avif",
  "application/pdf": "pdf", "application/zip": "zip", "video/mp4": "mp4", "video/quicktime": "mov", "message/rfc822": "eml", "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx", "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
};
const entete = (p: Partie, n: string) => p.headers?.find((h) => h.name.toLowerCase() === n)?.value ?? "";

/** Les fichiers d'un message, dans l'ordre, photos sans nom comprises (« photo-1.jpg »). */
export function fichiersDuMessage(racine: Partie | undefined): FichierMail[] {
  const out: FichierMail[] = [];
  let sansNom = 0;
  const voir = (p?: Partie) => {
    if (!p) return;
    const type = (p.mimeType ?? "").toLowerCase();
    const contenu = !!(p.body?.attachmentId || p.body?.data);
    const attache = /^\s*attachment/i.test(entete(p, "content-disposition"));
    // Le texte du mail lui même, une signature chiffrée ou une réaction ne sont pas des fichiers.
    const fichier = !!p.filename || attache || (!!type && !/^(text|multipart)\//.test(type));
    if (contenu && fichier && !/pgp-signature|pkcs7-signature|google.*reaction|^multipart\//.test(type)) {
      const image = type.startsWith("image/");
      const nom = (p.filename ?? "").trim() || `${image ? "photo" : "fichier"}-${++sansNom}.${EXT[type] ?? (type.split("/")[1]?.replace(/[^a-z0-9]/g, "").slice(0, 5) || "bin")}`;
      const octets = Number(p.body?.size ?? 0);
      const colle = image && !attache && (!!entete(p, "content-id") || /^\s*inline/i.test(entete(p, "content-disposition")) || !p.filename);
      const decor = colle && (octets < 15_000 || (octets < 80_000 && /^(image0\d\d|logo|signature|icon|facebook|instagram|linkedin|twitter|outlook-)/i.test(nom)));
      out.push({ nom, type: type || "application/octet-stream", octets, genre: decor ? "decor" : colle ? "photo" : "joint", ...(p.body?.attachmentId ? { piece: p.body.attachmentId } : { data: p.body?.data }) });
    }
    for (const c of p.parts ?? []) voir(c);
  };
  voir(racine);
  return out;
}

const HOTES = /(^|\.)(wetransfer\.com|we\.tl|swisstransfer\.com|drive\.google\.com|docs\.google\.com|dropbox\.com|1drv\.ms|onedrive\.live\.com|sharepoint\.com|icloud\.com|box\.com|fromsmash\.com|transfernow\.net|grosfichiers\.com)$/;
const FICHIER = /\.(pdf|docx?|pptx?|xlsx?|zip|jpe?g|png|webp|heic|mp4|mov)$/i;
const net = (s: string) => s.replace(/&amp;/g, "&").replace(/&#x3D;|&#61;/gi, "=").trim();

/** L'adresse finale d'un lien emballé par Outlook ou par Google ; null si ce n'est pas un lien https. */
export function vraiLien(brut: string): string | null {
  try {
    let u = new URL(net(brut));
    const dedans = /(^|\.)safelinks\.protection\.outlook\.com$/.test(u.hostname) ? u.searchParams.get("url") : /^(www\.)?google\.[a-z.]+$/.test(u.hostname) && u.pathname === "/url" ? u.searchParams.get("q") ?? u.searchParams.get("url") : null;
    if (dedans) u = new URL(dedans);
    return u.protocol === "https:" && !u.username ? u.href : null;
  } catch {
    return null;
  }
}

/** Les liens d'un message qui mènent à un fichier : un transfert, un Drive, ou un bouton « Télécharger ». */
export function liensDeFichiers(html: string, texte: string): { nom: string; url: string }[] {
  const vus = new Map<string, string>();
  const noter = (brut: string, libelle: string) => {
    const url = vraiLien(brut);
    if (!url) return;
    const u = new URL(url);
    const bouton = /t[ée]l[ée]charger|download/i.test(libelle) && !/unsubscribe|d[ée]sinscri|play\.google|apps\.apple/i.test(`${libelle} ${url}`);
    if (!HOTES.test(u.hostname) && !FICHIER.test(u.pathname) && !bouton) return;
    if (/^docs\.google\.com$/.test(u.hostname) && /^\/forms\//.test(u.pathname)) return;
    if (!vus.get(url)) vus.set(url, libelle.replace(/^https?:\S+$/, "").slice(0, 80));
  };
  for (const m of html.matchAll(/<a\b[^>]*?\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) noter(m[1], net(m[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim());
  for (const m of texte.matchAll(/https:\/\/[^\s<>"'»)\]]+/g)) noter(m[0].replace(/[.,;:!?]+$/, ""), "");
  return [...vus].slice(0, 12).map(([url, nom]) => ({ nom: nom || new URL(url).hostname.replace(/^www\./, ""), url }));
}

/** Les images affichées depuis un site (pas dans le mail), sans les pixels espions ni les petites icônes. */
export function imagesEnLigne(html: string): string[] {
  const out = new Set<string>();
  for (const [balise] of html.matchAll(/<img\b[^>]*>/gi)) {
    const url = vraiLien(/\bsrc\s*=\s*["']([^"']+)["']/i.exec(balise)?.[1] ?? "");
    const cotes = [...balise.matchAll(/\b(?:width|height)\s*[=:]\s*["']?\s*(\d+)/gi)].map((m) => Number(m[1]));
    if (url && !cotes.some((c) => c <= 80) && !/pixel|track|beacon|\/open\b|spacer|1x1|logo|icon|emoji/i.test(url)) out.add(url);
  }
  return [...out].slice(0, 8);
}
