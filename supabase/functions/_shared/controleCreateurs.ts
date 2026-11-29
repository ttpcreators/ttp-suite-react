// ============================================================================
// _shared/controleCreateurs.ts : « ce que voit chaque créateur » (logique PURE).
// ----------------------------------------------------------------------------
// Quatre règles du contrôle quotidien (_shared/controle.ts) qui préviennent l'agence AVANT
// qu'un créateur tombe sur un problème dans son espace :
//   1. nom_sans_compte : un nom de créateur écrit dans une donnée (idée, facture, tâche,
//      brief, collab) qui ne correspond EXACTEMENT à aucun compte. La base compare les noms
//      à l'identique (règles `creator = my_creator()`) : à une majuscule, un accent ou une
//      espace près, le créateur ne voit pas l'élément. Depuis le SQL 2026-11-29-noms-canoniques,
//      la base remet elle-même ces noms comme le compte à chaque écriture (nomCanonique est
//      le miroir de sa règle) ; restent signalés les noms ambigus et les factures émises ;
//   2. tache_indiscrete : une tâche de l'agence visible par un créateur qui cite un autre
//      créateur du roster, ou contient une adresse mail, un montant ou un taux de commission
//      (une tâche faite depuis plus de 7 jours n'est plus lue par lui : plus comptée) ;
//   3. pastille_morte : une pastille « nouveau » (activity_events non lu) qui pointe vers un
//      élément fait, fermé, supprimé ou devenu interne ;
//   4. mission_figee : une collab en cours, pas encore publiée, sans changement d'étape depuis
//      plus de 14 jours, que l'espace du créateur affiche donc toujours à la même étape.
//      Une tâche interne « Relancer … » est créée toute seule chaque matin pour ces collabs
//      (_shared/relanceFigees.ts, appelée par daily-digest) ; la règle dit si elle existe.
// Le contrôle SIGNALE seulement (décision de Marc du 29/11) : il ne masque rien et ne corrige
// rien tout seul. Chaque fonction ne lit que ce qu'on lui donne. Testé par
// controleCreateurs.test.ts.
// ============================================================================

import { foldName } from "./exclusivites.ts";

/** Collab vue par ces règles (sous-ensemble de CtrlCollab). */
export type CcCollab = { id: string; brand: string | null; creator: string | null; step: number | null; status: string | null; created_at?: string | null };
export type CcStep = { collab_id: string; step: number; reached_at: string | null };
/** Tâche (colonnes lues par le contrôle ; une colonne absente vaut « pas lue »). */
export type CcTodo = {
  id: string;
  text: string | null;
  done: boolean | null;
  creator?: string | null;
  creators?: string[] | null;
  source?: string | null;
  visible_createur?: boolean | null;
  descr?: string | null;
  progress?: string | null;
  subtasks?: unknown;
  /** Étiquette et collab liée : repèrent la tâche de relance d'une mission figée (TAG_RELANCE). */
  tag?: string | null;
  collab_id?: string | null;
  created_at?: string | null;
  /** Date où la tâche a été faite (todos.done_at). Absente = pas lue : la tâche n'est jamais
   *  tenue pour masquée. */
  done_at?: string | null;
};
export type CcIdee = { id: string; text?: string | null; creator?: string | null; status?: string | null };
export type CcBrief = { id: string; brand?: string | null; creator?: string | null; status?: string | null };
export type CcFacture = { id: string; ref?: string | null; creator?: string | null; status?: string | null };
/** Repère « nouveau » destiné à un créateur (activity_events, target = 'creator', read_at vide). */
export type CcRepere = { id: string; creator: string | null; object_type: string; object_id: string; object_title?: string | null; updated_at?: string | null };

/** Collab sans changement d'étape depuis plus de N jours. */
export const JOURS_MISSION_FIGEE = 14;
/** Étapes suivies : avant la publication (6). Après, l'attente du paiement de la marque est
 *  normale et longue, et les règles d'argent du contrôle la suivent déjà. */
export const ETAPE_FIN_MISSION = 6;

const txt = (v: unknown) => String(v ?? "").trim();

// ── Tâche faite masquée au créateur ─────────────────────────────────────────
/** Une tâche de l'agence faite quitte l'espace du créateur au bout de N jours (décision de Marc du 29/11). */
export const JOURS_TACHE_FAITE_VISIBLE = 7;

