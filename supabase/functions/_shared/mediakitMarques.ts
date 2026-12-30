// ============================================================================
// _shared/mediakitMarques.ts : les marques des collabs publiées entrent seules dans le
// media kit (« Ils lui ont fait confiance »).
// ----------------------------------------------------------------------------
// Demande de Marc (20 décembre 2026) : que les media kits se remplissent tout seuls.
// Une collab arrivée à l'étape « Statistiques à sept jours » (7) ou plus est publiée :
// sa marque peut figurer dans le kit. ig-sync l'ajoute une fois par jour.
// Une marque ajoutée ici est notée dans `brandsAuto` : si l'agence la retire du kit à la
// main, elle n'y revient jamais. Logique pure, testée par mediakitMarques.test.ts.
// ============================================================================

type Json = Record<string, unknown>;

/** Étape à partir de laquelle une collab est publiée (voir STEPS de src/lib/collabs.ts). */
export const ETAPE_PUBLIEE = 7;

const cle = (s: string) => s.normalize("NFC").trim().toLowerCase();

/**
 * Ajoute au kit les marques pas encore proposées. Renvoie le nouveau kit, ou null si rien
 * ne change (kit illisible, aucune marque nouvelle).
 */
export function ajouterMarques(mediakit: unknown, marques: string[]): Json | null {
  if (!mediakit || typeof mediakit !== "object" || Array.isArray(mediakit)) return null;
  const mk = mediakit as Json;
  if (mk.brands != null && !Array.isArray(mk.brands)) return null;
  const brands = [...((mk.brands as unknown[] | undefined) ?? [])];
  const auto = Array.isArray(mk.brandsAuto) ? (mk.brandsAuto as unknown[]).map((x) => cle(String(x))) : [];
  const dansKit = new Set(brands.map((b) => cle(String((b as Json | null)?.name ?? ""))));
  let change = false;
  for (const brut of marques) {
    const nom = String(brut ?? "").replace(/\s+/g, " ").trim();
    const k = cle(nom);
    if (!k || auto.includes(k)) continue;
    auto.push(k);
    change = true;
    if (!dansKit.has(k)) {
      brands.push({ name: nom });
      dansKit.add(k);
    }
  }
  return change ? { ...mk, brands, brandsAuto: auto } : null;
}
