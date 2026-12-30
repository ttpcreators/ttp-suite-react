/**
 * L'onglet « Alfred » de la page Agents (idée 8 du 13 décembre 2026) : ce qu'il a fait
 * aujourd'hui, ce qui attend une validation, ce qu'il a écarté et pourquoi. Logique pure,
 * testée par pageAlfred.test.ts.
 *
 * - « Fait aujourd'hui » : les appels réussis de SA connexion depuis minuit (heure de Paris), lus
 *   dans mcp_log et jamais dans ce qu'il note lui même. Mêmes libellés que l'outil fait_seul du
 *   connecteur (_shared/faitSeul.ts).
 * - « Écarté » : ses propositions passées à « ecarte », avec la raison qu'il a donnée à
 *   ecarter_proposition (obligatoire pour un agent depuis le 13/12, gardée dans les arguments
 *   journalisés). Sans appel de sa part, c'est l'équipe qui l'a écartée (app ou Telegram).
 */
import { OUTILS_FAIT_SEUL, champ, detail, type LigneLog } from "../../supabase/functions/_shared/faitSeul.ts";
import { stepDef } from "./collabs";

export type { LigneLog };

const UUID_G = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** Décalage de Paris sur UTC à cet instant, en minutes (60 l'hiver, 120 l'été). */
function decalageParis(t: number): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(t))
      .map((x) => [x.type, x.value]),
  );
  return (Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute)) - Math.floor(t / 60_000) * 60_000) / 60_000;
}

/** Minuit à Paris (ISO) : le début d'« aujourd'hui » pour la page. */
export function minuitParis(maintenant: Date): string {
  const jour = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(maintenant);
  const [a, m, j] = jour.split("-").map(Number);
  const minuitUtc = Date.UTC(a, m - 1, j);
  return new Date(minuitUtc - decalageParis(minuitUtc) * 60_000).toISOString();
}

type PropositionAlfred = { agent_id?: string | null; grant_id?: string | null };
type ConnexionLite = { id: string; agent: boolean; coupeeLe: string | null };

/**
 * Les connexions d'Alfred : les connexions « agent autonome » encore ouvertes d'où viennent ses
 * propositions (agent.actions.agent_id = Alfred). Le Claude de Gianni est aussi un agent depuis le
 * 27/11 : sans cette distinction, son travail se mélangerait à celui d'Alfred. Aucune proposition
 * d'Alfred reliée à une connexion : toutes les connexions « agent » ouvertes, faute de mieux.
 */
export function connexionsAlfred(propositions: readonly PropositionAlfred[], connexions: readonly ConnexionLite[], alfredId: string | null): string[] {
  const ouvertes = connexions.filter((c) => c.agent && !c.coupeeLe).map((c) => c.id);
  if (!alfredId) return ouvertes;
  const siennes = new Set(propositions.filter((p) => p.agent_id === alfredId && p.grant_id).map((p) => String(p.grant_id)));
  const trouvees = ouvertes.filter((id) => siennes.has(id));
  return trouvees.length ? trouvees : ouvertes;
}

export type Fait = { at: string; libelle: string; detail: string };

