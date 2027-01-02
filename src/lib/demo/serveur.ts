/**
 * Le serveur de la démonstration (voir `etat.ts`) : il répond à la place de Supabase, dans la
 * mémoire du téléphone. Il comprend ce que l'app demande vraiment (filtres, ordre, limite,
 * ajout, modification, suppression) et rend une liste vide pour une table sans exemple.
 */
import { ASSOCIE_DEMO, COMPTE_DEMO, sessionDemo, type RoleDemo } from "./etat";
import { donneesDemo, type Ligne, type Tables } from "./donnees";
import { CHEMIN_DEMO } from "../fichierSur";
import type { BilanSuivi, LigneSuivi } from "../suiviLiens";
import type { Brut } from "../../../supabase/functions/_shared/mailsParCreateur.ts";

const json = (corps: unknown, status = 200, entetes: Record<string, string> = {}) =>
  new Response(status === 204 ? null : JSON.stringify(corps), { status, headers: { "content-type": "application/json", ...entetes } });

const NON_FILTRES = new Set(["select", "order", "limit", "offset", "on_conflict", "columns", "or", "and"]);

/** Valeur d'une colonne, y compris « data->>champ ». */
function valeur(l: Ligne, colonne: string): unknown {
  return colonne.split(/->>?/).reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Ligne)[k] : undefined), l);
}
const enTexte = (v: unknown) => (v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
const motif = (m: string) => new RegExp(`^${m.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/[*%]/g, ".*").replace(/_/g, ".")}$`, "is");
const liste = (t: string) => (t.replace(/^\(|\)$/g, "").match(/"[^"]*"|[^,]+/g) ?? []).map((x) => x.replace(/^"|"$/g, ""));

/** Une condition PostgREST : « eq.Nova », « not.is.null », « in.(a,b) »… Inconnue : vraie. */
export function condition(l: Ligne, colonne: string, expr: string): boolean {
  const i = expr.indexOf(".");
  const op = i < 0 ? expr : expr.slice(0, i);
  const arg = i < 0 ? "" : expr.slice(i + 1);
  const v = valeur(l, colonne);
  if (op === "not") return !condition(l, colonne, arg);
  if (op === "is") return arg === "null" ? v == null : String(v ?? null) === arg;
  if (op === "eq") return v != null && enTexte(v) === arg;
  if (op === "neq") return v != null && enTexte(v) !== arg;
  if (op === "in") return v != null && liste(arg).includes(enTexte(v));
  if (op === "like" || op === "ilike") return v != null && motif(arg.replace(/^"(.*)"$/s, "$1")).test(enTexte(v));
  if (op === "gt" || op === "gte" || op === "lt" || op === "lte") {
    if (v == null) return false;
    const [a, b] = typeof v === "number" ? [v, Number(arg)] : [enTexte(v), arg];
    return op === "gt" ? a > b : op === "gte" ? a >= b : op === "lt" ? a < b : a <= b;
  }
  if (op === "cs") return Array.isArray(v) && liste(arg.replace(/^\{|\}$/g, "")).every((x) => v.map(enTexte).includes(x));
  return true;
}

/** « a.eq.1,and(b.gt.2,c.is.null) » : coupe aux virgules hors parenthèses. */
function morceaux(t: string): string[] {
  const out: string[] = [];
  let niveau = 0, debut = 0;
  for (let i = 0; i <= t.length; i++) {
    if (t[i] === "(") niveau++;
    else if (t[i] === ")") niveau--;
    else if (i === t.length || (t[i] === "," && !niveau)) {
      out.push(t.slice(debut, i));
      debut = i + 1;
    }
  }
  return out.filter(Boolean);
}
function groupe(l: Ligne, t: string, tous: boolean): boolean {
  const vrai = (m: string) => {
    const g = /^(and|or)\((.*)\)$/.exec(m);
    if (g) return groupe(l, g[2], g[1] === "and");
    const i = m.indexOf(".");
    return condition(l, m.slice(0, i), m.slice(i + 1));
  };
  const ms = morceaux(t.replace(/^\(|\)$/g, ""));
  return tous ? ms.every(vrai) : ms.some(vrai);
}

export function filtrer(lignes: Ligne[], params: URLSearchParams): Ligne[] {
  let r = lignes;
  for (const [k, v] of params) {
    if (k === "or" || k === "and") r = r.filter((l) => groupe(l, v, k === "and"));
    else if (!NON_FILTRES.has(k)) r = r.filter((l) => condition(l, k, v));
  }
  const ordre = params.get("order");
  if (ordre) {
    const cles = ordre.split(",").map((o) => ({ c: o.split(".")[0], s: o.includes(".desc") ? -1 : 1 }));
    r = [...r].sort((a, b) => {
      for (const { c, s } of cles) {
        const [x, y] = [valeur(a, c), valeur(b, c)];
        if (x === y) continue;
        if (x == null) return 1;
        if (y == null) return -1;
        return (typeof x === "number" && typeof y === "number" ? x - y : enTexte(x) < enTexte(y) ? -1 : 1) * s;
      }
      return 0;
    });
  }
  const debut = Number(params.get("offset") ?? 0);
  const max = params.get("limit");
  return max || debut ? r.slice(debut, max ? debut + Number(max) : undefined) : r;
}

async function table(tables: Tables, nom: string, req: Request, url: URL): Promise<Response> {
  const lignes = (tables[nom] ??= []);
  const un = (req.headers.get("accept") ?? "").includes("vnd.pgrst.object");
  const rend = (r: Ligne[], status = 200) => {
    const entetes = { "content-range": `${r.length ? `0-${r.length - 1}` : "*"}/${r.length}` };
    if (!un) return json(r, status, entetes);
    if (r.length) return json(r[0], status, entetes);
    return json({ code: "PGRST116", details: "The result contains 0 rows", hint: null, message: "Cannot coerce the result to a single JSON object" }, 406);
  };
  const relire = (req.headers.get("prefer") ?? "").includes("return=representation");
  if (req.method === "GET" || req.method === "HEAD") return rend(filtrer(lignes, url.searchParams));
  const corps = (await req.json().catch(() => null)) as Ligne | Ligne[] | null;
  if (req.method === "POST") {
    const cles = (url.searchParams.get("on_conflict") ?? "id").split(",");
    const fusion = (req.headers.get("prefer") ?? "").includes("resolution=");
    const faits = (Array.isArray(corps) ? corps : corps ? [corps] : []).map((n) => {
      const deja = fusion ? lignes.find((l) => cles.every((c) => n[c] != null && l[c] === n[c])) : undefined;
      if (deja) return Object.assign(deja, n);
      const neuf = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...(nom === "envois" ? ENVOI_NEUF() : null), ...(VERSIONNEES.has(nom) ? { version: 1, maj_le: new Date().toISOString() } : null), ...n };
      lignes.push(neuf);
      return neuf;
    });
    return relire ? rend(faits, 201) : json(null, 204);
  }
  const vises = filtrer(lignes, url.searchParams);
  if (req.method === "PATCH") for (const l of vises) Object.assign(l, corps, "updated_at" in l ? { updated_at: new Date().toISOString() } : null, VERSIONNEES.has(nom) ? { version: Number(l.version ?? 1) + 1, maj_le: new Date().toISOString() } : null);
  if (req.method === "DELETE") tables[nom] = lignes.filter((l) => !vises.includes(l));
  return relire ? rend(vises) : json(null, 204);
}

/** Ces tables numérotent chaque écriture (`propositions_garde`) : sans cela, la page de vente croit à un conflit. */
const VERSIONNEES = new Set(["propositions", "fiches_vente"]);

/** Ce que la base remplit seule quand un lien se crée (`sql/2026-12-31-envois.sql`). */
const ENVOI_NEUF = (): Ligne => ({
  jeton: crypto.randomUUID().replace(/-/g, "").slice(0, 24), expire_le: new Date(Date.now() + 60 * 86_400_000).toISOString(),
  envoye_le: null, recu_le: null, recu_par: null, relance_le: null, ferme_le: null,
});

/** Écritures du bloc de réglages (`src/lib/appState.ts`) : gardées dans la ligne `__app_state__`. */
function reglages(tables: Tables, a: Ligne): { ok: true } {
  const lignes = (tables.module_rows ??= []);
  let ligne = lignes.find((l) => l.module === "__app_state__");
  if (!ligne) lignes.push((ligne = { id: crypto.randomUUID(), module: "__app_state__", a: "{}", created_at: new Date().toISOString() }));
  const etat = JSON.parse(String(ligne.a ?? "{}")) as Ligne;
  const cle = String(a.p_key ?? "");
  const retires = (a.p_remove as string[] | undefined) ?? [];
  if (a.p_upsert) {
    const ups = a.p_upsert as Ligne[];
    const cur = (Array.isArray(etat[cle]) ? (etat[cle] as Ligne[]) : []).filter((x) => !retires.includes(String(x.id)));
    const neufs = ups.filter((u) => !cur.some((x) => x.id === u.id));
    const gardes = cur.map((x) => ups.find((u) => u.id === x.id) ?? x);
    etat[cle] = a.p_prepend ? [...neufs, ...gardes] : [...gardes, ...neufs];
  } else if (a.p_set) {
    const cur = { ...((etat[cle] as Ligne | undefined) ?? {}) };
    for (const k of retires) delete cur[k];
    etat[cle] = { ...cur, ...(a.p_set as Ligne) };
  } else if (cle) etat[cle] = a.p_value;
  ligne.a = JSON.stringify(etat);
  return { ok: true };
}

/** La fonction SQL suivi_bilan, sur l'exemple : toute période rend les mêmes envois. */
function bilanDemo(l: LigneSuivi[], veut: boolean | null): BilanSuivi {
  const par = [...new Set(l.map((x) => x.email))].map((e) => l.filter((x) => x.email === e));
  const ouvert = (p: LigneSuivi[]) => p.some((x) => x.ouvertures > 0), n = par.filter(ouvert).length;
  return { mails: par.length, personnes: par.length, ont_ouvert: n, sous_7_jours: 0, pages: [], semaines: [], liste: par.filter((p) => veut === null || ouvert(p) === veut), visites: { personnes: n, fois: l.reduce((t, x) => t + x.ouvertures, 0) }, visites_liste: [] };
}

/** La fonction SQL mails_par_createur, sur l'exemple : des adresses inventées, une réponse sur quelques-unes. */
function mailsParCreateurDemo(noms: string[]): Brut {
  const jour = (j: number) => new Date(Date.now() - j * 86_400_000).toISOString();
  const OUI = "Bonjour, son profil nous plaît beaucoup, pouvez-vous nous envoyer ses tarifs et son media kit ?";
  const NON = "Bonjour, malheureusement nous ne sommes pas intéressés pour le moment.";
  return {
    depuis: jour(90), sans_nom: 12,
    createurs: noms.map((nom, i) => ({
      nom, collabs: [3, 1, 0, 2][i % 4], discussions: [1, 0, 2, 0][i % 4],
      contacts: Array.from({ length: [46, 38, 31, 24][i % 4] }, (_, k) => ({
        a: `contact${k}@example.com`, le: jour(12 + k), mails: 1 + (k % 2),
        recus: k % (4 + i) === 0 ? [{ objet: null, extrait: k % 3 ? NON : OUI, de: `contact${k}@example.com`, le: jour(8 + k) }] : null,
      })),
    })),
  };
}

export function serveurDemo(role: RoleDemo): (req: Request, url: URL) => Promise<Response> {
  const d = donneesDemo(role, new Date());
  /** Comme la vraie base : un compteur par table, qui bouge à chaque écriture (src/lib/lectures.ts). */
  const ecrits: Record<string, number> = {};
  return async (req, url) => {
    const chemin = url.pathname;
    if (chemin.startsWith("/auth/v1/user")) return json(sessionDemo(role).user);
    if (chemin.startsWith("/auth/v1/")) return json(sessionDemo(role));
    if (chemin.startsWith("/rest/v1/rpc/")) {
      const nom = chemin.slice("/rest/v1/rpc/".length);
      if (nom === "is_founder") return json(role === "agency");
      if (nom === "compteurs_tables") return json(Object.fromEntries(Object.keys(d.tables).flatMap((t) => ["public", "agent"].map((s) => [`${s}.${t}`, String(ecrits[t] ?? 0)]))));
      if (nom === "taches_personnes") return json([{ user_id: COMPTE_DEMO.agency, nom: "Camille", genre: "agence" }, { user_id: ASSOCIE_DEMO, nom: "Alex", genre: "agence" }]);
      if (nom === "creator_mails_envoyes") return json({ j30: { mails: 128, marques: 74, reponses: 12 }, j7: { mails: 34, marques: 29, reponses: 3 } });
      if (nom === "suivi_bilan") {
        const { p_ouvert } = ((await req.json().catch(() => ({}))) ?? {}) as { p_ouvert?: boolean | null };
        return json(bilanDemo((d.tables.suivi_resume ?? []) as unknown as LigneSuivi[], p_ouvert ?? null));
      }
      if (nom === "mails_par_createur") return json(mailsParCreateurDemo((d.tables.creators ?? []).map((c) => String(c.name))));
      if (nom.startsWith("app_state_")) ecrits.module_rows = (ecrits.module_rows ?? 0) + 1;
      if (nom.startsWith("app_state_")) return json(reglages(d.tables, ((await req.json().catch(() => ({}))) ?? {}) as Ligne));
      return json(null);
    }
    if (chemin.startsWith("/rest/v1/") && req.method !== "GET" && req.method !== "HEAD") {
      const t = chemin.slice("/rest/v1/".length);
      ecrits[t] = (ecrits[t] ?? 0) + 1;
    }
    if (chemin.startsWith("/rest/v1/")) return table(d.tables, chemin.slice("/rest/v1/".length), req, url);
    if (chemin.startsWith("/functions/v1/")) {
      const corps = ((await req.json().catch(() => ({}))) ?? {}) as Ligne;
      return json(d.fonction(chemin.slice("/functions/v1/".length), corps));
    }
    // Documents : tous s'ouvrent sur le même exemple livré avec l'app ; un dépôt est accepté, puis oublié.
    if (/^\/storage\/v1\/object\/sign\/(documents|envois)\//.test(chemin)) return json({ signedURL: `/object/sign/documents/${CHEMIN_DEMO}?token=demo` });
    if (/^\/storage\/v1\/object\/(authenticated\/)?(documents|envois)(\/|$)/.test(chemin)) {
      if (req.method === "GET") return fetch(`/${CHEMIN_DEMO}`);
      return req.method === "DELETE" ? json([]) : json({ Id: crypto.randomUUID(), Key: chemin.slice("/storage/v1/object/".length) });
    }
    if (chemin.startsWith("/storage/v1/")) return json({ message: "Fichiers indisponibles dans la démonstration", statusCode: "404", error: "not_found" }, 404);
    return json({});
  };
}
