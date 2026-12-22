import { useEffect, useRef, useState } from "react";
import { refreshNow, useLive } from "./useLive";
import { supabase } from "./supabase";
import { signalBellKey } from "./bellRefresh";
import { toast } from "@/components/ui/toast";
import { diffObjet, ecrireSurDernier, type Issue, type ReponseSi } from "./ecritureConditionnelle";
import { CLES_A_PART, estCleAPart, moduleDeCle, valeurDeLigne } from "../../supabase/functions/_shared/clesAPart.ts";

/**
 * Toute la donnée "modules" de l'app (factures, to-do, briefs, prospects,
 * events, objectifs, pricing, media kit, accès…) est persistée dans UN seul
 * blob JSON : table `module_rows`, ligne `module = '__app_state__'`, colonne `a`.
 * Ce module charge ce blob une seule fois (cache) et l'expose aux vues.
 *
 * L'ARGENT (lignes des factures, comptes bancaires, émetteur, versements, commissions)
 * vit dans une 2e ligne, `module = '__finance_state__'`, lisible des seuls fondateurs
 * (SQL 2026-10-25-finance-fondateurs.sql). Elle est lue en même temps et ses clés
 * recouvrent celles de la ligne commune ; les fonctions app_state_* y rangent d'office
 * ces clés à l'écriture. Avant le SQL (ou pour un membre), elle n'existe pas : rien change.
 *
 * CLÉS À PART (idée 2 du 13/12, supabase/functions/_shared/clesAPart.ts) : feHistory,
 * poolTracking, dmThreadLabels, diagnosticHistory et credVault vivent chacune dans SA ligne
 * (`__app_state__:<clé>`), lue seulement par la page qui s'en sert : `useAppStateKey` et
 * `getAppStateKey`. Elles sont retirées de l'état commun (useAppState, getAppState). Tant
 * que leur ligne n'existe pas (avant le SQL), leur copie du bloc commun sert de repli. Les
 * fonctions SQL rangent d'office chaque clé dans sa ligne : écrire ne change pas.
 */
export type AppState = Record<string, unknown>;

let _cache: AppState | null = null;
let _promise: Promise<AppState> | null = null;

const readRow = (module: string) =>
  supabase.from("module_rows").select("id,a").eq("module", module).order("created_at", { ascending: false }).limit(1);

function parseRow(data: unknown[] | null): AppState {
  const row = data && (data[0] as { a?: string } | undefined);
  if (!row?.a) return {};
  try {
    const o = JSON.parse(row.a);
    return o && typeof o === "object" ? (o as AppState) : {};
  } catch {
    return {};
  }
}

// Texte brut des deux lignes à la dernière lecture : si rien n'a changé, on rend le
// MÊME objet (pas de JSON.parse de ~250 Ko, et les vues ne se redessinent pas).
let _lastRaw: string | null = null;
let _lastParsed: AppState | null = null;
// Heure de départ de la dernière lecture réussie, et compteur d'écritures à ce moment-là.
let _luA = 0;
let _luGen = -1;
const rawOf = (data: unknown[] | null) => String((data?.[0] as { a?: string } | undefined)?.a ?? "");

async function loadAppState(): Promise<AppState> {
  const debut = Date.now();
  const gen = _writeGen;
  const [app, fin] = await Promise.all([readRow("__app_state__"), readRow("__finance_state__")]);
  // Lecture ratée ≠ ligne absente (y compris la ligne finance : une clé argent lue vide
  // serait réécrite à partir de rien).
  if (app.error) throw app.error;
  if (fin.error) throw fin.error;
  // Bloc vide (lecture partie avant la session) : jamais compté comme une lecture récente.
  _luA = rawOf(app.data) ? debut : 0;
  _luGen = gen;
  const raw = `${rawOf(app.data)}\u0000${rawOf(fin.data)}`;
  if (raw === _lastRaw && _lastParsed) return _lastParsed;
  const parsed = { ...parseRow(app.data), ...parseRow(fin.data) };
  // Clés à part : hors de l'état commun ; leur copie du bloc sert de repli (avant le SQL).
  const ancien: AppState = {};
  for (const k of CLES_A_PART) {
    if (Object.prototype.hasOwnProperty.call(parsed, k)) {
      ancien[k] = parsed[k];
      delete parsed[k];
    }
  }
  _ancien = ancien;
  _lastRaw = raw;
  _lastParsed = parsed;
  return parsed;
}

