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

/** Instagram, TikTok, YouTube : une démonstration ne se relie à aucun vrai compte. */
export const DEMO_SANS_COMPTE = "La démo ne se relie pas à un vrai compte";
