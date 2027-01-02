// ============================================================================
// _shared/appels.ts : les appels de Marc, résumé et texte (Duo Calls App, 1er janvier 2027).
// ----------------------------------------------------------------------------
// Règles PURES, lues par le connecteur (ttp-mcp/appels.ts) et par l'app (src/views/Appels.tsx).
// Testées par ttp-mcp/appels.test.ts. Rien de tout cela n'est lu par plus de deux comptes (sql/2027-01-01-appels.sql).
// ============================================================================

import { str } from "./texteSur.ts";

/** Un point du compte rendu et son moment dans l'appel (« 12:40 »), vide s'il vient du débrief de Marc. */
export type Point = { a: string; texte: string; ou?: Lieu };
/** Où une information de l'appel est rangée dans l'app, en plus du compte rendu. */
export const LIEUX = { planning: "Au planning", memoire: "Dans sa mémoire", idees: "Dans les idées", tache: "En tâche", carte: "À valider", contact: "Sur sa fiche contact" } as const;
export type Lieu = keyof typeof LIEUX;
/** Une ligne de « À faire ». `suite` : l'id de la tâche, du rendez-vous ou de la carte qui la porte, ou « a_verifier ». */
export type Promesse = { a: string; qui: string; quoi: string; pour: string; suite?: string };
/** Une marque à démarcher, et qui en a parlé : ce que le créateur veut n'est pas ce que Marc suggère. */
export type Piste = { marque: string; de: "createur" | "marc" | "autre" };
export type Appel = {
  id: string; contact: string; type: "createur" | "marque" | "interne"; creator_id: string | null; contact_id: string | null; marque: string | null;
  jour: string; heure: string | null; duree_min: number | null; presents: string | null;
  /** L'essentiel. Les autres parties du compte rendu suivent ; une partie vide ne s'affiche pas. */
  resume: string; decide: Point[]; promesses: Promesse[]; a_savoir: Point[]; pas_tranche: Point[]; a_verifier: Point[]; ensuite: string | null;
  pistes: Piste[]; partiel: boolean;
};
export const COLONNES_APPEL = "id, contact, type, creator_id, contact_id, marque, jour, heure, duree_min, presents, resume, decide, promesses, a_savoir, pas_tranche, a_verifier, ensuite, pistes, partiel";

export const ID_APPEL = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Ces outils ne laissent dans le journal du connecteur que l'identifiant de l'appel : trois fondateurs le lisent. */
export const OUTILS_APPELS = ["deposer_appel", "retirer_appel", "lire_appels", "lire_texte_appel", "personne_appel"] as const;
/**
 * Une entrée de journal qui raconte un appel ou son débrief (« Appel · Nova », « Visio avec Léa », « Compte rendu
 * de l'appel ») : trois comptes lisent le journal, le contenu n'y va pas. Un appel d'offres ou à projets, le débrief
 * d'une campagne ou d'une collab n'en sont pas ; « Appel avec Julie : elle veut une collab » en est un.
 */
const PAS_UN_APPEL = /^(appel (d offres?|a (projets?|candidatures?|idees))|debrief (de |du |d )?(la |l )?(campagne|collab|bilan))\b/;
export const raconteUnAppel = (titre: unknown): boolean => {
  const t = plat(titre);
  return /^(appel|call|visio|debrief)\b/.test(t) && t !== "appel traite" && !PAS_UN_APPEL.test(t) || /^(compte rendu|resume|retour)\b.*\b(appel|call|visio|rendez vous|rdv)\b/.test(t);
};
export const REFUS_JOURNAL = "Refusé (détail gardé hors du journal : appels).";

const liste = (v: unknown, max: number): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object" && !Array.isArray(x)).slice(0, max) : []);
const minute = (v: unknown) => { const t = str(v, 8); return /^\d{1,2}(:\d{2}){1,2}$/.test(t) ? t.replace(/^0(\d)/, "$1") : ""; };
const pointsDe = (v: unknown, max = 20): Point[] => (Array.isArray(v) ? v : []).map((x) => (x && typeof x === "object" ? { a: minute(x.a), texte: str(x.texte, 300), ...(Object.hasOwn(LIEUX, String(x.ou)) ? { ou: x.ou as Lieu } : {}) } : { a: "", texte: str(x, 300) })).filter((x) => x.texte).slice(0, max);
const pistesDe = (v: unknown): Piste[] => liste(v, 40).map((p): Piste => ({ marque: str(p.marque, 120), de: p.de === "createur" || p.de === "marc" ? p.de : "autre" })).filter((p) => p.marque);
const promesseDe = (p: Record<string, unknown>): Promesse => ({ a: minute(p.a), qui: str(p.qui, 80), quoi: str(p.quoi, 300), pour: str(p.pour, 60), ...(str(p.suite, 40) ? { suite: str(p.suite, 40).toLowerCase() } : {}) });
const jourValide = (j: string) => /^\d{4}-\d{2}-\d{2}$/.test(j) && !Number.isNaN(Date.parse(j));

