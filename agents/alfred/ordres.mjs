// Un ordre de Marc, écrit ou dit en vocal, vaut son « oui » (sa demande du 1er janvier 2027 : « si je
// fais un vocal en disant « envoie tous les mails qui ont pas été envoyés », que tu le fasses
// directement »). telegram.mjs passe ici ses messages à lui, avant Alfred : l'app lit la phrase
// (alfred-pont, action « ordre »), valide les cartes qu'elle désigne et répond en une ligne. Une phrase
// pas sûre, ou l'app muette : le message va à Alfred, comme avant. L'app peut poser une question
// (« J'en ai 2 : … Lequel, ou tous ? ») : elle est gardée un quart d'heure, et sa réponse part avec.
//   Alfred n'y a pas accès : il ne peut ni envoyer un ordre, ni en inventer un.
import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Le message parle d'envoyer, de valider ou d'arrêter : sinon, aucune attente pour rien. */
const PEUT_ETRE = /envoi|envoy|exp[ée]di|balance|partir|valid|confirm|approuv|\bstop|annul|arr[êe]te|\battend(?:s|ez)?\b|\bbloqu|\btromp|^(?:\(vocal\) )?(?:oui|ouais|ok|okay|go|yes)\b.{0,14}\b(?:tout\b|facture|invitation|suppression|le[cç]on|(?:re)?versement)/i;
/** Un mot court qui retient ce qui part : « non ! », « oups ». */
const RETIENT = /^(?:\(vocal\) )?(?:ah |h[ée] )?(?:non|oups|mince|zut)(?!\p{L})/iu;
const CARTE = /^\(en réponse à un brouillon de TTP Validation/;

/** Ses mots à lui. `consigne` : sa réponse à « Modifier », déjà lue. Un transfert, texte ou vocal, n'est jamais un ordre de lui. */
function motsDeMarc(m, max) {
  const t = String(m?.text ?? "").trim();
  return !t || m.toucher || m.media || m.transfert || m.consigne || t.length > max || /^(\(message transféré|\/|\(vocal que je)/.test(t) ? "" : t;
}

export function ordrePossible(m) {
  const t = motsDeMarc(m, 900);
  return !!t && (PEUT_ETRE.test(t) || (t.length <= 80 && RETIENT.test(t)) || (CARTE.test(m.reply ?? "") && t.length <= 60));
}

/** La question du programme, et ce qu'elle visait. Un quart d'heure : après, la situation a changé. */
const QUESTION = "etat/ordre-question.json";
const QUESTION_MS = 15 * 60_000;

/** La question à laquelle ce message peut répondre : il la cite, ou rien n'a été dit à Marc depuis. */
function questionOuverte(here, m, cite, dernier) {
  if (!motsDeMarc(m, 80) || (m.reply && !cite)) return null;
  try {
    const q = JSON.parse(readFileSync(join(here, QUESTION), "utf8"));
    const debut = String(q.texte).slice(0, 120), minute = (t) => Math.floor(t / 60_000), age = new Date(m.at).getTime() - q.at;
    if (!Array.isArray(q.ids) || age > QUESTION_MS || age < -60_000) return null;
    const elle = cite ? cite.startsWith(debut) : !dernier || dernier.texte.startsWith(debut) || minute(dernier.at) < minute(q.at);
    return elle ? { ids: q.ids, oui: q.oui === true, demain: q.demain === true } : null;
  } catch {
    return null;
  }
}

/** Les derniers octets d'un fichier (le fil grossit toute l'année). */
function fin(fichier, octets = 12_000) {
  try {
    const f = openSync(fichier, "r");
    try {
      const { size } = fstatSync(f);
      const b = Buffer.alloc(Math.min(size, octets));
      readSync(f, b, 0, b.length, size - b.length);
      return b.toString("utf8");
    } finally {
      closeSync(f);
    }
  } catch {
    return "";
  }
}

/**
 * Ce qu'Alfred a dit en dernier à Marc (etat/conversation.md, « ### jeu. 1 janv., 17:52 · Alfred ») : de
 * quoi « envoie » parle-t-il ? L'heure du fil s'arrête à la minute ; un jour d'avant compte pour vieux.
 */
export function dernierMessage(fil, maintenant = new Date()) {
  const bloc = fin(fil).split(/\n(?=### )/).filter((b) => /^### [^\n]*· Alfred/.test(b)).at(-1);
  const m = /^### ([^\n]*?)(\d{1,2})[:h](\d{2}) · Alfred[^\n]*\n([\s\S]*)$/.exec(bloc ?? "");
  const texte = m?.[4].trim();
  if (!texte || texte.startsWith("(")) return null;
  const paris = (d) => d.toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short" });
  const minutes = (d) => { const [h, mn] = d.toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" }).split(":").map(Number); return h * 60 + mn; };
  const ecart = minutes(maintenant) - (Number(m[2]) * 60 + Number(m[3]));
  const age = m[1].includes(paris(maintenant)) ? Math.max(0, ecart) : 24 * 60;
  return { texte: texte.slice(0, 2000), at: maintenant.getTime() - age * 60_000 };
}

/**
 * Les textes WhatsApp prêts à partir : leur destinataire et leur âge, jamais leur contenu. Le plus récent
 * par personne. `confirmes` : ceux qui ont déjà le « oui » de Marc et qu'Alfred n'a pas encore envoyés.
 */
export function whatsAppEnAttente(here, { confirmes = false } = {}) {
  const dossier = join(here, "etat/whatsapp-a-envoyer");
  let noms = [];
  try {
    noms = readdirSync(dossier);
  } catch {
    return [];
  }
  const gardes = new Map();
  for (const n of noms) {
    const id = /^([a-z0-9]{6,12})\.txt$/.exec(n)?.[1], oui = join(here, "etat/whatsapp-oui", id ?? "-");
    if (!id || existsSync(oui) !== confirmes) continue;
    try {
      const qui = /^Pour\s+(.+?)\s+sur\s+WhatsApp/i.exec(readFileSync(join(dossier, n), "utf8").split("\n")[0])?.[1];
      const at = statSync(confirmes ? oui : join(dossier, n)).mtimeMs, cle = confirmes ? id : qui?.toLowerCase();
      if (qui && !(gardes.get(cle)?.at > at)) gardes.set(cle, { id, qui: qui.slice(0, 80), at });
    } catch {
      // parti entre temps
    }
  }
  return [...gardes.values()];
}

const idsSurs = (l) => (Array.isArray(l) ? l : []).filter((x) => /^[a-z0-9]{6,12}$/.test(String(x)));

/** Le « oui » de chaque texte, comme si Marc avait touché son bouton, et le message qu'Alfred attend pour les envoyer. */
function laisserPartir(here, ids) {
  mkdirSync(join(here, "etat/whatsapp-oui"), { recursive: true });
  for (const id of ids) writeFileSync(join(here, "etat/whatsapp-oui", id), new Date().toISOString());
  if (ids.length === 1) return `oui whatsapp ${ids[0]} (bouton « Envoyer », confirmé)`;
  const lot = Math.random().toString(36).slice(2, 10).padEnd(8, "0");
  mkdirSync(join(here, "etat/whatsapp-lots"), { recursive: true });
  writeFileSync(join(here, "etat/whatsapp-lots", `${lot}.json`), JSON.stringify({ cree: new Date().toISOString(), textes: ids.map((id) => ({ id, message_id: null })) }));
  return `oui whatsapp lot ${lot} (bouton « Tout envoyer », confirmé)`;
}

/**
 * « Stop » : ces textes attendent de nouveau leur « oui », et Alfred n'est plus appelé pour eux.
 * Renvoie ceux qui viennent de partir (whatsapp.mjs prend le « oui » juste avant d'envoyer).
 */
function retenir(here, ids, suite) {
  return ids.filter((id) => {
    const k = suite.findIndex((x) => String(x.text).startsWith(`oui whatsapp ${id} `));
    if (k >= 0) suite.splice(k, 1);
    try {
      unlinkSync(join(here, "etat/whatsapp-oui", id));
      return false;
    } catch {
      return true;
    }
  });
}

/**
 * Passe les messages de Marc : un ordre compris est fait ici, et Alfred ne le reçoit pas (ou reçoit le
 * reste de sa demande, avec ce qui est déjà fait). Renvoie les messages qui vont à Alfred.
 *   demander(corps) : l'app ; dire(m, texte) : une ligne en réponse à Marc ; noter(m, texte) : le fil et le 👌.
 */
export async function ordresDeMarc(messages, { here, fil, demander, dire, noter, maintenant = () => new Date() }) {
  const suite = [];
  for (const m of messages) {
    const surCarte = CARTE.test(m.reply ?? "");
    // Il répond à un message d'Alfred : c'est de ce message qu'il parle, pas du dernier.
    const cite = surCarte ? null : /« ([\s\S]*?)…? »\)$/.exec(m.reply ?? "")?.[1] ?? null;
    const d = maintenant(), dernier = dernierMessage(fil, d);
    const choix = questionOuverte(here, m, cite, dernier);
    if (!choix && !ordrePossible(m)) {
      suite.push(m);
      continue;
    }
    const partent = whatsAppEnAttente(here, { confirmes: true });
    const r = await demander({
      action: "ordre", texte: m.text, at: new Date(m.at).getTime(), carte: surCarte ? m.replyToId ?? null : null,
      dernier: cite ? { texte: cite, at: d.getTime() } : dernier, whatsapp: whatsAppEnAttente(here), partent, choix,
    }).catch(() => null);
    if (!r?.fait) {
      suite.push(m);
      continue;
    }
    if (r.choix?.ids?.length) writeFileSync(join(here, QUESTION), JSON.stringify({ texte: r.texte, ...r.choix, at: d.getTime() }));
    else rmSync(join(here, QUESTION), { force: true });
    const partis = retenir(here, idsSurs(r.arreter), suite).map((id) => partent.find((x) => x.id === id)?.qui ?? "un WhatsApp");
    const texte = `${r.texte ?? ""}${partis.length ? ` Trop tard pour ${partis.join(", ")} : c'est parti.` : ""}`;
    // Dans le groupe, les cartes disent déjà « 26 mails partent » : pas deux fois.
    if (texte && (r.important || !m.groupe)) await dire(m, texte);
    const ids = idsSurs(r.whatsapp);
    if (ids.length) suite.push({ ...m, text: laisserPartir(here, ids), reply: null });
    if (r.reste) suite.push({ ...m, text: `${m.text}\n(${r.choix ? "le programme vient de lui poser cette question, n'en reparle pas et fais seulement le reste" : "déjà fait par le programme, n'en reparle pas"} : ${texte})` });
    else await noter(m, texte);
  }
  return suite;
}
