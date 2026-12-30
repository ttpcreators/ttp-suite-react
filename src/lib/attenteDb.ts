/**
 * Travailler sans réseau : le rangement et le renvoi (règles dans `attente.ts`).
 *
 * `fetchAttente` se place entre l'app et la base (branché par `supabase.ts`) :
 * - une écriture sans réseau est rangée sur l'appareil, puis la page reçoit la réponse que la base
 *   aurait donnée : elle continue comme d'habitude ;
 * - une lecture sans réseau reprend la dernière réponse reçue, avec ce qui attend par-dessus ;
 * - au retour du réseau, `vider` renvoie tout, dans l'ordre, avant que les pages ne relisent.
 *
 * Rangé dans localStorage, une clé par écriture, au nom du compte : seul ce compte les renvoie.
 * Place pleine ou stockage bloqué : l'écriture échoue comme avant, jamais un faux « enregistré ».
 */
import {
  TABLES_ATTENTE,
  ciblesDe,
  colonnesARelire,
  colonnesDe,
  colonnesEnConflit,
  compter,
  corpsReponse,
  empiler,
  lignesApres,
  lireEcriture,
  serveurInjoignable,
  superposer,
  tableDe,
  titreDe,
  verdict,
  type Ecriture,
  type Ligne,
  type Operation,
} from "./attente";

type Stock = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
type Branchement = {
  /** Envoie vraiment (avec le jeton du compte). */
  envoyer: typeof fetch;
  serveur: string;
  /** Compte de la session gardée sur l'appareil. */
  uid: () => string | null;
  /** Une vraie session est ouverte pour ce compte : sans elle, rien ne part. */
  pret: (uid: string) => Promise<boolean>;
  horsReseau: () => boolean;
  stock: () => Stock | null;
};

const PREFIXE = "ttp:attente:";
/** Réseau faible : passé ce délai, l'écriture est gardée au lieu de faire attendre. */
export const DELAI_ECRITURE_MS = 12_000;
/** Une lecture attend au plus ce temps que la file soit partie. */
const DELAI_FILE_MS = 4_000;
const REESSAIS_MS = [5_000, 15_000, 30_000, 60_000];
const MEMOIRE_MAX = 60;
const MEMOIRE_SIGNES = 6_000_000;

let b: Branchement | null = null;
let version = 0;
let lue: { version: number; uid: string | null; file: Operation[] } | null = null;
let envoi = false;
const abonnes = new Set<() => void>();
const surEnvoi = new Set<(e: { tables: string[]; restant: number; soucis: number }) => void>();

export function brancherAttente(x: Branchement): void {
  b = x;
  change();
}

function change(): void {
  version++;
  instantane = null;
  for (const f of abonnes) f();
}

// ── Le rangement ──

function cles(s: Stock): string[] {
  const out: string[] = [];
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i);
    if (k?.startsWith(PREFIXE)) out.push(k);
  }
  return out.sort();
}

/** Ce qui attend pour ce compte, dans l'ordre. */
export function fileAttente(uid: string | null = b?.uid() ?? null): Operation[] {
  if (lue && lue.version === version && lue.uid === uid) return lue.file;
  const file: Operation[] = [];
  try {
    const s = b?.stock();
    if (s && uid)
      for (const k of cles(s)) {
        if (!k.startsWith(`${PREFIXE}${uid}:`)) continue;
        try {
          const o = JSON.parse(s.getItem(k) ?? "null") as Operation | null;
          if (o && o.uid === uid && o.table in TABLES_ATTENTE && Array.isArray(o.cibles)) file.push(o);
        } catch {
          /* une écriture illisible ne bloque pas les autres */
        }
      }
  } catch {
    /* stockage bloqué */
  }
  lue = { version, uid, file };
  return file;
}

function ranger(o: Operation): boolean {
  try {
    const s = b?.stock();
    if (!s) return false;
    s.setItem(`${PREFIXE}${o.uid}:${o.id}`, JSON.stringify(o));
    change();
    return true;
  } catch {
    return false; // plus de place : on ne dira pas « enregistré »
  }
}

