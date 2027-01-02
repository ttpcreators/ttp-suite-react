// ============================================================================
// _shared/carteAction.ts : la carte d'une action à confirmer, en français de tous les jours
// (demande de Marc, 27 décembre 2026 : des messages beaux à voir, pas des pavés).
// Avant : « Action demandée : Modifier un élément (modifier_element) - champs : {"status":"payee"… ».
// Après : « Passer une facture en payée », le pourquoi, puis une ligne par info.
// ----------------------------------------------------------------------------
// Sécurité : la carte est construite ICI depuis l'appel exact que le serveur a écrit (texteOutil,
// verrouAgent.ts), jamais depuis les mots de l'agent. Rien n'est caché : ce que la liste abrège, et
// l'appel exact, restent sous la carte, dans le bloc à déplier. Un champ inconnu s'affiche tel quel.
// Logique PURE, testée par carteAction.test.ts.
// ============================================================================
import { tenir, titreCapitales } from "./miseEnPageTelegram.ts";

const ELEMENTS: Record<string, string> = {
  creators: "une fiche créateur", invoices: "une facture", contacts: "un contact", collabs: "une collab", todos: "une tâche",
  documents: "un document", events: "un rendez-vous", prospects: "une ligne du pipeline", briefs: "un brief", contracts: "un contrat", quotes: "un devis",
};
const CHAMPS: Record<string, string> = {
  address: "Adresse", adresse: "Adresse", birth: "Naissance", commission: "Commission", email: "Mail", email_pro: "Mail pro", followers: "Abonnés",
  handle: "Compte", instagram: "Instagram", tiktok: "TikTok", name: "Nom", nom: "Nom", niche: "Univers", siren: "SIREN", siret: "SIRET", status: "Statut", statut: "Statut",
  ville: "Ville", city: "Ville", paid_at: "Payée le", due: "Échéance", echeance: "Échéance", creator: "Créateur", createur: "Créateur", creators: "Créateurs",
  brand: "Marque", marque: "Marque", client: "Client", montant: "Montant", amount: "Montant", cachet: "Cachet", note: "Note", notes: "Notes", type: "Type", size: "Taille du fichier",
  date: "Date", heure: "Heure", time: "Heure", title: "Titre", titre: "Titre", text: "Texte", descr: "Détails", details: "Détails", cherche: "Rendez-vous", invites: "Invités",
  envoyer: "Invitation envoyée", etape: "Étape", step: "Étape", stage: "Étape", role: "Poste", person: "Personne", personne: "Personne", phone: "Téléphone",
  visible_createur: "Visible par le créateur", lecon: "La leçon", sujet: "Sujet", agent: "Agent", info: "Info", categorie: "Catégorie", plateforme: "Réseau", message: "Message",
  source: "Source", audience: "Audience", reseaux: "Réseaux", duree: "Durée", lieu: "Lieu", garder: "Fiche gardée", retirer: "Versement retiré",
};
/** Une icône par sorte d'action, comme les titres d'Alfred (2 janvier 2027) : l'outil d'abord, sinon ce qu'il touche. */
const ICONES_OUTILS: Record<string, string> = {
  supprimer_element: "🗑️", creer_meet: "📅", inviter_rdv: "📅", preparer_facture: "💶", noter_reversement: "💶", avancer_collab: "📈", noter_droits: "📜",
  noter_lecon: "🧠", memoire_createur: "🧠", ajouter_modele: "📝", maj_chiffres_mediakit: "📊", remplir_mediakit: "📊", mettre_en_ligne_page_vente: "🌐",
  signer_document: "✍️", prevenir_createur: "🔔", completer_fiche: "⭐️", fusionner_contacts: "📇", ne_plus_contacter: "🚫", lien_boite_createur: "🔗",
  lien_connexion_instagram: "🔗", trouver_emails_marque: "🔎", trouver_email_personne: "🔎", scanner_base_createurs: "🔎", importer_historique_instagram: "📥",
};
const ICONES_TABLES: Record<string, string> = {
  creators: "⭐️", invoices: "💶", quotes: "💶", contacts: "📇", collabs: "📈", todos: "📌", documents: "📄", events: "📅", prospects: "🎯", briefs: "📋", contracts: "✍️",
};
const VALEURS: Record<string, string> = { payee: "payée", envoyee: "envoyée", annulee: "annulée", contract: "contrat", invoice: "facture", brouillon: "brouillon", actif: "actif", perdue: "perdue", terminee: "terminée" };
const CACHES = new Set(["table", "path", "id"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const coupe = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

const lireJson = (v: string): unknown => { try { return JSON.parse(v); } catch { return v; } };

/** Une valeur lisible : une date et une heure en français, oui ou non, une liste avec des virgules. */
export function valeurLisible(cle: string, v: unknown): string {
  if (v === null || v === "") return "(vidé)";
  if (v === true || v === "true") return "oui";
  if (v === false || v === "false") return "non";
  if (Array.isArray(v)) return v.map((x) => valeurLisible(cle, x)).join(", ");
  if (typeof v === "object") return Object.entries(v as object).map(([k, x]) => `${nomChamp(k).toLowerCase()} ${valeurLisible(k, x)}`).join(", ");
  const s = String(v).replace(/\s+/g, " ").trim();
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (d) return new Date(Date.UTC(+d[1], +d[2] - 1, +d[3])).toLocaleDateString("fr-FR", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });
  if (/^(montant|amount|cachet)$/.test(cle) && /^\d+([.,]\d+)?$/.test(s)) return `${Number(s.replace(",", ".")).toLocaleString("fr-FR")} €`;
  if (cle === "commission" && /^\d+([.,]\d+)?$/.test(s)) return `${s} %`;
  // Une heure seulement : « 9:16 » est le format d'une vidéo, « 1:30 » sa durée.
  const h = /^(?:heure|time|debut|fin|start|end)(?:_|$)/.test(cle) ? /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(s) : null;
  if (h) return `${Number(h[1])} h${h[2] === "00" ? "" : ` ${h[2]}`}`;
  if (UUID.test(s)) return `réf. ${s.slice(0, 8)}`;
  return VALEURS[s] ?? s;
}
export const nomChamp = (k: string) => CHAMPS[k] ?? (k.charAt(0).toUpperCase() + k.slice(1)).replace(/_/g, " ");

export type ActionLue = { titre: string; icone: string; pourquoi: string; lignes: string[]; attention: string | null };

/** L'appel écrit par le serveur (texteOutil), relu ligne à ligne ; null si ce n'en est pas un. */
export function lireAction(contenu: unknown): ActionLue | null {
  const s = String(contenu ?? "");
  const tete = /^Action demandée : (.+) \(([a-z_]+)\)\n/.exec(s);
  if (!tete) return null;
  // Les paramètres d'abord (une ligne chacun, jamais plus : texteOutil), le pourquoi ensuite.
  const [params, ...suite] = s.slice(tete[0].length).split("\n\n");
  const pourquoi = suite.join("\n\n").replace(/^Pourquoi : /, "").trim();
  const args: Record<string, unknown> = {};
  for (const l of params.split("\n")) {
    const m = /^- ([\w-]+) : (.*)$/.exec(l);
    if (m) args[m[1]] = /^[[{]/.test(m[2]) ? lireJson(m[2]) : m[2];
  }
  const table = String(args.table ?? "");
  const quoi = ELEMENTS[table] ?? (table ? `un élément (${table})` : "");
  const champs = args.champs && typeof args.champs === "object" && !Array.isArray(args.champs) ? (args.champs as Record<string, unknown>) : null;
  const nom = tete[2];
  const titre = nom === "modifier_element" && table === "invoices" && champs?.status === "payee" ? "Passer une facture en payée"
    : nom === "creer_element" && quoi ? `Créer ${quoi}`
    : nom === "modifier_element" && quoi ? `Modifier ${quoi}`
    : nom === "supprimer_element" && quoi ? `Supprimer ${quoi}`
    : tete[1];
  const lignes: string[] = [];
  const vises = args.id ? [`${table ? "Fiche visée" : "Visé"} : ${valeurLisible("id", args.id)}`] : [];
  for (const [k, v] of Object.entries({ ...args, ...(champs ?? {}) })) {
    if (k === "champs" && champs) continue;
    if (CACHES.has(k) && !(champs && k in champs && k !== "path")) continue;
    lignes.push(`${nomChamp(k)} : ${coupe(valeurLisible(k, v), 140)}`);
  }
  const attention = nom === "supprimer_element" ? "Suppression : elle part à la Corbeille, restaurable 30 jours." : null;
  return { titre, icone: ICONES_OUTILS[nom] ?? ICONES_TABLES[table] ?? "⚙️", pourquoi, lignes: [...lignes, ...vises], attention };
}

const LIGNES_MAX = 8;

/** La carte (HTML de Telegram), ou null si le contenu n'est pas un appel d'outil. */
export function carteAction(a: { cible?: string | null; contexte?: string | null; contenu?: string | null }, max = 3000): string | null {
  const r = lireAction(a.contenu);
  if (!r) return null;
  const exact = String(a.contenu ?? "").trim();
  const contexte = String(a.contexte ?? "").replace(/\s*\|\s*/g, ". ").replace(/\.\. /g, ". ").trim();
  const montrees = r.lignes.slice(0, LIGNES_MAX);
  const reste = r.lignes.length - montrees.length;
  return tenir((place) => [
    `${r.icone} <b>${esc(titreCapitales(r.titre))}</b>${a.cible ? `\n${esc(coupe(String(a.cible), 120))}` : ""}`,
    r.attention ? `⚠️ <b>${esc(r.attention)}</b>` : "",
    // « Pourquoi » : les mots de l'agent, toujours dits comme tels.
    r.pourquoi ? `<i>Pourquoi : ${esc(coupe(r.pourquoi, 300))}</i>` : contexte ? `<i>${esc(coupe(contexte, 300))}</i>` : "",
    montrees.length ? montrees.map((l) => { const i = l.indexOf(" : "); return `• ${esc(l.slice(0, i))} : <b>${esc(l.slice(i + 3))}</b>`; }).join("\n") + (reste > 0 ? `\n<i>et ${reste} autre${reste > 1 ? "s" : ""}, à déplier dessous</i>` : "") : "",
  ].filter(Boolean).join("\n\n") + `\n<blockquote expandable>L'appel exact\n${esc(exact.length > place ? `${exact.slice(0, place)}…\n(suite dans la page Agents)` : exact)}</blockquote>`, max);
}

/** Une action décidée tient en une ligne : l'état (HTML), ce qu'elle fait, pour qui ; le reste est replié. */
export function carteActionDecidee(a: { cible?: string | null; contenu?: string | null }, etat: string, detail = ""): string {
  const exact = String(a.contenu ?? "").trim();
  const titre = [lireAction(a.contenu)?.titre, String(a.cible ?? "").trim()].filter(Boolean).join(" · ");
  return [
    `${etat}${titre ? ` · ${esc(coupe(titre, 160))}` : ""}${detail ? `\n${esc(detail)}` : ""}`,
    exact ? `<blockquote expandable>${esc(exact.length > 3000 ? `${exact.slice(0, 3000)}…\n(suite dans la page Agents)` : exact)}</blockquote>` : "",
  ].filter(Boolean).join("\n");
}
