// ============================================================================
// whatsapp.mjs : Alfred lit les discussions WhatsApp de Marc avec les créateurs.
//
// Source : la copie que WhatsApp Desktop garde sur le Mac (ChatStorage.sqlite). Le fichier
// est copié dans un dossier temporaire, lu, puis la copie est effacée : WhatsApp n'est
// jamais modifié, rien n'est envoyé, aucun compte n'est connecté à un robot.
//
// Confidentialité : seules les discussions de etat/whatsapp-autorises.txt (sur le Mac
// seulement, jamais dans le dépôt) peuvent être lues. Format, une ligne par discussion :
//   <identifiant WhatsApp> | <nom du créateur dans le roster>
// « chercher » ne renvoie que les discussions dont le nom contient les mots donnés.
//
//   node whatsapp.mjs chercher <mot> [mot…]       discussions dont le nom contient un des mots
//   node whatsapp.mjs liste                        les discussions autorisées et leur dernier message
//   node whatsapp.mjs lire <id ou nom> [--depuis AAAA-MM-JJ] [--max N] [--vocaux N]
//                                                 (vocaux transcrits : 10 par défaut, 30 pour « nouveaux » ;
//                                                  transcriptions gardées dans etat/whatsapp-vocaux/)
//   node whatsapp.mjs nouveaux --depuis "AAAA-MM-JJ HH:MM"
//   node whatsapp.mjs en-attente [--heures 12] [--jours 14]
//                                                 les discussions où l'autre attend une réponse de Marc
//   node whatsapp.mjs numero <id ou nom>          son numéro, pour le bouton « Ouvrir dans WhatsApp »
//   node whatsapp.mjs piece <n°>                   ouvre une pièce jointe (« [document … · pièce 123] ») :
//                                                 copiée dans etat/pieces/ pour être lue (PDF, photo, Word en texte)
//
// Envoi (choix de Marc le 2026-11-15 : Alfred envoie sur WhatsApp, seulement sur son « oui ») :
//   node whatsapp.mjs envoyer <id>                envoie le texte préparé etat/whatsapp-a-envoyer/<id>.txt,
//                                                 celui que Marc a vu sur Telegram (bouton « Envoyer »)
//   node whatsapp.mjs envoyer-lot <lot>           envoie chaque texte du lot etat/whatsapp-lots/<lot>.json
//                                                 (bouton « Tout envoyer »), un par un, avec les mêmes contrôles ;
//                                                 un refus n'arrête pas les autres, une ligne « Pas parti » par refus
//   node whatsapp.mjs pont                        état du pont WhatsApp de l'iMac ; s'il ne répond pas,
//                                                 le relance (launchd) et dit s'il faut refaire le QR code
//   node whatsapp.mjs autoriser "<id WhatsApp>" "<Nom (créateur, marque, équipe)>"
//                                                 ajoute une discussion pro à la liste (après le « oui » de Marc)
// L'envoi passe par le pont WhatsApp de l'iMac (installer-whatsapp.sh, appareil lié, écoute
// seulement 127.0.0.1:8080). alfred.sh ne permet ces deux commandes que pendant un passage où Marc
// a écrit, et Alfred ne peut pas écrire lui même dans etat/whatsapp-a-envoyer/ : seul le texte
// déposé par telegram.mjs au moment où Marc l'a reçu peut partir, à un contact de la liste.
// ============================================================================

import { execFileSync } from "node:child_process";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { presenteEnAgence, separerNotes, ticsIA, tonFamilier } from "./texte.mjs";

const BASE = join(homedir(), "Library/Group Containers/group.net.whatsapp.WhatsApp.shared/ChatStorage.sqlite");
const CONTACTS = join(BASE, "..", "ContactsV2.sqlite");
const LISTE = process.env.WA_LISTE || "etat/whatsapp-autorises.txt";
/** Les dates WhatsApp comptent les secondes depuis le 1er janvier 2001. */
const EPOQUE_APPLE = 978307200;
const JID = /^[0-9A-Za-z@._-]+$/;
const A_ENVOYER = "etat/whatsapp-a-envoyer";
const ENVOYES = "etat/whatsapp-envoyes";
/** Les « oui » de Marc, un fichier par texte, posés par telegram.mjs quand il touche « Envoyer ». */
const OUI = "etat/whatsapp-oui";
const LOTS = "etat/whatsapp-lots";
const PONT = process.env.WA_PONT || "http://127.0.0.1:8080";
/** Un texte préparé part dans les 7 jours, ensuite il est trop vieux (Marc l'a peut être oublié). */
const VALIDITE_MS = 7 * 24 * 3600 * 1000;

// ── Logique pure (testée) ───────────────────────────────────────────────────

export const appleVersDate = (s) => new Date((Number(s) + EPOQUE_APPLE) * 1000);
export const dateVersApple = (d) => Math.floor(d.getTime() / 1000) - EPOQUE_APPLE;

/** « 2026-11-10 15:48 », à l'heure de Paris. */
export function heure(d) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