function oublier(uid: string, ids: readonly string[]): void {
  try {
    for (const id of ids) b?.stock()?.removeItem(`${PREFIXE}${uid}:${id}`);
  } catch {
    /* stockage bloqué */
  }
  change();
}

let compteur = 0;
// Un bout au hasard à la fin : deux fenêtres qui écrivent au même instant ne se marchent pas dessus.
const rang = (at: number) => `${at.toString(36).padStart(9, "0")}-${(compteur++).toString(36).padStart(4, "0")}-${Math.random().toString(36).slice(2, 6)}`;

/** Identifiant d'une ligne créée sans réseau. L'app iPhone n'a pas toujours `randomUUID`. */
export function nouvelId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const o = crypto.getRandomValues(new Uint8Array(16));
  o[6] = (o[6] & 0x0f) | 0x40;
  o[8] = (o[8] & 0x3f) | 0x80;
  const h = [...o].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ── Ce que la base a dit pour la dernière fois ──

type Souvenir = { table: string; texte: string; at: number; complet: boolean };
const memoire = new Map<string, Souvenir>();
const miennes = new Map<string, { at: number; ligne: Ligne }>();
let copies: Readonly<Record<string, readonly Ligne[]>> = {};

/** Les listes gardées sur l'appareil à l'ouverture (viewCache.ts), telles que la base les a données. */
export function retenirCopies(x: Readonly<Record<string, readonly Ligne[]>>): void {
  copies = x;
}

function memoriser(cle: string, s: Souvenir): void {
  memoire.delete(cle);
  if (s.texte.length > MEMOIRE_SIGNES / 3) return;
  memoire.set(cle, s);
  let total = 0;
  for (const m of memoire.values()) total += m.texte.length;
  for (const [k, m] of memoire) {
    if (memoire.size <= MEMOIRE_MAX && total <= MEMOIRE_SIGNES) break;
    total -= m.texte.length;
    memoire.delete(k);
  }
}

function noterMienne(table: string, lignes: readonly Ligne[]): void {
  for (const l of lignes) {
    const k = `${table}:${String(l.id)}`;
    miennes.set(k, { at: Date.now(), ligne: { ...miennes.get(k)?.ligne, ...l } });
  }
  while (miennes.size > 500) miennes.delete(miennes.keys().next().value!);
}

/** Une ligne telle qu'on la connaît ; `attente` : avec ce qui attend par-dessus. */
function connue(table: string, id: string, attente = true): { ligne: Ligne; complete: boolean } | null {
  let trouve = null as { ligne: Ligne; at: number; complete: boolean } | null;
  for (const s of memoire.values()) {
    if (s.table !== table || (trouve && s.at < trouve.at) || !s.texte.includes(id)) continue;
    try {
      const v = JSON.parse(s.texte) as unknown;
      const l = (Array.isArray(v) ? v : [v]).find((x) => (x as Ligne | null)?.id === id) as Ligne | undefined;
      if (l) trouve = { ligne: { ...(trouve?.ligne ?? {}), ...l }, at: s.at, complete: s.complet || !!trouve?.complete };
    } catch {
      /* réponse illisible */
    }
  }
  if (!trouve) {
    const l = copies[table]?.find((x) => x?.id === id);
    if (l) trouve = { ligne: l, at: 0, complete: true };
  }
  const m = miennes.get(`${table}:${id}`);
  let ligne: Ligne | null = trouve?.ligne ?? null;
  if (m && (!trouve || m.at >= trouve.at)) ligne = { ...ligne, ...m.ligne };
  let complete = trouve?.complete ?? false;
  if (attente)
    for (const o of fileAttente()) {
      if (o.table !== table || !o.cibles.includes(id) || o.genre === "retrait") continue;
      const neuf = o.genre === "ajout" ? (Array.isArray(o.corps) ? o.corps : [o.corps ?? {}]).find((l) => l.id === id) : (o.corps as Ligne);
      if (o.genre === "ajout") complete = true;
      ligne = { ...ligne, ...neuf };
    }
  return ligne ? { ligne, complete } : null;
}