/**
 * L'id d'un appel que Duo Calls App n'a pas enregistré et qui n'est pas au Planning : toujours le même pour la même
 * personne, le même jour et la même heure. Rangé deux fois, il se remplace.
 */
export async function idRaconte(contact: string, jour: string, heure: string): Promise<string> {
  const h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`appel|${plat(contact)}|${jour}|${heure}`)))].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
const minutesDe = (h: unknown) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(h ?? "")); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
/** Un appel commence de 20 minutes avant à une heure après l'heure prévue, comme dans agents/alfred/duo.mjs. */
export const memeHeure = (appel: unknown, prevu: unknown): boolean => { const [a, p] = [minutesDe(appel), minutesDe(prevu)]; return a !== null && p !== null && a >= p - 20 && a <= p + 60; };
type Range = { id?: unknown; contact?: unknown; marque?: unknown; heure?: unknown };
/** L'appel déjà rangé ce jour là avec la même personne, à une heure près : l'heure est donnée de mémoire. */
export const appelDejaLa = (duJour: readonly Range[], o: { id: string; heure: string; contact: string }): string => {
  const deja = duJour.find((x) => {
    const [a, b] = [minutesDe(x.heure), minutesDe(o.heure)];
    return String(x.id).toLowerCase() !== o.id && (dansLesMots(o.contact, String(x.contact ?? "")) || dansLesMots(String(x.contact ?? ""), o.contact)) && a !== null && b !== null && Math.abs(a - b) <= 60;
  });
  return deja ? String(deja.id) : "";
};
// Des mots de titre qui ne nomment personne. La même liste vit dans agents/alfred/duo.mjs (essai commun : tests/duo.test.ts).
export const SANS_NOM = new Set("appel call visio meet zoom teams reunion point rdv rendez vous avec brief debrief suivi decouverte collab collaboration partenariat campagne projet agence marque ttp creators marc gianni intro introduction presentation test les des une pour sur the with and".split(" "));
const nomsDans = (v: unknown): string[] => plat(v).split(" ").filter((m) => m.length >= 3 && !SANS_NOM.has(m));
/** Un nom en commun : « Julie (Nova) » et « Visio Nova ». */
export const memesGens = (a: unknown, b: unknown): boolean => { const l = nomsDans(b); return nomsDans(a).some((m) => l.includes(m)); };
/** Un appel commencé à un quart d'heure près de l'heure prévue est celui du rendez-vous, même sous un autre nom : Marc n'en a qu'un à la fois. */
const PILE_MIN = 15;
/**
 * L'appel déjà rangé pour ce rendez-vous. La même heure ne suffit pas quand les appels s'enchaînent : celui qui porte un nom
 * du rendez-vous d'abord ; sinon le plus proche, sauf s'il porte le nom d'un `autres` rendez-vous du jour ou en est plus près.
 * `sur` à false : commencé plus tard et sous un autre nom, c'est peut-être quelqu'un d'autre. Rien ne se perd : on range à part, et on le dit.
 */
export function appelDuRdv(duJour: readonly Range[], o: { id: string; heure: string; noms: readonly unknown[] }, autres: readonly { heure: unknown; noms: readonly unknown[] }[] = []): { id: string; sur: boolean } | null {
  const ecart = (x: Range, h: unknown) => Math.abs((minutesDe(x.heure) ?? 0) - (minutesDe(h) ?? 0));
  const porte = (x: Range, noms: readonly unknown[]) => noms.some((n) => memesGens(x.contact, n) || memesGens(x.marque, n));
  // À la même heure, deux lignes de l'agenda sont le même rendez-vous (l'invitation Google et celle de l'app).
  const voisins = autres.filter((r) => minutesDe(r.heure) !== minutesDe(o.heure));
  const [l] = duJour.filter((x) => String(x.id).toLowerCase() !== o.id && memeHeure(x.heure, o.heure))
    .map((x) => ({ id: String(x.id), sien: porte(x, o.noms), ecart: ecart(x, o.heure), pris: voisins.some((r) => memeHeure(x.heure, r.heure) && (porte(x, r.noms) || ecart(x, r.heure) < ecart(x, o.heure))) }))
    .filter((x) => x.sien || !x.pris)
    .sort((a, b) => Number(b.sien) - Number(a.sien) || a.ecart - b.ecart);
  return l ? { id: l.id, sur: l.sien || l.ecart <= PILE_MIN } : null;
}