/** « 2026-11-10 » ou « 2026-11-10 09:00 » (heure du Mac) ; null si illisible. */
export function lireDate(s) {
  const m = String(s ?? "").trim().match(/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}):(\d{2}))?/);
  if (!m) return null;
  const d = new Date(`${m[1]}T${m[2] ?? "00"}:${m[3] ?? "00"}:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export const normaliser = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** La liste des discussions autorisées ; les lignes vides, les commentaires et les identifiants bizarres sont ignorés. */
export function lireListe(texte) {
  return String(texte ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => {
      const [jid, ...nom] = l.split("|");
      return { jid: jid.trim(), nom: nom.join("|").trim() || jid.trim() };
    })
    .filter((x) => JID.test(x.jid));
}

/** Une entrée de la liste par son identifiant ou par le nom du créateur (sans accents ni majuscules). */
export function trouver(liste, cle) {
  const k = normaliser(cle).trim();
  if (!k) return null;
  const exact = liste.find((x) => x.jid === cle.trim()) ?? liste.find((x) => normaliser(x.nom) === k);
  if (exact) return exact;
  // Un bout de nom (« Léa ») : seulement s'il ne désigne qu'une discussion, jamais « Léa » pour
  // « Léana » quand les deux existent (audit du 1er décembre 2026).
  const motEntier = new RegExp(`(^|[^a-z0-9])${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`);
  const proches = liste.filter((x) => motEntier.test(normaliser(x.nom)));
  return proches.length === 1 ? proches[0] : null;
}

/**
 * Le numéro (chiffres avec l'indicatif, pour wa.me) d'une discussion à deux : écrit dans son
 * identifiant (…@s.whatsapp.net), ou trouvé dans le carnet de WhatsApp pour un identifiant @lid.
 * null pour un groupe ou un numéro introuvable.
 */
export function numeroDe(jid, carnet = []) {
  const j = String(jid ?? "");
  if (!j || j.endsWith("@g.us")) return null;
  const chiffres = (s) => {
    const d = String(s ?? "").split("@")[0].replace(/\D/g, "");
    return d.length >= 8 && d.length <= 15 ? d : null;
  };
  if (j.endsWith("@s.whatsapp.net")) return chiffres(j);
  const c = carnet.find((x) => String(x.lid ?? "").split("@")[0] === j.split("@")[0]);
  return c ? chiffres(c.wa) ?? chiffres(c.tel) : null;
}

/** Vrai si le nom de la discussion contient un des mots (3 lettres au moins, pour ne jamais tout lister). */
export function correspond(nomDiscussion, mots) {
  const n = normaliser(nomDiscussion);
  return mots.map(normaliser).filter((m) => m.length >= 3).some((m) => n.includes(m));
}

/** Un message contient tous les mots cherchés (sans accents ni majuscules, mots de 3 lettres ou plus). */
export function contientMots(texte, mots) {
  const n = normaliser(texte);
  const utiles = mots.map(normaliser).filter((m) => m.length >= 3);
  return utiles.length > 0 && utiles.every((m) => n.includes(m));
}

const MEDIAS = { 1: "photo", 2: "vidéo", 3: "vocal", 4: "contact", 5: "position", 8: "document", 11: "gif", 15: "sticker" };

/** « 0:42 », « 12:05 » pour une durée en secondes. */
export const duree = (s) => {
  const n = Math.max(0, Math.round(Number(s) || 0));
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
};

/** Le texte à montrer pour un message, ou null pour un évènement système (appel, membre ajouté…). */
export function contenu(type, texte, titre, vocal = null) {
  const t = String(texte ?? "").trim();
  const n = Number(type);
  if (n === 14) return "[message supprimé]";
  if (n === 3 && vocal) {
    const tete = `[vocal${vocal.secondes ? ` ${duree(vocal.secondes)}` : ""}]`;
    return vocal.texte ? `${tete} « ${vocal.texte} »` : `${tete} (${vocal.raison ?? "pas transcrit"})`;
  }
  if (MEDIAS[n]) {
    const extra = n === 8 && titre ? ` : ${String(titre).trim()}` : "";
    return `[${MEDIAS[n]}${extra}]${t ? ` ${t}` : ""}`;
  }
  if (n === 0 || n === 7) return t || null;
  return null;
}

/** Photo, vidéo, document ou GIF : une pièce jointe qu'Alfred peut ouvrir avec « piece <n°> ». */
const PIECES = new Set([1, 2, 8, 11]);

/** Le repère d'une pièce jointe dans une ligne : « · pièce 123 », ou pourquoi elle ne s'ouvre pas. */
export function reperePiece(m) {
  if (!PIECES.has(Number(m.type)) || !m.id) return "";
  return m.fichier ? ` · pièce ${m.id}` : " · pas téléchargée sur ce Mac";
}

/**
 * La citation d'une réponse (demande de Marc, 5 décembre 2026 : « lire les messages correctement ») :
 * WhatsApp range dans ZWAMEDIAITEM.ZMETADATA (protobuf) l'identifiant du message cité (champ 5) et
 * son texte (champ 19, sous champ 1). Sans elle, un « oui » ou un « ok » se lit sans savoir à quoi
 * il répond. `hex` : le blob en hexadécimal (sqlite « hex() »). null si ce n'est pas une réponse.
 */
export function citation(hex) {
  const h = String(hex ?? "");
  if (!h || h.length % 2 || !/^[0-9a-f]+$/i.test(h)) return null;
  const b = Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16));
  const champs = (buf) => {
    const d = {};
    let i = 0;
    const varint = () => {
      let r = 0, f = 1;
      for (;;) {
        if (i >= buf.length) throw new Error("fin");
        const x = buf[i++];
        r += (x & 0x7f) * f;
        f *= 128;
        if (x < 0x80) return r;
      }
    };
    try {
      while (i < buf.length) {
        const k = varint();
        const f = Math.floor(k / 8), w = k % 8;
        if (w === 0) varint();
        else if (w === 2) {
          const l = varint();
          if (i + l > buf.length) break;
          if (!(f in d)) d[f] = buf.subarray(i, i + l);
          i += l;
        } else if (w === 5) i += 4;
        else if (w === 1) i += 8;
        else break;
      }
    } catch {
      // protobuf tronqué : on garde ce qui a été lu
    }
    return d;
  };
  const dec = (x) => (x ? new TextDecoder("utf-8", { fatal: false }).decode(x) : "");
  const d = champs(b);
  const stanza = dec(d[5]).trim();
  if (!stanza || !d[19]) return null;
  return { stanza, texte: dec(champs(d[19])[1]).trim() };
}

/** « (en réponse à Marc : « tu es dispo jeudi ? ») », 100 caractères de citation au plus. */
export function enReponse(cite) {
  if (!cite) return "";
  const t = String(cite.texte ?? "").replace(/\s*\n\s*/g, " / ").trim();
  const court = t.length > 100 ? `${t.slice(0, 99)}…` : t;
  return ` (en réponse à ${cite.qui ?? "un message"}${court ? ` : « ${court} »` : ""})`;
}

/** Une ligne lisible : « 2026-11-10 15:48 · Léa : texte », avec la citation quand c'est une réponse. */
export function ligne(m, auteur) {
  const c = contenu(m.type, m.texte, m.titre, m.vocal ?? null);
  if (c === null) return null;
  const avecPiece = c.replace(/^\[([^\]]*)\]/, (_t, dedans) => `[${dedans}${reperePiece(m)}]`);
  return `${heure(appleVersDate(m.date))} · ${auteur}${enReponse(m.cite)} : ${avecPiece.replace(/\s*\n\s*/g, " / ")}`;
}

/** Nom du fichier copié pour Alfred : « wa-123-brief.pdf » (rien qui sorte du dossier). */
export function nomPiece(id, chemin) {
  const base = String(chemin ?? "").split("/").pop().replace(/[^0-9A-Za-zÀ-ÿ._-]+/g, "_").replace(/^\.+/, "").slice(-80);
  return `wa-${id}-${base || "piece"}`;
}

/** « 5 h », « 1 j 4 h », « 6 j » : depuis combien de temps quelqu'un attend. */
export function attente(heures) {
  const h = Math.max(0, Math.floor(heures));
  if (h < 24) return `${h} h`;
  const j = Math.floor(h / 24);
  return j >= 3 || h % 24 === 0 ? `${j} j` : `${j} j ${h % 24} h`;
}

/**
 * La balle est dans le camp de Marc : le dernier vrai message de la discussion (hors évènements
 * système) vient de l'autre, depuis `heures` heures au moins. null sinon.
 */
export function balleChezMarc(rows, now, heures = 12) {
  const vrais = rows.filter((m) => contenu(m.type, m.texte, m.titre, m.vocal ?? null) !== null);
  const dernier = vrais[vrais.length - 1];
  if (!dernier || dernier.moi) return null;
  const h = (now.getTime() - appleVersDate(dernier.date).getTime()) / 3_600_000;
  return h >= heures ? { heures: h, dernier } : null;
}

// ── Accès à la copie WhatsApp ───────────────────────────────────────────────

// ── Envoi (logique pure, testée) ────────────────────────────────────────────

/** Identifiant d'un texte préparé (donné par telegram.mjs, porté par le bouton « Envoyer »). */
export const ID_ENVOI = /^[a-z0-9]{6,12}$/;

/**
 * Lit un texte préparé « Pour Léa sur WhatsApp · 33612345678 » + le message. Renvoie
 * { nom, numero, texte } ou { erreur }.
 */
export function lirePreparation(brut) {
  const [premiere = "", ...reste] = String(brut ?? "").replace(/\r\n/g, "\n").trim().split("\n");
  const m = /^Pour\s+(.+?)\s+sur\s+WhatsApp\s*(?:·\s*\+?([\d ]{8,20}))?\s*$/i.exec(premiere.trim());
  if (!m) return { erreur: "Première ligne illisible : « Pour Prénom sur WhatsApp · numéro »." };
  const numero = m[2] ? m[2].replace(/\D/g, "") : null;
  return { nom: m[1].trim(), numero: numero && numero.length >= 8 && numero.length <= 15 ? numero : null, texte: reste.join("\n").trim() };
}

/** La raison de ne pas envoyer ce texte, ou null s'il peut partir tel quel. */
export function refusEnvoi(texte) {
  const t = String(texte ?? "").trim();
  if (!t) return "Le message est vide.";
  if (t.length > 4000) return `Message trop long (${t.length} caractères, 4 000 au plus).`;
  if (/[—–]/.test(t)) return "Le message contient un tiret long : il ne part pas (règle de Marc).";
  const { texte: propre, notes, trous } = separerNotes(t);
  if (notes.length) return `Le message contient une note pour Marc (« ${notes[0]} ») : il ne part pas.`;
  if (trous.length) return `Le message a un trou à compléter (${trous.join(", ")}) : il ne part pas.`;
  if (propre !== t.replace(/\n{3,}/g, "\n\n")) return "Le message contient autre chose que le texte à envoyer.";
  const ton = tonFamilier(t);
  if (ton) return `Ton trop familier, ${ton} : il ne part pas. Règle de Marc : « Hello Léa, » ou « Bonjour Léa, », jamais de surnom ni de lettres étirées (le nom d'une marque qui s'écrit comme ça : entre « »).`;
  const tic = ticsIA(t);
  if (tic) return `Ça fait IA, ${tic} : il ne part pas. Demande à Alfred de le réécrire dans ta voix (fiches/voix.md).`;
  const agence = presenteEnAgence(t);
  if (agence) return `Le message présente TTP comme une agence (« ${agence} ») : il ne part pas. Marc et Gianni se présentent en talent managers (fiches/methode.md).`;
  return null;
}

/**
 * Le contact de la liste à qui envoyer : trouvé par son nom, et, si le texte préparé porte un
 * numéro, ce numéro doit être le sien. { entree } ou { erreur }.
 */
export function destinataire(liste, prep, numeroConnu = () => null) {
  const entree = trouver(liste, prep.nom);
  if (!entree) return { erreur: `« ${prep.nom} » n'est pas dans la liste WhatsApp autorisée : rien n'est envoyé.` };
  if (prep.numero) {
    const n = numeroConnu(entree);
    if (n && n !== prep.numero) return { erreur: `Le numéro du texte (${prep.numero}) n'est pas celui de ${entree.nom} : rien n'est envoyé.` };
  }
  return { entree };
}

/**
 * Le lot de « Tout envoyer » (etat/whatsapp-lots/<lot>.json, écrit par telegram.mjs) : les ids des
 * textes affichés à Marc. { ids } ou { erreur }.
 */
export function lireLot(brut) {
  let lot;
  try {
    lot = JSON.parse(String(brut ?? ""));
  } catch {
    return { erreur: "Fichier du lot illisible : rien n'est parti." };
  }
  const ids = (Array.isArray(lot?.textes) ? lot.textes : []).map((t) => String(t?.id ?? ""));
  if (!ids.length) return { erreur: "Lot vide : rien n'est parti." };
  if (ids.some((id) => !ID_ENVOI.test(id))) return { erreur: "Lot avec un identifiant invalide : rien n'est parti." };
  return { ids: [...new Set(ids)] };
}

/**
 * Tout envoyer (histoire 1 de la validation fluide, 5 décembre 2026) : chaque texte passe par
 * `envoyerUn` (les contrôles d'un envoi seul), un par un ; un refus n'arrête pas les autres.
 * Renvoie les ids partis et une ligne par refus, qu'Alfred transmet à Marc telle quelle.
 */
export async function envoyerLot(ids, envoyerUn, nomDe = (id) => id) {
  const envoyes = [];
  const refus = [];
  for (const id of ids) {
    try {
      await envoyerUn(id);
      envoyes.push(id);
    } catch (e) {
      refus.push(`Pas parti : WhatsApp pour ${nomDe(id)}. ${String(e?.message ?? e).trim()}`);
    }
  }
  return { envoyes, refus };
}

/**
 * Marc a-t-il déjà envoyé ce texte lui même (bouton qui ouvre la discussion, 5 décembre 2026) ?
 * `rows` : les derniers messages de la discussion ({ moi, texte }). Le même texte, aux espaces
 * près, envoyé par Marc : on ne le renvoie pas (Tout envoyer après un envoi à la main).
 */
export function dejaEnvoye(rows, texte) {
  const norme = (t) => String(t ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
  const cible = norme(texte);
  return !!cible && (rows ?? []).some((r) => Number(r?.moi) === 1 && norme(r.texte) === cible);
}

/** Une ligne de la liste autorisée, ou null si l'identifiant ou le nom est invalide. */
export function ligneAutorisee(jid, nom) {
  const j = String(jid ?? "").trim();
  const n = String(nom ?? "").replace(/[|\n\r]/g, " ").trim().slice(0, 80);
  if (!/^[0-9A-Za-z._-]+@(s\.whatsapp\.net|g\.us|lid)$/.test(j) || !n) return null;
  return `${j} | ${n}`;
}

function copier(base = BASE) {
  if (!existsSync(base)) throw new Error("WhatsApp Desktop n'a pas de discussions sur ce Mac (fichier introuvable). Il faut l'ouvrir et le relier au téléphone.");
  const dir = mkdtempSync(join(tmpdir(), "alfred-wa-"));
  try {
    for (const ext of ["", "-wal", "-shm"]) if (existsSync(base + ext)) copyFileSync(base + ext, join(dir, "c.sqlite" + ext));
  } catch (e) {
    rmSync(dir, { recursive: true, force: true });
    if (e.code === "EPERM" || e.code === "EACCES") throw new Error("macOS refuse l'accès aux discussions WhatsApp : donner l'« Accès complet au disque » à node (Réglages Système › Confidentialité et sécurité).");
    throw e;
  }
  return dir;
}

function requete(dir, sql) {
  const out = execFileSync("sqlite3", ["-json", join(dir, "c.sqlite"), sql], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return out.trim() ? JSON.parse(out) : [];
}

function avecBase(fn, base = BASE) {
  const dir = copier(base);
  try {
    return fn((sql) => requete(dir, sql));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const listeAutorisee = () => lireListe(existsSync(LISTE) ? readFileSync(LISTE, "utf8") : "");

// ── Relire avant d'écrire (1er janvier 2027) ─────────────────────────────────
// Alfred préparait un texte sans avoir vu le dernier message reçu entre temps. Chaque lecture d'une
// discussion est notée ({ jid: heure }) ; à l'envoi du texte à Marc, le programme regarde si la personne a
// écrit depuis. Ni nom ni message dans le fichier.
const LUS = "etat/whatsapp-lus.json";
const lireLus = () => {
  try {
    const o = JSON.parse(readFileSync(LUS, "utf8"));
    return o && typeof o === "object" && !Array.isArray(o) ? o : {};
  } catch {
    return {};
  }
};
function noterLecture(jids, quand) {
  try {
    writeFileSync(LUS, JSON.stringify({ ...lireLus(), ...Object.fromEntries(jids.map((j) => [j, quand.toISOString()])) }));
  } catch {
    // jamais une raison de ne pas lire
  }
}
/** Sans lecture notée : ce que la personne a écrit dans les deux heures avant le texte n'a pas été vu. */
const SANS_LECTURE_H = 2;
/** Les messages reçus après `lu` (ou, sans lecture, peu avant que le texte soit `prepare`). Une réponse de Marc depuis les couvre. */
export function pasVus(rows, lu, prepare) {
  const jour = lu ? new Date(lu) : null;
  const depuis = jour && !Number.isNaN(jour.getTime()) ? jour : new Date(prepare.getTime() - SANS_LECTURE_H * 3_600_000);
  const apres = rows.filter((m) => appleVersDate(m.date) > depuis && (m.moi || contenu(m.type, m.texte, m.titre)));
  const fin = apres.map((m) => !!m.moi).lastIndexOf(true);
  return apres.slice(fin + 1);
}
/** La ligne pour Marc sous un texte WhatsApp : ce que la personne a écrit et qu'Alfred n'a pas lu. null : rien de neuf, ou rien de sûr. */
export function nouveauDepuisLecture(brut, prepare = new Date(), lire = (jid) => avecBase((q) => messages(q, jid, new Date(prepare.getTime() - 86_400_000), 30))) {
  try {
    const prep = lirePreparation(brut);
    const entree = prep.erreur ? null : trouver(listeAutorisee(), prep.nom);
    if (!entree) return null;
    const neufs = pasVus(lire(entree.jid), lireLus()[entree.jid], prepare);
    if (!neufs.length) return null;
    const d = neufs.at(-1);
    const dit = String(contenu(d.type, d.texte, d.titre) ?? "").replace(/[*_`\s]+/g, " ").trim();
    return `${neufs.length > 1 ? `${neufs.length} nouveaux messages` : "Nouveau message"} de ${entree.nom} à ${heure(appleVersDate(d.date)).slice(-5)}, pas encore lu${neufs.length > 1 ? "s" : ""} par Alfred : « ${dit.length > 160 ? `${dit.slice(0, 159)}…` : dit} »`;
  } catch {
    return null;
  }
}