// Copies des clés à part trouvées dans le bloc commun à la dernière lecture (repli tant que
// leur ligne n'existe pas).
let _ancien: AppState = {};

// Compteur d'écritures : une écriture optimiste en cours "gagne" contre un
// refetch concurrent (évite qu'un tick live annule visuellement une modif).
let _writeGen = 0;

/** Charge le blob (mémoïsé). Toutes les vues partagent la même requête. */
export function getAppState(): Promise<AppState> {
  if (_cache) return Promise.resolve(_cache);
  if (!_promise) {
    const gen = _writeGen;
    const p: Promise<AppState> = loadAppState().then((s) => {
      // Une écriture a eu lieu pendant le chargement : snapshot possiblement
      // antérieur → on ne le met pas en cache (prochain get = relecture).
      if (_writeGen === gen) _cache = s;
      else if (_promise === p) _promise = null;
      return s;
    });
    _promise = p;
  }
  return _promise;
}

/** Force un rechargement (après une mutation). */
export function invalidateAppState() {
  _cache = null;
  _promise = null;
}

// Rafraîchissement partagé pour le tick "live". Sans ça, chaque vue montée
// appelle invalidate()+getAppState() → invalidate remet _promise à null, donc
// la déduplication saute et on déclenche N fetch réseau par tick. Ici, tous
// les abonnés d'un même tick partagent UNE seule requête.
let _refreshing: Promise<AppState> | null = null;
/**
 * `ageMax` (ms) : une lecture réussie plus récente, sans écriture de ce poste depuis, suffit.
 * Au lancement, la cloche relisait ainsi tout le bloc juste après les pages.
 */
export function refreshAppState(ageMax = 0): Promise<AppState> {
  if (_refreshing) return _refreshing;
  if (ageMax > 0 && _cache && _luGen === _writeGen && Date.now() - _luA < ageMax) return Promise.resolve(_cache);
  // On garde l'ancien cache pendant le fetch (le vider laissait une écriture
  // concurrente créer un cache partiel, puis écrasé par un snapshot pré-écriture).
  const gen = _writeGen;
  const p: Promise<AppState> = loadAppState()
    .then((s) => {
      if (_writeGen === gen) _cache = s;
      else if (_promise === p) _promise = null; // snapshot périmé : pas de cache
      return s;
    })
    .finally(() => {
      _refreshing = null;
    });
  _refreshing = p;
  if (!_cache) _promise = p;
  return p;
}

// ── Clés à part : une ligne chacune, lue seulement par la page qui s'en sert ──────────────
type Morceau = { valeur: unknown; brut: string | null };
const _morceaux = new Map<string, Morceau>();
const _lectures = new Map<string, Promise<unknown>>();

/**
 * Lit la ligne d'une clé à part. Sans ligne (avant le SQL du 13/12), la clé se lit dans le
 * bloc commun : relu (`frais`), relu une fois pour tout le passage (`passage`) ou tel quel.
 */
async function lireMorceau(key: string, mode: "cache" | "passage" | "frais"): Promise<unknown> {
  const gen = _writeGen;
  const r = await readRow(moduleDeCle(key));
  if (r.error) throw r.error; // lecture ratée ≠ ligne absente
  const ligne = r.data?.[0] as { a?: string } | undefined;
  const lu = valeurDeLigne(key, ligne);
  let m: Morceau;
  if (lu.existe) {
    const brut = String(ligne?.a ?? "");
    const avant = _morceaux.get(key);
    // Même texte qu'à la dernière lecture : même objet, la vue ne se redessine pas.
    m = avant && avant.brut === brut ? avant : { valeur: lu.valeur, brut };
  } else {
    if (mode === "frais") invalidateAppState();
    if (mode === "passage") await refreshAppState();
    else await getAppState();
    m = { valeur: _ancien[key], brut: null };
  }
  // Une écriture a eu lieu pendant la lecture : la valeur est rendue, pas gardée.
  if (_writeGen === gen) _morceaux.set(key, m);
  return m.valeur;
}