/**
 * Tâche de l'agence faite depuis plus de 7 jours, ou faite sans date : le créateur ne la lit
 * plus (règle todos_read, SQL 2026-11-29-taches-faites-masquees.sql ; l'espace créateur
 * applique la même formule avant le SQL). Ses propres tâches ne sont jamais masquées. Une
 * date absente du tableau (colonne pas lue) ne masque rien.
 */
export function tacheFaiteMasquee(t: { source?: string | null; done?: boolean | null; done_at?: string | null }, maintenant: Date | number = Date.now()): boolean {
  if (t.source !== "agency" || t.done !== true || !("done_at" in t)) return false;
  const fait = t.done_at ? Date.parse(String(t.done_at)) : NaN;
  if (Number.isNaN(fait)) return true;
  return fait <= Number(maintenant) - JOURS_TACHE_FAITE_VISIBLE * 86400000;
}

// ── 1. Nom écrit qui ne correspond à aucun compte ───────────────────────────
export type SorteElement = "idee" | "facture" | "tache" | "brief" | "collab";
/** Un élément et les noms de créateurs qui lui donnent un lecteur (tâche : `creator` et `creators`).
 *  `fige` : facture émise (statut autre que « brouillon »), dont la base ne change jamais le nom. */
export type ElementNomme = { sorte: SorteElement; id: string; noms: string[]; titre: string; fige?: boolean };
/** Un nom mal écrit : `ecrit` (tel quel dans les données) au lieu de `compte` (nom du compte). */
export type NomSansCompte = { ecrit: string; compte: string; elements: ElementNomme[] };

/** Les éléments qui portent un nom de créateur, pour la règle 1. Une table null est sautée. */
export function elementsNommes(d: {
  idees?: CcIdee[] | null;
  factures?: CcFacture[] | null;
  todos?: CcTodo[] | null;
  briefs?: CcBrief[] | null;
  collabs?: CcCollab[] | null;
}): ElementNomme[] {
  const out: ElementNomme[] = [];
  const un = (n: unknown) => (typeof n === "string" && n.trim() ? [n] : []);
  for (const i of d.idees ?? []) out.push({ sorte: "idee", id: i.id, noms: un(i.creator), titre: txt(i.text) });
  for (const f of d.factures ?? []) {
    out.push({ sorte: "facture", id: f.id, noms: un(f.creator), titre: txt(f.ref), ...(f.status != null && f.status !== "brouillon" ? { fige: true } : {}) });
  }
  for (const t of d.todos ?? []) {
    const noms = [...un(t.creator), ...(Array.isArray(t.creators) ? t.creators.flatMap(un) : [])];
    out.push({ sorte: "tache", id: t.id, noms: [...new Set(noms)], titre: txt(t.text) });
  }
  for (const b of d.briefs ?? []) out.push({ sorte: "brief", id: b.id, noms: un(b.creator), titre: txt(b.brand) });
  for (const c of d.collabs ?? []) out.push({ sorte: "collab", id: c.id, noms: un(c.creator), titre: txt(c.brand) });
  return out.filter((e) => e.noms.length);
}

/**
 * Noms écrits qui ressemblent à un compte (même nom sans casse, accents ni espaces en trop)
 * sans lui être identiques. Pour une tâche, il suffit qu'UN de ses noms soit exact pour que
 * le créateur la voie. Un nom qui ne ressemble à aucun compte n'est pas signalé ici (le
 * créateur n'a peut-être pas de compte : règle « hors roster » pour les collabs).
 */
export function nomsSansCompte(elements: ElementNomme[], comptes: string[]): NomSansCompte[] {
  const exacts = new Set(comptes);
  const parPli = new Map<string, string[]>();
  for (const c of comptes) {
    const k = foldName(c);
    if (k) parPli.set(k, [...(parPli.get(k) ?? []), c]);
  }
  const groupes = new Map<string, NomSansCompte>();
  for (const e of elements) {
    for (const n of e.noms) {
      if (exacts.has(n)) continue;
      for (const compte of parPli.get(foldName(n)) ?? []) {
        if (e.noms.includes(compte)) continue;
        const cle = `${n}\u0000${compte}`;
        const g = groupes.get(cle) ?? { ecrit: n, compte, elements: [] };
        if (!g.elements.some((x) => x.sorte === e.sorte && x.id === e.id)) g.elements.push(e);
        groupes.set(cle, g);
      }
    }
  }
  return [...groupes.values()];
}

/**
 * Miroir de la fonction SQL `nom_createur_canonique` (2026-11-29-noms-canoniques.sql) : le nom
 * exact du compte quand `nom` lui ressemble une fois plié (foldName : casse, accents, espaces,
 * ponctuation) et qu'aucun autre nom (compte ou fiche du roster) n'a le même pli ; sinon `nom`
 * tel quel. Dans le doute, rien ne change.
 */
