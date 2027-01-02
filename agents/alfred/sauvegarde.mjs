#!/usr/bin/env node
// La sauvegarde complète d'Alfred (demande de Marc, 1er janvier 2027 : « même s'il y a un plantage, si je
// casse mon ordi, je veux quand même un backup derrière », « que je puisse tout avoir sur mon téléphone »).
// Le programme la fait seul, sans réveiller Claude : aucun token. Chaque heure (alfred.sh), toute sa mémoire
// part compressée dans le stockage privé de l'app si elle a changé. Une fois par jour, la même, lisible,
// remplace le fichier du message « Ma mémoire » sur Telegram : elle suit Marc sur tous ses téléphones.
//   node sauvegarde.mjs auto                         chaque heure
//   node sauvegarde.mjs maintenant [--dire]          tout de suite (« /sauvegarde » : un raté se dit sur Telegram)
//   node sauvegarde.mjs remettre [--jour AAAA-MM-JJ]  remet la mémoire en place (nouveau Mac, relais, erreur)
//   node sauvegarde.mjs relais                       au démarrage : reprend ce qu'un autre Mac a fait depuis
//   node sauvegarde.mjs etat                         la dernière sauvegarde
//   node sauvegarde.mjs bilan                        ce qu'il reste à rebrancher sur ce Mac
// Jamais dedans : config.env (les clés, que Marc remet lui même), les enregistrements, les mots d'un appel, les
// pièces et les textes en cours d'envoi. Tout ce qui ressemble à une clé est masqué avant de partir.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { homedir, hostname } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import { sansAppels } from "./conversation.mjs";
import { pont, readEnv, send } from "./telegram.mjs";

const FICHIER_MAX = 4 * 1024 * 1024;
const JOUR_MS = 86_400_000;

// ── Ce qui est sa mémoire ───────────────────────────────────────────────────
/** Les dossiers de etat/ gardés. */
export const DOSSIERS_GARDES = ["cartes", "createurs", "duo", "examen", "marques", "whatsapp"];
/** Les autres restent sur le Mac, et pourquoi (tests/sauvegarde.test.ts : aucun dossier oublié). */
export const DOSSIERS_LAISSES = {
  envoi: "messages en train de partir", "envoi-reponse": "messages en train de partir", "envoi-nouvelles": "messages en train de partir", "envoi-appels": "messages en train de partir", "envoi-examen": "messages en train de partir",
  "whatsapp-a-envoyer": "textes qui attendent un oui", "whatsapp-oui": "marques d'un envoi", "whatsapp-lots": "envois groupés en cours", "whatsapp-propositions": "textes proposés", "whatsapp-envoyes": "déjà dans WhatsApp",
  "whatsapp-vocaux": "des voix : pas de copie ailleurs", appel: "un appel en cours", appels: "60 jours, et le compte rendu est dans l'app", previews: "14 jours, des vidéos", pieces: "14 jours, déjà dans les mails",
  araignee: "des pages publiques", documents: "déjà envoyés à Marc", rapports: "déjà envoyés à Marc",
  verrou: "un passage en cours", "verrou-reponse": "un passage en cours", "verrou-nouvelles": "un passage en cours", "verrou-appels": "un passage en cours", "verrou-examen": "un passage en cours", "verrou-maj": "un passage en cours",
};
/** À la racine de etat/, tout texte est gardé, même nouveau, sauf ce qui ne vaut que pour l'instant ou ce Mac. */
const DU_MOMENT = /^(recu|ordre-question|file-|traites|sortie|evenements|ecoute|appel\.|maj-|mises-a-jour|passages|pont-|alerte-|relais-|reprise|marc-vu|retour|formulaire-|whatsapp-modifier|pannes|occupe|conso|sauvegarde)/;
export const fichierGarde = (nom) => (/\.(md|txt|json)$/.test(nom) || nom === "tri.log" || nom === "scores.log" || /^derni(er|ere)-[a-z-]+$/.test(nom)) && !nom.startsWith(".") && !DU_MOMENT.test(nom);

