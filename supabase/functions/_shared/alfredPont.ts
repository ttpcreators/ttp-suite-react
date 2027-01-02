// ============================================================================
// _shared/alfredPont.ts : la logique pure du pont entre l'iMac d'Alfred et l'app
// (testée par alfredPont.test.ts). Demande de Marc, 17 novembre 2026.
// ============================================================================

import { couper, texteSur } from "./texteSur.ts";
import { reglesPropres } from "./alfredRegles.ts";

export type Reglages = {
  heures: { matin: number; soir: number; veille: number[]; vigie: number; contenu: number; bilan_soir: number };
  sonner: { points: boolean; valider: boolean };
  /** Passages automatiques coupés dans l'app (idée 11 du 13/12, _shared/alfredRegles.ts) : { cle: false }. */
  regles: Record<string, false>;
};

/** Les réglages d'origine : ceux d'alfred.sh avant la page Réglages. */
export const REGLAGES_DE_BASE: Reglages = {
  heures: { matin: 9, soir: 17, veille: [11, 13, 15], vigie: 6, contenu: 16, bilan_soir: 20 },
  sonner: { points: true, valider: true },
  regles: {},
};

const heure = (v: unknown, base: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 && n <= 23 ? n : base;
};

/** Réglages lus (ou envoyés par l'app), complétés et bornés : jamais une heure hors 0 à 23. */
export function reglagesPropres(v: unknown): Reglages {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, any>;
  const h = (o.heures ?? {}) as Record<string, unknown>;
  const b = REGLAGES_DE_BASE.heures;
  const veille = Array.isArray(h.veille) ? [...new Set((h.veille as unknown[]).map((x) => heure(x, -1)).filter((x) => x >= 0))].sort((x, y) => x - y).slice(0, 6) : b.veille;
  const s = (o.sonner ?? {}) as Record<string, unknown>;
  return {
    heures: { matin: heure(h.matin, b.matin), soir: heure(h.soir, b.soir), veille, vigie: heure(h.vigie, b.vigie), contenu: heure(h.contenu, b.contenu), bilan_soir: heure(h.bilan_soir, b.bilan_soir) },
    sonner: { points: s.points !== false, valider: s.valider !== false },
    regles: reglesPropres(o.regles),
  };
}

/**
 * Les commandes « / » : la version la plus récente gagne, entre celle de l'iMac (Marc les
 * change sur Telegram) et celle de l'app (page Réglages d'Alfred).
 */
export function commandesGagnantes(
  imac: { texte?: string; maj_le?: string } | undefined,
  app: { texte?: string; maj_le?: string } | undefined,
): { texte: string; maj_le: string; source: "imac" | "app" | "aucune" } {
  const ti = Date.parse(String(imac?.maj_le ?? "")) || 0;
  const ta = Date.parse(String(app?.maj_le ?? "")) || 0;
  if (imac?.texte && ti >= ta) return { texte: imac.texte, maj_le: new Date(ti).toISOString(), source: "imac" };
  if (app?.texte) return { texte: app.texte, maj_le: new Date(ta).toISOString(), source: "app" };
  return { texte: "", maj_le: "", source: "aucune" };
}

/** Alfred se tait depuis plus de 15 minutes, entre 7 h et 23 h à Paris : alerte (une par panne). */
export function alfredHorsLigne(now: Date, vuLe: string | null, alerteLe: string | null): { alerte: boolean; minutes: number } {
  if (!vuLe) return { alerte: false, minutes: 0 };
  const minutes = Math.floor((now.getTime() - Date.parse(vuLe)) / 60_000);
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hourCycle: "h23" }).format(now));
  const dejaDit = !!alerteLe && Date.parse(alerteLe) > Date.parse(vuLe);
  return { alerte: minutes >= 15 && h >= 7 && h < 23 && !dejaDit, minutes };
}

/**
 * Où ranger une photo qu'Alfred téléverse sur l'app (demande de Marc, 24 novembre 2026) :
 *   « createur:<id> »          → la photo de profil du créateur (creators.photo_url) ;
 *   « mediakit:<id>:<cle> »    → une photo de son media kit (mediakit.photos[cle] : hero, contact,
 *                                la capture d'une plateforme : instagram, tiktok…), ou capture-1 à
 *                                capture-6, les captures de stats de la page (mediakit.statsShots) ;
 *   vide                        → seulement l'adresse de la photo, sans rien changer dans l'app.
 * null : cible illisible (refusée).
 */
