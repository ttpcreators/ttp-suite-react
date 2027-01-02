// ============================================================================
// _shared/appState.ts
// ----------------------------------------------------------------------------
// Lecture du blob agence côté serveur : ligne commune `module = '__app_state__'`
// + ligne ARGENT `module = '__finance_state__'` (lignes des factures, comptes
// bancaires, émetteur, versements, commissions), lisible des seuls fondateurs
// (SQL 2026-10-25-finance-fondateurs.sql). Les clés de la ligne finance recouvrent
// celles de la ligne commune. Avant le SQL, la ligne finance n'existe pas : même
// résultat qu'avant. Même règle que src/lib/appState.ts côté app.
// + les clés rangées dans leur propre ligne (_shared/clesAPart.ts, idée 2 du 13/12) :
// leur ligne fait foi dès qu'elle existe, sinon elles se lisent dans la ligne commune.
// Elles pèsent 1,2 Mo sur 1,4 et presque personne ne s'en sert : lues seulement sur demande
// (2 janvier 2027 : chaque outil du connecteur les relisait pour rien).
// Le coffre des mots de passe (credVault) n'est jamais rendu.
// ============================================================================

import { CLES_A_PART, CLES_FONDATEURS, appliquerLignesAPart, moduleDeCle } from "./clesAPart.ts";

type Row = { a?: unknown } | undefined;
type Res = { data: unknown[] | null; error: { message: string } | null };
// deno-lint-ignore no-explicit-any
type Sb = { from: (table: string) => any };

/** Contenu JSON d'une ligne du blob ({} si vide ou illisible). */
export function parseBlobRow(row: Row): Record<string, unknown> {
  const raw = row?.a;
  try {
    const o = typeof raw === "string" ? (raw ? JSON.parse(raw) : {}) : (raw ?? {});
    return o && typeof o === "object" && !Array.isArray(o) ? (o as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Ligne commune + ligne finance (la seconde l'emporte). */
export function mergeBlobRows(app: Row, finance: Row): Record<string, unknown> {
  return { ...parseBlobRow(app), ...parseBlobRow(finance) };
}

const readRow = (sb: Sb, module: string): Promise<Res> =>
  sb.from("module_rows").select("a").eq("module", module).order("created_at", { ascending: false }).limit(1);

// Lignes à part que le serveur peut lire : toutes sauf celles des fondateurs (le coffre).
const A_PART_SERVEUR = CLES_A_PART.filter((c) => !CLES_FONDATEURS.includes(c));

/**
 * Une clé à part pas demandée n'est pas une clé vide : la prendre pour `{}` ferait réécrire un suivi
 * entier à partir de rien. La lire lève donc une erreur ; parcourir l'état ne la montre pas.
 */
function pasLue(etat: Record<string, unknown>, cle: string): void {
  Object.defineProperty(etat, cle, {
    enumerable: false,
    configurable: true,
    get() {
      throw new Error(`« ${cle} » n'a pas été lue : la demander avec readAppState(sb, ["${cle}"])`);
    },
  });
}

/**
 * Blob agence, sans le coffre des mots de passe. FAIL-CLOSED : une lecture ratée lève une
 * erreur (renvoyer {} ferait réécrire une clé entière à partir de rien).
 * `aPart` : les clés à part dont l'appelant a besoin (_shared/clesAPart.ts), ou "tout".
 */
export async function readAppState(sb: Sb, aPart: readonly string[] | "tout" = []): Promise<Record<string, unknown>> {
  const lues = aPart === "tout" ? A_PART_SERVEUR : A_PART_SERVEUR.filter((c) => aPart.includes(c));
  const [app, fin, lignes] = await Promise.all([
    readRow(sb, "__app_state__"),
    readRow(sb, "__finance_state__"),
    lues.length
      ? sb.from("module_rows").select("module,a").in("module", lues.map(moduleDeCle)).order("created_at", { ascending: false }) as Promise<Res>
      : { data: [], error: null } as Res,
  ]);
  if (app.error) throw new Error(`lecture du blob impossible (${app.error.message})`);
  if (fin.error) throw new Error(`lecture du blob impossible (${fin.error.message})`);
  if (lignes.error) throw new Error(`lecture du blob impossible (${lignes.error.message})`);
  const etat = appliquerLignesAPart(mergeBlobRows(app.data?.[0] as Row, fin.data?.[0] as Row), (lignes.data ?? []) as { module?: unknown; a?: unknown }[]);
  for (const c of CLES_FONDATEURS) delete etat[c];
  for (const c of A_PART_SERVEUR) if (!lues.includes(c)) pasLue(etat, c);
  return etat;
}