function lirePartage(key: string, mode: "cache" | "passage" | "frais"): Promise<unknown> {
  const p: Promise<unknown> = lireMorceau(key, mode).finally(() => {
    if (_lectures.get(key) === p) _lectures.delete(key);
  });
  _lectures.set(key, p);
  return p;
}

/**
 * Valeur d'UNE clé du blob (undefined si absente). Clé à part : seule sa ligne est lue,
 * une fois puis gardée ; `frais` relit la base. Autre clé : l'état commun (getAppState).
 */
export async function getAppStateKey(key: string, frais = false): Promise<unknown> {
  if (!estCleAPart(key)) {
    if (frais) invalidateAppState();
    return (await getAppState())[key];
  }
  if (!frais) {
    const m = _morceaux.get(key);
    if (m) return m.valeur;
    const p = _lectures.get(key);
    if (p) return p;
  }
  return lirePartage(key, frais ? "frais" : "cache");
}

/** Relecture d'un passage « live » : une seule requête par clé pour toutes les vues montées. */
function rafraichirCle(key: string): Promise<unknown> {
  if (!estCleAPart(key)) return refreshAppState().then((s) => s[key]);
  return _lectures.get(key) ?? lirePartage(key, "passage");
}

/** Ce poste vient d'écrire `key` (ou d'apprendre sa valeur à jour) : sa copie en mémoire suit. */
function retenir(key: string, f: (cur: unknown) => unknown) {
  if (estCleAPart(key)) {
    const m = _morceaux.get(key);
    if (m) _morceaux.set(key, { valeur: f(m.valeur), brut: null });
    return;
  }
  // Jamais de cache partiel {[key]: value} : sans cache, le prochain get relira tout le blob.
  if (!_cache) return;
  const c: AppState = { ..._cache };
  const v = f(c[key]);
  if (v === undefined) delete c[key];
  else c[key] = v;
  _cache = c;
}

/**
 * Écrit une clé dans le blob __app_state__. Réservé à l'AGENCE (RLS).
 *
 * Chemin ATOMIQUE (par défaut) : la fonction Postgres `app_state_set` fait un
 * jsonb_set d'UNE seule clé, sous verrou de ligne → deux sauvegardes simultanées
 * de clés différentes (Marc + Gianni) ne s'écrasent plus JAMAIS.
 *
 * Filet : si la fonction SQL n'est pas encore posée (migration 07), on retombe
 * automatiquement sur l'ancien read-modify-write → aucune régression.
 * Renvoie true si OK.
 */
export async function saveAppStateKey(key: string, value: unknown): Promise<boolean> {
  _writeGen++; // marque une écriture en cours (prioritaire sur les refetch)
  const { error } = await supabase.rpc("app_state_set", { p_key: key, p_value: value });
  // Re-marque à la fin : un refetch lancé PENDANT l'appel RPC est aussi ignoré.
  _writeGen++;
  if (!error) {
    retenir(key, () => value); // copie en mémoire à jour sans relecture
    signalBellKey(key); // réglages de la cloche, fins de contrat : la cloche relit
    return true;
  }
  // Fallback legacy (réécriture de tout le blob) UNIQUEMENT si la fonction SQL
  // n'existe pas. Sur toute autre erreur (réseau, RLS…) → échec franc.
  if (!isMissingFunction(error)) {
    console.warn("[blob] app_state_set", key, error.message);
    return false;
  }
  console.warn("[blob] app_state_set absente → fallback legacy", key, error.message);
  const ok = await legacySaveAppStateKey(key, value);
  _writeGen++;
  return ok;
}

/**
 * Écriture PARTIELLE d'une clé-objet { id: valeur } (factures, versements, notes…) :
 * seules les entrées `set` sont posées et `remove` retirées, côté base et sous verrou
 * (fonction app_state_merge). Deux postes qui enregistrent en même temps ne
 * s'effacent plus : chacun ne touche que SES entrées.
 * Filet : fonction SQL absente → relecture fraîche + réécriture de la clé (ancien chemin).
 */
