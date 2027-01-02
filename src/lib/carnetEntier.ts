// Le carnet de contacts et le Scouting EN ENTIER, pour dire « déjà connu ».
//
// Plusieurs pages les lisaient d'une seule requête, qui s'arrête en silence à 1 000 lignes : au
// 2 janvier 2027, 2 046 contacts sur 3 046 et 572 profils du Scouting sur 1 572 passaient pour
// inconnus dans les radars et le Sourcing (src/lib/fetchAllRows.ts).

import { fetchAllRows } from "@/lib/fetchAllRows";
import { supabase } from "@/lib/supabase";

/** Marque et @ Instagram de chaque contact. */
export const lireCarnet = () =>
  fetchAllRows<{ brand: string | null; instagram: string | null }>((de, a) => supabase.from("contacts").select("brand, instagram").order("id").range(de, a));

/** Le @ (ou l'adresse) de chaque profil du Scouting créateurs. */
export const lireScouting = () =>
  fetchAllRows<{ handle: string | null }>((de, a) => supabase.from("creator_pool").select("handle").order("id").range(de, a));
