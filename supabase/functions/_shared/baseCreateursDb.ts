// ============================================================================
// _shared/baseCreateursDb.ts : lire TOUS les profils de la Base créateurs.
// ----------------------------------------------------------------------------
// ig_profiles garde 76 000 comptes, dont 65 000 marques ou comptes pas encore lus. La page de l'app lisait
// les 20 000 premiers venus et triait ensuite : 3 579 créateurs montrés sur 11 497 (2 janvier 2027).
// L'outil du connecteur en lisait 30 000 par ordre alphabétique : il s'arrêtait à la lettre G.
// Ici, la base écarte elle-même ce qui n'est pas un créateur lu, et chaque page repart du dernier
// pseudo de la précédente (un numéro de ligne referait tout le chemin à chaque page).
// ============================================================================

import type { BaseRow } from "./baseCreateurs.ts";

// deno-lint-ignore no-explicit-any
type Sb = { from: (table: string) => any };
type Erreur = { message: string; code?: string };

export async function lireProfilsBase(sb: Sb, bornes: { min?: number | null; max?: number | null } = {}): Promise<{ rows: BaseRow[]; error: Erreur | null }> {
  const rows: BaseRow[] = [];
  for (let apres = ""; ; apres = rows[rows.length - 1].username) {
    let q = sb.from("ig_profiles").select("username, data, at")
      .not("data->followers", "is", null)
      .or("data->>isBrand.is.null,data->>isBrand.neq.true")
      .or("data->>pending.is.null,data->>pending.neq.true");
    if (bornes.min != null) q = q.gte("data->followers", bornes.min);
    if (bornes.max != null) q = q.lt("data->followers", bornes.max);
    if (apres) q = q.gt("username", apres);
    const { data, error } = (await q.order("username").limit(1000)) as { data: BaseRow[] | null; error: Erreur | null };
    if (error) return { rows, error };
    rows.push(...(data ?? []));
    if ((data ?? []).length < 1000) return { rows, error: null };
  }
}