export async function mergeAppStateKey(key: string, set: Record<string, unknown>, remove: string[] = []): Promise<boolean> {
  _writeGen++;
  const { error } = await supabase.rpc("app_state_merge", { p_key: key, p_set: set, p_remove: remove });
  _writeGen++;
  if (!error) {
    retenir(key, (v) => {
      const cur = { ...((v as Record<string, unknown> | undefined) ?? {}) };
      for (const k of remove) delete cur[k];
      return { ...cur, ...set };
    });
    signalBellKey(key);
    return true;
  }
  if (!isMissingFunction(error)) {
    console.warn("[blob] app_state_merge", key, error.message);
    return false;
  }
  const fresh = { ...(((await getAppStateKey(key, true)) as Record<string, unknown> | undefined) ?? {}) };
  for (const k of remove) delete fresh[k];
  return saveAppStateKey(key, { ...fresh, ...set });
}

/**
 * Écrit seulement les entrées d'un objet { id: valeur } qui changent entre `before` (la
 * valeur relue) et `next` (mergeAppStateKey) : l'entrée d'un autre créateur ou d'un autre
 * réglage, changée ailleurs au même moment, n'est pas effacée. Rien à écrire : true.
 */
export async function mergeAppStateDiff(key: string, before: unknown, next: Record<string, unknown>): Promise<boolean> {
  const { set, remove } = diffObjet(before, next);
  if (!Object.keys(set).length && !remove.length) return true;
  return mergeAppStateKey(key, set, remove);
}

/**
 * Écriture PARTIELLE d'une clé-liste d'objets ayant un `id` (historiques) : `upsert`
 * remplace sur place ou ajoute (en tête si `prepend`), `remove` retire par id.
 * Même garantie que mergeAppStateKey (fonction app_state_list).
 */
export async function listAppStateKey(key: string, upsert: { id: string }[], remove: string[] = [], prepend = false): Promise<boolean> {
  _writeGen++;
  const { error } = await supabase.rpc("app_state_list", { p_key: key, p_upsert: upsert, p_remove: remove, p_prepend: prepend });
  _writeGen++;
  const apply = (cur: { id: string }[]) => {
    const ups = new Map(upsert.map((u) => [u.id, u]));
    const kept = cur.filter((x) => !remove.includes(x.id)).map((x) => ups.get(x.id) ?? x);
    const added = upsert.filter((u) => !cur.some((x) => x.id === u.id));
    return prepend ? [...added, ...kept] : [...kept, ...added];
  };
  if (!error) {
    retenir(key, (v) => apply(Array.isArray(v) ? (v as { id: string }[]) : []));
    signalBellKey(key);
    return true;
  }
  if (!isMissingFunction(error)) {
    console.warn("[blob] app_state_list", key, error.message);
    return false;
  }
  const fresh = await getAppStateKey(key, true);
  return saveAppStateKey(key, apply(Array.isArray(fresh) ? (fresh as { id: string }[]) : []));
}

// Fonction SQL app_state_set_si absente (SQL du 13/12 pas encore appliqué) : on ne la
// redemande plus de la session et on écrit comme avant, la clé entière.
let _siAbsente = false;

/** Écriture conditionnelle : seulement si la clé vaut encore `before` en base. */
async function setSi(key: string, value: unknown, before: unknown): Promise<ReponseSi> {
  if (!_siAbsente) {
    _writeGen++;
    const { data, error } = await supabase.rpc("app_state_set_si", { p_key: key, p_value: value, p_avant: before ?? null });
    _writeGen++;
    if (!error) {
      const r = data as { ok?: boolean; actuel?: unknown } | null;
      if (r?.ok) {
        retenir(key, () => value);
        signalBellKey(key);
        return { ok: true };
      }
      // Refus : la base a une autre version. Le cache prend la valeur à jour.
      const actuel = r?.actuel ?? null;
      retenir(key, () => (actuel === null ? undefined : actuel));
      return { ok: false, actuel };
    }
    if (!isMissingFunction(error)) {
      console.warn("[blob] app_state_set_si", key, error.message);
      return { erreur: true };
    }
    console.warn("[blob] app_state_set_si absente : écriture de la clé entière", key);
    _siAbsente = true;
  }
  return (await saveAppStateKey(key, value)) ? { ok: true } : { erreur: true };
}