export type CiblePhoto = { kind: "aucune" } | { kind: "createur"; id: string; nom?: string } | { kind: "mediakit"; id: string; cle: string; nom?: string };
export function cibleDePhoto(cible: unknown): CiblePhoto | null {
  const c = String(cible ?? "").trim().toLowerCase();
  if (!c) return { kind: "aucune" };
  const uuid = "([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})";
  // Un prénom ou un nom à la place de l'id : le pont le cherche au roster (27 décembre 2026).
  const nom = "([\\p{L}][\\p{L} .'’-]{1,59})";
  let m = c.match(new RegExp(`^createur:${uuid}$`));
  if (m) return { kind: "createur", id: m[1] };
  m = c.match(new RegExp(`^mediakit:${uuid}:([a-z0-9_-]{1,30})$`));
  // Un emplacement que la page n'affiche pas : refusé, sinon la photo disparaît sans rien dire.
  if (m) return CLES_PHOTO.test(m[2]) ? { kind: "mediakit", id: m[1], cle: m[2] } : null;
  m = c.match(new RegExp(`^createur:${nom}$`, "u"));
  if (m) return { kind: "createur", id: "", nom: m[1].trim() };
  m = c.match(new RegExp(`^mediakit:${nom}:([a-z0-9_-]{1,30})$`, "u"));
  if (m && CLES_PHOTO.test(m[2])) return { kind: "mediakit", id: "", nom: m[1].trim(), cle: m[2] };
  return null;
}

/** Les emplacements que l'éditeur et la page publique connaissent. */
const CLES_PHOTO = /^(hero|contact|instagram|tiktok|youtube|snapchat|twitch|facebook|capture-[1-6])$/;

/** Le créateur nommé, au roster : son nom entier, sinon son prénom s'il est le seul à le porter. */
export function createurNomme<T extends { name?: unknown }>(roster: T[], nom: string): T | { erreur: string } {
  const n = (s: unknown) => String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
  const vu = roster.filter((r) => n(r.name) === n(nom));
  const l = vu.length ? vu : roster.filter((r) => n(r.name).split(/\s+/)[0] === n(nom));
  if (l.length === 1) return l[0];
  return { erreur: l.length ? `plusieurs créateurs s'appellent « ${nom} » : ${l.map((r) => String(r.name)).join(", ")}` : `« ${nom} » n'est pas au roster` };
}

/** « capture-3 » → 2 (la place dans mediakit.statsShots) ; null : une autre photo du kit. */
export const placeCapture = (cle: string): number | null => (/^capture-[1-6]$/.test(cle) ? Number(cle.slice(8)) - 1 : null);
/** Met (ou retire : url null) une capture à sa place, sans trou dans la liste. */
export function poserCapture(liste: unknown, n: number, url: string | null): { liste: string[]; avant: string | null } {
  const l = (Array.isArray(liste) ? liste : []).filter((x): x is string => typeof x === "string" && !!x).slice(0, 6);
  const avant = l[n] ?? null;
  if (url === null) l.splice(n, 1);
  else l[Math.min(n, l.length)] = url;
  return { liste: l, avant };
}

/** Les captures de la page, propres : des adresses, 6 au plus. */
export const capturesDuKit = (liste: unknown): string[] => (Array.isArray(liste) ? liste : []).filter((x): x is string => typeof x === "string" && !!x).slice(0, 6);
/**
 * Toute la liste des captures d'un coup (demande de Marc, 27 décembre 2026 : ses captures de stats
 * vont d'office sur le media kit). `attendu` : la liste qu'Alfred a vue ; si quelqu'un l'a changée
 * entre temps dans l'app, rien n'est écrit. Seulement des images de notre stockage (`base`).
 */
export function nouvellesCaptures(actuelles: string[], attendu: unknown, liste: unknown, base: string): { liste: string[] } | { erreur: string } {
  if (!Array.isArray(attendu) || JSON.stringify(attendu) !== JSON.stringify(actuelles)) return { erreur: "les captures de la page ont changé entre temps : relance la commande" };
  if (!Array.isArray(liste) || liste.length > 6) return { erreur: "6 captures au plus sur la page" };
  const chez = `${base.replace(/\/+$/, "")}/storage/v1/object/public/`;
  for (const u of liste) {
    if (typeof u !== "string" || !(actuelles.includes(u) || (u.startsWith(chez) && !u.includes("..") && /^[\w:/.%-]+$/.test(u)))) return { erreur: "une adresse n'est pas une image de l'app" };
  }
  if (new Set(liste).size !== liste.length) return { erreur: "la même capture deux fois" };
  return { liste };
}

