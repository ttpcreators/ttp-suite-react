/**
 * Interrupteurs « Rappels du matin » et « Mail du soir » de l'espace créateur (logique PURE, testée).
 *   • `creators.rappels_matin` (sql/2026-11-30-rappels-createurs.sql) : le rappel envoyé chaque
 *     matin par daily-digest (règles : supabase/functions/_shared/rappelsCreateurs.ts) ;
 *   • `creators.mail_du_soir` (sql/2026-12-29-mail-du-soir.sql) : le mail de 18 h à qui n'a pas
 *     les notifications, envoyé par gmail-poll (règles : supabase/functions/_shared/mailDuSoir.ts).
 * Tant que sa colonne manque, un interrupteur reste caché, et son envoi actif pour tout le monde.
 */

export type ReglageCreateur = "rappels_matin" | "mail_du_soir";

/** La colonne de ce réglage n'existe pas encore (SQL pas lancé). */
export function rappelsColonneAbsente(e: { code?: string | null; message?: string | null } | null | undefined, colonne: ReglageCreateur = "rappels_matin"): boolean {
  if (!e) return false;
  if (e.code === "42703") return true; // la lecture ne demande que cette colonne
  const m = e.message ?? "";
  return m.includes(colonne) && (e.code === "PGRST204" || /column|schema cache|does not exist/i.test(m));
}

/** Valeur lue → interrupteur : absente ou vide = activé (même défaut qu'en base). */
export function rappelsActifs(v: boolean | null | undefined): boolean {
  return v !== false;
}