// ── L'écriture ──

const adresse = (input: RequestInfo | URL) => (typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
const estCoupure = (e: unknown) => e instanceof TypeError || (e instanceof Error && e.name === "TimeoutError");
const coupure = () => new TypeError("Failed to fetch (hors connexion)");
const attendre = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function garder(e: Ecriture, uid: string): Response | null {
  const at = Date.now();
  const lignes = lignesApres(e, (id) => connue(e.table, id)?.ligne ?? null, new Date(at).toISOString());
  const avant: Record<string, Ligne> = {};
  if (e.genre === "modif")
    for (const id of e.cibles) {
      const l = connue(e.table, id)?.ligne;
      if (l) avant[id] = Object.fromEntries(Object.keys(e.corps as Ligne).filter((k) => k in l).map((k) => [k, l[k]]));
    }
  const op: Operation = { id: rang(at), uid, table: e.table, genre: e.genre, chemin: e.chemin, corps: e.corps, cibles: e.cibles, avant, titre: titreDe(e.table, lignes), at };
  const { ajouter, retirer } = empiler(fileAttente(uid), op);
  if (ajouter && !ranger(ajouter)) return null;
  if (retirer.length) oublier(uid, retirer);
  const { status, texte } = corpsReponse(e, lignes);
  return new Response(texte, { status, headers: { "content-type": "application/json" } });
}

/** Envoie, mais pas plus longtemps que `DELAI_ECRITURE_MS`. */
async function envoyerVite(url: string, init: RequestInit): Promise<Response> {
  const arret = new AbortController();
  const relais = () => arret.abort();
  init.signal?.addEventListener("abort", relais);
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      b!.envoyer(url, { ...init, signal: arret.signal }),
      new Promise<never>((_, non) => {
        minuteur = setTimeout(() => {
          non(coupure());
          arret.abort();
        }, DELAI_ECRITURE_MS);
      }),
    ]);
  } finally {
    clearTimeout(minuteur);
    init.signal?.removeEventListener("abort", relais);
  }
}

async function ecrire(url: string, init: RequestInit, methode: string): Promise<Response> {
  const h = new Headers(init.headers);
  let corps: unknown = null;
  try {
    corps = typeof init.body === "string" ? JSON.parse(init.body) : null;
  } catch {
    return b!.envoyer(url, init);
  }
  const uid = b!.uid();
  const e = lireEcriture({ url, methode, corps, prefer: h.get("prefer") ?? "", accept: h.get("accept") ?? "" }, nouvelId);
  if (!e || !uid) return b!.horsReseau() ? sansReseau() : b!.envoyer(url, init);
  if (!b!.horsReseau()) {
    // Ce qui attend sur la même table part d'abord : l'ordre dans lequel on a travaillé.
    if (fileAttente(uid).some((o) => o.table === e.table && !o.souci)) await Promise.race([vider(), attendre(DELAI_FILE_MS)]);
    try {
      const res = await envoyerVite(b!.serveur + e.chemin, { ...init, ...(e.corps ? { body: JSON.stringify(e.corps) } : {}) });
      if (!serveurInjoignable(res.status)) {
        if (res.ok && e.genre !== "retrait") noterMienne(e.table, e.genre === "ajout" ? lignesApres(e, () => null, new Date().toISOString()) : e.cibles.map((id) => ({ ...(e.corps as Ligne), id })));
        return res;
      }
    } catch (err) {
      if (init.signal?.aborted || !estCoupure(err)) throw err;
    }
    reessayer();
  }
  return garder(e, uid) ?? sansReseau();
}

// ── La lecture ──

