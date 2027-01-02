// ============================================================================
// equipeClaude.ts : ce que les autres membres de l'équipe ont fait par leur propre Claude
// (connecteur TTP Suite), lu dans mcp_log (demande de Marc, 25 novembre 2026 : Gianni prospecte
// avec son Claude, et Alfred doit reconnaître son travail au lieu de le prendre pour une anomalie).
// Une ligne courte par action qui écrit, tirée des arguments gardés dans mcp_log.summary.
// ============================================================================

/** Les outils qui écrivent et qui comptent pour l'équipe (le reste n'est que lecture). */
export const OUTILS_EQUIPE = [
  "creer_brouillon_mail", "envoyer_brouillon", "envoyer_mail", "programmer_envoi", "ajouter_contact", "ajouter_contacts",
  "noter_echange_contact", "ne_plus_contacter", "creer_tache", "cocher_tache", "creer_element", "modifier_element",
  "sequence_contact", "proposer_action", "ajouter_au_scouting", "changer_statut_scouting", "noter_contact_createur", "noter_candidature", "noter_echange_createur",
  "creer_evenement",
  // Envois faits hors du connecteur, notés par alfred-pont (lot 4, 6 décembre 2026) : un WhatsApp
  // parti par le pont de l'iMac, un brouillon fait par spark.mjs dans une boîte.
  "envoi_whatsapp", "brouillon_spark",
] as const;

/**
 * Les lignes de mcp_log qui comptent comme un mail préparé ou envoyé à quelqu'un (anti-doublon
 * d'équipe) : celles du connecteur, et les brouillons faits dans Spark (même format : « a »,
 * « boite », « objet » ; une réponse Spark porte « reponse_spark », jamais « fil »).
 */
export const OUTILS_MAILS = ["creer_brouillon_mail", "envoyer_mail", "brouillon_spark"] as const;

const court = (v: unknown, n = 70) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** Les valeurs entières d'une clé, dans l'ordre (le résumé peut être coupé). */
const valeurs = (brut: string, k: string) => [...brut.matchAll(new RegExp(`"${k}"\\s*:\\s*"([^"]*)"`, "g"))].map((m) => m[1]);

