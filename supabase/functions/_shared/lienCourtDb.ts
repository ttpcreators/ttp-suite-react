// ============================================================================
// _shared/lienCourtDb.ts : crée un lien court côté serveur (table liens_courts).
// ----------------------------------------------------------------------------
// Appelé par ig-connect (Instagram), ttp-mcp (Gmail, Instagram) et alfred-pont (fichiers).
// Table absente ou base muette : `secours`, l'ancien lien, qui marche toujours.
// ============================================================================
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { lienCourt, titreFichier, type TypeLien } from "./lienCourt.ts";

export async function creerLien(
  // deno-lint-ignore no-explicit-any
  sb: SupabaseClient<any, any, any>,
  o: { type: TypeLien; titre: string; cible: string; bucket?: "documents" | "transferts"; jours: number; secours: string },
): Promise<string> {
  const titre = o.type === "fichier" ? titreFichier(o.titre) : o.titre.trim().slice(0, 120) || "TTP";
  const { data, error } = await sb.from("liens_courts")
    .insert({ type: o.type, titre, cible: o.cible, bucket: o.bucket ?? "documents", expire_le: new Date(Date.now() + o.jours * 86_400_000).toISOString() })
    .select("code").single();
  if (error || !data?.code) {
    console.warn("lien court refusé, ancien lien donné", error?.code ?? "");
    return o.secours;
  }
  return lienCourt(o.type, titre, String(data.code));
}