const ESSENTIEL = 1000;
/** Ce qu'Alfred dépose, vérifié. Une phrase dit ce qui manque ; rien n'est complété à sa place. */
export function lireDepot(a: Record<string, unknown>, aujourdhui: string): Omit<Appel, "creator_id" | "contact_id"> | { erreur: string } {
  const id = str(a.id, 40).toLowerCase(), type = str(a.type, 20).toLowerCase();
  if (!ID_APPEL.test(id)) return { erreur: "Donne l'identifiant de l'appel (node duo.mjs)." };
  const contact = str(a.contact, 120);
  if (!contact || (type !== "createur" && type !== "marque" && type !== "interne")) return { erreur: "Appel pas encore nommé : rien dans TTP Suite avant que Marc lui donne un nom et un type." };
  const jour = str(a.date, 10), heure = str(a.heure, 5), resume = str(a.resume, 4000);
  if (!jourValide(jour) || jour > aujourdhui) return { erreur: "La date de l'appel est illisible ou dans le futur (AAAA-MM-JJ)." };
  if (heure && !/^([01]\d|2[0-3]):[0-5]\d$/.test(heure)) return { erreur: "L'heure de l'appel s'écrit HH:MM." };
  if (!resume) return { erreur: "Il manque l'essentiel (`resume`)." };
  if (resume.length > ESSENTIEL) return { erreur: "L'essentiel est trop long : 5 phrases au plus. Le reste va dans `decide`, `promesses`, `a_savoir`, `pas_tranche`, `a_verifier` et `ensuite`." };
  const duree = Number(a.duree_min);
  return {
    id, contact, type, jour, heure: heure || null, resume,
    marque: str(a.marque, 120) || null,
    duree_min: Number.isFinite(duree) && duree >= 0 && duree <= 1440 ? Math.round(duree) : null,
    presents: str(a.presents, 300) || null, ensuite: str(a.ensuite, 400) || null,
    decide: pointsDe(a.decide), a_savoir: pointsDe(a.a_savoir), pas_tranche: pointsDe(a.pas_tranche), a_verifier: pointsDe(a.a_verifier),
    promesses: liste(a.promesses, 20).map(promesseDe).filter((p) => p.quoi),
    pistes: pistesDe(a.pistes),
    partiel: a.partiel === true,
  };
}

/** Une ligne de la base, relue sans lui faire confiance (l'app l'affiche). */
export function lireAppel(l: Record<string, unknown>): Appel {
  return {
    id: String(l.id ?? ""), contact: str(l.contact, 120), type: l.type === "marque" || l.type === "interne" ? l.type : "createur",
    creator_id: l.creator_id ? String(l.creator_id) : null, contact_id: l.contact_id ? String(l.contact_id) : null, marque: str(l.marque, 120) || null,
    jour: str(l.jour, 10), heure: str(l.heure, 5) || null, duree_min: typeof l.duree_min === "number" ? l.duree_min : null, resume: str(l.resume, 4000),
    presents: str(l.presents, 300) || null, ensuite: str(l.ensuite, 400) || null,
    decide: pointsDe(l.decide), a_savoir: pointsDe(l.a_savoir), pas_tranche: pointsDe(l.pas_tranche), a_verifier: pointsDe(l.a_verifier),
    promesses: liste(l.promesses, 20).map(promesseDe), pistes: pistesDe(l.pistes),
    partiel: l.partiel === true,
  };
}