// Ce qu'il a fait de chaque appel (duo.mjs) part, sinon un Mac neuf les reprendrait tous ; les mots de Marc ou de
// l'appel, jamais : ils sont dans la page Appels, et un appel supprimé ne doit rester dans aucune copie.
const FAITS_APPEL = ["traite", "envoye", "lances", "alerte", "rappelLe", "ecritLe", "rateLe", "retireLe"];
const estAppel = (nom) => /^etat\/duo\/[0-9A-F-]{36}\.json$/.test(nom);
const appelDe = (json) => { try { const e = JSON.parse(json); return e && typeof e === "object" ? e : {}; } catch { return {}; } };
const garder = (e, oui) => Object.fromEntries(Object.entries(e).filter(([k]) => FAITS_APPEL.includes(k) === oui));
export const sansLesMots = (json) => JSON.stringify(garder(appelDe(json), true));

// Une clé n'a rien à faire dans sa mémoire ; si une s'y glisse, elle est masquée.
const NOM_SECRET = /TOKEN|SECRET|PASS|MDP|KEY|CLIENT_ID/;
const FORMES = /\b\d{8,10}:[A-Za-z0-9_-]{35}\b|\bsk-[A-Za-z0-9_-]{20,}|\bgh[pousr]_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{30,}|\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}|\bAIza[A-Za-z0-9_-]{35}|\bxox[abp]-[A-Za-z0-9-]{10,}/g;
export function sansSecrets(texte, env = {}) {
  let t = String(texte);
  for (const [k, v] of Object.entries(env)) if (NOM_SECRET.test(k) && String(v).length >= 12) t = t.split(String(v)).join("[clé retirée]");
  return t.replace(FORMES, "[clé retirée]");
}

/** Toute sa mémoire sur ce Mac : { fichiers, laisses } (laisses : trop gros pour partir, à dire à Marc). */
export function lireIci(ici, env = {}) {
  const fichiers = [], laisses = [];
  const ajouter = (nom) => {
    const st = lstatSync(join(ici, nom), { throwIfNoEntry: false });
    if (!st?.isFile()) return;
    if (st.size > FICHIER_MAX) return void laisses.push(nom);
    const contenu = readFileSync(join(ici, nom), "utf8");
    if (nom.startsWith("etat/duo/") && !estAppel(nom)) return; // la connexion de CE Mac à iCloud
    fichiers.push({ nom: nom.normalize("NFC"), modifie: Math.floor(st.mtimeMs), contenu: estAppel(nom) ? sansLesMots(contenu) : sansSecrets(nom === "etat/conversation.md" ? sansAppels(contenu) : contenu, env) });
  };
  ajouter("REDACTION.md");
  const etat = join(ici, "etat");
  if (existsSync(etat)) {
    for (const d of readdirSync(etat, { withFileTypes: true })) {
      if (d.isFile() && fichierGarde(d.name)) ajouter(`etat/${d.name}`);
      if (d.isDirectory() && DOSSIERS_GARDES.includes(d.name)) for (const f of readdirSync(join(etat, d.name))) if (/\.(md|txt|json)$/.test(f) && !f.startsWith(".")) ajouter(`etat/${d.name}/${f}`);
    }
  }
  fichiers.sort((a, b) => (a.nom < b.nom ? -1 : 1));
  return { fichiers, laisses };
}
/** Ses fiches, sans le suivi de ses appels : c'est le compte dit à Marc. */
const combien = (fichiers) => fichiers.filter((f) => !f.nom.startsWith("etat/duo/")).length;
const empreinte = (fichiers) => createHash("sha256").update(fichiers.map((f) => `${f.nom}\0${f.contenu}\0`).join("")).digest("hex");
/** Un Mac neuf : pas encore de carnet. */
const sansMemoire = (ici) => !(statSync(join(ici, "etat/memoire.md"), { throwIfNoEntry: false })?.size > 0);