/** Un autre poste a écrit entre-temps : on recharge les pages et on prévient en une ligne. */
function prevenirConflit() {
  toast("Quelqu'un l'a changé entre-temps : c'est rechargé, refais ta modification.");
  refreshNow();
}

/**
 * Remplace un réglage d'un bloc (formulaire, interrupteur, ordre) SEULEMENT si la base a
 * encore la valeur que la page montrait (`before`, la valeur brute, undefined si absente).
 * Sinon rien n'est écrit : la valeur à jour est rechargée et une ligne prévient.
 * Avant le SQL du 13/12 (fonction absente) : écriture de la clé entière, comme avant.
 */
export async function saveAppStateKeyIf(key: string, value: unknown, before: unknown): Promise<"ok" | "conflit" | "erreur"> {
  let r: ReponseSi;
  try {
    r = await setSi(key, value, before);
  } catch {
    return "erreur";
  }
  if ("erreur" in r) return "erreur";
  if (r.ok) return "ok";
  prevenirConflit();
  return "conflit";
}

/**
 * Modifie une clé à partir de sa valeur À JOUR sans effacer un autre poste (listes,
 * réglages changés par petites touches) : relecture fraîche, `mutate`, écriture
 * conditionnelle ; si un autre poste a écrit entre-temps, `mutate` est réappliquée sur sa
 * version (3 fois au plus, voir `ecritureConditionnelle.ts`). `mutate` reçoit la valeur
 * (undefined si absente) et rend la nouvelle, ou undefined pour ne rien écrire ; elle peut
 * être appelée plusieurs fois et ne doit rien faire d'autre que calculer.
 */
export async function updateAppStateKey<T>(key: string, mutate: (cur: unknown, state: AppState) => T | undefined): Promise<Issue<T>> {
  // Blob relu en entier au premier essai : `mutate` y trouve aussi une ancienne clé de repli.
  // Clé à part : seule sa ligne est relue.
  let state: AppState = {};
  const issue = await ecrireSurDernier<T>(
    async () => {
      if (estCleAPart(key)) {
        state = _cache ?? _lastParsed ?? {};
        return getAppStateKey(key, true);
      }
      invalidateAppState();
      state = await getAppState();
      return state[key];
    },
    (valeur, avant) => setSi(key, valeur, avant),
    (cur) => mutate(cur, state),
  );
  if (issue.etat === "conflit") prevenirConflit();
  return issue;
}

/**
 * Valeur brute d'une clé telle que ce poste la connaît (dernière lecture, ou sa propre
 * dernière écriture), sans relire : le `before` de `saveAppStateKeyIf` pour un réglage
 * qu'on remplace sans partir de l'ancienne valeur (taux, clé, photo).
 */
export function cachedAppStateValue(key: string): unknown {
  if (estCleAPart(key)) return _morceaux.has(key) ? _morceaux.get(key)?.valeur : _ancien[key];
  return (_cache ?? _lastParsed)?.[key];
}

/** Fonction Postgres absente : 42883 (Postgres) ou PGRST202 (cache PostgREST). */
export function isMissingFunction(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  if (err.code === "42883" || err.code === "PGRST202") return true;
  const m = err.message ?? "";
  return /function .* does not exist/i.test(m) || /could not find the function/i.test(m);
}

/** Ancienne écriture read-modify-write de tout le blob. Fallback si la fonction
 *  SQL atomique n'existe pas encore. */
async function legacySaveAppStateKey(key: string, value: unknown): Promise<boolean> {
  const { data, error: selErr } = await supabase
    .from("module_rows")
    .select("id,a")
    .eq("module", "__app_state__")
    .order("created_at", { ascending: false })
    .limit(1);
  // CRITIQUE : ne jamais confondre « lecture échouée » avec « ligne absente ».
  // Sinon on insère une 2e ligne __app_state__ quasi vide qui masque tout le blob.
  if (selErr) {
    console.warn("[blob] read-before-save", key, selErr.message);
    return false;
  }
  const row = data && (data[0] as { id: string; a: string } | undefined);
  let obj: Record<string, unknown> = {};
  if (row) {
    try {
      const parsed = JSON.parse(row.a);
      if (parsed && typeof parsed === "object") obj = parsed as Record<string, unknown>;
    } catch {
      /* blob illisible → on repart d'un objet vide */
    }
  }
  obj[key] = value;
  const json = JSON.stringify(obj);
  const res = row
    ? await supabase.from("module_rows").update({ a: json }).eq("id", row.id)
    : await supabase.from("module_rows").insert({ module: "__app_state__", a: json });
  if (res.error) {
    console.warn("[blob] save", key, res.error.message);
    return false;
  }
  // Pas de cache tiré de la seule ligne commune (la ligne finance en serait absente).
  invalidateAppState();
  return true;
}

