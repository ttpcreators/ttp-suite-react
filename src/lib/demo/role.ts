import { estAppNative } from "../appNative";

/** La démonstration en cours (voir `etat.ts`), à part : la lire ne charge ni Supabase ni les exemples. */
export type RoleDemo = "agency" | "creator";
export const CLE_DEMO = "ttp:demo";

/** Démonstration en cours sur ce téléphone, ou null. */
export function roleDemo(): RoleDemo | null {
  if (!estAppNative()) return null;
  try {
    const r = localStorage.getItem(CLE_DEMO);
    return r === "agency" || r === "creator" ? r : null;
  } catch {
    return null;
  }
}