/** Les fiches de l'app, au singulier, pour dire ce qu'Alfred a touché. */
const FICHE: Record<string, string> = {
  contacts: "Contact", creators: "Créateur", collabs: "Collab", collab_steps: "Étape de collab", briefs: "Brief",
  invoices: "Facture", todos: "Tâche", todo_routines: "Routine", events: "Rendez-vous", gifting: "Gifting",
  documents: "Document", ideas: "Idée", prospects: "Prospect", creator_pool: "Scouting", athlete_pool: "Scouting",
  creator_roadmap: "Feuille de route", creator_mail_settings: "Réglage mail", ig_threads: "Conversation Instagram",
  email_sequences: "Séquence", agency_mediakit: "Media kit",
};
/** Les champs les plus courants, en mots. Un champ inconnu n'est pas montré (pas de jargon). */
const CHAMP: Record<string, string> = {
  title: "titre", text: "titre", titre: "titre", done: "fait", priorite: "priorité", priority: "priorité", status: "statut", statut: "statut",
  due: "échéance", echeance: "échéance", date: "date", notes: "notes", note: "note", details: "détails", step: "étape", cachet: "cachet",
  email: "adresse", person: "personne", brand: "marque", phone: "téléphone", deliverables: "livrables", amount: "montant",
};
const CANAL: Record<string, string> = { email: "par mail", whatsapp: "sur WhatsApp", instagram: "sur Instagram", linkedin: "sur LinkedIn", tel: "au téléphone" };
const ECHANGE: Record<string, string> = { reponse: "Réponse reçue", relance: "Relance faite", contact: "Premier contact" };
const ORIGINE: Record<string, string> = {
  mail: "vu dans un mail", site: "lu sur leur site", web: "trouvé sur le web", instagram: "trouvé sur Instagram", linkedin: "trouvé sur LinkedIn",
  whatsapp: "vu sur WhatsApp", recommandation: "recommandé", fullenrich: "trouvé avec FullEnrich", formulaire: "venu du formulaire",
};

const court = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const cite = (s: string) => (s ? `« ${court(s.trim(), 80)} »` : "");
const UUID_SEUL = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Les champs modifiés (objet JSON, parfois coupé dans le journal : lu par motif). */
function champsDe(brut: string): Record<string, unknown> {
  try {
    const o = JSON.parse(brut) as unknown;
    if (o && typeof o === "object" && !Array.isArray(o)) return o as Record<string, unknown>;
  } catch {
    /* coupé : on récupère les clés et les textes lisibles */
  }
  const out: Record<string, unknown> = {};
  for (const m of brut.matchAll(/"([a-z_]+)":("(?:[^"\\]|\\.)*"?|true|false|-?\d+(?:\.\d+)?|null)/gi)) {
    const v = m[2];
    out[m[1]] = v === "true" ? true : v === "false" ? false : v.startsWith('"') ? v.replace(/^"|"$/g, "") : v;
  }
  return out;
}

/**
 * Un changement en français simple : un titre qui dit ce qui s'est passé et un détail qui dit
 * sur quoi (« Réponse reçue » · « Studio Lune, par mail »), jamais d'id ni de JSON. Les ids
 * connus (collab, contact, tâche) sont remplacés par leur nom.
 */