/** Une liste des arguments : combien d'éléments, et si elle se lit en entier (résumé coupé sinon). null si elle manque. */
function liste(a: Record<string, unknown>, brut: string, k: string, objets = false): { n: number; entiere: boolean } | null {
  const v = a[k];
  if (Array.isArray(v)) return { n: v.length, entiere: true };
  const m = new RegExp(`"${k}"\\s*:\\s*\\[([^\\]]*)(\\])?`).exec(brut);
  if (!m) return null;
  return { n: (m[1].match(objets ? /\{/g : /"[^"]*"/g) ?? []).length, entiere: !!m[2] };
}

/** « 12 mails », ou « 4 fiches ou plus » quand le résumé coupé n'en montre qu'une partie. */
const combien = (l: { n: number; entiere: boolean }, mot: string) => `${l.n} ${mot}${l.n > 1 || !l.entiere ? "s" : ""}${l.entiere ? "" : " ou plus"}`;

const RAISONS = new Map([["refus", "refus"], ["arret", "demande d'arrêt"], ["rebond", "rebond"], ["autre", "autre"]]);

/** « brouillon (partnerships) à adele@exemple.fr : Hello Adèle, J'espère que… » */
export function ligneActionEquipe(tool: string, summary: string | null | undefined): string {
  const brut = String(summary ?? "");
  let a: Record<string, unknown> = {};
  try {
    const o: unknown = JSON.parse(brut || "{}");
    if (o && typeof o === "object" && !Array.isArray(o)) a = o as Record<string, unknown>;
  } catch {
    // résumé coupé à la longueur maximale : on garde ce qu'on peut lire
    const m = (k: string) => new RegExp(`"${k}"\\s*:\\s*"([^"]*)`).exec(brut)?.[1];
    const cles = ["a", "boite", "objet", "nom", "marque", "texte", "message", "lot", "action", "email", "domaine", "raison", "profil", "canal", "par", "reponse_spark"];
    a = Object.fromEntries(cles.map((k) => [k, m(k)]));
  }
  const qui = court(a.a ?? a.email ?? a.contact ?? a.nom ?? a.marque, 60);
  switch (tool) {
    case "creer_brouillon_mail":
      return `brouillon${a.boite ? ` (${court(a.boite, 40)})` : ""}${qui ? ` à ${qui}` : ""}${a.objet ? ` · « ${court(a.objet, 60)} »` : a.message ? ` · ${court(a.message, 60)}…` : ""}`;
    case "envoyer_brouillon":
    case "envoyer_mail":
      return `mail envoyé${a.boite ? ` (${court(a.boite, 40)})` : ""}${qui ? ` à ${qui}` : ""}`;
    case "programmer_envoi": {
      const l = liste(a, brut, "brouillons");
      return `envoi programmé${a.boite ? ` (${court(a.boite, 40)})` : ""}${l ? ` : ${combien(l, "mail")}` : ""}${a.lot ? ` · lot « ${court(a.lot, 40)} »` : ""}`;
    }
    case "ajouter_contact":
      return `contact ajouté : ${court([a.nom, a.marque ?? a.entreprise].filter(Boolean).join(", "), 80) || "?"}`;
    case "ajouter_contacts": {
      const l = liste(a, brut, "contacts", true);
      const marques = Array.isArray(a.contacts)
        ? a.contacts.map((c) => court(c && typeof c === "object" ? (c as Record<string, unknown>).marque : "", 30)).filter(Boolean)
        : valeurs(brut, "marque").map((x) => court(x, 30)).filter(Boolean);
      const suite = marques.length > 3 || (l !== null && !l.entiere) ? "…" : "";
      return `contacts ajoutés en lot${l ? ` : ${combien(l, "fiche")}` : ""}${marques.length ? ` (${marques.slice(0, 3).join(", ")}${suite})` : ""}`;
    }
    case "noter_echange_contact":
      return `échange noté${qui ? ` avec ${qui}` : ""}${a.resume ?? a.texte ? ` : ${court(a.resume ?? a.texte, 60)}` : ""}`;
    case "ne_plus_contacter": {
      if (a.action === "lister") return "liste « ne plus contacter » consultée";
      const cible = court(a.email || (a.domaine ? `@${String(a.domaine).replace(/^@/, "")}` : ""), 60) || "?";
      if (a.action === "retirer") return `retiré de « ne plus contacter » : ${cible}`;
      const raison = RAISONS.get(String(a.raison ?? "")) ?? "";
      return `ne plus contacter : ${cible}${raison ? ` (${raison})` : ""}`;
    }
    case "noter_contact_createur": {
      const p = court(a.profil, 60);
      const fiche = /^[0-9a-f-]{36}$/i.test(p) ? `fiche Scouting ${p}` : p;
      return `contact créateur noté${a.canal ? ` (${a.canal === "email" ? "mail" : "DM"})` : ""} : ${fiche || "?"}`;
    }
    case "noter_echange_createur":
      return `${a.type === "mot" ? "mot proposé pour" : "échange noté avec"} ${court(a.createur, 60) || "?"}`;
    case "noter_candidature": {
      const p = court(a.profil ?? a.nom ?? a.compte, 60);
      return `candidature notée : ${/^[0-9a-f-]{36}$/i.test(p) ? `fiche Scouting ${p}` : p || "?"}`;
    }
    case "creer_tache":
      return `tâche créée : ${court(a.texte ?? a.titre ?? a.text, 80)}`;
    case "cocher_tache":
      return "tâche cochée";
    case "envoi_whatsapp":
      return `WhatsApp envoyé${a.nom ? ` à ${court(a.nom, 60)}` : ""}${a.par === "Marc depuis WhatsApp" ? " (par Marc)" : ""}`;
    case "brouillon_spark":
      return `brouillon Spark${a.boite ? ` (${court(a.boite, 40)})` : ""}${qui ? ` à ${qui}` : a.reponse_spark ? " en réponse à un mail" : ""}${a.objet ? ` · « ${court(a.objet, 60)} »` : ""}`;
    default:
      return `${tool.replace(/_/g, " ")}${qui ? ` · ${qui}` : ""}`;
  }
}

/** Les arguments d'une ligne de mcp_log, même quand le résumé a été coupé. */
export function argsDe(summary: string | null | undefined): Record<string, string> {
  try {
    const o = JSON.parse(String(summary ?? "{}"));
    return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "string" ? v : ""]));
  } catch {
    const m = (k: string) => new RegExp(`"${k}"\\s*:\\s*"([^"]*)`).exec(String(summary ?? ""))?.[1] ?? "";
    return { a: m("a"), fil: m("fil"), boite: m("boite"), objet: m("objet") };
  }
}

