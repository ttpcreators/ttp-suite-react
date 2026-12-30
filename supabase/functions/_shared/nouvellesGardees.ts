// ============================================================================
// _shared/nouvellesGardees.ts : une notification qui n'a atteint aucun appareil d'un créateur
// est gardée pour son mail du soir (_shared/mailDuSoirDb.ts).
// ----------------------------------------------------------------------------
// Appelé par sendTo (_shared/push.ts), donc pour tout ce qui prévient un créateur. Ne lève
// jamais. Avant le SQL 2026-12-29-mail-du-soir.sql (table absente) : rien n'est gardé.
// ============================================================================

import type { PushPayload } from "./pushPayload.ts";

// deno-lint-ignore no-explicit-any
type Sb = { from: (table: string) => any };

/** Combien de nouvelles ont été gardées. `genre` : ce qu'elles annoncent (« task », « brief-update »…). */
export async function garderNouvelles(sb: Sb, creator: string, charges: PushPayload[], genre = "message"): Promise<number> {
  const nom = creator.trim();
  if (!nom || !charges.length) return 0;
  const lignes = charges.map((p) => {
    // Un mail reçu : seulement combien et de qui, jamais son objet ni son texte.
    const mail = p.kind.startsWith("creator-mail");
    return { creator: nom, genre: mail ? p.kind : genre, titre: mail ? "" : p.title, texte: mail ? "" : p.body, url: p.url, nombre: p.count ?? 1, qui: p.sender ?? null };
  });
  try {
    const { error } = await sb.from("nouvelles_createurs").insert(lignes);
    if (!error) return lignes.length;
    if (error.code !== "42P01" && error.code !== "PGRST205") console.error("nouvelles_createurs", error.message);
  } catch (e) {
    console.error("nouvelles_createurs", (e as Error)?.message);
  }
  return 0;
}
