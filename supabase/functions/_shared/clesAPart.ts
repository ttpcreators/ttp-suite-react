// ============================================================================
// _shared/clesAPart.ts
// ----------------------------------------------------------------------------
// Clés du blob agence rangées chacune dans SA ligne de module_rows (idée 2 du 13/12,
// sql/2026-12-13-blob-decoupe.sql) : `module = '__app_state__:<clé>'`, colonne `a` =
// {"<clé>": valeur}. Seule la page qui s'en sert les charge : le bloc commun, relu à chaque
// passage par tous les postes, s'allège d'autant.
// - Une ligne à part qui EXISTE fait foi pour sa clé, même si la clé n'y est pas.
// - Sans ligne à part (avant le SQL), la clé se lit dans le bloc commun, comme avant.
// - credVault (le coffre des mots de passe) : ligne réservée aux fondateurs (RLS), jamais
//   lue par le serveur ni gardée sur l'appareil.
// Même liste que la fonction SQL public.app_cles_a_part(). Logique pure, partagée avec
// l'app (src/lib/appState.ts).
// ============================================================================

export const CLES_A_PART: readonly string[] = ["feHistory", "poolTracking", "dmThreadLabels", "diagnosticHistory", "credVault"];

/** Lignes à part réservées aux fondateurs : jamais lues par le serveur. */
export const CLES_FONDATEURS: readonly string[] = ["credVault"];

const PREFIXE = "__app_state__:";

export const estCleAPart = (cle: string): boolean => CLES_A_PART.includes(cle);

/** Nom de la ligne (colonne `module`) d'une clé à part. */
export const moduleDeCle = (cle: string): string => PREFIXE + cle;

/** Clé à part d'une ligne, ou null si la ligne n'en est pas une. */
export function cleDeModule(module: unknown): string | null {
  if (typeof module !== "string" || !module.startsWith(PREFIXE)) return null;
  const cle = module.slice(PREFIXE.length);
  return estCleAPart(cle) ? cle : null;
}

/** Contenu JSON d'une ligne ({} si vide ou illisible). */
function contenu(a: unknown): Record<string, unknown> {
  try {
    const o = typeof a === "string" ? (a ? JSON.parse(a) : {}) : (a ?? {});
    return o && typeof o === "object" && !Array.isArray(o) ? (o as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/**
 * Valeur d'une clé à part lue dans sa ligne : `{ existe: false }` sans ligne (lire alors le
 * bloc commun), sinon la valeur (undefined si la clé n'y est pas).
 */
export function valeurDeLigne(cle: string, ligne: { a?: unknown } | undefined): { existe: false } | { existe: true; valeur: unknown } {
  if (!ligne) return { existe: false };
  const o = contenu(ligne.a);
  return { existe: true, valeur: Object.prototype.hasOwnProperty.call(o, cle) ? o[cle] : undefined };
}

/**
 * Recouvre l'état lu dans le bloc commun par les lignes à part qui existent. `lignes` va de
 * la plus récente à la plus ancienne : la première ligne d'une clé fait foi.
 */
export function appliquerLignesAPart(etat: Record<string, unknown>, lignes: readonly { module?: unknown; a?: unknown }[]): Record<string, unknown> {
  const out = { ...etat };
  const vues = new Set<string>();
  for (const l of lignes) {
    const cle = cleDeModule(l.module);
    if (!cle || vues.has(cle)) continue;
    vues.add(cle);
    const v = valeurDeLigne(cle, l);
    if (!v.existe) continue;
    if (v.valeur === undefined) delete out[cle];
    else out[cle] = v.valeur;
  }
  return out;
}