function deMemoire(table: string, url: string, h: Headers): Response | null {
  if (/count=/.test(h.get("prefer") ?? "")) return null;
  const params = new URL(url).searchParams;
  const un = (h.get("accept") ?? "").includes("vnd.pgrst.object");
  const rendre = (v: unknown) => new Response(JSON.stringify(v), { status: 200, headers: { "content-type": "application/json" } });
  const uid = b?.uid() ?? null;
  // Une ligne précise : relue avant d'être modifiée, par exemple une sous-tâche.
  const ids = ciblesDe(params);
  if (ids.length) {
    const cols = colonnesDe(params);
    const lignes = ids.map((id) => connue(table, id));
    if (lignes.some((l) => !l || (cols ? cols.some((c) => !(c in l.ligne)) : !l.complete))) return null;
    const out = lignes.map((l) => (cols ? Object.fromEntries(cols.map((c) => [c, l!.ligne[c]])) : l!.ligne));
    return rendre(un ? out[0] : out);
  }
  const s = memoire.get(url);
  if (!s || un) return null;
  try {
    const v = JSON.parse(s.texte) as unknown;
    return Array.isArray(v) ? rendre(superposer(table, v as Ligne[], fileAttente(uid), params)) : null;
  } catch {
    return null;
  }
}

async function lire(table: string, url: string, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const h = new Headers(init?.headers);
  if (b!.horsReseau()) return deMemoire(table, url, h) ?? sansReseau();
  if (fileAttente().some((o) => o.table === table && !o.souci)) await Promise.race([vider(), attendre(DELAI_FILE_MS)]);
  const at = Date.now();
  let res: Response;
  try {
    res = await b!.envoyer(input, init);
  } catch (err) {
    // Le réseau vient de tomber et il y a du travail en attente : on ne le fait pas disparaître de l'écran.
    const m = estCoupure(err) && fileAttente().some((o) => o.table === table) ? deMemoire(table, url, h) : null;
    if (m) return m;
    throw err;
  }
  if (res.ok) {
    // Sans copie ni lecture en plus : on garde le texte que la page va lire de toute façon.
    const texte = res.text.bind(res);
    const complet = colonnesDe(new URL(url).searchParams) === null;
    Object.defineProperty(res, "text", {
      value: async () => {
        const t = await texte();
        memoriser(url, { table, texte: t, at, complet });
        return t;
      },
    });
  }
  return res;
}

/**
 * Sans réseau, la réponse tombe tout de suite, avec le même message qu'une vraie coupure
 * (`isNetworkFailure`). Laissée à la bibliothèque, chaque lecture réessaierait sept secondes, et
 * cocher une tâche attendait derrière. 599 : un numéro qu'elle ne réessaie pas.
 */
const sansReseau = (): Promise<Response> =>
  Promise.resolve(new Response(JSON.stringify({ message: "TypeError: Failed to fetch (hors connexion)", details: "", hint: "", code: "" }), { status: 599, headers: { "content-type": "application/json" } }));

/** Le passage de toutes les requêtes de la base. */
export const fetchAttente: typeof fetch = (input, init) => {
  const url = adresse(input);
  const table = tableDe(url);
  const envoyer = () => (b!.horsReseau() ? sansReseau() : b!.envoyer(input, init));
  if (!table || !(table in TABLES_ATTENTE)) return envoyer();
  const methode = (init?.method ?? "GET").toUpperCase();
  if (methode === "GET") return lire(table, url, input, init);
  if (methode === "HEAD" || !init) return envoyer();
  return ecrire(url, init, methode);
};

// ── Le renvoi ──

let enCours: Promise<void> | null = null;
let essai = 0;
let prochain: ReturnType<typeof setTimeout> | undefined;

/** Renvoie tout ce qui attend, une chose à la fois. Sans effet s'il n'y a rien ou pas de réseau. */
export function vider(): Promise<void> {
  enCours ??= seul(faire)
    .catch(() => undefined)
    .finally(() => {
      enCours = null;
      if (envoi) {
        envoi = false;
        change();
      }
    });
  return enCours;
}