// ── Rien de promis ne reste en l'air ────────────────────────────────────────
export const ACTIONS_APPEL = { tache_creee: "créée", tache_mise_a_jour: "mise à jour", tache_cochee: "cochée", rendez_vous: "rendez-vous", carte: "carte à valider", memoire: "mémoire du créateur", idee: "idée", fiche_contact: "fiche contact" } as const;
export type ActionAppel = { quoi: keyof typeof ACTIONS_APPEL; id: string };
/** Les actions qu'Alfred dit avoir faites. Une ligne illisible arrête tout : un compte faux tromperait Marc. */
export function lireActions(v: unknown): ActionAppel[] | { erreur: string } {
  const l = liste(v, 40).map((x) => ({ quoi: str(x.quoi, 30), id: str(x.id, 40).toLowerCase() }));
  const faux = l.find((x) => !Object.hasOwn(ACTIONS_APPEL, x.quoi) || !ID_APPEL.test(x.id));
  return faux ? { erreur: `Action illisible (« ${faux.quoi} », « ${faux.id} ») : donne l'id entier de ce que tu as créé ou changé.` } : l.filter((x, i) => l.findIndex((y) => y.id === x.id && y.quoi === x.quoi) === i) as ActionAppel[];
}
/** Les promesses sans tâche, rendez-vous, carte ni « À vérifier » : tant qu'il en reste, l'appel n'est pas terminé. */
export const promessesSansSuite = (d: Pick<Appel, "promesses" | "a_verifier">, actions: readonly ActionAppel[]): Promesse[] =>
  d.promesses.filter((p) => !(p.suite === "a_verifier" ? d.a_verifier.length > 0 : !!p.suite && actions.some((x) => x.id === p.suite)));
const LIEU_DE: Record<ActionAppel["quoi"], Lieu> = { tache_creee: "tache", tache_mise_a_jour: "tache", tache_cochee: "tache", rendez_vous: "planning", carte: "carte", memoire: "memoire", idee: "idees", fiche_contact: "contact" };
/**
 * Ce qu'il faut savoir, avec l'endroit de l'app où c'est rangé : `suite` est un id de `actions`, ou « ici » quand
 * l'information ne sort pas du compte rendu. `enLAir` : celles dont l'endroit n'est pas dit.
 */
export function rangerPoints(v: unknown, actions: readonly ActionAppel[]): { points: Point[]; enLAir: string[] } {
  const enLAir: string[] = [];
  const points = liste(v, 20).flatMap((x): Point[] => {
    const [p] = pointsDe([{ a: x.a, texte: x.texte }]);
    if (!p) return [];
    const suite = str(x.suite, 40).toLowerCase(), action = actions.find((y) => y.id === suite);
    if (!action && suite !== "ici") enLAir.push(p.texte);
    return [action ? { ...p, ou: LIEU_DE[action.quoi] } : p];
  });
  return { points, enLAir };
}
/** « 2 tâches créées · 1 cochée · 1 rendez-vous · 1 carte à valider », à recopier dans le message à Marc. */
export function compteActions(l: readonly ActionAppel[]): string {
  const n = (q: ActionAppel["quoi"]) => l.filter((x) => x.quoi === q).length;
  const s = (k: number, un: string, des: string) => (k ? [`${k} ${k > 1 ? des : un}`] : []);
  return [
    ...s(n("tache_creee"), "tâche créée", "tâches créées"), ...s(n("tache_mise_a_jour"), "tâche mise à jour", "tâches mises à jour"), ...s(n("tache_cochee"), "tâche cochée", "tâches cochées"),
    ...s(n("rendez_vous"), "rendez-vous posé", "rendez-vous posés"), ...s(n("carte"), "carte à valider", "cartes à valider"),
    ...s(n("memoire") + n("idee") + n("fiche_contact"), "info rangée", "infos rangées"),
  ].join(" · ") || "aucune action";
}

// ── Avec qui était l'appel ? ────────────────────────────────────────────────
const plat = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const dansLesMots = (petit: string, grand: string) => { const g = plat(grand).split(" "), p = plat(petit).split(" ").filter(Boolean); return p.length > 0 && p.every((m) => g.includes(m)); };
export type Fiches = {
  createurs: readonly { id: string; nom: string }[]; scouting: readonly { nom: string }[];
  contacts: readonly { id: string; marque: string; personne: string }[];
  /** Les rendez-vous autour de l'heure de l'appel : leur titre et les noms écrits dessus. */
  rdvs: readonly { id: string; titre: string }[];
};
export type QuiAppel = { sur: boolean; createur: { id: string; nom: string } | null; contact: { id: string; marque: string; personne: string } | null; rdv: { id: string; titre: string } | null; pourquoi: string; possibles: string[] };
/**
 * La fiche derrière « Yoan », d'après le planning de cette heure là, les créateurs, le scouting et les contacts.
 * Sûr seulement s'il n'y a qu'une personne possible et que le planning ne dit pas le contraire. Sinon : demander.
 */