// ── Les vocaux : transcrits sur le Mac (ffmpeg + whisper.cpp, gratuits, sans internet) ───────
const MEDIA_DIR = join(BASE, "..", "Message");
const VOCAUX = "etat/whatsapp-vocaux";
const MODELE = process.env.WHISPER_MODEL || join(homedir(), ".cache/whisper-cpp/ggml-large-v3-turbo-q5_0.bin");
const VOCAL_MAX = 10 * 60; // au delà de 10 minutes, on ne transcrit pas

/** Nom du fichier de cache d'un vocal (un par vocal, jamais retranscrit). */
export const cleVocal = (chemin) => String(chemin).replace(/[^0-9A-Za-z._-]+/g, "_").slice(-150) + ".txt";

/**
 * Un vocal que WhatsApp Desktop n'a pas téléchargé (demande de Marc, 29 novembre 2026 : « vocaux de
 * Léa et Zoé non transcrits ») : le pont WhatsApp de l'iMac (installer-whatsapp.sh, 127.0.0.1
 * seulement) sait le télécharger lui même. Renvoie le chemin du fichier, ou null (pas de pont,
 * message inconnu du pont).
 */
function telechargerParPont(stanza, chat) {
  if (!stanza || !chat || !/^[A-Za-z0-9]+$/.test(String(stanza)) || !JID.test(String(chat))) return null;
  try {
    const out = execFileSync("curl", ["-s", "--max-time", "60", "-X", "POST", "-H", "Content-Type: application/json", "-d", JSON.stringify({ message_id: String(stanza), chat_jid: String(chat) }), `${PONT}/api/download`], { encoding: "utf8", timeout: 70_000, stdio: ["ignore", "pipe", "ignore"] });
    const r = JSON.parse(out);
    return r?.success && r.path && existsSync(r.path) ? r.path : null;
  } catch {
    return null;
  }
}