export function nomCanonique(nom: string, comptes: string[], roster: string[] = []): string {
  if (!nom.trim() || comptes.includes(nom)) return nom;
  const k = foldName(nom);
  if (!k) return nom;
  const memes = [...new Set([...comptes, ...roster].filter((n) => foldName(n) === k))];
  return memes.length === 1 && comptes.includes(memes[0]) ? memes[0] : nom;
}

/** Plusieurs noms (comptes ou fiches du roster) ont le même pli que `compte` : la base n'y touche pas. */
export function pliAmbigu(compte: string, comptes: string[], roster: string[] = []): boolean {
  const k = foldName(compte);
  return new Set([...comptes, ...roster].filter((n) => foldName(n) === k)).size > 1;
}

/** « 2 tâches, 1 facture » (ordre fixe). */
export function compteSortes(elements: ElementNomme[]): string {
  const NOMS: Record<SorteElement, [string, string]> = {
    collab: ["collab", "collabs"],
    brief: ["brief", "briefs"],
    tache: ["tâche", "tâches"],
    idee: ["idée", "idées"],
    facture: ["facture", "factures"],
  };
  return (Object.keys(NOMS) as SorteElement[])
    .map((s) => [s, elements.filter((e) => e.sorte === s).length] as const)
    .filter(([, n]) => n > 0)
    .map(([s, n]) => `${n} ${NOMS[s][n > 1 ? 1 : 0]}`)
    .join(", ");
}

/** Ce qui diffère entre deux écritures d'un même nom, en mots simples. */
export function difference(ecrit: string, compte: string): string {
  const out: string[] = [];
  const ra = ecrit.replace(/\s+/g, " ").trim();
  const rb = compte.replace(/\s+/g, " ").trim();
  if (ra !== ecrit || rb !== compte) out.push("espaces");
  const a = ra.normalize("NFC");
  const b = rb.normalize("NFC");
  const sansAccent = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (a === b) {
    if (ra !== rb) out.push("accent codé autrement");
  } else if (sansAccent(a) === sansAccent(b)) out.push("accents");
  else if (sansAccent(a).toLowerCase() === sansAccent(b).toLowerCase()) out.push(a.toLowerCase() === b.toLowerCase() ? "majuscules" : "majuscules et accents");
  else out.push("ponctuation");
  return out.join(", ");
}

// ── 2. Tâche visible qui en dit trop ────────────────────────────────────────
export type Indiscretion = "autre_createur" | "email" | "montant" | "commission";
export type TacheIndiscrete = { todo: CcTodo; lecteurs: string[]; trouve: Indiscretion[]; autres: string[] };

/** Une tâche de l'agence que le créateur lit : cochée « Visible par le créateur ». Ses propres tâches ne comptent pas. */
export const tacheAgenceVisible = (t: Pick<CcTodo, "source" | "visible_createur">) => t.source === "agency" && t.visible_createur === true;

/** Tout le texte que le créateur lit sur une tâche : titre, description, points d'avancement, sous-tâches. */
export function texteTache(t: CcTodo): string {
  const subs = Array.isArray(t.subtasks) ? (t.subtasks as { text?: unknown }[]).map((s) => (s && typeof s === "object" ? txt(s.text) : "")) : [];
  return [txt(t.text), txt(t.descr), txt(t.progress), ...subs].filter(Boolean).join("\n");
}

const EMAIL = /[A-Z0-9._%+-]+@([A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,})/gi;
/** Les adresses de l'agence elle-même ne sont pas une indiscrétion. */
const DOMAINE_AGENCE = /(^|\.)ttpcreators\.[a-z]+$/i;
/** « 1 500 € », « 800€ », « €300 », « 2k€ », « 300 euros », « 450 EUR ». */
const MONTANT = /\d[\d\s.,]*\s?(?:k\s?)?(?:€|euros?\b|eur\b)|€\s?\d/i;
const POURCENT = /\d\s?%/;
/** « commission », « com » (« 20 % de com »), pas « taux d'engagement ». */
const MOT_COMMISSION = /\b(?:commissions?|com)\b/i;