/**
 * Hook : sélectionne une tranche du blob d'état.
 * `select` est appelé une fois, au chargement.
 */
export function useAppState<T = AppState>(select?: (s: AppState) => T) {
  // Init synchrone depuis le cache → pas de flash "Chargement…" au retour sur une vue.
  const [data, setData] = useState<T | null>(() =>
    _cache ? (select ? select(_cache) : (_cache as unknown as T)) : null,
  );
  const [loading, setLoading] = useState(!_cache);
  const [error, setError] = useState(false);
  // Dernier blob reçu par cette vue (même objet = rien de neuf).
  const seen = useRef<AppState | null>(_cache);

  useEffect(() => {
    let alive = true;
    getAppState()
      .then((s) => {
        if (!alive) return;
        seen.current = s;
        setData(select ? select(s) : (s as unknown as T));
        setLoading(false);
      })
      .catch(() => {
        if (!alive) return;
        setError(true);
        setLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-synchronise les réglages partagés (objectifs, pricing, checklist…) à
  // chaque tick global : ce qu'un poste modifie apparaît sur les autres.
  useLive(() => {
    const gen = _writeGen;
    // Refresh partagé : une seule requête par tick pour toutes les vues montées.
    refreshAppState()
      .then((s) => {
        // Ignore ce refetch si une écriture optimiste a démarré entre-temps
        // (sinon on annulerait visuellement la modif en cours).
        if (_writeGen !== gen) return;
        // Même blob qu'au dernier passage (rien n'a changé en base) : pas de redessin.
        if (s === seen.current) return;
        seen.current = s;
        setData(select ? select(s) : (s as unknown as T));
      })
      .catch(() => {});
  });

  return { data, loading, error };
}

/**
 * Hook : UNE clé du blob, `select` appliqué à sa valeur (undefined si absente). Clé à part :
 * seule sa ligne est lue, puis relue à chaque passage « live » (une requête par clé pour
 * toutes les vues) ; autre clé : comme useAppState.
 */
export function useAppStateKey<T>(key: string, select: (v: unknown) => T) {
  const connue = (): { v: unknown } | null => {
    if (estCleAPart(key)) {
      const m = _morceaux.get(key);
      return m ? { v: m.valeur } : null;
    }
    return _cache ? { v: _cache[key] } : null;
  };
  // Init synchrone depuis la copie en mémoire : pas de flash « Chargement… » au retour.
  const [depart] = useState(connue);
  const [data, setData] = useState<T | null>(() => (depart ? select(depart.v) : null));
  const [loading, setLoading] = useState(depart === null);
  const [error, setError] = useState(false);
  // Dernière valeur reçue par cette vue pour sa clé (même objet = rien de neuf).
  const seen = useRef<{ key: string; v: unknown } | null>(depart ? { key, v: depart.v } : null);

  useEffect(() => {
    let alive = true;
    getAppStateKey(key)
      .then((v) => {
        if (!alive) return;
        seen.current = { key, v };
        setData(select(v));
        setError(false);
        setLoading(false);
      })
      .catch(() => {
        if (!alive) return;
        setError(true);
        setLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useLive(() => {
    const gen = _writeGen;
    rafraichirCle(key)
      .then((v) => {
        // Une écriture a démarré entre-temps : ne pas annuler visuellement la modif en cours.
        if (_writeGen !== gen) return;
        if (seen.current?.key === key && seen.current.v === v) return;
        seen.current = { key, v };
        setData(select(v));
      })
      .catch(() => {});
  });

  return { data, loading, error };
}

// parseAmount / formatEuro vivent dans ./money (purs, sans supabase -> testables
// sans charger le client). Reexportes ici pour ne pas casser les imports existants.
export { parseAmount, formatEuro } from "./money";