export type LigneMail = { tool: string; summary: string | null; at: string; qui: string };

/**
 * Un mail qu'un autre membre de l'équipe a déjà préparé ou envoyé (demande de Marc, 25 novembre
 * 2026 : pas de doublon de message entre Alfred et Gianni) : pour un nouveau mail, le même
 * destinataire ; pour une réponse, le même fil. Renvoie la ligne trouvée, ou null.
 */
export function doublonEquipe(lignes: LigneMail[], adresses: string[], fil: string): LigneMail | null {
  const voulues = new Set(adresses.map((x) => x.trim().toLowerCase()).filter(Boolean));
  for (const l of lignes) {
    const a = argsDe(l.summary);
    if (fil) {
      if (a.fil && a.fil === fil) return l;
      continue;
    }
    if (a.fil) continue; // une réponse dans un fil de l'autre n'empêche pas un premier mail ailleurs
    const leurs = String(a.a ?? "").toLowerCase().split(/[,;\s]+/).filter((x) => x.includes("@"));
    if (leurs.some((x) => voulues.has(x))) return l;
  }
  return null;
}

/**
 * Le même membre qui prépare deux mails différents à la même personne dans la journée (cas
 * MakeMyMask du 27 novembre 2026 : une réponse dans le vieux fil, puis un nouveau mail, les deux
 * partis). Rappeler l'outil avec le même objet dans le même fil met à jour le brouillon : ce n'est
 * pas un doublon. Renvoie la ligne d'avant, ou null.
 */
export function doublonSoiMeme(lignes: LigneMail[], adresses: string[], fil: string, objet: string): LigneMail | null {
  const voulues = new Set(adresses.map((x) => x.trim().toLowerCase()).filter(Boolean));
  const o = objet.trim().toLowerCase();
  for (const l of lignes) {
    const a = argsDe(l.summary);
    const leurs = String(a.a ?? "").toLowerCase().split(/[,;\s]+/).filter((x) => x.includes("@"));
    if (!leurs.some((x) => voulues.has(x))) continue;
    const memeFil = (a.fil ?? "") === fil;
    const memeObjet = String(a.objet ?? "").trim().toLowerCase() === o;
    if (memeFil && memeObjet) continue; // mise à jour du même brouillon
    return l;
  }
  return null;
}

/**
 * Un brouillon préparé par un autre membre compte-t-il encore pour l'anti-doublon ? Cas du
 * 8 décembre 2026 : une réponse refusée à cause d'un brouillon de Gianni de la veille, supprimé
 * sans être envoyé. Un envoi compte toujours. Un brouillon compte s'il est encore dans la boîte
 * (même fil, ou un de ses destinataires), ou s'il est parti (un message envoyé après lui dans le
 * fil, ou à ces adresses). Sinon il a été jeté : il ne bloque plus personne.
 * `repondu` (etatFil) : le mail est parti ET la personne a répondu depuis. La conversation a
 * avancé, lui répondre n'est pas un doublon (25 décembre 2026 : en une semaine, une trentaine de
 * réponses d'Alfred refusées à cause d'un mail de Gianni déjà parti, donc des mails laissés sans réponse).
 */