/** Ce que contient un texte : adresse mail (hors agence), montant, taux de commission (un % et le mot commission ou com). */
export function indiscretionsTexte(texte: string): Indiscretion[] {
  const out: Indiscretion[] = [];
  if ([...texte.matchAll(EMAIL)].some((m) => !DOMAINE_AGENCE.test(m[1]))) out.push("email");
  if (MONTANT.test(texte)) out.push("montant");
  if (POURCENT.test(texte) && MOT_COMMISSION.test(texte)) out.push("commission");
  return out;
}

/** Noms du roster cités dans un texte (nom entier, sans casse ni accents), hors `exclus`. */
export function createursCites(texte: string, roster: string[], exclus: string[]): string[] {
  const plis = ` ${foldName(texte)} `;
  const sauf = new Set(exclus.map(foldName));
  const out: string[] = [];
  for (const nom of roster) {
    const k = foldName(nom);
    if (k.length < 3 || sauf.has(k) || out.some((x) => foldName(x) === k)) continue;
    if (plis.includes(` ${k} `)) out.push(nom);
  }
  return out;
}

/** Les noms d'une tâche (`creator` puis `creators`), rognés, sans doublon. */
export const nomsTache = (t: Pick<CcTodo, "creator" | "creators">): string[] =>
  [...new Set([txt(t.creator), ...(Array.isArray(t.creators) ? t.creators.map(txt) : [])].filter(Boolean))];

/**
 * Ce qu'une tâche dirait de trop à ses créateurs : un autre créateur du roster (ses propres
 * noms exclus), une adresse mail hors agence, un montant, un taux de commission. Sert au
 * contrôle quotidien ET à l'écriture (formulaire de l'app, connecteur : _shared/tacheDiscrete.ts).
 */
export function indiscretionsTache(t: CcTodo, roster: string[]): Pick<TacheIndiscrete, "trouve" | "autres"> {
  const texte = texteTache(t);
  const autres = createursCites(texte, roster, nomsTache(t));
  return { trouve: [...(autres.length ? (["autre_createur"] as Indiscretion[]) : []), ...indiscretionsTexte(texte)], autres };
}

/**
 * Tâches de l'agence visibles par un créateur qui citent un autre créateur du roster, une
 * adresse mail, un montant ou un taux de commission. Lecteurs : les noms de la tâche qui
 * ont un compte (tous ses noms si les comptes ne sont pas lus) ; sans lecteur, personne ne
 * la voit et elle n'est pas signalée. Les noms des lecteurs ne comptent pas comme « autre
 * créateur » (une tâche partagée cite ses deux créateurs). Une tâche faite déjà masquée au
 * créateur (`tacheFaiteMasquee`) n'est plus comptée.
 */
export function tachesIndiscretes(todos: CcTodo[], roster: string[], comptes: string[] | null, maintenant: Date | number = Date.now()): TacheIndiscrete[] {
  const out: TacheIndiscrete[] = [];
  const exacts = comptes ? new Set(comptes) : null;
  for (const t of todos) {
    if (!tacheAgenceVisible(t) || tacheFaiteMasquee(t, maintenant)) continue;
    const noms = nomsTache(t);
    const lecteurs = exacts ? noms.filter((n) => exacts.has(n)) : noms;
    if (!lecteurs.length) continue;
    const { trouve, autres } = indiscretionsTache(t, roster);
    if (trouve.length) out.push({ todo: t, lecteurs, trouve, autres });
  }
  return out;
}

const DIT: Record<Indiscretion, string> = { autre_createur: "un autre créateur", email: "une adresse mail", montant: "un montant", commission: "un taux de commission" };
/** « un autre créateur (Zoé Fictive), un montant ». Les valeurs (adresse, montant) ne sont jamais recopiées. */
export function ditIndiscretions(x: Pick<TacheIndiscrete, "trouve" | "autres">, titleCase: (s: string) => string): string {
  return x.trouve.map((k) => (k === "autre_createur" ? `${DIT[k]} (${x.autres.map(titleCase).join(", ")})` : DIT[k])).join(", ");
}

// ── 3. Pastille « nouveau » qui pointe vers un élément fermé ────────────────
export type CauseMorte = "supprime" | "fait" | "publiee" | "termine" | "interne";
export type PastilleMorte = { repere: CcRepere; cause: CauseMorte };

