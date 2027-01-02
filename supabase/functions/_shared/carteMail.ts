// ============================================================================
// _shared/carteMail.ts : la carte d'un mail à confirmer, lisible en trois secondes
// (demande de Marc, 14 décembre 2026 : « que j'aie un contexte en une ligne ou deux du mail
// qu'il a préparé »). Logique PURE, testée par carteMail.test.ts.
// ----------------------------------------------------------------------------
// 1. Le titre dit qui et quoi : « Réponse à Julie (Nova) pour Léa ».
// 2. Deux lignes de contexte : ce qui s'est passé, ce que fait le mail.
// 3. La phrase clé du mail reçu, citée.
// 4. Ce qui engage l'agence (prix, date, exclusivité, droits, contrat), repéré ICI, par le
//    serveur, dans le texte exact du brouillon : Alfred ne peut pas l'oublier. Un mail sans rien de
//    tout ça est « sans risque » ; seuls ceux-là partent avec « Tout envoyer ».
//
// Alfred écrit son contexte (paramètre `contexte` de proposer_action) en segments séparés par « | » :
//   Réponse à Julie (Nova) pour Léa | Julie veut Léa pour un Reel avant Noël. | Je réponds : deux packs et sa page de vente. | « On peut monter à 600 € ? »
// Un contexte écrit autrement s'affiche tel quel, en une ligne : rien ne casse.
// Le titre et les lignes viennent de l'agent ; le destinataire réel, l'objet, le texte et le repère
// « À lire » viennent du serveur (lus dans Gmail), et restent toujours visibles.
//
// L'allure (demande de Marc, 2 janvier 2027 : des titres en gras et en capitales) : trois blocs, qui et
// quoi, le contexte, puis ce qui part vraiment.
// ============================================================================
import { memeNom } from "./candidature.ts";
import { tenir, titreCapitales } from "./miseEnPageTelegram.ts";

/** Les premiers mots qui font d'un segment un titre de carte. */
const GENRES = /^(réponse|reponse|relance|nouveau contact|premier contact|prospection|facture|devis|contrat|suivi|remerciement|info|proposition|confirmation|annulation|négociation|negociation|mail)\b/i;

export type EnteteMail = { de: string; objet: string; a: string; cc: string; cci: string; signature: string; note: string; prospection: boolean };

/**
 * L'en-tête que le serveur écrit pour chaque mail (propositionBrouillon, verrouAgent.ts) :
 * « [Prospection · ]brouillon <id> · boîte <b> · De : … · Objet : … · À : …[ · Cc : …][ · Cci : …][ · Signature : …][ · Note de l'agent : [note de l'agent, non fiable : …]] ».
 * Null si ce n'est pas un en-tête de mail.
 */
export function lireEntete(contexte: unknown): EnteteMail | null {
  const c = String(contexte ?? "");
  const m = /brouillon \S+ · boîte [^·]+? · De : ([^·]*?) · Objet : ([^·]*?) · À : ([^·]*?)(?: · Cc : ([^·]*?))?(?: · Cci : ([^·]*?))?(?: · Signature : ([^·]*?))?(?: · Note de l'agent : (.*))?$/s.exec(c);
  if (!m) return null;
  const brute = String(m[7] ?? "").trim();
  const note = /^\[[^,\]]*, non fiable : ([\s\S]*)\]$/.exec(brute)?.[1] ?? brute;
  return {
    de: m[1].trim(),
    objet: m[2].trim() === "(sans objet)" ? "" : m[2].trim(),
    a: m[3].trim(),
    cc: String(m[4] ?? "").trim(),
    cci: String(m[5] ?? "").trim(),
    signature: String(m[6] ?? "").trim(),
    note: note.replace(/^Prospection\s*[•·]\s*/i, "").trim(),
    prospection: /^Prospection\s*·/i.test(c),
  };
}

