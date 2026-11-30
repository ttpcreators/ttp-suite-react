/**
 * Interrupteur « Rappels du matin » de l'espace créateur (logique PURE, testée).
 * Colonne `creators.rappels_matin` (sql/2026-11-30-rappels-createurs.sql) : le créateur coupe
 * le rappel envoyé chaque matin par daily-digest (règles : supabase/functions/_shared/
 * rappelsCreateurs.ts). Tant que la colonne manque, l'interrupteur reste caché et les rappels
 * sont actifs pour tout le monde.
 */

/** La colonne `creators.rappels_matin` n'existe pas encore (SQL pas lancé). */
export function rappelsColonneAbsente(e: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!e) return false;
  if (e.code === "42703") return true; // la lecture ne demande que cette colonne
  const m = e.message ?? "";
  return /rappels_matin/.test(m) && (e.code === "PGRST204" || /column|schema cache|does not exist/i.test(m));
}

/** Valeur lue → interrupteur : absente ou vide = activé (même défaut qu'en base). */
export function rappelsActifs(v: boolean | null | undefined): boolean {
  return v !== false;
}
