// ============================================================================
// _shared/argsAlias.ts : les arguments d'un outil du connecteur sous un autre nom
// (relevé du journal mcp_log, 29 novembre 2026). Alfred écrit parfois `query` pour
// `requete`, `id` pour `fil` ou `tache`, `createur` pour `nom` : l'outil recevait un champ
// vide et échouait. On recopie la valeur sous le nom attendu, seulement si ce nom manque et
// que l'autre nom n'est pas lui même un argument de l'outil. Règles PURES, testées par
// argsAlias.test.ts.
// ============================================================================

/** Nom attendu → autres noms acceptés, dans l'ordre de préférence. */
export const ALIAS_ARGS: Record<string, string[]> = {
  requete: ["query", "q", "texte", "recherche", "search"],
  nom: ["createur", "creator", "name"],
  createur: ["nom", "creator", "name"],
  marque: ["brand", "entreprise"],
  tache: ["id", "titre", "title", "task"],
  fil: ["id", "thread", "thread_id", "threadId", "id_fil", "fil_id"],
  boite: ["box", "boîte", "mailbox"],
  brief: ["id", "brief_id"],
  collab_id: ["collab", "id_collab"],
  // Relevé du 26 décembre 2026 (45 refus en 7 jours pour un simple nom de paramètre).
  brouillon: ["id", "draft", "draft_id", "id_brouillon", "brouillon_id"],
  contact: ["contact_id", "id", "email", "adresse", "marque", "personne", "nom"],
  entreprise: ["nom", "marque", "siren", "siret", "requete", "name"],
  profil: ["id", "nom", "createur", "name", "username"],
  proposition: ["id", "id_proposition", "action"],
  conversation: ["id", "username", "compte", "personne"],
  collab: ["collab_id", "id", "id_collab"],
  champs: ["valeurs", "fields", "values", "modifications"],
  note: ["resume", "texte", "contenu"],
  titre: ["text", "texte", "title", "tache"],
  details: ["descr", "description", "detail", "note", "notes"],
  echeance: ["due", "due_date", "deadline"],
  priorite: ["priority"],
  a: ["to", "destinataire", "destinataires", "email"],
  objet: ["subject", "sujet"],
  message: ["body", "corps", "texte", "text", "contenu"],
  site: ["url", "domaine", "adresse"],
  info: ["note", "texte", "contenu"],
  // Relevé du 2 janvier 2027 : `taches` appelé 87 fois avec une recherche, rendue sous tous ces noms.
  recherche: ["requete", "query", "q", "cherche", "search"],
  max: ["limite", "limit"],
  limite: ["max", "limit"],
};

/**
 * Le nom que chaque outil attend d'abord, quand l'ordre général ne lui va pas. `dossier` ouvre une
 * MARQUE : « nom » y est la marque (16 refus en 10 jours), alors que `marque` ailleurs ne l'accepte
 * pas (« nom » y est souvent une personne).
 */
export const ALIAS_PAR_OUTIL: Record<string, Record<string, string[]>> = {
  dossier: { marque: ["nom", "requete", "contact", "email", "brand", "entreprise", "name"] },
  verifier_exclusivite: { marque: ["nom", "brand", "entreprise"] },
  // Ailleurs (preparer_facture), « date » peut être la date d'émission : jamais prise pour l'échéance.
  creer_tache: { echeance: ["due", "date", "due_date", "deadline"] },
  // 161 notes sur 1 361 écrites vides avec « ✓ Noté » (novembre et décembre 2026) : le texte était là, sous un autre nom.
  noter_journal: {
    action: ["titre", "title", "sujet", "objet"],
    detail: ["details", "texte", "contenu", "resume", "note", "notes", "message", "description", "text"],
  },
  contacts: { recherche: ["requete", "query", "q", "cherche", "search", "texte", "nom", "marque", "personne", "email"] },
  regles: { cible: ["nom", "marque", "createur", "recherche", "requete", "query", "q"] },
  lire_agent: { agent: ["nom", "name"] },
  // « min » et « max » y sont des abonnés, pas un nombre de lignes.
  base_createurs: { limite: ["limit"] },
};

/** Valeur « donnée » : ni absente ni texte vide. */
const donne = (v: unknown) => v !== undefined && v !== null && !(typeof v === "string" && !v.trim());