/** Copie de colKey (src/lib/briefStatus.ts) : brief terminé, quel que soit l'accent. */
export const briefTermine = (status: string | null | undefined) =>
  String(status ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes("termin");
/** Idée publiée (dernière étape de la page Idées) : plus montrée comme « à faire ». */
export const ideePubliee = (status: string | null | undefined) => foldName(status) === "publiee";

/**
 * Pastilles non lues d'un créateur dont l'élément est fait, publié, terminé, supprimé ou
 * devenu interne (tâche de l'agence décochée « Visible par le créateur »). Un type dont la
 * table n'est pas lue (null) est sauté, ainsi que les fils de mail (pas d'état à vérifier).
 * Une tâche faite déjà masquée au créateur est sautée : la base ne lui montre plus son
 * repère (activity_events_read relit la tâche), il ne peut pas tomber dessus.
 */
export function pastillesMortes(reperes: CcRepere[], d: { todos?: CcTodo[] | null; idees?: CcIdee[] | null; briefs?: CcBrief[] | null }, maintenant: Date | number = Date.now()): PastilleMorte[] {
  const todos = d.todos ? new Map(d.todos.map((t) => [String(t.id), t])) : null;
  const idees = d.idees ? new Map(d.idees.map((i) => [String(i.id), i])) : null;
  const briefs = d.briefs ? new Map(d.briefs.map((b) => [String(b.id), b])) : null;
  const out: PastilleMorte[] = [];
  for (const r of reperes) {
    const id = String(r.object_id);
    let cause: CauseMorte | null = null;
    if (r.object_type === "todo" && todos) {
      const t = todos.get(id);
      if (t && tacheFaiteMasquee(t, maintenant)) continue;
      cause = !t ? "supprime" : t.done === true ? "fait" : t.source === "agency" && t.visible_createur === false ? "interne" : null;
    } else if (r.object_type === "idea" && idees) {
      const i = idees.get(id);
      cause = !i ? "supprime" : ideePubliee(i.status) ? "publiee" : null;
    } else if (r.object_type === "brief" && briefs) {
      const b = briefs.get(id);
      cause = !b ? "supprime" : briefTermine(b.status) ? "termine" : null;
    }
    if (cause) out.push({ repere: r, cause });
  }
  return out;
}

// ── 4. Mission figée ────────────────────────────────────────────────────────
export type MissionFigee = { collab: CcCollab; depuis: string; jours: number };

/**
 * Étiquette de la tâche « Relancer … » créée toute seule pour une mission figée
 * (_shared/relanceFigees.ts). Avec `collab_id`, c'est le marqueur de la tâche : jamais son
 * texte. L'app garde cette étiquette quand on change « Pour qui » (creatorsPatch).
 */
export const TAG_RELANCE = "RELANCE";
/** Tâche de relance d'une mission figée : étiquette RELANCE et collab liée. */
export const estRelance = (t: Pick<CcTodo, "tag" | "collab_id">): boolean => t.tag === TAG_RELANCE && !!txt(t.collab_id);
/** La tâche de relance encore ouverte (pas cochée) de cette collab, s'il y en a une. */
export const relanceOuverte = (todos: readonly CcTodo[], collabId: string): CcTodo | null =>
  todos.find((t) => estRelance(t) && t.collab_id === collabId && t.done !== true) ?? null;

const jourIso = (v: unknown) => (/^\d{4}-\d{2}-\d{2}/.test(txt(v)) ? txt(v).slice(0, 10) : "");
const joursEntre = (a: string, b: string) => {
  const [ya, ma, da] = a.split("-").map(Number);
  const [yb, mb, db] = b.split("-").map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86400000);
};

/**
 * Collabs en cours (active ou gagnée) pas encore publiées (étape 1 à 5) dont l'étape n'a pas
 * changé depuis plus de `seuil` jours : dernière date de `collab_steps`, sinon la création de la collab. Sans
 * aucune date, la collab est sautée (jamais de fausse alerte).
 */
export function missionsFigees(collabs: CcCollab[], steps: CcStep[], aujourdhui: string, seuil = JOURS_MISSION_FIGEE): MissionFigee[] {
  const dernier = new Map<string, string>();
  for (const s of steps) {
    const d = jourIso(s.reached_at);
    if (d && d > (dernier.get(s.collab_id) ?? "")) dernier.set(s.collab_id, d);
  }
  const out: MissionFigee[] = [];
  for (const c of collabs) {
    const ouverte = (c.status === "active" || c.status === "gagnee") && (Number(c.step) || 0) < ETAPE_FIN_MISSION;
    if (!ouverte || !txt(c.creator)) continue;
    const depuis = dernier.get(c.id) || jourIso(c.created_at);
    if (!depuis) continue;
    const jours = joursEntre(depuis, aujourdhui);
    if (jours > seuil) out.push({ collab: c, depuis, jours });
  }
  return out;
}