export function quiEstCe(nom: string, type: string, f: Fiches): QuiAppel {
  const rien = { sur: false, createur: null, contact: null, rdv: null, possibles: [] as string[] };
  if (!plat(nom)) return { ...rien, pourquoi: "pas de nom" };
  const exact = (x: string) => plat(x) === plat(nom);
  const choisir = <T>(l: readonly T[], noms: (x: T) => string[]): T[] => { const e = l.filter((x) => noms(x).some(exact)); return e.length ? e : l.filter((x) => noms(x).some((n) => dansLesMots(nom, n) || (type === "marque" && dansLesMots(n, nom)))); };
  const rdvDe = (noms: string[]) => f.rdvs.find((r) => [nom, ...noms].some((n) => plat(n) && dansLesMots(n, r.titre))) ?? null;
  if (type === "createur") {
    const l = choisir(f.createurs, (c) => [c.nom]);
    const autres = choisir(f.scouting, (c) => [c.nom]).filter((s) => !l.some((c) => plat(c.nom) === plat(s.nom)));
    const possibles = [...l.map((c) => c.nom), ...autres.map((s) => `${s.nom} (scouting)`)];
    // Deux « Yoan » : le rendez-vous de cette heure là, écrit avec le nom entier, tranche.
    const parRdv = l.length > 1 ? l.filter((c) => f.rdvs.some((r) => dansLesMots(c.nom, r.titre))) : [];
    const c = parRdv.length === 1 ? parRdv[0] : possibles.length === 1 && l.length === 1 ? l[0] : null;
    if (!c) return { ...rien, possibles, pourquoi: possibles.length ? "plusieurs personnes possibles" : "personne à ce nom dans le roster ni le scouting" };
    const rdv = rdvDe([c.nom]);
    if (!rdv && f.rdvs.length && !exact(c.nom)) return { ...rien, possibles, pourquoi: "le planning annonce quelqu'un d'autre à cette heure là" };
    return { sur: true, createur: c, contact: null, rdv, possibles, pourquoi: rdv ? "nom et planning d'accord" : "une seule personne à ce nom" };
  }
  const l = choisir(f.contacts, (c) => [c.marque, c.personne]);
  const marques = [...new Set(l.map((c) => plat(c.marque)))];
  const possibles = [...new Set(l.map((c) => [c.marque, c.personne].filter(Boolean).join(", ")))].slice(0, 8);
  if (marques.length !== 1) return { ...rien, possibles, pourquoi: l.length ? "plusieurs marques possibles" : "aucun contact ni aucune marque à ce nom" };
  const rdv = rdvDe(l.flatMap((c) => [c.marque, c.personne]));
  if (!rdv && f.rdvs.length && !l.some((c) => exact(c.marque))) return { ...rien, possibles, pourquoi: "le planning annonce quelqu'un d'autre à cette heure là" };
  return { sur: true, createur: null, contact: l.length === 1 ? l[0] : { ...l[0], id: "", personne: "" }, rdv, possibles, pourquoi: rdv ? "nom et planning d'accord" : "une seule marque à ce nom" };
}

// ── Lire et chercher ────────────────────────────────────────────────────────
export type TexteAppel = { id: string; texte: string | null; debrief: string | null; manque: string | null };
/** Le texte envoyé par l'iMac, vérifié (alfred-pont). null : rien d'utilisable. */
export function lireTexteRecu(b: Record<string, unknown>): TexteAppel | null {
  const id = str(b.id, 40).toLowerCase();
  const long = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? str(v, max) : null);
  const t = { id, texte: long(b.texte, 1_000_000), debrief: long(b.debrief, 20_000), manque: long(b.manque, 300) };
  return ID_APPEL.test(id) && (t.texte || t.debrief) ? t : null;
}
export type Parole = { a: string; qui: string; dit: string };
/** Les paroles du texte, une par ligne « [12:40] Nova : … » ; les lignes d'en-tête n'en sont pas. */
export const parolesDe = (texte: string | null): Parole[] => String(texte ?? "").split("\n").flatMap((l) => { const m = /^\s*\[(\d{1,2}(?::\d{2}){1,2})\]\s*([^:]{1,60}?)\s*:\s*(.*)$/.exec(l); return m ? [{ a: m[1].replace(/^0(\d)/, "$1"), qui: m[2], dit: m[3] }] : []; });