/** Ce qui manque pour transcrire sur ce Mac (diagnostic), ou une liste vide. */
export function manquesTranscription() {
  const manque = [];
  for (const outil of ["ffmpeg", "whisper-cli"]) {
    try {
      execFileSync("which", [outil], { stdio: "ignore" });
    } catch {
      manque.push(outil);
    }
  }
  if (!existsSync(MODELE)) manque.push(`le modèle whisper (${MODELE})`);
  return manque;
}

function transcrire(chemin, absolu = false) {
  const source = absolu ? chemin : join(MEDIA_DIR, chemin);
  if (!existsSync(source)) return { raison: "pas téléchargé sur ce Mac" };
  const dir = mkdtempSync(join(tmpdir(), "alfred-vocal-"));
  try {
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", source, "-ar", "16000", "-ac", "1", join(dir, "v.wav")], { timeout: 120_000, stdio: ["ignore", "ignore", "ignore"] });
    const out = execFileSync("whisper-cli", ["-m", MODELE, "-f", join(dir, "v.wav"), "-l", "auto", "-nt", "-np"], { encoding: "utf8", timeout: 300_000, maxBuffer: 10 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
    const texte = out.replace(/\s+/g, " ").trim();
    return texte ? { texte } : { raison: "rien d'audible" };
  } catch {
    const manque = manquesTranscription();
    return { raison: manque.length ? `transcription impossible, il manque sur l'iMac : ${manque.join(", ")}` : "transcription ratée" };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Ajoute la transcription aux vocaux : depuis le cache, sinon transcrit, dans la limite du budget. */
function vocaux(rows, compteur) {
  // Les plus récents d'abord : ce sont eux qui comptent quand le budget est court.
  for (const m of [...rows].reverse()) {
    if (Number(m.type) !== 3) continue;
    m.vocal = { secondes: Number(m.duree) || 0 };
    // Pas téléchargé par WhatsApp Desktop : le pont le télécharge, s'il est installé.
    let absolu = null;
    if (!m.fichier) {
      const cleSans = m.stanza ? join(VOCAUX, cleVocal(`pont-${m.stanza}`)) : null;
      if (cleSans && existsSync(cleSans)) {
        m.vocal.texte = readFileSync(cleSans, "utf8").trim();
        continue;
      }
      if (compteur.reste <= 0 || m.vocal.secondes > VOCAL_MAX || !(absolu = telechargerParPont(m.stanza, m.chat))) {
        m.vocal.raison = "pas téléchargé sur ce Mac (ouvre la discussion dans WhatsApp Desktop, ou vérifie le pont WhatsApp)";
        continue;
      }
      m.fichier = `pont-${m.stanza}`;
    }
    const cache = join(VOCAUX, cleVocal(m.fichier));
    if (existsSync(cache)) {
      m.vocal.texte = readFileSync(cache, "utf8").trim();
      continue;
    }
    if (m.vocal.secondes > VOCAL_MAX) {
      m.vocal.raison = "trop long pour être transcrit";
      continue;
    }
    if (compteur.reste <= 0) {
      m.vocal.raison = "pas encore transcrit, relance avec --vocaux";
      continue;
    }
    compteur.reste -= 1;
    const r = absolu ? transcrire(absolu, true) : transcrire(m.fichier);
    Object.assign(m.vocal, r);
    if (r.texte) {
      mkdirSync(VOCAUX, { recursive: true });
      writeFileSync(cache, r.texte);
    }
  }
  return rows;
}

function messages(q, jid, depuis, max) {
  const apres = depuis ? `and m.ZMESSAGEDATE >= ${dateVersApple(depuis)}` : "";
  const rows = q(`select m.Z_PK as id, m.ZMESSAGEDATE as date, m.ZISFROMME as moi, m.ZMESSAGETYPE as type, m.ZTEXT as texte, i.ZTITLE as titre,
      i.ZMEDIALOCALPATH as fichier, i.ZMOVIEDURATION as duree, m.ZSTANZAID as stanza,
      coalesce(g.ZCONTACTNAME, g.ZFIRSTNAME) as membre, hex(i.ZMETADATA) as meta
    from ZWAMESSAGE m join ZWACHATSESSION s on s.Z_PK = m.ZCHATSESSION
    left join ZWAMEDIAITEM i on i.Z_PK = m.ZMEDIAITEM
    left join ZWAGROUPMEMBER g on g.Z_PK = m.ZGROUPMEMBER
    where s.ZCONTACTJID = '${jid}' ${apres}
    order by m.ZMESSAGEDATE desc limit ${max}`);
  for (const r of rows) {
    r.chat = jid;
    r.cite = citation(r.meta);
    delete r.meta;
  }
  // Qui a écrit le message cité, et son contenu quand la citation n'a pas de texte (photo, vocal).
  const ids = [...new Set(rows.map((r) => r.cite?.stanza).filter((x) => x && /^[0-9A-Za-z._:-]{6,80}$/.test(x)))];
  if (ids.length) {
    const cites = q(`select m.ZSTANZAID as stanza, m.ZISFROMME as moi, m.ZMESSAGETYPE as type, m.ZTEXT as texte, i.ZTITLE as titre,
        coalesce(g.ZCONTACTNAME, g.ZFIRSTNAME) as membre
      from ZWAMESSAGE m left join ZWAMEDIAITEM i on i.Z_PK = m.ZMEDIAITEM
      left join ZWAGROUPMEMBER g on g.Z_PK = m.ZGROUPMEMBER
      where m.ZSTANZAID in (${ids.map((x) => `'${x}'`).join(",")})`);
    const par = Object.fromEntries(cites.map((c) => [c.stanza, c]));
    for (const r of rows) {
      const c = r.cite && par[r.cite.stanza];
      if (!c) continue;
      r.cite.moi = !!c.moi;
      r.cite.membre = c.membre ?? null;
      if (!r.cite.texte) r.cite.texte = contenu(c.type, c.texte, c.titre) ?? "";
    }
  }
  return rows.reverse();
}

function afficher(entree, rows) {
  const nom = (moi, membre) => (moi ? "Marc" : membre || entree.nom);
  return rows
    .map((m) => ligne(m.cite ? { ...m, cite: { ...m.cite, qui: m.cite.moi === undefined ? "un message" : nom(m.cite.moi, m.cite.membre) } } : m, nom(m.moi, m.membre)))
    .filter(Boolean);
}

/**
 * Les derniers messages d'une discussion autorisée, à montrer à Marc sous la réponse d'Alfred (sources.mjs,
 * 1er janvier 2027) : lecture seule, les vocaux déjà transcrits avec leur texte, rien de transcrit exprès.
 */
export function derniersEchanges(nom, max = 12, base = BASE) {
  const entree = trouver(listeAutorisee(), nom);
  if (!entree) return null;
  const rows = avecBase((q) => messages(q, entree.jid, null, max), base);
  return { nom: entree.nom, lignes: afficher(entree, vocaux(rows, { reste: 0 })).map((l) => l.replace(/, pas encore transcrit, relance avec --vocaux|, pas téléchargé sur ce Mac \([^)]*\)/g, "").replace(/ · pièce \d+(?=\])/g, "")) };
}

function option(args, nom, defaut) {
  const i = args.indexOf(nom);
  return i >= 0 && args[i + 1] ? args[i + 1] : defaut;
}

function main() {
  const [mode, ...args] = process.argv.slice(2);
  if (mode === "chercher") {
    if (!args.some((m) => normaliser(m).length >= 3)) throw new Error("Donne au moins un mot de 3 lettres (prénom ou nom du créateur).");
    const rows = avecBase((q) => q("select ZCONTACTJID as jid, ZPARTNERNAME as nom, ZSESSIONTYPE as type, ZLASTMESSAGEDATE as dernier from ZWACHATSESSION where ZSESSIONTYPE in (0, 1) and ZREMOVED = 0"));
    const trouves = rows.filter((r) => r.jid && correspond(r.nom, args)).slice(0, 15);
    console.log(trouves.length ? trouves.map((r) => `${r.jid} | ${r.nom}${r.type === 1 ? " (groupe)" : ""} · dernier message ${r.dernier ? heure(appleVersDate(r.dernier)) : "?"}`).join("\n") : "Aucune discussion ne porte ce nom.");
    return;
  }
  const liste = listeAutorisee();
  if (!liste.length) throw new Error(`Aucune discussion autorisée : ${LISTE} est vide. Propose d'abord la liste à Marc (voir « Les discussions WhatsApp »).`);
  if (mode === "liste") {
    const rows = avecBase((q) => q(`select ZCONTACTJID as jid, ZLASTMESSAGEDATE as dernier from ZWACHATSESSION where ZCONTACTJID in (${liste.map((x) => `'${x.jid}'`).join(",")})`));
    const der = Object.fromEntries(rows.map((r) => [r.jid, r.dernier]));
    console.log(liste.map((x) => `${x.nom} · ${x.jid} · dernier message ${der[x.jid] ? heure(appleVersDate(der[x.jid])) : "introuvable sur ce Mac"}`).join("\n"));
    return;
  }
  if (mode === "lire") {
    const cle = args.filter((a, i) => !a.startsWith("--") && !(args[i - 1] ?? "").startsWith("--")).join(" ");
    const entree = trouver(liste, cle);
    if (!entree) throw new Error(`« ${cle} » n'est pas dans les discussions autorisées. Je ne lis que celles-là.`);
    const depuis = lireDate(option(args, "--depuis", ""));
    const max = Math.min(Math.max(Number(option(args, "--max", 200)) || 200, 1), 2000);
    const compteur = { reste: Math.min(Math.max(Number(option(args, "--vocaux", 10)) || 0, 0), 200) };
    const debut = new Date();
    const lignes = avecBase((q) => afficher(entree, vocaux(messages(q, entree.jid, depuis, max), compteur)));
    noterLecture([entree.jid], debut);
    console.log([`# WhatsApp avec ${entree.nom} · ${lignes.length} message(s)`, ...lignes].join("\n"));
    return;
  }
  if (mode === "en-attente") {
    const heures = Math.max(Number(option(args, "--heures", 12)) || 12, 1);
    // Au delà de 14 jours, la discussion est retombée : on ne la remonte plus chaque matin.
    const jours = Math.max(Number(option(args, "--jours", 14)) || 14, 1);
    const compteur = { reste: 10 };
    const maintenant = new Date();
    const lignes = avecBase((q) =>
      liste
        .map((x) => ({ x, b: balleChezMarc(vocaux(messages(q, x.jid, null, 15), compteur), maintenant, heures) }))
        .filter((r) => r.b && r.b.heures <= jours * 24)
        .sort((a, b) => b.b.heures - a.b.heures)
        .map((r) => `${r.x.nom} · attend depuis ${attente(r.b.heures)} · ${afficher(r.x, [r.b.dernier])[0]}`),
    );
    console.log(lignes.length ? lignes.join("\n") : `Personne n'attend de réponse de Marc sur WhatsApp depuis plus de ${heures} h.`);
    return;
  }
  if (mode === "numero") {
    const cle = args.join(" ");
    const entree = trouver(liste, cle);
    if (!entree) throw new Error(`« ${cle} » n'est pas dans les discussions autorisées. Je ne lis que celles-là.`);
    if (entree.jid.endsWith("@g.us")) return console.log("Pas de numéro : c'est un groupe (pas de lien direct possible).");
    const lid = entree.jid.split("@")[0];
    const carnet = entree.jid.endsWith("@lid") && existsSync(CONTACTS)
      ? avecBase((q) => q(`select ZLID as lid, ZWHATSAPPID as wa, ZPHONENUMBER as tel from ZWAADDRESSBOOKCONTACT where ZLID like '${lid}%'`), CONTACTS)
      : [];
    console.log(numeroDe(entree.jid, carnet) ?? "Numéro introuvable dans le carnet WhatsApp de ce Mac.");
    return;
  }
  if (mode === "nouveaux") {
    const depuis = lireDate(option(args, "--depuis", ""));
    if (!depuis) throw new Error("Donne --depuis \"AAAA-MM-JJ HH:MM\" (l'heure du dernier point).");
    const compteur = { reste: 30 };
    const debut = new Date();
    const blocs = avecBase((q) =>
      liste
        .map((x) => ({ x, lignes: afficher(x, vocaux(messages(q, x.jid, depuis, 50), compteur)) }))
        .filter((b) => b.lignes.length)
        .map((b) => [`## ${b.x.nom}`, ...b.lignes].join("\n")),
    );
    noterLecture(liste.map((x) => x.jid), debut);
    console.log(blocs.length ? blocs.join("\n\n") : `Rien de nouveau sur WhatsApp depuis le ${heure(depuis)}.`);
    return;
  }
  // Avant d'agir (demande de Marc, 16 novembre 2026) : ce sujet a-t-il déjà été traité sur WhatsApp ?
  if (mode === "fouiller") {
    const mots = args.filter((a, i) => !a.startsWith("--") && !(args[i - 1] ?? "").startsWith("--"));
    if (!mots.some((m) => normaliser(m).length >= 3)) throw new Error("Donne au moins un mot de 3 lettres (« facture Hakim », « preview Nova »).");
    const jours = Math.min(Math.max(Number(option(args, "--jours", 30)) || 30, 1), 365);
    const depuis = new Date(Date.now() - jours * 86_400_000);
    const blocs = avecBase((q) =>
      liste
        .map((x) => {
          // Les vocaux déjà transcrits comptent aussi (aucune nouvelle transcription ici).
          const rows = vocaux(messages(q, x.jid, depuis, 2000), { reste: 0 });
          const trouves = rows.filter((m) => contientMots(`${x.nom} ${m.texte ?? ""} ${m.titre ?? ""} ${m.vocal?.texte ?? ""}`, mots));
          return { x, lignes: afficher(x, trouves).slice(-15) };
        })
        .filter((b) => b.lignes.length)
        .map((b) => [`## ${b.x.nom}`, ...b.lignes].join("\n")),
    );
    console.log(blocs.length ? blocs.join("\n\n") : `Rien sur WhatsApp ces ${jours} derniers jours avec : ${mots.join(" ")}.`);
    return;
  }
  if (mode === "piece") {
    const id = Number(args[0]);
    if (!Number.isInteger(id) || id <= 0) throw new Error("Usage : node whatsapp.mjs piece <n° de la pièce> (le numéro « pièce 123 » d'une ligne)");
    const [p] = avecBase((q) => q(`select s.ZCONTACTJID as jid, m.ZMESSAGETYPE as type, i.ZMEDIALOCALPATH as fichier, i.ZTITLE as titre, m.ZSTANZAID as stanza
      from ZWAMESSAGE m join ZWACHATSESSION s on s.Z_PK = m.ZCHATSESSION left join ZWAMEDIAITEM i on i.Z_PK = m.ZMEDIAITEM where m.Z_PK = ${id}`));
    // Seulement une pièce d'une discussion autorisée : les autres restent fermées.
    if (!p || !liste.some((x) => x.jid === p.jid)) throw new Error(`Pièce ${id} introuvable dans les discussions autorisées.`);
    if (!PIECES.has(Number(p.type))) throw new Error(`Pièce ${id} : ce message n'a pas de fichier.`);
    // Pas encore téléchargée par WhatsApp Desktop (vidéo lourde, PDF jamais ouvert) : le pont
    // WhatsApp de l'iMac la télécharge lui même (1er décembre 2026, demande de Marc).
    let source = p.fichier ? join(MEDIA_DIR, p.fichier) : null;
    if (!source || !existsSync(source)) source = telechargerParPont(p.stanza, p.jid);
    if (!source || !existsSync(source)) throw new Error(`Pièce ${id} : fichier absent de ce Mac et le pont WhatsApp n'a pas pu la télécharger. Demande à Marc de l'ouvrir une fois dans WhatsApp Desktop.`);
    mkdirSync("etat/pieces", { recursive: true });
    const dest = join("etat/pieces", nomPiece(id, p.titre && /\.[a-z0-9]{2,5}$/i.test(p.titre) ? p.titre : (p.fichier || source.split("/").pop())));
    copyFileSync(source, dest);
    // Un document Word (ou RTF, OpenDocument) : son texte à côté, lisible directement.
    if (/\.(docx?|rtf|odt|pages)$/i.test(dest)) {
      try {
        execFileSync("textutil", ["-convert", "txt", "-output", `${dest}.txt`, dest], { stdio: "ignore", timeout: 60_000 });
        return console.log(`Pièce copiée : ${dest} · son texte : ${dest}.txt`);
      } catch {
        return console.log(`Pièce copiée : ${dest} (texte illisible : demande-la en PDF)`);
      }
    }
    const nature = Number(p.type) === 2 ? ` (vidéo : pour la regarder, node telegram.mjs preparer ${dest})` : "";
    console.log(`Pièce copiée : ${dest}${nature}`);
    return;
  }
  throw new Error("Commandes : chercher <mot>, liste, lire <créateur> [--depuis AAAA-MM-JJ] [--max N] [--vocaux N], nouveaux --depuis \"AAAA-MM-JJ HH:MM\", en-attente [--heures N], fouiller <mots> [--jours N], numero <créateur>, piece <n°>, envoyer <id>, envoyer-lot <lot>, autoriser \"<id>\" \"<Nom>\".");
}

/** Le numéro (chiffres) d'une entrée de la liste, depuis son identifiant ou le carnet de WhatsApp Desktop. */
function numeroEntree(entree) {
  if (entree.jid.endsWith("@g.us")) return null;
  if (entree.jid.endsWith("@s.whatsapp.net")) return numeroDe(entree.jid);
  if (!existsSync(CONTACTS)) return null;
  const lid = entree.jid.split("@")[0];
  try {
    return numeroDe(entree.jid, avecBase((q) => q(`select ZLID as lid, ZWHATSAPPID as wa, ZPHONENUMBER as tel from ZWAADDRESSBOOKCONTACT where ZLID like '${lid}%'`), CONTACTS));
  } catch {
    return null;
  }
}

/**
 * Un WhatsApp parti, noté dans l'app par le pont (telegram.mjs noter-envoi, lot 4 de
 * docs/DONNEES-ET-ALFRED.md) : l'équipe le voit, et Gianni n'écrit pas en double à la même
 * personne. Seulement le nom de la discussion (ni numéro ni texte). Jamais bloquant.
 */
function noterEnvoi(nom, parMarc = false) {
  if (process.env.VITEST || !existsSync("telegram.mjs")) return;
  try {
    execFileSync("node", ["telegram.mjs", "noter-envoi", JSON.stringify({ canal: "whatsapp", nom, ...(parMarc ? { par_marc: true } : {}) })], { stdio: "ignore", timeout: 20_000 });
  } catch {
    // l'envoi est parti : la note dans l'app peut manquer
  }
}

async function envoyer(id) {
  if (!ID_ENVOI.test(String(id ?? ""))) throw new Error("Usage : node whatsapp.mjs envoyer <id> (l'id du bouton « Envoyer », « oui whatsapp <id> »).");
  const fichier = join(A_ENVOYER, `${id}.txt`);
  if (!existsSync(fichier)) throw new Error(`Texte ${id} introuvable ou déjà envoyé (${ENVOYES}/).`);
  if (Date.now() - statSync(fichier).mtimeMs > VALIDITE_MS) throw new Error(`Texte ${id} préparé il y a plus de 7 jours : remontre le à Marc avant de l'envoyer.`);
  // Seul le bouton « Envoyer » de CE texte le fait partir (audit du 1er décembre 2026).
  const sansOui = () => new Error(`Pas de « oui » de Marc pour ce texte (${id}) : rien n'est parti. S'il vient de dire « stop » (fin de etat/conversation.md), c'est voulu, n'en reparle pas. Sinon, demande-lui de toucher le bouton Envoyer du message, un « oui » écrit ne suffit pas.`);
  if (!existsSync(join(OUI, id))) throw sansOui();
  const prep = lirePreparation(readFileSync(fichier, "utf8"));
  if (prep.erreur) throw new Error(prep.erreur);
  const refus = refusEnvoi(prep.texte);
  if (refus) throw new Error(refus);
  const { entree, erreur } = destinataire(listeAutorisee(), prep, numeroEntree);
  if (erreur) throw new Error(erreur);
  // Déjà envoyé par Marc depuis la discussion ouverte (depuis que le texte a été préparé) : rien ne
  // repart, et le texte est rangé comme parti. Lecture impossible : on continue comme avant.
  let deja = false;
  try {
    const depuis = new Date(statSync(fichier).mtimeMs - 60_000);
    deja = dejaEnvoye(avecBase((q) => messages(q, entree.jid, depuis, 30)), prep.texte);
  } catch {
    deja = false;
  }
  if (deja) {
    mkdirSync(ENVOYES, { recursive: true });
    renameSync(fichier, join(ENVOYES, `${id}.txt`));
    rmSync(join(OUI, id), { force: true });
    appendFileSync(join(ENVOYES, "journal.log"), `${heure(new Date())} · ${id} · ${entree.nom} · déjà envoyé par Marc\n`);
    noterEnvoi(entree.nom, true);
    console.log(`Déjà envoyé par Marc à ${entree.nom} depuis WhatsApp : rien de plus n'est parti.`);
    return;
  }
  const recipient = numeroEntree(entree) ?? entree.jid;
  // Le « oui » est pris juste avant l'envoi : un « stop » arrivé entre temps l'a déjà retiré (ordres.mjs).
  try {
    unlinkSync(join(OUI, id));
  } catch {
    throw sansOui();
  }
  const pasParti = (raison) => {
    writeFileSync(join(OUI, id), new Date().toISOString());
    return new Error(raison);
  };
  let res;
  try {
    res = await fetch(`${PONT}/api/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recipient, message: prep.texte }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw pasParti("Le pont WhatsApp de l'iMac ne répond pas : rien n'est parti. Marc doit le relancer (zsh installer-whatsapp.sh).");
  }
  const r = await res.json().catch(() => ({}));
  if (!res.ok || !r.success) throw pasParti(`WhatsApp a refusé l'envoi : ${r.message ?? res.status}. Rien n'est parti.`);
  mkdirSync(ENVOYES, { recursive: true });
  renameSync(fichier, join(ENVOYES, `${id}.txt`));
  appendFileSync(join(ENVOYES, "journal.log"), `${heure(new Date())} · ${id} · ${entree.nom}\n`);
  noterEnvoi(entree.nom);
  console.log(`Envoyé sur WhatsApp à ${entree.nom} (${heure(new Date())}).`);
}

async function envoyerLotCmd(lot) {
  if (!ID_ENVOI.test(String(lot ?? ""))) throw new Error("Usage : node whatsapp.mjs envoyer-lot <lot> (l'id du bouton « Tout envoyer », « oui whatsapp lot <lot> »).");
  const fichier = join(LOTS, `${lot}.json`);
  if (!existsSync(fichier)) throw new Error(`Lot ${lot} introuvable ou déjà envoyé : rien n'est parti.`);
  const { ids, erreur } = lireLot(readFileSync(fichier, "utf8"));
  if (erreur) throw new Error(erreur);
  const nomDe = (id) => {
    try {
      return lirePreparation(readFileSync(join(A_ENVOYER, `${id}.txt`), "utf8")).nom ?? id;
    } catch {
      return id;
    }
  };
  const { envoyes, refus } = await envoyerLot(ids, envoyer, nomDe);
  // Le lot ne sert qu'une fois : un second toucher ne refait rien partir.
  rmSync(fichier, { force: true });
  console.log(`${envoyes.length} sur ${ids.length} parti${envoyes.length > 1 ? "s" : ""} sur WhatsApp.`);
  for (const l of refus) console.log(l);
}

function autoriser(jid, nom) {
  const l = ligneAutorisee(jid, nom);
  if (!l) throw new Error("Usage : node whatsapp.mjs autoriser \"<id WhatsApp>\" \"<Nom (créateur, marque ou équipe)>\" (l'id donné par « chercher »).");
  if (listeAutorisee().some((x) => x.jid === l.split(" | ")[0])) return console.log("Déjà dans la liste.");
  appendFileSync(LISTE, `${existsSync(LISTE) && !readFileSync(LISTE, "utf8").endsWith("\n") && readFileSync(LISTE, "utf8") ? "\n" : ""}${l}\n`);
  console.log(`Ajouté à la liste : ${l}`);
}

/**
 * Ce que dit la fin du journal du pont (pont.log) : la dernière nouvelle l'emporte. « deconnecte » :
 * WhatsApp a délié l'iMac ou le pont réclame un QR code (seul Marc, devant l'iMac, peut le scanner).
 */
export function lirePontLog(texte) {
  let etat = "inconnu";
  for (const l of String(texte ?? "").split("\n")) {
    if (/logged out|log out|scan (this|the) qr|qr code|device removed|unpaired|401/i.test(l)) etat = "deconnecte";
    else if (/connected to whatsapp|successfully (authenticated|connected)/i.test(l)) etat = "connecte";
  }
  return etat;
}

const NOM_PONT = "com.ttp.alfred.whatsapp";
const LOG_PONT = join(homedir(), "Code/TTPAlfred-whatsapp/pont.log");

/** Le pont répond-il ? Toute réponse HTTP (même un refus) veut dire qu'il tourne. */
async function pontRepond() {
  try {
    await fetch(`${PONT}/api/send`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", signal: AbortSignal.timeout(5000) });
    return true;
  } catch {
    return false;
  }
}

/**
 * node whatsapp.mjs pont : l'état du pont, à distance (demande de Marc, 8 décembre 2026 : « je ne
 * suis pas à côté de l'iMac »). Ne répond pas : relancé par launchd, puis revérifié. Écrit un
 * résumé court pour Marc, sans numéro ni texte de message.
 */
async function pont() {
  const finLog = () => {
    try {
      return readFileSync(LOG_PONT, "utf8").split("\n").slice(-200).join("\n");
    } catch {
      return "";
    }
  };
  const lignes = [];
  let repond = await pontRepond();
  if (!repond) {
    try {
      execFileSync("launchctl", ["kickstart", "-k", `gui/${process.getuid()}/${NOM_PONT}`], { stdio: "ignore", timeout: 15_000 });
      lignes.push("Le pont ne répondait pas : relancé.");
    } catch {
      lignes.push("Le pont ne répondait pas et n'est pas chargé dans launchd : il faut relancer installer-whatsapp.sh sur l'iMac.");
    }
    for (let i = 0; i < 6 && !repond; i++) {
      await new Promise((r) => setTimeout(r, 5000));
      repond = await pontRepond();
    }
  }
  const etat = lirePontLog(finLog());
  lignes.push(repond ? "Pont : il répond." : "Pont : il ne répond toujours pas.");
  if (etat === "deconnecte") lignes.push("WhatsApp a délié l'iMac : Marc doit refaire le QR code devant l'iMac (zsh installer-whatsapp.sh --qr).");
  else if (etat === "connecte") lignes.push("WhatsApp : connecté.");
  else lignes.push("WhatsApp : état inconnu (rien de clair dans pont.log).");
  const reglage = (() => {
    try {
      return /^ALFRED_WA_ENVOI=1\s*$/m.test(readFileSync("config.env", "utf8"));
    } catch {
      return false;
    }
  })();
  lignes.push(reglage ? "Bouton « Envoyer sur WhatsApp » : activé." : "Bouton « Envoyer sur WhatsApp » : désactivé (ALFRED_WA_ENVOI absent de config.env), seul « Envoyer depuis WhatsApp » apparaît.");
  const compte = (d) => {
    try {
      return execFileSync("ls", [d], { encoding: "utf8" }).split("\n").filter(Boolean).length;
    } catch {
      return 0;
    }
  };
  lignes.push(`Textes en attente : ${compte(A_ENVOYER)} · touchés « Envoyer » pas encore partis : ${compte(OUI)}.`);
  console.log(lignes.join("\n"));
  if (!repond || etat === "deconnecte") process.exitCode = 2;
}

/**
 * « Qui attend une réponse » de l'accueil de l'app (nouveauté du 18 décembre 2026) : les
 * discussions autorisées dont le dernier message n'est pas de Marc, depuis moins de `jours`.
 * Seulement le nom de la discussion et l'heure du message : ni texte ni numéro ne quittent le Mac.
 * Aucun vocal n'est transcrit ici (cache seulement). [] si la copie WhatsApp est absente.
 */
export function discussionsEnAttente({ jours = 7, maintenant = new Date() } = {}) {
  const liste = listeAutorisee();
  if (!liste.length || !existsSync(BASE)) return [];
  return avecBase((q) =>
    liste
      .map((x) => ({ x, b: balleChezMarc(vocaux(messages(q, x.jid, null, 15), { reste: 0 }), maintenant, 0) }))
      .filter((r) => r.b && r.b.heures <= jours * 24)
      .slice(0, 100)
      .map((r) => ({ nom: r.x.nom, depuis: appleVersDate(r.b.dernier.date).toISOString() })),
  );
}

/**
 * La copie de WhatsApp Desktop se lit-elle encore, et vit-elle ? WhatsApp Desktop délié du téléphone garde
 * ses vieux messages : la lecture marche, mais plus rien n'arrive (1er janvier 2027, vu deux jours trop
 * tard). { etat: "ok" | "muette" (depuis) | "refusee" | "absente" | "inconnue" }. Ni nom ni texte.
 */
export const MUETTE_H = 24;
export function etatLecture(dernier, maintenant = new Date()) {
  if (!(dernier instanceof Date) || Number.isNaN(dernier.getTime())) return { etat: "inconnue" };
  return maintenant - dernier > MUETTE_H * 3_600_000 ? { etat: "muette", depuis: dernier.toISOString() } : { etat: "ok" };
}
export function lectureWhatsApp({ maintenant = new Date(), base = BASE } = {}) {
  if (!listeAutorisee().length || !existsSync(base)) return { etat: "absente" };
  try {
    const [r] = avecBase((q) => q("select max(ZMESSAGEDATE) as d from ZWAMESSAGE"), base);
    return etatLecture(r?.d == null ? null : appleVersDate(r.d), maintenant);
  } catch (e) {
    return { etat: /Accès complet au disque/.test(e.message) ? "refusee" : "inconnue" };
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, ...args] = process.argv.slice(2);
  try {
    if (mode === "pont") await pont();
    else if (mode === "envoyer") await envoyer(args[0]);
    else if (mode === "envoyer-lot") await envoyerLotCmd(args[0]);
    else if (mode === "autoriser") autoriser(args[0], args.slice(1).join(" "));
    else main();
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