/** Une photo seulement (jpg, png, webp, heic), 10 Mo au plus. */
export function typePhoto(nom: string): string | null {
  const ext = String(nom).toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? "";
  return ({ jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic" } as Record<string, string>)[ext] ?? null;
}

/**
 * Un fichier partagé par lien (demande de Marc, 29 novembre 2026 : la VF d'une vidéo, trop lourde
 * pour un mail) : le type d'après le nom, seulement ce qu'une marque attend (vidéo, PDF, image, zip).
 */
export function typeLien(nom: string): string | null {
  const ext = String(nom).toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? "";
  return ({ mp4: "video/mp4", mov: "video/quicktime", m4v: "video/mp4", pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", zip: "application/zip" } as Record<string, string>)[ext] ?? null;
}

/** 25 Mo : la limite du stockage « documents » de l'app. */
export const LIEN_MAX_OCTETS = 25 * 1024 * 1024;
/** Durée de validité du lien de téléchargement : 30 jours. */
export const LIEN_JOURS = 30;
/**
 * Au delà de 25 Mo (demande de Marc, 1er décembre 2026 : « transmettre peu importe le poids ») :
 * le stockage privé « transferts », jusqu'à 5 Go, sans recompresser la vidéo.
 */
export const GROS_MAX_OCTETS = 5 * 1024 * 1024 * 1024;

/** Où déposer un fichier à partager selon sa taille : stockage et préfixe du chemin, ou une erreur. */
export function depotLien(taille: number): { bucket: "documents" | "transferts"; prefixe: string } | { erreur: string } {
  if (!(taille > 0)) return { erreur: "fichier vide" };
  if (taille <= LIEN_MAX_OCTETS) return { bucket: "documents", prefixe: "alfred/liens" };
  if (taille <= GROS_MAX_OCTETS) return { bucket: "transferts", prefixe: "alfred/gros" };
  return { erreur: `fichier de plus de ${GROS_MAX_OCTETS / 1073741824} Go` };
}

/** Le stockage d'un chemin déjà déposé (pour le lien), ou null si le chemin n'est pas d'Alfred. */
export function bucketDuChemin(path: string): "documents" | "transferts" | null {
  if (/^alfred\/liens\/\d{4}-\d{2}-\d{2}\/[A-Za-z0-9._-]+$/.test(path)) return "documents";
  if (/^alfred\/gros\/\d{4}-\d{2}-\d{2}\/[A-Za-z0-9._-]+$/.test(path)) return "transferts";
  return null;
}

// ── Lot 4 de docs/DONNEES-ET-ALFRED.md (6 décembre 2026) : ce qu'Alfred sait revient dans l'app ──

export type LigneRappel = { genre: "rappel" | "delegation"; quand: string | null; echeance: string | null; texte: string; envoi_autorise: boolean; ordre: number };

/** Au plus 100 lignes de rappels et délégations par envoi (le fichier de l'iMac est raccourci). */
export const RAPPELS_MAX = 100;

/**
 * Les rappels et délégations envoyés par l'iMac (action « rappels »), lus et bornés pour la
 * table agent.rappels : genre connu, texte non vide (400 caractères), échéance lisible ou null.
 * null si ce n'est pas une liste (rien n'est remplacé).
 */
export function rappelsPropres(v: unknown): LigneRappel[] | null {
  if (!Array.isArray(v)) return null;
  const out: LigneRappel[] = [];
  for (const brut of v.slice(0, RAPPELS_MAX)) {
    const o = (brut && typeof brut === "object" ? brut : {}) as Record<string, unknown>;
    const genre = o.genre === "rappel" || o.genre === "delegation" ? o.genre : null;
    const texte = couper(texteSur(String(o.texte ?? "")).replace(/\s+/g, " ").trim(), 400);
    if (!genre || !texte) continue;
    const t = Date.parse(String(o.echeance ?? ""));
    const quand = couper(texteSur(String(o.quand ?? "")).trim(), 40) || null;
    out.push({ genre, quand, echeance: Number.isFinite(t) ? new Date(t).toISOString() : null, texte, envoi_autorise: o.envoi_autorise === true, ordre: out.length });
  }
  return out;
}

/** Les envois faits hors du connecteur, notés dans mcp_log sous ces noms (lus par _shared/equipeClaude.ts). */
export const OUTIL_WHATSAPP = "envoi_whatsapp";
export const OUTIL_SPARK = "brouillon_spark";

const adresses = (v: unknown) =>
  (Array.isArray(v) ? v : [v]).map((x) => String(x ?? "")).join(",").split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter((x) => /^[^@\s<>"]+@[^@\s<>"]+\.[a-z]{2,}$/.test(x)).slice(0, 10);

/**
 * Un envoi hors connecteur (action « noter_envoi » de l'iMac), traduit en outil et arguments de
 * mcp_log, du même format que les lignes du connecteur (« a » = destinataires, « boite »,
 * « objet ») pour que l'anti-doublon d'équipe les lise :
 *   • whatsapp : un WhatsApp parti par le pont de l'iMac (nom de la discussion seulement, ni
 *     numéro ni texte : ces discussions sont privées) ;
 *   • spark : un brouillon fait dans une boîte par spark.mjs (destinataires, objet, mail auquel il
 *     répond ; pas le texte).
 * null si la demande est illisible.
 */
export function envoiHorsConnecteur(v: unknown): { tool: string; args: Record<string, string> } | null {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const champ = (x: unknown, n: number) => couper(texteSur(String(x ?? "")).replace(/\s+/g, " ").trim(), n);
  if (o.canal === "whatsapp") {
    const nom = champ(o.nom, 80);
    if (!nom) return null;
    return { tool: OUTIL_WHATSAPP, args: { nom, canal: "whatsapp", ...(o.par_marc === true ? { par: "Marc depuis WhatsApp" } : { par: "pont de l'iMac" }) } };
  }
  if (o.canal === "spark") {
    const boite = adresses(o.boite)[0] ?? "";
    if (!boite) return null;
    const a = adresses(o.a).join(", ");
    const objet = champ(o.objet, 120);
    const reponse = champ(o.reponse_a, 40).replace(/[^0-9A-Za-z_-]/g, "");
    if (!a && !reponse) return null;
    return { tool: OUTIL_SPARK, args: { boite, ...(a ? { a } : {}), ...(objet ? { objet } : {}), ...(reponse ? { reponse_spark: reponse } : {}) } };
  }
  return null;
}

/**
 * Idée 9 (lot 6 des 20 idées du 13 décembre 2026) : une seule file de validation. Un texte
 * WhatsApp qu'Alfred relie à sa proposition (« 07-p1a2b3c4d-whatsapp.txt », les 8 premiers
 * caractères de l'id) est suivi par l'iMac. À chaque pouls, il donne ce que Marc en a fait sur
 * Telegram (« faits » : J'ai envoyé, parti par le pont, Modifier) et demande où en sont les autres
 * (« suivis ») : validés, écartés ou remis à plus tard dans l'app, ils perdent leurs boutons.
 */
export type FaitWhatsApp = { ref: string; statut: "envoye" | "ecarte" };

/** Les propositions encore dans la file : un fait de Telegram ne s'applique qu'à elles. */
export const STATUTS_OUVERTS = ["a_valider", "valide", "reporte"];

/** Les messages que Marc envoie lui même (un DM Instagram ou LinkedIn arrive aussi en « -whatsapp.txt »). */
export const TYPES_A_COPIER = ["whatsapp", "instagram", "linkedin"];

const refValide = (r: unknown): r is string => typeof r === "string" && /^[0-9a-f]{8}$/.test(r);

/** Le corps « whatsapp » du pouls, nettoyé : 50 faits et 200 suivis au plus, sans doublon. */
export function lireSuiviWhatsApp(v: unknown): { faits: FaitWhatsApp[]; suivis: string[] } {
  const o = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const faits: FaitWhatsApp[] = [];
  const vus = new Set<string>();
  for (const f of Array.isArray(o.faits) ? o.faits.slice(0, 50) : []) {
    const x = f && typeof f === "object" ? (f as Record<string, unknown>) : {};
    if (!refValide(x.ref) || (x.statut !== "envoye" && x.statut !== "ecarte") || vus.has(x.ref)) continue;
    vus.add(x.ref);
    faits.push({ ref: x.ref, statut: x.statut });
  }
  const suivis = [...new Set((Array.isArray(o.suivis) ? o.suivis.slice(0, 200) : []).filter(refValide))].filter((r) => !vus.has(r));
  return { faits, suivis };
}

/** La proposition d'une référence : la seule dont l'id commence par elle, sinon aucune. */
export function propositionDeRef<T extends { id: string }>(rows: T[], ref: string): T | null {
  const trouvees = rows.filter((r) => String(r.id).startsWith(ref));
  return trouvees.length === 1 ? trouvees[0] : null;
}

/**
 * « Qui attend une réponse » (accueil de l'app, 18 décembre 2026) : les discussions WhatsApp où la
 * balle est chez Marc, envoyées par l'iMac au pouls (`whatsapp_attente`). Rangées dans le blob
 * agence, clé `whatsappAttente` = { maj, discussions: [{ nom, depuis }] }. Nom de la discussion et
 * heure seulement : jamais de texte ni de numéro. null si le corps n'en porte pas.
 */
export const CLE_WHATSAPP_ATTENTE = "whatsappAttente";

export function attenteWhatsApp(v: unknown, maintenant: string): { maj: string; discussions: { nom: string; depuis: string }[] } | null {
  if (!Array.isArray(v)) return null;
  const discussions: { nom: string; depuis: string }[] = [];
  for (const x of v.slice(0, 100)) {
    const o = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
    const nom = couper(texteSur(String(o.nom ?? "")).replace(/\s+/g, " ").trim(), 80);
    const t = Date.parse(String(o.depuis ?? ""));
    if (!nom || !Number.isFinite(t)) continue;
    discussions.push({ nom, depuis: new Date(t).toISOString() });
  }
  return { maj: maintenant, discussions };
}

export type RdvDuJour = { heure: string; titre: string; googleId: string | null };
/** Les genres d'évènements où quelqu'un attend Marc : ni échéance, ni tournage, ni voyage. */
const GENRES_RDV = ["call", "reunion"];

/**
 * Les rendez-vous d'aujourd'hui où Marc est attendu (action « rdv », 23 décembre 2026 : une marque
 * est restée seule en visio), pour l'alarme de l'iMac. Une heure lisible, jamais une tâche, une
 * idée ou un fait rangé dans l'agenda (« Tâche : … », « Fait : … »).
 */
export function rdvDuJour(lignes: readonly Record<string, unknown>[]): RdvDuJour[] {
  return lignes
    .filter((e) => GENRES_RDV.includes(String(e.type ?? "")) && !/^\s*(t[âa]che|fait|id[ée]e)\s*:/i.test(String(e.title ?? "")))
    .map((e) => ({ heure: String(e.time ?? "").slice(0, 5), titre: couper(texteSur(String(e.title ?? "")).replace(/\s+/g, " ").trim(), 120), googleId: typeof e.google_event_id === "string" && e.google_event_id ? e.google_event_id : null }))
    .filter((r) => /^([01]\d|2[0-3]):[0-5]\d$/.test(r.heure) && r.titre)
    .sort((a, b) => a.heure.localeCompare(b.heure))
    .slice(0, 20);
}

/** Minutes entre deux heures du même jour (« 14:50 » → « 15:00 » : 10). */
export const minutesEntre = (de: string, a: string) => (Number(a.slice(0, 2)) - Number(de.slice(0, 2))) * 60 + Number(a.slice(3, 5)) - Number(de.slice(3, 5));

/**
 * L'heure de fin à l'agenda Google (« 15:00 »), pour ne pas demander à Marc de raconter un appel qui dure encore.
 * Rien si elle manque, ou au delà de trois heures : ce n'est plus la durée d'un appel.
 */
export function finPrevue(ev: { start?: { dateTime?: string | null }; end?: { dateTime?: string | null } } | null): string {
  const [de, a] = [Date.parse(ev?.start?.dateTime ?? ""), Date.parse(ev?.end?.dateTime ?? "")];
  if (!(a > de) || a - de > 3 * 3_600_000) return "";
  const [d, f] = [de, a].map((t) => new Date(t).toLocaleString("sv-SE", { timeZone: "Europe/Paris" }));
  return d.slice(0, 10) === f.slice(0, 10) ? f.slice(11, 16) : "";
}

const HOTES_VISIO = /(^|\.)(meet\.google\.com|zoom\.us|teams\.microsoft\.com|teams\.live\.com|whereby\.com)$/;
/**
 * Le lien de la visio : le Meet de l'évènement, sinon un lien Zoom, Teams ou Whereby écrit dans le
 * lieu ou la description. Une invitation peut venir de n'importe qui : un autre site n'est pas donné.
 */
export function lienVisio(meet: string, ...textes: unknown[]): string {
  const liens = [meet, ...textes.flatMap((t) => String(t ?? "").match(/https:\/\/[^\s<>"')]+/g) ?? [])];
  return liens.find((l) => {
    try {
      const u = new URL(l);
      return u.protocol === "https:" && HOTES_VISIO.test(u.hostname);
    } catch {
      return false;
    }
  }) ?? "";
}
