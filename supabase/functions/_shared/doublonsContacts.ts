// ============================================================================
// _shared/doublonsContacts.ts : les fiches en double du carnet de contacts (lot 6 de
// docs/DONNEES-ET-ALFRED.md). Outils doublons_contacts (lecture) et fusionner_contacts
// (écriture, toujours validée pour un agent) de ttp-mcp/doublons.ts.
// ----------------------------------------------------------------------------
// Rien n'est fusionné tout seul : la détection PROPOSE deux fiches, une seule gardée, et c'est
// Marc qui décide. Plusieurs personnes d'une même marque restent plusieurs fiches (56 marques en
// ont plusieurs, audit M10) : seuls deviennent des doublons
//   - sûrs : même adresse mail, même LinkedIn ;
//   - probables : même domaine de société et nom de personne proche ; même marque (pliée :
//     casse, accents, espaces, tirets) et nom proche, ou deux fiches de la marque sans personne.
// Les contacts d'un créateur ne sont comparés qu'à ceux du même créateur (visibilité).
// Le plan de fusion garde la fiche la plus riche, complète ses trous avec l'autre, réunit les
// échanges (touches) et garde la séquence en cours. Règles PURES, testées par doublonsContacts.test.ts.
// ============================================================================

import { cleMarque, domaineSociete, lienLinkedin } from "./contactAjout.ts";

export type FicheContact = {
  id: string;
  brand?: string | null;
  person?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  role?: string | null;
  tag?: string | null;
  email?: string | null;
  phone?: string | null;
  instagram?: string | null;
  city?: string | null;
  linkedin?: string | null;
  creator?: string | null;
  touches?: unknown;
  sequence?: unknown;
  email_check?: unknown;
  last_contacted?: string | null;
  ig?: unknown;
  created_at?: string | null;
};

export type Force = "sure" | "probable";
export type Doublon = { fiche: FicheContact; raison: string; force: Force };
export type Groupe = { garde: FicheContact; autres: Doublon[] };
export type Orthographe = { ecritures: string[]; fiches: number };
export type Detection = { groupes: Groupe[]; orthographes: Orthographe[] };

const txt = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const plier = (v: unknown) => txt(v).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const lettres = (v: unknown) => plier(v).replace(/[^a-z0-9]+/g, "");
const adresse = (v: unknown) => txt(v).toLowerCase();

/** Nom de la personne d'une fiche : `person`, sinon prénom et nom. */
export function personne(f: FicheContact): string {
  return txt(f.person) || `${txt(f.first_name)} ${txt(f.last_name)}`.trim();
}