export const DE_PISTE: Record<Piste["de"], string> = { createur: "Voulue par le créateur", marc: "Suggérée par Marc", autre: "Citée dans l'appel" };
const puce = (p: Point) => `- ${p.texte}${p.a ? ` (${p.a})` : ""}`;
/** Le compte rendu, comme celui d'une réunion : une partie vide disparaît. */
const partiesDe = (a: Appel): [string, string[]][] => ([
  ["L'essentiel", [a.resume]],
  ["Décidé", a.decide.map(puce)],
  ["À faire", a.promesses.map((p) => puce({ a: p.a, texte: `${p.qui ? `${p.qui} : ` : ""}${p.quoi}${p.pour ? ` · ${p.pour}` : ""}` }))],
  ["Ce qu'il faut savoir", a.a_savoir.map(puce)],
  ["Pas encore tranché", a.pas_tranche.map(puce)],
  ["À vérifier", a.a_verifier.map(puce)],
  ["Marques citées", a.pistes.map((p) => `- ${p.marque} (${DE_PISTE[p.de].replace(/^./, (c) => c.toLowerCase())})`)],
  ["La suite", a.ensuite ? [a.ensuite] : []],
] as [string, string[]][]).filter(([, l]) => l.length > 0);
/** L'appel en texte, pour un assistant. */
export const texteAppel = (a: Appel): string => [
  `## ${a.contact}${a.type === "interne" ? " (interne)" : ""}, ${a.jour}${a.heure ? ` à ${a.heure}` : ""}${a.duree_min ? `, ${a.duree_min} min` : ""}${a.partiel ? " (INCOMPLET)" : ""} [appel ${a.id}]`,
  ...(a.presents ? [`Présents : ${a.presents}`] : []),
  ...partiesDe(a).flatMap(([titre, l]) => [`${titre} :`, ...l]),
].join("\n");
const NOM_TYPE: Record<Appel["type"], string> = { createur: "créateur", marque: "marque", interne: "interne" };
/** Le bouton « Copier » : le même, à coller n'importe où. `manque` : la voix ou le texte perdu, dit en premier. */
export function compteRendu(a: Appel, manque: string | null = null): string {
  const jour = jourValide(a.jour) ? new Date(`${a.jour}T12:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }) : a.jour;
  const heure = a.heure ? `, ${Number(a.heure.slice(0, 2))} h${a.heure.endsWith(":00") ? "" : ` ${a.heure.slice(3)}`}` : "";
  const tete = [`COMPTE RENDU · ${a.contact} (${NOM_TYPE[a.type]}) · ${jour}${heure}`, a.duree_min ? `${a.duree_min} min` : ""].filter(Boolean).join(" · ");
  return [
    [tete, ...(a.presents ? [`Présents : ${a.presents}`] : []), ...(manque || a.partiel ? [`INCOMPLET : ${manque ?? "une partie de cet appel manque"}.`] : [])].join("\n"),
    ...partiesDe(a).map(([titre, l]) => [titre.toUpperCase(), ...l].join("\n")),
  ].join("\n\n");
}

/** Les appels d'une marque ou d'un contact : reliés à une de ces fiches, ou à la marque écrite pareil. */
export const appelsDeLaMarque = (l: readonly Appel[], marque: string | null | undefined, contacts: readonly string[]): Appel[] =>
  l.filter((a) => (!!a.contact_id && contacts.includes(a.contact_id)) || (!!plat(marque) && a.type === "marque" && (plat(a.marque) === plat(marque) || plat(a.contact) === plat(marque))));
/** Ceux qui contiennent ces mots : le nom, la marque ou le texte. */
export function chercherAppels(l: readonly Appel[], mots: string): Appel[] {
  const m = plat(mots).split(" ").filter(Boolean);
  return m.length ? l.filter((a) => { const t = plat(texteAppel(a) + " " + (a.marque ?? "")); return m.every((x) => t.includes(x)); }) : [...l];
}
/** Les personnes des appels, pour le filtre de la page : la plus récente d'abord, chacune une fois. */
export const personnesDesAppels = (l: readonly Appel[]): { cle: string; nom: string; nb: number }[] => {
  const m = new Map<string, { cle: string; nom: string; nb: number }>();
  for (const a of l) { const cle = plat(a.contact); const x = m.get(cle); if (x) x.nb++; else m.set(cle, { cle, nom: a.contact, nb: 1 }); }
  return [...m.values()];
};
export const appelsAvec = (l: readonly Appel[], cle: string): Appel[] => (cle ? l.filter((a) => plat(a.contact) === cle) : [...l]);