/** « {"status":"Fait"} » envoyé en texte à la place d'un objet : relu ; sinon la valeur telle quelle. */
function objetEnTexte(v: unknown): unknown {
  if (typeof v !== "string" || !/^\s*\{/.test(v)) return v;
  try {
    const o: unknown = JSON.parse(v);
    return o && typeof o === "object" && !Array.isArray(o) ? o : v;
  } catch {
    return v;
  }
}

export function normaliserArgs(proprietes: string[], args: Record<string, unknown>, outil = ""): { args: Record<string, unknown>; renommes: string[] } {
  const declares = new Set(proprietes);
  const out = { ...(args ?? {}) };
  const pris = new Set<string>();
  const renommes: string[] = [];
  for (const cible of proprietes) {
    if (donne(out[cible])) continue;
    for (const autre of ALIAS_PAR_OUTIL[outil]?.[cible] ?? ALIAS_ARGS[cible] ?? []) {
      if (declares.has(autre) || pris.has(autre) || !donne(out[autre])) continue;
      out[cible] = out[autre];
      delete out[autre];
      pris.add(autre);
      renommes.push(`${autre} → ${cible}`);
      break;
    }
  }
  if (declares.has("champs") && typeof out.champs === "string") out.champs = objetEnTexte(out.champs);
  return { args: out, renommes };
}

/**
 * Une valeur envoyée en texte prend le type que l'outil annonce : « "true" » devient vrai, « "12" » un nombre,
 * « "[…]" » une liste. Une session ouverte avant l'ajout d'un paramètre l'envoie ainsi, et l'outil l'ignorait sans
 * un mot (`planning` et ses `creneaux`, 2 janvier 2027). Tout le reste passe tel quel : l'outil dira ce qui ne va pas.
 */
export function typerArgs(proprietes: Record<string, unknown>, args: Record<string, unknown>): Record<string, unknown> {
  const out = { ...(args ?? {}) };
  for (const [nom, p] of Object.entries(proprietes ?? {})) {
    const v = out[nom], type = (p as { type?: unknown } | null)?.type;
    if (typeof v !== "string") continue;
    const t = v.trim();
    if (type === "boolean" && /^(?:true|false)$/i.test(t)) out[nom] = t.toLowerCase() === "true";
    else if ((type === "number" || type === "integer") && /^-?\d{1,15}(?:\.\d+)?$/.test(t)) out[nom] = Number(t);
    else if (type === "object") out[nom] = objetEnTexte(v);
    else if (type === "array" && t.startsWith("[")) {
      try {
        const l: unknown = JSON.parse(t);
        if (Array.isArray(l)) out[nom] = l;
      } catch { /* pas une liste : l'outil le dira */ }
    }
  }
  return out;
}

/**
 * Ce que l'appel donnait et que l'outil ne lit pas, une fois les autres noms rangés : une information perdue
 * sans un mot, avec un « ✓ » pour réponse. La même valeur déjà lue sous le bon nom ne perd rien, et un nom qui
 * commence par « _ » n'en est pas une.
 */
export function argumentsIgnores(proprietes: string[], lus: Record<string, unknown>): string[] {
  const declares = new Set(proprietes);
  const lues = new Set(proprietes.filter((p) => donne(lus[p])).map((p) => JSON.stringify(lus[p])));
  return Object.keys(lus ?? {}).filter((k) => !declares.has(k) && !k.startsWith("_") && donne(lus[k]) && !lues.has(JSON.stringify(lus[k])));
}

/** La phrase ajoutée à la réponse de l'outil ("" : tout a été lu). */
export function texteIgnores(outil: string, ignores: string[], proprietes: string[], ecrit: boolean): string {
  if (!ignores.length) return "";
  return `\n\n⚠️ Pas lu : ${ignores.map((k) => `« ${k.slice(0, 40)} »`).join(", ")}. ${outil} ne lit que : ${proprietes.join(", ") || "rien"}. ${
    ecrit ? "Si ça compte, corrige ce qui vient d'être écrit, sans le recréer." : "Si ça compte, refais l'appel avec le bon nom."}`;
}

/** Tables de l'app sous un autre nom (lire_donnees, creer_element, modifier_element). */
const ALIAS_TABLES: Record<string, string> = {
  scouting: "creator_pool", createurs_reperes: "creator_pool", sportifs: "athlete_pool",
  facture: "invoices", factures: "invoices", invoice: "invoices",
  createur: "creators", createurs: "creators", roster: "creators",
  tache: "todos", taches: "todos", todo: "todos",
  planning: "events", evenement: "events", evenements: "events", rendez_vous: "events", event: "events",
  contrat: "documents", contrats: "documents", contracts: "documents", document: "documents",
  idee: "ideas", idees: "ideas", contact: "contacts", collab: "collabs", brief: "briefs",
  prospect: "prospects", pipeline: "prospects", media_kits: "agency_mediakit",
};
/** Le vrai nom d'une table (« factures » → invoices), ou le nom reçu. */
export const nomTable = (t: string): string => ALIAS_TABLES[t.trim().toLowerCase().replace(/[\s-]+/g, "_").normalize("NFD").replace(/[̀-ͯ]/g, "")] ?? t;

/** Champs d'une ligne sous un autre nom (modifier_element, creer_element), par table. */
export const ALIAS_CHAMPS: Record<string, Record<string, string>> = {
  todos: {
    title: "text", titre: "text", tache: "text", texte: "text",
    details: "descr", detail: "descr", description: "descr", note: "descr", notes: "descr",
    echeance: "due", date: "due", due_date: "due",
    createur: "creator", priorite: "priority", statut: "status",
  },
};

export function normaliserChamps(table: string, champs: Record<string, unknown>): { champs: Record<string, unknown>; renommes: string[] } {
  const alias = ALIAS_CHAMPS[table];
  if (!alias) return { champs: champs ?? {}, renommes: [] };
  const out: Record<string, unknown> = {};
  const renommes: string[] = [];
  for (const [k, v] of Object.entries(champs ?? {})) {
    const cible = alias[k];
    // Le vrai nom est aussi donné : il l'emporte, l'alias est ignoré.
    if (cible && !(cible in (champs ?? {}))) {
      out[cible] = v;
      renommes.push(`${k} → ${cible}`);
    } else if (!cible) out[k] = v;
  }
  return { champs: out, renommes };
}