/** Distance d'édition (Levenshtein), arrêtée au-delà de `max`. */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let mini = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      mini = Math.min(mini, cur[j]);
    }
    if (mini > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** Deux noms de personne proches : identiques pliés, l'un dans l'autre, ou une ou deux fautes de frappe. */
export function nomsProches(a: string, b: string): boolean {
  const x = lettres(a);
  const y = lettres(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const court = x.length <= y.length ? x : y;
  const long = court === x ? y : x;
  if (court.length >= 4 && long.includes(court)) return true;
  // « J. Martin » et « Julie Martin » : même nom de famille, même initiale du prénom.
  const mots = (s: string) => plier(s).split(/[^a-z0-9]+/).filter(Boolean);
  const ma = mots(a);
  const mb = mots(b);
  if (ma.length >= 2 && mb.length >= 2 && ma.at(-1) === mb.at(-1) && ma.at(-1)!.length >= 3 && ma[0][0] === mb[0][0]) return true;
  return court.length >= 6 && distance(x, y, 2) <= 2;
}

/** Pourquoi deux fiches sont la même (ou null). */
export function memeContact(a: FicheContact, b: FicheContact): { raison: string; force: Force } | null {
  if (a.id === b.id) return null;
  if (txt(a.creator) !== txt(b.creator)) return null;
  const ea = adresse(a.email);
  const eb = adresse(b.email);
  if (ea && ea === eb) return { raison: `même adresse ${ea}`, force: "sure" };
  const la = lienLinkedin(a.linkedin);
  if (la && la.toLowerCase() === lienLinkedin(b.linkedin).toLowerCase()) return { raison: "même LinkedIn", force: "sure" };
  const pa = personne(a);
  const pb = personne(b);
  const proches = nomsProches(pa, pb);
  const dom = domaineSociete(ea);
  if (dom && dom === domaineSociete(eb) && proches) return { raison: `même société (${dom}) et nom proche`, force: "probable" };
  const cle = cleMarque(a.brand);
  if (cle && cle === cleMarque(b.brand)) {
    if (proches) return { raison: "même marque et nom proche", force: "probable" };
    // Deux fiches de la marque sans personne : la même, sauf si chacune a sa propre adresse.
    if (!pa && !pb && !(ea && eb)) return { raison: "même marque, deux fiches sans personne", force: "probable" };
  }
  return null;
}

/** Une séquence de prospection en cours. */
function seqEnCours(v: unknown): boolean {
  return !!v && typeof v === "object" && (v as { statut?: unknown }).statut === "en_cours";
}
const touchesDe = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? (v as unknown[]).filter((t): t is Record<string, unknown> => !!t && typeof t === "object" && typeof (t as { date?: unknown }).date === "string") : [];

const CHAMPS_INFO = ["person", "email", "phone", "instagram", "linkedin", "city", "role", "tag"] as const;

/** Ce que vaut une fiche (pour choisir celle qu'on garde) : champs remplis, échanges, séquence, liens. */
export function richesse(f: FicheContact, liens = 0): number {
  const remplis = CHAMPS_INFO.filter((k) => txt(f[k])).length;
  return remplis + touchesDe(f.touches).length * 2 + (seqEnCours(f.sequence) ? 5 : 0) + liens * 3;
}

/** La fiche à garder : la plus riche, puis la plus ancienne, puis le plus petit id (stable). */
export function ficheAGarder(fiches: readonly FicheContact[], liens: Record<string, number> = {}): FicheContact {
  return [...fiches].sort((a, b) =>
    richesse(b, liens[b.id] ?? 0) - richesse(a, liens[a.id] ?? 0) ||
    String(a.created_at ?? "9999").localeCompare(String(b.created_at ?? "9999")) ||
    a.id.localeCompare(b.id))[0];
}

/**
 * Les doublons du carnet. `liens` : nombre de prospects et de DM rattachés à chaque fiche (elle pèse
 * plus lourd pour être gardée). Groupes triés : sûrs d'abord, puis les plus gros.
 */
export function chercherDoublons(fiches: readonly FicheContact[], liens: Record<string, number> = {}): Detection {
  const parent = new Map<string, string>();
  const racine = (id: string): string => {
    let r = id;
    while (parent.get(r) && parent.get(r) !== r) r = parent.get(r)!;
    parent.set(id, r);
    return r;
  };
  for (const f of fiches) parent.set(f.id, f.id);
  // Comparaison par paquets (même marque, même domaine, même adresse, même LinkedIn) : jamais tout le carnet deux à deux.
  const paquets = new Map<string, FicheContact[]>();
  const ranger = (cle: string, f: FicheContact) => {
    if (!cle) return;
    const l = paquets.get(cle) ?? [];
    l.push(f);
    paquets.set(cle, l);
  };
  for (const f of fiches) {
    ranger(cleMarque(f.brand) ? `m:${cleMarque(f.brand)}` : "", f);
    ranger(domaineSociete(adresse(f.email)) ? `d:${domaineSociete(adresse(f.email))}` : "", f);
    ranger(adresse(f.email) ? `e:${adresse(f.email)}` : "", f);
    ranger(lienLinkedin(f.linkedin) ? `l:${lienLinkedin(f.linkedin).toLowerCase()}` : "", f);
  }
  for (const l of paquets.values()) {
    if (l.length < 2 || l.length > 400) continue;
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
      if (memeContact(l[i], l[j])) parent.set(racine(l[i].id), racine(l[j].id));
    }
  }
  const parRacine = new Map<string, FicheContact[]>();
  for (const f of fiches) {
    const r = racine(f.id);
    parRacine.set(r, [...(parRacine.get(r) ?? []), f]);
  }
  const groupes: Groupe[] = [];
  for (const membres of parRacine.values()) {
    if (membres.length < 2) continue;
    const garde = ficheAGarder(membres, liens);
    const autres = membres.filter((f) => f.id !== garde.id).map((f): Doublon => {
      const m = memeContact(garde, f);
      return { fiche: f, raison: m?.raison ?? "proche d'une autre fiche du groupe", force: m?.force ?? "probable" };
    });
    groupes.push({ garde, autres });
  }
  const sur = (g: Groupe) => (g.autres.some((d) => d.force === "sure") ? 0 : 1);
  groupes.sort((a, b) => sur(a) - sur(b) || b.autres.length - a.autres.length || txt(a.garde.brand).localeCompare(txt(b.garde.brand)));

  // Une même marque écrite de plusieurs façons (« Nova Paris », « nova-paris ») : à harmoniser, pas à fusionner.
  const ecritures = new Map<string, Map<string, number>>();
  for (const f of fiches) {
    const cle = cleMarque(f.brand);
    if (!cle) continue;
    const m = ecritures.get(cle) ?? new Map<string, number>();
    m.set(txt(f.brand), (m.get(txt(f.brand)) ?? 0) + 1);
    ecritures.set(cle, m);
  }
  const orthographes = [...ecritures.values()]
    .filter((m) => m.size > 1)
    .map((m) => ({ ecritures: [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([e]) => e), fiches: [...m.values()].reduce((s, n) => s + n, 0) }))
    .sort((a, b) => b.fiches - a.fiches || a.ecritures[0].localeCompare(b.ecritures[0]));
  return { groupes, orthographes };
}

// ── Plan de fusion ──────────────────────────────────────────────────────────

export type PlanFusion = {
  /** Champs à écrire sur la fiche gardée (vide : rien à compléter). */
  patch: Record<string, unknown>;
  /** Ce qui est repris de l'autre fiche, en clair. */
  repris: string[];
  /** Ce qui ne suit pas (adresse différente, deux séquences en cours…), à dire à Marc. */
  avertissements: string[];
  /** Nom de la personne à remplacer dans `contact` des collabs et prospects (texte libre), ou null. */
  renommer: { de: string; vers: string } | null;
};

const SIMPLES: [keyof FicheContact, string][] = [
  ["brand", "marque"], ["person", "personne"], ["first_name", "prénom"], ["last_name", "nom"], ["role", "rôle"], ["tag", "catégorie"],
  ["phone", "téléphone"], ["instagram", "Instagram"], ["city", "ville"], ["linkedin", "LinkedIn"],
];

/** Échanges des deux fiches réunis, sans doublon (même id, ou même jour, canal, sorte et note), du plus ancien au plus récent. */
export function reunirTouches(a: unknown, b: unknown): Record<string, unknown>[] {
  const vus = new Set<string>();
  const out: Record<string, unknown>[] = [];
  for (const t of [...touchesDe(a), ...touchesDe(b)]) {
    const cles = [t.id ? `id:${String(t.id)}` : "", `${String(t.date).slice(0, 10)}|${String(t.canal ?? "")}|${String(t.kind ?? "")}|${txt(t.note)}`].filter(Boolean);
    if (cles.some((c) => vus.has(c))) continue;
    cles.forEach((c) => vus.add(c));
    out.push(t);
  }
  return out.sort((x, y) => String(x.date).localeCompare(String(y.date)));
}

/** Comment fusionner `autre` dans `garde` ; ou la raison du refus. */
export function planFusion(garde: FicheContact, autre: FicheContact): PlanFusion | { erreur: string } {
  if (!garde?.id || !autre?.id) return { erreur: "deux fiches sont nécessaires" };
  if (garde.id === autre.id) return { erreur: "c'est la même fiche" };
  if (txt(garde.creator) !== txt(autre.creator)) {
    return { erreur: "les deux fiches n'appartiennent pas au même carnet (l'une est celle d'un créateur) : à régler dans l'app" };
  }
  const patch: Record<string, unknown> = {};
  const repris: string[] = [];
  const avertissements: string[] = [];
  for (const [k, libelle] of SIMPLES) {
    if (!txt(garde[k]) && txt(autre[k])) {
      patch[k] = txt(autre[k]);
      repris.push(libelle);
    }
  }
  const eg = adresse(garde.email);
  const ea = adresse(autre.email);
  if (!eg && ea) {
    patch.email = ea;
    patch.email_check = autre.email_check ?? null;
    repris.push("adresse mail");
  } else if (eg && ea && eg !== ea) {
    avertissements.push(`L'adresse ${ea} n'est plus sur aucune fiche : ses mails restent dans l'historique (rechercher_mails), mais la fiche gardée ne les rattache plus.`);
  }
  const tg = touchesDe(garde.touches);
  const ta = touchesDe(autre.touches);
  if (ta.length) {
    const tout = reunirTouches(garde.touches, autre.touches);
    if (tout.length > tg.length) {
      patch.touches = tout;
      repris.push(`${tout.length - tg.length} échange(s)`);
    }
  }
  if (!seqEnCours(garde.sequence) && seqEnCours(autre.sequence)) {
    patch.sequence = autre.sequence;
    repris.push("séquence en cours");
  } else if (seqEnCours(garde.sequence) && seqEnCours(autre.sequence)) {
    avertissements.push("Les deux fiches avaient une séquence en cours : celle de la fiche gardée continue, l'autre s'arrête.");
  } else if (!garde.sequence && autre.sequence) {
    patch.sequence = autre.sequence;
    repris.push("séquence");
  }
  const dg = txt(garde.last_contacted);
  const da = txt(autre.last_contacted);
  if (da && (!dg || da > dg)) {
    patch.last_contacted = da;
    repris.push("date du dernier contact");
  }
  if (!garde.ig && autre.ig) {
    patch.ig = autre.ig;
    repris.push("chiffres Instagram");
  }
  const pg = personne(garde);
  const pa = personne(autre);
  const renommer = pa && pg && plier(pa) !== plier(pg) ? { de: pa, vers: pg } : null;
  return { patch, repris, avertissements, renommer };
}

// ── Textes ──────────────────────────────────────────────────────────────────

/** Une fiche en quelques mots, avec son id. */
export function citerFiche(f: FicheContact): string {
  const qui = [personne(f), adresse(f.email)].filter(Boolean).join(" · ") || "sans personne";
  return `${txt(f.brand) || "marque ?"} : ${qui} [contact ${f.id}]`;
}

/** L'appel exact à proposer (proposer_action, `outil`) pour fusionner `autre` dans `garde`. */
export function appelFusion(garde: FicheContact, autre: FicheContact): { nom: "fusionner_contacts"; arguments: { garder: string; supprimer: string } } {
  return { nom: "fusionner_contacts", arguments: { garder: garde.id, supprimer: autre.id } };
}

/** La réponse de l'outil doublons_contacts. */
export function texteDoublons(d: Detection, limite = 30): string {
  const paires = d.groupes.reduce((n, g) => n + g.autres.length, 0);
  const lignes = [`# Doublons du carnet : ${d.groupes.length} groupe(s), ${paires} fiche(s) à fusionner`];
  if (!d.groupes.length) lignes.push("Aucun doublon.");
  for (const g of d.groupes.slice(0, limite)) {
    lignes.push(`- Garder ${citerFiche(g.garde)}`);
    for (const a of g.autres) {
      const p = planFusion(g.garde, a.fiche);
      const plan = "erreur" in p ? `fusion impossible : ${p.erreur}` : [p.repris.length ? `reprend ${p.repris.join(", ")}` : "rien à reprendre", ...p.avertissements].join(" ; ");
      lignes.push(`  - ${a.force === "sure" ? "sûr" : "probable"} (${a.raison}) : ${citerFiche(a.fiche)} · ${plan} · outil ${JSON.stringify(appelFusion(g.garde, a.fiche))}`);
    }
  }
  if (d.groupes.length > limite) lignes.push(`… et ${d.groupes.length - limite} autre(s) groupe(s).`);
  if (d.orthographes.length) {
    lignes.push("", `## Marques écrites de plusieurs façons (${d.orthographes.length}) : à harmoniser dans Contacts, pas à fusionner`);
    for (const o of d.orthographes.slice(0, limite)) lignes.push(`- ${o.ecritures.map((e) => `« ${e} »`).join(", ")} (${o.fiches} fiches)`);
  }
  return lignes.join("\n");
}