export function brouillonCompteEncore(
  l: LigneMail,
  brouillons: { to: string; threadId: string }[],
  envoyesApres: number,
  repondu = false,
): boolean {
  if (repondu && l.tool !== "brouillon_spark") return false;
  if (l.tool !== "creer_brouillon_mail") return true;
  if (envoyesApres > 0) return true;
  const a = argsDe(l.summary);
  const fil = String(a.fil ?? "");
  const leurs = String(a.a ?? "").toLowerCase().split(/[,;\s]+/).filter((x) => x.includes("@"));
  return brouillons.some((b) => (fil && b.threadId === fil) || leurs.some((x) => b.to.toLowerCase().includes(x)));
}

export type MessageFil = { from: string; ts: number; sent: boolean; auto?: boolean };

/**
 * Où en est un fil depuis `apres` : la date du dernier mail de l'agence parti après lui (null si
 * aucun), et si quelqu'un d'autre a répondu APRÈS ce dernier mail. Une réponse automatique
 * (absence, accusé de réception) n'est pas une réponse. Un message venu d'une autre boîte de
 * l'agence compte comme un mail de l'agence.
 */
export function etatFil(messages: MessageFil[], apres: number, domaineAgence: string): { parti: number | null; repondu: boolean } {
  const agence = `@${domaineAgence.trim().toLowerCase()}`;
  const deNous = (m: MessageFil) => m.sent || (/[^\s<>"]+@[^\s<>"]+/.exec(m.from)?.[0] ?? "").toLowerCase().endsWith(agence);
  const envois = messages.filter((m) => deNous(m) && m.ts > apres).map((m) => m.ts);
  if (!envois.length) return { parti: null, repondu: false };
  const parti = Math.max(...envois);
  return { parti, repondu: messages.some((m) => !deNous(m) && !m.auto && m.ts > parti) };
}

/** Un doublon trouvé, avec l'état du mail : parti (date), encore en brouillon (null), ou inconnu (undefined). */
export type Doublon = LigneMail & { parti?: number | null };

const leJour = (t: string | number) => new Date(t).toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

/**
 * Le refus d'un doublon, en disant si le mail de l'autre est PARTI ou attend encore. Cas du
 * 24 décembre 2026 : « Gianni a déjà préparé une réponse » a fait dire à Alfred que des mails
 * partis la veille n'étaient « jamais envoyés ».
 */
export function texteDoublon(d: Doublon, adresses: string[], fil: string): string {
  const quoi = fil ? "une réponse dans ce fil" : `un mail à ${adresses.join(", ")}`;
  const debut = `Brouillon non créé : doublon. ${d.qui} a déjà ${d.tool === "envoyer_mail" ? "envoyé" : "préparé"} ${quoi} le ${leJour(d.at)} (${ligneActionEquipe(d.tool, d.summary)}).`;
  const etat = typeof d.parti === "number"
    ? ` Ce mail est PARTI : dernier envoi le ${leJour(d.parti)}, pas de réponse depuis. Rien à préparer tant que la personne n'a pas répondu, et ne dis jamais à Marc qu'il n'est pas parti.`
    : d.parti === null
      ? " Son brouillon attend encore dans la boîte, pas envoyé (peut-être programmé, voir file_envoi) : ne prépare rien de plus, dis le à Marc."
      : " Ne prépare rien de plus : dis le à Marc.";
  return `${debut}${etat} forcer: true seulement s'il le demande pour ce mail.`;
}