/** Ce Mac, reconnu d'une fois à l'autre (jamais son numéro de série : une empreinte). */
export function ceMac() {
  let numero = hostname(), nom = hostname();
  try { numero = /"IOPlatformUUID" = "([^"]+)"/.exec(execFileSync("ioreg", ["-rd1", "-c", "IOPlatformExpertDevice"], { encoding: "utf8", timeout: 5000 }))?.[1] ?? numero; } catch { /* le nom du Mac suffit */ }
  try { nom = execFileSync("scutil", ["--get", "ComputerName"], { encoding: "utf8", timeout: 5000 }).trim() || nom; } catch { /* idem */ }
  return { machine: createHash("sha256").update(numero).digest("hex").slice(0, 24), mac: nom.slice(0, 60) };
}

const fichierSuivi = (ici) => join(ici, "etat/sauvegarde.json");
export function lireSuivi(ici) {
  try { return JSON.parse(readFileSync(fichierSuivi(ici), "utf8")) ?? {}; } catch { return {}; }
}
function noterSuivi(ici, x) {
  mkdirSync(join(ici, "etat"), { recursive: true });
  writeFileSync(fichierSuivi(ici), JSON.stringify({ ...lireSuivi(ici), ...x }, null, 1));
}

// ── Envoyer ─────────────────────────────────────────────────────────────────
/** La sauvegarde : rien si rien n'a changé depuis moins d'un jour. Rend { fait, fichiers, octets, laisses } ou { erreur }. */
export async function sauver({ ici, env, appeler, quand = Date.now(), force = false, ici_ = ceMac() }) {
  // Un Mac neuf, ou vidé par accident, reprend d'abord la dernière mémoire : il n'efface jamais la bonne.
  if (sansMemoire(ici)) {
    const r = await remettre({ ici, appeler, quand });
    if (r.erreur) return rate(ici, r.erreur, quand);
    if (r.rien) return { rien: true };
  }
  let suivi = lireSuivi(ici);
  let { fichiers, laisses } = lireIci(ici, env);
  let trace = empreinte(fichiers);
  if (!force && trace === suivi.empreinte && quand - Number(suivi.le ?? 0) < JOUR_MS) return { rien: true };
  let repris = false;
  const deposer = () => {
    const memoire = { v: 1, le: new Date(quand).toISOString(), ...ici_, reglages: Object.keys(env).sort(), fichiers };
    return appeler({ action: "sauvegarde", etape: "deposer", vu: suivi.vu ?? null, repris, paquet: gzipSync(JSON.stringify(memoire)).toString("base64") });
  };
  let r = await deposer();
  // Un autre Mac a travaillé depuis (relais.sh), ou il manque la moitié des fiches ici : on reprend d'abord.
  if (r?.reprendre) {
    const retour = await remettre({ ici, appeler, quand });
    if (retour.erreur) return rate(ici, retour.erreur, quand);
    repris = true;
    suivi = lireSuivi(ici);
    ({ fichiers, laisses } = lireIci(ici, env));
    trace = empreinte(fichiers);
    r = await deposer();
  }
  if (!r?.ok) return rate(ici, r?.error ?? (r?.reprendre ? "la mémoire d'un autre Mac ne revient pas" : "l'app ne répond pas"), quand);
  await archiver({ ici, env, appeler });
  noterSuivi(ici, { le: quand, vu: r.le, empreinte: trace, fichiers: combien(fichiers), octets: r.octets, laisses, erreur: null });
  return { fait: true, fichiers: combien(fichiers), octets: r.octets, laisses };
}
/** Un raté se note ; au bout de 26 heures sans réussite, Marc le sait (pannes.mjs). */
function rate(ici, erreur, quand) {
  const { erreur: avant, erreur_depuis } = lireSuivi(ici);
  noterSuivi(ici, { erreur: String(erreur).slice(0, 200), erreur_depuis: avant ? (erreur_depuis ?? quand) : quand });
  return { erreur: String(erreur) };
}

