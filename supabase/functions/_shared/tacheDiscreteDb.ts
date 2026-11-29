// _shared/tacheDiscreteDb.ts : la lecture dont a besoin tacheDiscrete.ts (noms du roster).
// La logique reste pure dans tacheDiscrete.ts.

// deno-lint-ignore no-explicit-any
type Sb = { from: (table: string) => any };

/**
 * Noms des créateurs du roster, pour reconnaître « un autre créateur » dans une tâche.
 * Lecture ratée : liste vide (l'adresse, le montant et la commission restent vérifiés).
 */
export async function nomsDuRoster(sb: Sb): Promise<string[]> {
  const { data, error } = await sb.from("creators").select("name").limit(2000);
  if (error || !Array.isArray(data)) return [];
  return (data as { name?: unknown }[]).map((c) => String(c.name ?? "").trim()).filter(Boolean);
}