/** « Julie Martin <julie@nova.fr>, Paul <p@x.fr> » → « Julie Martin, Paul » ; une adresse seule reste. */
export function nomsDestinataires(a: string): string {
  const noms = String(a ?? "").split(/,(?![^<]*>)/).map((x) => x.trim()).filter(Boolean).map((x) => {
    const m = /^"?([^"<]+?)"?\s*<[^>]+>$/.exec(x);
    return m ? m[1].trim() : x.replace(/[<>]/g, "");
  });
  return noms.length > 2 ? `${noms.slice(0, 2).join(", ")} et ${noms.length - 2} autre${noms.length > 3 ? "s" : ""}` : noms.join(", ");
}

export type NoteCarte = { titre: string | null; lignes: string[]; citation: string | null; extras?: string[]; suite?: string | null; qui?: string | null };

/**
 * Les segments marqués (14 décembre 2026, deuxième série ; « Qui : », la personne qui écrit, le 27) : ce qui est en jeu, le prix conseillé,
 * l'historique, l'humeur de l'autre, s'affichent en petit sous les deux lignes ; « Ensuite : »
 * seulement une fois le mail validé ; « Version A/B » range deux versions du même mail.
 */
const EXTRA = /^(piège|piege|en jeu|prix conseillé|prix conseille|historique|humeur)\s*:\s*/i;
const SUITE = /^ensuite\s*:\s*/i;
const VERSION = /^version\s+([ab])\b\s*:?\s*/i;
const QUI = /^qui\s*:\s*/i;

/** Le contexte d'Alfred découpé : titre (s'il commence par un genre connu), deux lignes, une citation. */
export function lireNote(note: unknown): NoteCarte {
  const n = String(note ?? "").replace(/\s+/g, " ").trim();
  if (!n) return { titre: null, lignes: [], citation: null, extras: [], suite: null };
  const segs = n.split(/\s*\|\s*/).map((s) => s.trim()).filter(Boolean);
  if (segs.length < 2 && !QUI.test(n)) return { titre: null, lignes: [coupe(n, 300)], citation: null, extras: [], suite: null };
  // Une seule phrase, avec ou sans la personne : elle garde toute sa place.
  const max = segs.filter((s) => !QUI.test(s)).length < 2 ? 300 : 160;
  let titre: string | null = null;
  if (GENRES.test(segs[0]) && segs[0].length <= 90) titre = segs.shift() as string;
  let citation: string | null = null;
  let suite: string | null = null;
  let qui: string | null = null;
  const lignes: string[] = [];
  const extras: string[] = [];
  for (const s of segs) {
    const q = /^(?:cité\s*:\s*)?[«"“](.+?)[»"”]?$/i.exec(s);
    if (!citation && q && /^(cité|[«"“])/i.test(s)) citation = coupe(q[1].replace(/[»"”]\s*$/, "").trim(), 200);
    else if (SUITE.test(s)) suite = coupe(s.replace(SUITE, ""), 160);
    else if (/^pi[èe]ge\s*:/i.test(s)) extras.unshift(`⚠️ ${coupe(s, 120)}`);
    else if (QUI.test(s)) qui ??= coupe(s.replace(QUI, ""), 140);
    else if (EXTRA.test(s)) { if (extras.length < 3) extras.push(coupe(s, 120)); }
    else if (VERSION.test(s)) { /* lu par versionDe */ }
    else if (lignes.length < 2) lignes.push(coupe(s, max));
  }
  return { titre, lignes, citation, extras, suite, ...(qui ? { qui } : {}) };
}

/**
 * Le @ d'un créateur du Scouting, posé par le serveur sur la carte du mail qu'on lui écrit (demande de Marc,
 * 2 janvier 2027 : toucher le @ et voir qui c'est). `qui` : « Zoé Test (@zoe.test) ». Il complète le segment
 * « Qui : » d'Alfred, juste après le nom, ou l'ajoute ; quelqu'un d'autre y est nommé (son agent) : le créateur
 * suit, avec son nom. Déjà écrit : rien ne change.
 */