/** Deux fenêtres ouvertes : une seule envoie. */
async function seul(f: () => Promise<void>): Promise<void> {
  const verrous = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (!verrous) return f();
  await verrous.request("ttp-attente", async () => {
    change(); // l'autre fenêtre a pu vider la file
    await f();
  });
}

function reessayer(): void {
  clearTimeout(prochain);
  prochain = setTimeout(() => void vider(), REESSAIS_MS[Math.min(essai++, REESSAIS_MS.length - 1)]);
}

type Resultat = { fait: true } | { coupure: true } | { souci: Pick<Operation, "souci" | "maintenant" | "detail"> };

async function envoyerUne(op: Operation): Promise<Resultat> {
  const entetes = { "content-type": "application/json", accept: "application/json" };
  let corps = op.corps;
  if (op.genre === "modif") {
    // Relire avant d'écrire : quelqu'un d'autre a-t-il changé la même chose ?
    let cols = colonnesARelire(op);
    let lignes: Ligne[] | null = null;
    for (let i = 0; i < 6 && !lignes; i++) {
      const res = await b!.envoyer(`${b!.serveur}/rest/v1/${op.table}?id=in.(${op.cibles.join(",")})&select=${cols.join(",")}`, { method: "GET", headers: entetes });
      const lu = (await res.json().catch(() => null)) as unknown;
      if (res.ok) lignes = Array.isArray(lu) ? (lu as Ligne[]) : [];
      else {
        const v = verdict(res.status, lu as Ligne | null, op.genre);
        if (v === "coupure") return { coupure: true };
        if (typeof v !== "object") return { souci: { souci: "refus", detail: String((lu as Ligne | null)?.message ?? res.status) } };
        cols = cols.filter((c) => c !== v.sansColonne);
      }
    }
    if (!lignes || lignes.length < op.cibles.length) return { souci: { souci: "disparu" } };
    for (const l of lignes) {
      const prises = colonnesEnConflit(op, String(l.id), l);
      if (prises.length) return { souci: { souci: "conflit", maintenant: Object.fromEntries(prises.map((k) => [k, l[k]])) } };
    }
  }
  const url = new URL(b!.serveur + op.chemin);
  url.searchParams.set("select", "id");
  for (let i = 0; i < 8; i++) {
    const res = await b!.envoyer(url.href, {
      method: op.genre === "ajout" ? "POST" : op.genre === "modif" ? "PATCH" : "DELETE",
      headers: { ...entetes, prefer: "return=representation" },
      ...(corps ? { body: JSON.stringify(corps) } : {}),
    });
    const lu = (await res.json().catch(() => null)) as unknown;
    const v = verdict(res.status, lu as Ligne | null, op.genre);
    if (v === "coupure") return { coupure: true };
    if (v === "refus") return { souci: { souci: "refus", detail: String((lu as Ligne | null)?.message ?? res.status) } };
    if (v === "fait") {
      // Aucune ligne touchée : la base a refusé sans le dire.
      if (op.genre === "modif" && res.ok && Array.isArray(lu) && !lu.length) return { souci: { souci: "refus", detail: "aucune ligne modifiée" } };
      return { fait: true };
    }
    const sans = (l: Ligne) => Object.fromEntries(Object.entries(l).filter(([k]) => k !== v.sansColonne));
    corps = Array.isArray(corps) ? corps.map(sans) : corps ? sans(corps) : corps;
    const c = url.searchParams.get("columns");
    if (c) url.searchParams.set("columns", c.split(",").filter((x) => x.replace(/"/g, "") !== v.sansColonne).join(","));
  }
  return { souci: { souci: "refus", detail: "colonnes inconnues" } };
}

async function faire(): Promise<void> {
  const uid = b?.uid() ?? null;
  if (!b || !uid || b.horsReseau() || !fileAttente(uid).some((o) => !o.souci)) return;
  if (!(await b.pret(uid).catch(() => false))) return reessayer();
  const bloquees = new Set<string>();
  const vues = new Set<string>();
  const tables = new Set<string>();
  let coupe = false;
  envoi = true;
  change();
  for (;;) {
    const op = fileAttente(uid).find((o) => !vues.has(o.id));
    if (!op) break;
    vues.add(op.id);
    const lignes = op.cibles.map((c) => `${op.table}:${c}`);
    // Une ligne qui attend une réponse retient ce qui la suit : jamais dans le désordre.
    if (op.souci || lignes.some((l) => bloquees.has(l))) {
      for (const l of lignes) bloquees.add(l);
      continue;
    }
    if (b.uid() !== uid) break; // changé de compte en route
    const r = await envoyerUne(op).catch((e: unknown): Resultat => {
      if (estCoupure(e)) return { coupure: true };
      throw e;
    });
    if ("coupure" in r) {
      coupe = true;
      break;
    }
    const encore = fileAttente(uid).find((o) => o.id === op.id);
    if ("souci" in r) {
      if (encore) ranger({ ...encore, ...r.souci });
      for (const l of lignes) bloquees.add(l);
      continue;
    }
    tables.add(op.table);
    if (op.genre === "modif") noterMienne(op.table, op.cibles.map((id) => ({ ...(op.corps as Ligne), id })));
    // Modifiée encore pendant l'envoi : le reste part au tour suivant.
    if (encore && JSON.stringify(encore.corps) !== JSON.stringify(op.corps)) {
      ranger({ ...encore, avant: Object.fromEntries(op.cibles.map((c) => [c, { ...encore.avant[c], ...(op.corps as Ligne) }])) });
      vues.delete(op.id);
    } else oublier(uid, [op.id]);
  }
  if (coupe) reessayer();
  else essai = 0;
  if (tables.size) {
    const { attente, soucis } = compter(fileAttente(uid));
    for (const f of surEnvoi) f({ tables: [...tables], restant: attente, soucis });
  }
}

/** « Garder le mien », « Réessayer » : on renvoie, en sachant ce qu'il y a maintenant. */
export function reprendre(id: string): Promise<void> {
  const o = fileAttente().find((x) => x.id === id);
  if (!o) return Promise.resolve();
  const { souci: _s, maintenant, detail: _d, ...reste } = o;
  const avant = maintenant ? Object.fromEntries(o.cibles.map((c) => [c, { ...o.avant[c], ...maintenant }])) : o.avant;
  ranger({ ...reste, avant });
  return vider();
}

/** « Garder l'autre », « Retirer » : on n'enverra pas. */
export function abandonner(id: string): Promise<void> {
  const uid = b?.uid();
  if (uid) oublier(uid, [id]);
  return vider();
}

// ── Pour l'écran ──

export type EtatAttente = { file: readonly Operation[]; attente: number; soucis: number; envoi: boolean };
let instantane: EtatAttente | null = null;
export function etatAttente(): EtatAttente {
  if (!instantane) {
    const file = fileAttente();
    instantane = { file, ...compter(file), envoi };
  }
  return instantane;
}
export function abonnerAttente(f: () => void): () => void {
  abonnes.add(f);
  return () => abonnes.delete(f);
}
export function quandEnvoye(f: (e: { tables: string[]; restant: number; soucis: number }) => void): () => void {
  surEnvoi.add(f);
  return () => surEnvoi.delete(f);
}

let demarre = false;
/** À l'ouverture d'un compte : renvoie ce qui attendait, puis à chaque retour du réseau ou de l'app. */
export function demarrerAttente(): void {
  change();
  void vider();
  if (demarre || typeof window === "undefined") return;
  demarre = true;
  const go = () => {
    essai = 0;
    void vider();
  };
  window.addEventListener("online", go);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") go();
  });
  window.addEventListener("storage", (e) => {
    if (!e.key || e.key.startsWith(PREFIXE)) change();
  });
}

/** Tests : tout oublier entre deux essais. */
export function remettreAZero(): void {
  memoire.clear();
  miennes.clear();
  copies = {};
  lue = null;
  enCours = null;
  envoi = false;
  essai = 0;
  clearTimeout(prochain);
  change();
}