function faitLisible(l: LigneLog, noms: ReadonlyMap<string, string>): { libelle: string; detail: string } {
  const c = (k: string) => champ(l.summary, k);
  const nom = (v: string, sinon: string) => {
    const t = v.trim();
    if (!t) return sinon;
    return UUID_SEUL.test(t) ? (noms.get(t.toLowerCase()) ?? sinon) : t;
  };
  const libelle = OUTILS_FAIT_SEUL[l.tool];
  switch (l.tool) {
    case "avancer_collab": {
      const etape = Number(c("etape"));
      const def = Number.isInteger(etape) ? stepDef(etape) : undefined;
      return { libelle, detail: `${nom(c("collab"), "une collab")} → ${def ? def.label : `étape ${c("etape")}`}${c("revenir") === "true" ? " (retour)" : ""}` };
    }
    case "relier_mail":
      return { libelle, detail: `Un mail relié à ${nom(c("collab"), "une collab")}` };
    case "noter_echange_contact": {
      const qui = nom(c("contact"), "un contact");
      return { libelle: ECHANGE[c("type")] ?? "Échange noté", detail: [qui, CANAL[c("canal")]].filter(Boolean).join(", ") + (c("note") ? ` · ${cite(c("note"))}` : "") };
    }
    case "ajouter_contact": {
      const personne = c("personne") || [c("prenom"), c("nom")].filter(Boolean).join(" ");
      const qui = [personne, c("marque")].filter(Boolean).join(", ") || "Un contact";
      return { libelle, detail: [qui, ORIGINE[c("origine")]].filter(Boolean).join(" · ") };
    }
    case "cocher_tache":
      return { libelle: c("fait") === "false" ? "Tâche rouverte" : libelle, detail: cite(nom(c("tache"), "")) || "Une tâche de la to-do" };
    case "creer_tache":
      return { libelle, detail: [cite(c("titre") || c("text")), c("createur")].filter(Boolean).join(" · ") };
    case "modifier_element":
    case "creer_element":
    case "supprimer_element": {
      const table = c("table");
      const fiche = FICHE[table] ?? "Fiche";
      // Journal coupé : « champs » illisible d'un bloc, ses clés sont relues dans tout le résumé.
      const ch = c("champs") ? champsDe(c("champs")) : Object.fromEntries(Object.entries(champsDe(String(l.summary ?? ""))).filter(([k]) => k !== "table" && k !== "id"));
      const titre = String(ch.title ?? ch.text ?? ch.titre ?? "");
      const connu = UUID_SEUL.test(c("id").trim()) ? (noms.get(c("id").trim().toLowerCase()) ?? "") : "";
      if (table === "todos" && l.tool === "modifier_element") {
        const seul = Object.keys(ch).length === 1;
        if (seul && ch.done === true) return { libelle: "Tâche cochée", detail: cite(connu) || "Une tâche de la to-do" };
        if (seul && ch.done === false) return { libelle: "Tâche rouverte", detail: cite(connu) || "Une tâche de la to-do" };
      }
      const f = ["Tâche", "Collab", "Étape de collab", "Facture", "Idée", "Routine", "Fiche", "Feuille de route", "Conversation Instagram", "Séquence"].includes(fiche);
      const verbe = l.tool === "creer_element" ? (f ? "ajoutée" : "ajouté") : l.tool === "supprimer_element" ? (f ? "supprimée" : "supprimé") : f ? "mise à jour" : "mis à jour";
      const champs = [...new Set(Object.keys(ch).map((k) => CHAMP[k]).filter(Boolean))];
      const quoi = cite(titre) || cite(connu);
      // Le titre suffit quand on l'a ; sinon, quels champs ont changé.
      return { libelle: `${fiche} ${verbe}`, detail: quoi || (champs.length ? `Changé : ${champs.join(", ")}` : "") };
    }
    case "creer_evenement":
      return { libelle, detail: [cite(c("titre")), c("date") ? `le ${new Date(`${c("date").slice(0, 10)}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}` : ""].filter(Boolean).join(" ") };
    default: {
      const d = detail(l)
        .replace(UUID_G, (id) => noms.get(id.toLowerCase()) ?? "")
        .replace(/[{}"[\]]/g, " ")
        .replace(/\b[a-z_]+\s*:\s*/gi, "")
        .replace(/\s+/g, " ")
        .replace(/\s+([:,)])/g, "$1")
        .trim();
      return { libelle, detail: d };
    }
  }
}

/**
 * Ce qu'Alfred a changé seul dans l'app (les lignes de mcp_log de ses connexions, déjà filtrées
 * sur la journée) : une ligne par changement, la plus récente d'abord ; ses brouillons et ses
 * propositions sont seulement comptés (rien ne part sans validation).
 */
export function faitsDuJour(lignes: readonly LigneLog[], noms: ReadonlyMap<string, string> = new Map()): { faits: Fait[]; brouillons: number; propositions: number } {
  const faits = lignes
    .filter((l) => OUTILS_FAIT_SEUL[l.tool])
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((l) => ({ at: l.at, ...faitLisible(l, noms) }));
  return {
    faits,
    brouillons: lignes.filter((l) => l.tool === "creer_brouillon_mail").length,
    propositions: lignes.filter((l) => l.tool === "proposer_action").length,
  };
}

/** Les ids cités dans ces lignes (collabs, contacts, tâches), pour lire leur nom en une fois. */
export function collabsCitees(lignes: readonly LigneLog[]): string[] {
  const ids = new Set<string>();
  for (const l of lignes) {
    if (!OUTILS_FAIT_SEUL[l.tool]) continue;
    for (const m of String(l.summary ?? "").match(UUID_G) ?? []) ids.add(m.toLowerCase());
  }
  return [...ids].slice(0, 100);
}

/** Les raisons d'ecarter_proposition (liste RAISONS_ECART du connecteur), en mots simples. */
export const RAISONS_ECART: Record<string, string> = {
  remplacee: "Remplacée par une nouvelle version",
  corrigee_par_marc: "Marc a demandé un autre texte",
  refusee_par_marc: "Marc n'en voulait pas",
  deja_fait: "Déjà fait ailleurs",
  perimee: "Plus d'actualité",
  doublon: "Déjà proposée",
  erreur: "Erreur de marque, d'adresse ou d'info",
};

type ActionEcartee = { id: string; type: string; cible: string | null; statut: string; cree_le: string; traite_le: string | null };
export type Ecartee = { id: string; at: string; type: string; cible: string; raison: string; parAlfred: boolean };

/**
 * Ses propositions écartées depuis `depuis`, chacune avec sa raison : celle de son appel à
 * ecarter_proposition (lignes de mcp_log de ses connexions, id complet ou début d'id), sinon
 * « Écartée par Marc ou Gianni ». La plus récente d'abord.
 */
export function ecarteesAvecRaison(actions: readonly ActionEcartee[], appels: readonly LigneLog[], depuis: string): Ecartee[] {
  const raisons: { prefixe: string; raison: string }[] = [];
  for (const l of appels) {
    if (l.tool !== "ecarter_proposition") continue;
    const statut = champ(l.summary, "statut") || "ecarte";
    if (statut !== "ecarte") continue;
    const prefixe = (champ(l.summary, "proposition") || champ(l.summary, "id")).trim().toLowerCase().replace(/^proposition\s+/, "");
    if (prefixe.length < 8) continue;
    raisons.push({ prefixe, raison: champ(l.summary, "raison") });
  }
  return actions
    .filter((a) => a.statut === "ecarte" && (a.traite_le ?? a.cree_le) >= depuis)
    .map((a) => {
      const r = raisons.find((x) => a.id.toLowerCase().startsWith(x.prefixe));
      const raison = r ? (RAISONS_ECART[r.raison] ?? "Sans raison donnée") : "Écartée par Marc ou Gianni";
      return { id: a.id, at: a.traite_le ?? a.cree_le, type: a.type, cible: (a.cible ?? "").trim(), raison, parAlfred: !!r };
    })
    .sort((x, y) => y.at.localeCompare(x.at));
}

export type GroupeEcarte = { cle: string; cible: string; type: string; n: number; dernier: string; raisons: string[]; parAlfred: number };

/**
 * Les écartées regroupées par destinataire (« À : x@y.fr » trois fois → une ligne « ×3 »), le
 * plus récent d'abord : la colonne ne répète plus la même adresse ni la même raison.
 */
export function regrouperEcartees(ecartees: readonly Ecartee[]): GroupeEcarte[] {
  const groupes = new Map<string, GroupeEcarte>();
  for (const e of ecartees) {
    const cible = e.cible.replace(/^\s*[ÀA]\s*:\s*/i, "").trim();
    const cle = `${e.type}|${cible.toLowerCase()}`;
    const g = groupes.get(cle);
    if (g) {
      g.n += 1;
      if (e.at > g.dernier) g.dernier = e.at;
      if (e.parAlfred) g.parAlfred += 1;
      if (e.parAlfred && !g.raisons.includes(e.raison)) g.raisons.push(e.raison);
    } else {
      groupes.set(cle, { cle, cible, type: e.type, n: 1, dernier: e.at, raisons: e.parAlfred ? [e.raison] : [], parAlfred: e.parAlfred ? 1 : 0 });
    }
  }
  return [...groupes.values()].sort((a, b) => b.dernier.localeCompare(a.dernier));
}