/** Les vieilles conversations (archives/conversation-2027-01.md, rangées par alfred.sh) : envoyées quand elles grossissent. */
async function archiver({ ici, env, appeler }) {
  const dossier = join(ici, "archives");
  if (!existsSync(dossier)) return;
  const faites = lireSuivi(ici).archives ?? {};
  for (const nom of readdirSync(dossier).filter((n) => /^(conversation|suivi)-\d{4}-\d{2}\.md$/.test(n))) {
    const taille = statSync(join(dossier, nom)).size;
    if (faites[nom] === taille) continue;
    const contenu = readFileSync(join(dossier, nom), "utf8");
    const r = await appeler({ action: "sauvegarde", etape: "archiver", nom, paquet: gzipSync(sansSecrets(nom.startsWith("conversation-") ? sansAppels(contenu) : contenu, env)).toString("base64") });
    if (r?.ok) faites[nom] = taille;
  }
  noterSuivi(ici, { archives: faites });
}

// ── Remettre en place ───────────────────────────────────────────────────────
/**
 * La mémoire sauvegardée revient sur ce Mac. Le plus récent gagne, fichier par fichier ; avec `jour`, la copie
 * de ce jour là remplace tout. Ce qui est remplacé part dans archives/avant-reprise-<date>, jamais effacé.
 */
export async function remettre({ ici, appeler, quand = Date.now(), jour = null }) {
  const r = await appeler({ action: "sauvegarde", etape: "reprendre", ...(jour ? { jour } : {}) });
  if (r?.vide) return { rien: true };
  if (!r?.paquet) return { erreur: r?.error ?? "l'app ne répond pas" };
  const memoire = JSON.parse(gunzipSync(Buffer.from(r.paquet, "base64")).toString("utf8"));
  const neuf = sansMemoire(ici);
  const coffre = join(ici, "archives", `avant-reprise-${new Date(quand).toISOString().slice(0, 19).replace(/[T:]/g, "-")}`);
  let remis = 0;
  for (const f of memoire.fichiers ?? []) {
    // Revérifié ici : rien ne s'écrit hors de sa mémoire, quoi que dise le paquet.
    const [, dossier, nom] = /^etat\/(?:([^/]+)\/)?([^/]+)$/.exec(f.nom) ?? [];
    if (f.nom !== "REDACTION.md" && !(nom && !nom.startsWith(".") && (dossier ? DOSSIERS_GARDES.includes(dossier) && /\.(md|txt|json)$/.test(nom) : fichierGarde(nom)))) continue;
    const chemin = join(ici, f.nom);
    const la = statSync(chemin, { throwIfNoEntry: false });
    let contenu = f.contenu;
    if (la) {
      const local = readFileSync(chemin, "utf8");
      if (local === contenu) continue;
      // Un appel : les mots restés sur ce Mac n'en bougent pas, et aucune copie n'en est faite.
      if (estAppel(f.nom)) {
        if (!jour && Math.floor(la.mtimeMs) >= f.modifie) continue;
        const e = garder(appelDe(contenu), true);
        contenu = JSON.stringify({ ...(e.retireLe ? {} : garder(appelDe(local), false)), ...e });
        if (contenu === local) continue;
      }
      // Un carnet recommencé à zéro avant la reprise (moins de 1 500 signes) : l'ancien revient, le neuf s'ajoute.
      const recommence = f.nom === "etat/memoire.md" && local.trim() && local.length < 1500 && contenu.length > 4000;
      if (recommence && !jour) contenu = `${contenu.trimEnd()}\n${local.trim()}\n`;
      // Sur un Mac neuf, les fichiers vides créés par l'installation sont plus récents : ils ne comptent pas.
      else if (!jour && Math.floor(la.mtimeMs) >= f.modifie && !(neuf && !la.size)) continue;
      if (la.size && !estAppel(f.nom)) {
        mkdirSync(dirname(join(coffre, f.nom)), { recursive: true });
        copyFileSync(chemin, join(coffre, f.nom));
      }
    }
    mkdirSync(dirname(chemin), { recursive: true, ...(estAppel(f.nom) ? { mode: 0o700 } : {}) });
    writeFileSync(`${chemin}.tmp`, contenu, estAppel(f.nom) ? { mode: 0o600 } : {});
    // Une copie datée, ou complétée, redevient la version du jour ; sinon la date d'origine reste (le plus récent gagne).
    const date = (jour || contenu !== f.contenu ? quand : f.modifie) / 1000;
    utimesSync(`${chemin}.tmp`, date, date);
    renameSync(`${chemin}.tmp`, chemin);
    remis++;
  }
  if (!jour) noterSuivi(ici, { vu: memoire.le });
  return { remis, le: memoire.le, mac: memoire.mac, reglages: memoire.reglages ?? [] };
}