export function noteAvecCompte(note: string, qui: string | null): string {
  const compte = /\(@[^)]+\)$/.exec(qui ?? "")?.[0];
  if (!qui || !compte || note.toLowerCase().includes(/@[\w.]+/.exec(compte)![0].toLowerCase())) return note;
  const segs = note.split(/\s*\|\s*/).map((s) => s.trim()).filter(Boolean);
  const i = segs.findIndex((s) => QUI.test(s));
  const nomDit = i >= 0 ? /^qui\s*:\s*([^,(]*)/i.exec(segs[i])?.[1].trim() : "";
  if (i >= 0 && nomDit && memeNom(nomDit, qui.slice(0, -compte.length))) segs[i] = segs[i].replace(/^(qui\s*:\s*[^,(]*[^,(\s])/i, (m) => `${m} ${compte}`);
  else if (i >= 0) segs[i] = `${coupe(segs[i], Math.max(40, 140 - qui.length))} · ${qui}`; // « Qui » se lit sur 140 caractères : le @ n'est jamais coupé
  else segs.splice(GENRES.test(segs[0] ?? "") ? 1 : 0, 0, `Qui : ${qui}`); // après le titre (« Prospection · … » reste en tête)
  return segs.join(" | ");
}

/** « Version A » ou « Version B » dans la note : deux versions du même mail, proposées côte à côte. */
export function versionDe(note: unknown): "A" | "B" | null {
  const segs = String(note ?? "").split(/\s*\|\s*/);
  for (const s of segs) {
    const m = VERSION.exec(s.trim());
    if (m) return m[1].toUpperCase() as "A" | "B";
  }
  return null;
}

/** Le créateur nommé dans le titre (« … pour Léa ») : le bouton « Prévenir Léa ». */
export function createurDuTitre(titre: unknown): string | null {
  return /\bpour\s+([A-ZÀ-Ý][\p{L}'’-]{1,30})/u.exec(String(titre ?? ""))?.[1] ?? null;
}

/** Un mail écrit en anglais (mots courants des deux langues comptés) : la carte le dit. */
export function enAnglais(contenu: unknown): boolean {
  const mots = String(contenu ?? "").toLowerCase().split(/[^a-zà-ÿ']+/);
  const en = new Set(["the", "and", "you", "your", "we", "for", "with", "please", "thanks", "thank", "regards", "would", "could", "our", "this", "that", "best", "looking", "forward", "is", "are"]);
  const fr = new Set(["le", "la", "les", "et", "vous", "nous", "pour", "avec", "merci", "bonjour", "est", "sont", "une", "des", "du", "votre", "notre", "cordialement", "je", "pas"]);
  let a = 0, f = 0;
  for (const m of mots) { if (en.has(m)) a++; else if (fr.has(m)) f++; }
  return a >= 4 && a > f * 2;
}

/** Les noms des pièces jointes du mail (dernière ligne « Pièces jointes : … » écrite par le serveur). */
export function piecesJointes(contenu: unknown): string | null {
  return /\n\s*Pièces jointes : (.+)\s*$/.exec(String(contenu ?? ""))?.[1]?.trim() ?? null;
}

/** Le titre de la carte (celui d'Alfred, sinon « Réponse à » ou « Mail à » le destinataire). */
export function titreCarte(contexte: unknown): string | null {
  const e = lireEntete(contexte);
  if (!e) return null;
  return lireNote(e.note).titre ?? `${/^(re|ré|ref)\s*:/i.test(e.objet) ? "Réponse" : "Mail"} à ${nomsDestinataires(e.a) || "(personne)"}`;
}

const coupe = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

// ── Ce qui engage l'agence ──────────────────────────────────────────────────────────────────

const MOIS = "janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre";
const PRIX = /\d[\d\s.,]*\s?(?:k\s?€|€|euros?\b|eur\b)(?:\s?(?:HT|TTC))?/i;
const DATE = new RegExp(`\\b(?:(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)(?:\\s+\\d{1,2}(?:er)?)?(?:\\s+(?:${MOIS}))?|\\d{1,2}(?:er)?\\s+(?:${MOIS})|\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?)\\b`, "i");
const EXCLU = /exclusivit/i;
const DROITS = /droits?\s+(?:d['’]\s?)?(?:usage|utilisation|diffusion|image|exploitation)|cession\s+de\s+droits|whitelist|paid\s+media|usage\s+publicitaire|sponsoris(?:er|ation)\s+(?:le|la|les)\s+(?:contenu|vid[ée]o|post)/i;
const CONTRAT = /\bcontrat\b|\bsigner\b|\bsignature\b/i;
/** Une phrase qui parle d'une facture déjà émise : son montant et sa date d'échéance n'engagent rien de nouveau. */
const DU = /factur|paiement|r[èe]glement|[ée]ch[ée]ance|virement|relance|impay|reversement/i;
const PIECE_ENGAGE = /devis|contrat|proposition|offre|tarif|grille/i;

/** Ce qui engage l'agence dans le texte exact du mail, en clair (« un prix (800 € HT) »). Vide : sans risque. */
export function engagements(contenu: unknown): string[] {
  const brut = String(contenu ?? "");
  const pj = /\n\s*Pièces jointes : (.+)\s*$/.exec(brut);
  // La formule de fin et ce qui suit (citations du fil, « Le jeu. 12 déc., Julie a écrit : ») ne comptent pas.
  const corps = (pj ? brut.slice(0, pj.index) : brut).split(/\n\s*(?:le\s.{3,80}a\s[ée]crit\s*:|-{2,}\s*message d'origine|>)/i)[0];
  const phrases = corps.split(/(?<=[.!?])\s+|\n+/).map((p) => p.trim()).filter(Boolean);
  const hors = phrases.filter((p) => !DU.test(p));
  const out: string[] = [];
  const prix = hors.map((p) => PRIX.exec(p)?.[0]).find((x) => x && /\d/.test(x));
  if (prix) out.push(`un prix (${prix.replace(/\s+/g, " ").trim()})`);
  const date = hors.map((p) => DATE.exec(p)?.[0]).find(Boolean);
  if (date) out.push(`une date (${date.trim()})`);
  if (phrases.some((p) => EXCLU.test(p))) out.push("une exclusivité");
  if (phrases.some((p) => DROITS.test(p))) out.push("des droits");
  if (hors.some((p) => CONTRAT.test(p))) out.push("un contrat");
  if (pj && PIECE_ENGAGE.test(pj[1])) out.push(`une pièce jointe (${coupe(pj[1].trim(), 60)})`);
  return out;
}

export const sansRisque = (contenu: unknown) => engagements(contenu).length === 0;

/**
 * Ce qui engage vraiment l'agence : un prix, une exclusivité, des droits, un contrat, une offre jointe.
 * Une simple date (« je reviens vers vous jeudi ») n'en fait pas partie : sur 929 mails préparés
 * d'octobre à décembre 2026, elle mettait à elle seule 203 mails hors de « Tout envoyer ».
 */
export const engagementsForts = (contenu: unknown) => engagements(contenu).filter((x) => !x.startsWith("une date"));

/** « À lire : un prix (800 € HT), une date (jeudi) » ou « Sans risque ». */
export function repere(contenu: unknown): { aLire: boolean; texte: string } {
  const e = engagements(contenu);
  return e.length ? { aLire: true, texte: `À lire : ${e.join(", ")}` } : { aLire: false, texte: "Sans risque : ni prix, ni date, ni droits" };
}

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** « Réponse à Julie (Nova) pour Léa » : le titre, « Réponse à Julie », et la ligne dessous, « Nova · pour Léa ». */
function titreEnDeux(titre: string): [string, string] {
  const m = /^(.+?)\s*\(([^()]+)\)\s*(pour\s.+)?$/su.exec(titre);
  return m ? [m[1], [m[2], m[3]].filter(Boolean).join(" · ")] : [titre, ""];
}

/** « Je réponds : … » : ce que fait le mail se repère d'un coup d'œil. */
const ligneContexte = (l: string) => esc(l).replace(/^(Je \p{L}+ :) /u, "<b>$1</b> ");

/**
 * Le texte HTML (Telegram) de la carte d'un mail à confirmer, ou null si le contexte n'est pas un
 * en-tête de mail du serveur (la carte d'avant s'applique alors).
 */
export function carteMail(a: { contexte?: string | null; contenu?: string | null }, max = 3000, { apres = false } = {}): string | null {
  const e = lireEntete(a.contexte);
  if (!e) return null;
  const noms = nomsDestinataires(e.a) || "(personne)";
  const note = lireNote(e.note);
  const v = versionDe(e.note);
  const [titre, precision] = titreEnDeux(note.titre ?? `${/^(re|ré|ref)\s*:/i.test(e.objet) ? "Réponse" : "Mail"} à ${noms}`);
  const r = repere(a.contenu);
  const contenu = String(a.contenu ?? "").trim();
  const pj = piecesJointes(contenu);
  const bloc = (...l: (string | false | null | undefined)[]) => l.filter(Boolean).join("\n");
  return tenir((place) => [
    bloc(
      `✉️ <b>${esc(titreCapitales(`${v ? `Version ${v} · ` : ""}${titre}`))}</b>`,
      esc([e.prospection ? "Prospection" : "", precision].filter(Boolean).join(" · ")),
      // Qui écrit, juste sous le titre : le poste et la société, trouvés par Alfred.
      note.qui && `👤 ${esc(note.qui)}`,
    ),
    bloc(...note.lignes.map(ligneContexte), note.citation && `<blockquote>« ${esc(note.citation)} »</blockquote>`, ...(note.extras ?? []).map((x) => `<i>${esc(x)}</i>`)),
    // Ce qui engage est seul sur sa ligne ; un mail sans risque prend moins de place.
    r.aLire ? `⚠️ <b>À LIRE</b> · ${esc(r.texte.replace(/^À lire : /, ""))}` : "",
    // Le vrai destinataire, l'objet et la copie cachée : lus dans Gmail, jamais repliés (15 décembre 2026).
    bloc(
      !r.aLire && `<i>${esc(r.texte)}</i>`,
      `À : ${esc(noms)}`,
      `Objet : ${esc(coupe(e.objet || "(sans objet)", 80))}`,
      `Cci : ${esc(e.cci || "aucun")}`,
      [e.signature && `Signature : ${esc(e.signature)}`, enAnglais(contenu) && "En anglais"].filter(Boolean).join(" · "),
      pj && `📎 ${esc(coupe(pj, 120))}`,
      apres && note.suite && `<b>Ensuite :</b> ${esc(note.suite)}`,
      mailReplie(e, contenu, place),
    ),
  ].filter(Boolean).join("\n\n"), max);
}

/** Le mail entier (en-tête et texte), replié : un toucher l'ouvre. */
function mailReplie(e: EnteteMail, contenu: string, max: number): string {
  const entete = [`De : ${e.de}`, `À : ${e.a}`, ...(e.cc ? [`Cc : ${e.cc}`] : []), `Cci : ${e.cci || "aucun"}`, `Objet : ${e.objet || "(sans objet)"}`, ...(e.signature ? [`Signature : ${e.signature}`] : [])].join("\n");
  const plein = `${entete}\n\n${contenu}`;
  return `<blockquote expandable>${esc(plein.length > max ? `${plein.slice(0, max)}…\n(suite dans la page Agents)` : plein)}</blockquote>`;
}

/**
 * Un mail décidé tient en une ligne (demande de Marc, 1er janvier 2027 : « pas besoin d'avoir des longs
 * messages pour dire que mes mails sont envoyés ») : l'état, le titre, la suite prévue, et le mail replié.
 * `etat` est déjà écrit en HTML (« ✅ <b>ENVOYÉ</b> »).
 */
export function carteDecidee(a: { cible?: string | null; contexte?: string | null; contenu?: string | null }, etat: string, { suite = false, detail = "" } = {}): string {
  const e = lireEntete(a.contexte);
  const titre = titreCarte(a.contexte) ?? String(a.cible ?? "").trim();
  const ensuite = suite && e ? lireNote(e.note).suite : null;
  return [
    `${etat}${titre ? ` · ${esc(coupe(titre, 120))}` : ""}${detail ? `\n${esc(detail)}` : ""}${ensuite ? `\n<i>Ensuite : ${esc(ensuite)}</i>` : ""}`,
    e ? mailReplie(e, String(a.contenu ?? "").trim(), 3000) : "",
  ].filter(Boolean).join("\n");
}