/**
 * Au démarrage de l'écoute : un autre Mac a pris le relais depuis ? Sa mémoire revient avant le premier message
 * de Marc. Rend null si rien n'a bougé, ou si l'app ne répond pas (la sauvegarde de l'heure s'en chargera).
 */
export async function retourDeRelais({ ici, appeler, quand = Date.now(), ici_ = ceMac() }) {
  const e = (await appeler({ action: "sauvegarde", etape: "etat" }))?.etat;
  const connu = Date.parse(lireSuivi(ici).vu);
  if (!e?.machine || e.machine === ici_.machine || Date.parse(e.le) <= connu) return null;
  return await remettre({ ici, appeler, quand });
}

// ── La mémoire sur un téléphone ─────────────────────────────────────────────
const GROUPES = [
  ["Son carnet", /^etat\/(memoire|rappels|a-valider|delegations|engagements)\.md$/],
  ["Fiches", /^etat\/cartes\//],
  ["Marques", /^etat\/marques\//],
  ["Créateurs et contacts", /^etat\/(createurs|whatsapp)\//],
  ["Tes consignes et ta façon d'écrire", /^(REDACTION\.md|etat\/(voix-marc|linkedin)\.md|etat\/(raccourcis|commandes|vocabulaire)\.txt)$/],
  ["Le reste", /^etat\/(?!conversation|suivi)/],
  ["Le fil de vos échanges", /^/],
];
const TITRES = {
  memoire: "Ce qu'il retient", rappels: "Tes rappels", "a-valider": "Ce que tu as remis à plus tard", delegations: "Ce que tu lui as délégué", engagements: "Ce qui a été promis",
  REDACTION: "Tes consignes de rédaction", "voix-marc": "Ta façon d'écrire", raccourcis: "Tes raccourcis", commandes: "Tes commandes", vocabulaire: "Les noms mal entendus en vocal",
  conversation: "Vos derniers échanges", suivi: "Ce qu'il a fait",
};
const html = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** Une page à ouvrir d'un toucher : une ligne par fiche, qui se déplie ; sans les réglages techniques. */
export function pageLisible(fichiers, quand) {
  const lus = fichiers.filter((f) => /\.(md|txt)$/.test(f.nom) && f.contenu.trim());
  const groupe = (nom) => GROUPES.findIndex(([, re]) => re.test(nom));
  const titre = (f) => {
    const nom = f.nom.split("/").at(-1).replace(/\.(md|txt)$/, "");
    // Une personne : chaque mot de son nom ; le reste : une majuscule au début.
    return TITRES[nom] ?? (/^#\s+(.{1,80})$/m.exec(f.contenu.slice(0, 300))?.[1]?.trim() || nom.replace(/-/g, " ").replace(/^etat\/(createurs|whatsapp)\//.test(f.nom) ? /(^|\s)./g : /^./, (c) => c.toUpperCase()));
  };
  const corps = GROUPES.map(([nom], i) => {
    const les = lus.filter((f) => groupe(f.nom) === i).map((f) => ({ ...f, titre: titre(f) })).sort((a, b) => Number(/memoire\.md$/.test(b.nom)) - Number(/memoire\.md$/.test(a.nom)) || a.titre.localeCompare(b.titre, "fr"));
    return les.length ? `<h2>${nom}</h2>\n${les.map((f) => `<details><summary>${html(f.titre)}</summary><pre>${html(f.contenu.trim())}</pre></details>`).join("\n")}` : "";
  }).filter(Boolean).join("\n");
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>La mémoire d'Alfred</title><style>
:root{color-scheme:light dark}body{font:16px/1.5 -apple-system,sans-serif;max-width:680px;margin:0 auto;padding:24px 18px 60px}h1{font-size:24px;margin:0 0 4px}h2{font-size:17px;margin:32px 0 6px}
p{margin:0;opacity:.65}details{border-top:1px solid rgba(128,128,128,.3)}summary{padding:12px 0;cursor:pointer}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:15px/1.5 -apple-system,sans-serif;margin:0 0 16px}
</style></head><body><h1>La mémoire d'Alfred</h1><p>${html(dateHeure(quand))} · ${lus.length} fiches, touche un nom pour l'ouvrir</p>\n${corps}\n</body></html>`;
}
const dateHeure = (ms) => new Date(ms).toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).replace(/(\d{2}):(\d{2})/, "$1 h $2").replace(/^1 /, "1er ");
const jourParis = (ms) => new Date(ms).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });

/**
 * Le fichier de sa mémoire sur Telegram : un seul message, remis à jour chaque jour à la même place, sans
 * notification. Effacé, ou refusé par Telegram : un nouveau, en silence, une fois par semaine au plus.
 */
export async function copieTelegram({ ici, env, quand = Date.now(), demande = false, envoi = fetch }) {
  const chat = env.ALFRED_GROUPE_ID || env.TELEGRAM_CHAT_ID;
  const avant = lireSuivi(ici).telegram ?? {};
  if (!env.ALFRED_BOT_TOKEN || !chat || (!demande && avant.jour === jourParis(quand))) return null;
  const { fichiers } = lireIci(ici, env);
  const fichier = new Blob([pageLisible(fichiers, quand)], { type: "text/html" });
  const legende = `${demande ? "Sauvegarde faite. " : ""}Ma mémoire au ${dateHeure(quand)}. Ce fichier se remet à jour tout seul chaque jour, il te suit sur tous tes téléphones.`;
  const appel = (methode, champs, avecFichier = true) => {
    const form = new FormData();
    for (const [k, v] of Object.entries({ chat_id: chat, ...champs })) form.append(k, String(v));
    if (avecFichier) form.append("document", fichier, "memoire-alfred.html");
    return envoi(`https://api.telegram.org/bot${env.ALFRED_BOT_TOKEN}/${methode}`, { method: "POST", body: form, signal: AbortSignal.timeout(60_000) }).then((r) => r.json()).catch((e) => ({ ok: false, description: e.message }));
  };
  const memeChat = avant.id && String(avant.chat) === String(chat);
  const noter = (x) => noterSuivi(ici, { telegram: { ...x, jour: jourParis(quand) } });
  if (!demande && memeChat) {
    const r = await appel("editMessageMedia", { message_id: avant.id, media: JSON.stringify({ type: "document", media: "attach://document", caption: legende }) });
    if (r.ok || quand - Number(avant.envoye ?? 0) < 7 * JOUR_MS) return void noter({ ...avant, refus: r.ok ? undefined : String(r.description ?? "").slice(0, 120) });
  }
  const r = await appel("sendDocument", { caption: legende, disable_notification: "true" });
  if (!r.ok) throw new Error(`Telegram n'a pas pris le fichier de la mémoire : ${r.description ?? "erreur inconnue"}`);
  noter({ chat: String(chat), id: r.result?.message_id, envoye: quand });
  // Un seul fichier à la fois : l'ancien s'efface, ou dit qu'il est dépassé (Telegram n'efface plus après 48 heures).
  if (memeChat && !(await appel("deleteMessage", { message_id: avant.id }, false)).ok) await appel("editMessageCaption", { message_id: avant.id, caption: "Ancienne copie de ma mémoire : la dernière est plus bas." }, false);
  return r.result?.message_id ?? null;
}

// ── Ce qu'il reste à rebrancher sur un nouveau Mac ──────────────────────────
const REGLAGES = {
  ALFRED_BOT_TOKEN: "le jeton de ton bot : sur Telegram, @BotFather, /mybots, ton bot, API Token. Puis ./installer.sh --bot <ton identifiant>",
  TELEGRAM_CHAT_ID: "ton identifiant Telegram : écris /id à TTP Validation",
  ALFRED_GROUPE_ID: "l'identifiant du groupe (commence par -100) : écris /id dans le groupe",
  ALFRED_CONNECTEUR: "ALFRED_CONNECTEUR=ttp_alfred, puis ouvre claude dans ce dossier, /mcp, autorise TTP Suite avec la case « Agent autonome »",
  ALFRED_WA_ENVOI: "l'envoi WhatsApp : zsh installer-whatsapp.sh, puis le QR code avec ton téléphone",
  ALFRED_CHROME: "ALFRED_CHROME=1, après avoir connecté Chrome à LinkedIn et Instagram",
  ALFRED_VOIX: "sa voix : voix/installer-voix.sh, ou ALFRED_VOIX=Thomas",
  ALFRED_SPARK_BOITES: "les boîtes des créateurs à lire dans Spark, séparées par des virgules",
  PISTE_CLIENT_ID: "Légifrance : tes clés sur piste.gouv.fr", PISTE_CLIENT_SECRET: "Légifrance : tes clés sur piste.gouv.fr",
  ALFRED_GITHUB_TOKEN: "la clé de lecture GitHub (docs/depot-prive.md)",
};
const PROGRAMMES = [
  ["claude", "Claude Code, puis /login avec ton compte"], ["ffmpeg", "brew install ffmpeg (vocaux et vidéos)"],
  ["whisper-cli", "brew install whisper-cpp (tes vocaux)"], ["yt-dlp", "brew install yt-dlp (vidéos reçues par lien)"],
];
/** Les lignes à faire, rien d'autre. `voir(programme)` et `la(chemin)` : présents sur ce Mac ? */
export function aRebrancher(env, reglages = [], { voir, la }) {
  const lignes = PROGRAMMES.filter(([p]) => !voir(p)).map(([p, comment]) => `${p} : ${comment}`);
  if (voir("whisper-cli") && !la(env.WHISPER_MODEL || join(homedir(), ".cache/whisper-cpp/ggml-large-v3-turbo-q5_0.bin"))) lignes.push("le modèle des vocaux : ggml-large-v3-turbo-q5_0.bin dans ~/.cache/whisper-cpp (huggingface.co/ggerganov/whisper.cpp)");
  for (const nom of new Set(["TELEGRAM_CHAT_ID", "ALFRED_BOT_TOKEN", "ALFRED_CONNECTEUR", ...reglages])) if (!env[nom] && REGLAGES[nom]) lignes.push(`${nom} : ${REGLAGES[nom]}`);
  const autres = reglages.filter((n) => !env[n] && !REGLAGES[n]);
  if (autres.length) lignes.push(`réglages de l'ancien Mac à remettre dans config.env si tu t'en sers : ${autres.join(", ")}`);
  if (!la("/Applications/WhatsApp.app")) lignes.push("WhatsApp : l'appli du Mac App Store, liée à ton téléphone (lecture des discussions)");
  return [...new Set(lignes)];
}
const taille = (o) => (o > 900_000 ? `${(o / 1_048_576).toFixed(1).replace(".", ",")} Mo` : `${Math.max(1, Math.round(o / 1024))} Ko`);

async function main() {
  const ici = dirname(fileURLToPath(import.meta.url));
  const env = readEnv(join(ici, "config.env"));
  const appeler = (corps) => pont(env, corps, { attente: 90_000, erreurs: true });
  const [mode, ...reste] = process.argv.slice(2);
  const jour = reste[reste.indexOf("--jour") + 1];
  if (mode === "auto" || mode === "maintenant") {
    const r = await sauver({ ici, env, appeler, force: mode === "maintenant" });
    if (r.erreur) {
      const phrase = `La sauvegarde n'est pas passée : ${r.erreur}. Je réessaie dans l'heure.`;
      if (reste.includes("--dire")) await send(env.ALFRED_BOT_TOKEN, env.ALFRED_GROUPE_ID || env.TELEGRAM_CHAT_ID, { text: phrase, plain: phrase });
      process.exitCode = 1;
      return console.log(mode === "auto" ? `${new Date().toISOString()} sauvegarde ratée : ${r.erreur}` : phrase);
    }
    await copieTelegram({ ici, env, demande: mode === "maintenant" }).catch((e) => console.error(`${new Date().toISOString()} ${e.message}`));
    if (r.fait) console.log(mode === "auto" ? `${new Date().toISOString()} sauvegarde : ${r.fichiers} fiches, ${taille(r.octets)}` : `Sauvegarde faite : ${r.fichiers} fiches, ${taille(r.octets)}.${r.laisses.length ? ` Trop gros pour partir : ${r.laisses.join(", ")}.` : ""}`);
  } else if (mode === "remettre") {
    if (reste.includes("--jour") && !/^\d{4}-\d{2}-\d{2}$/.test(jour ?? "")) return console.log("Le jour s'écrit AAAA-MM-JJ.");
    const r = await remettre({ ici, appeler, jour: reste.includes("--jour") ? jour : null });
    console.log(r.erreur ? `La mémoire n'est pas revenue : ${r.erreur}.` : r.rien ? "Aucune sauvegarde à remettre." : `Mémoire remise en place : ${r.remis} fiches, d'après la sauvegarde du ${dateHeure(Date.parse(r.le))} (${r.mac}). L'ancienne version de ce qui a changé est dans archives/.`);
    if (r.erreur) process.exitCode = 1;
  } else if (mode === "relais") {
    // Quelques secondes au plus : l'écoute attend.
    const r = await retourDeRelais({ ici, appeler: (corps) => pont(env, corps, { attente: corps.etape === "etat" ? 8_000 : 45_000, erreurs: true }) });
    if (r) console.log(`${new Date().toISOString()} ${r.erreur ? `mémoire de l'autre Mac pas revenue : ${r.erreur}` : `mémoire de ${r.mac} reprise : ${r.remis} fiches`}`);
  } else if (mode === "etat") {
    const r = await appeler({ action: "sauvegarde", etape: "etat" });
    console.log(r?.error ? `L'app ne répond pas : ${r.error}.` : r?.etat ? `Dernière sauvegarde : ${dateHeure(Date.parse(r.etat.le))}, ${r.etat.fichiers} fiches, depuis ${r.etat.mac}.` : "Aucune sauvegarde pour l'instant.");
  } else if (mode === "bilan") {
    const r = env.ALFRED_BOT_TOKEN || env.ALFRED_PONT_SECRET ? await appeler({ action: "sauvegarde", etape: "etat" }) : null;
    const voir = (p) => { try { execFileSync("/usr/bin/which", [p], { stdio: "ignore" }); return true; } catch { return false; } };
    const lignes = aRebrancher(env, r?.reglages ?? [], { voir, la: existsSync });
    console.log(lignes.length ? `Il reste à rebrancher sur ce Mac :\n${lignes.map((l) => `- ${l}`).join("\n")}` : "Tout est branché sur ce Mac.");
  } else console.log("Usage : node sauvegarde.mjs auto | maintenant | remettre [--jour AAAA-MM-JJ] | relais | etat | bilan");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
