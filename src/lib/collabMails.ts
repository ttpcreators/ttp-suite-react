/**
 * Mails reliés à une collab (table `collab_mails`, sql/2026-11-29-collab-mails.sql). Logique pure :
 * le lien vers le fil et la ligne affichée. L'accès base est dans collabMailsDb.ts.
 */
export type CollabMail = { id: string; collab_id: string; boite: string; fil: string; objet: string | null; ajoute_par: string | null; cree_le: string };

/** Le lien vers le fil dans l'app (boîtes de l'agence), ou null (boîte d'un créateur : lue dans Spark ou sa boîte). */
export function lienDuFil(m: Pick<CollabMail, "boite" | "fil">): string | null {
  const b = m.boite.trim().toLowerCase();
  if (b !== "partnerships" && b !== "talent") return null;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(m.fil)) return null;
  // Même forme que les liens profonds de l'app (src/lib/deepLink.ts) : relue au chargement.
  return `/?open=mails&thread=${m.fil}&box=${b}`;
}

/** La boîte en clair : « partnerships@ », « talent@ », ou l'adresse du créateur. */
export function nomBoite(boite: string): string {
  const b = boite.trim().toLowerCase();
  return b === "partnerships" || b === "talent" ? `${b}@` : b;
}

/** La table n'existe pas encore (SQL pas lancé) : l'app marche sans. */
export function tableMailsAbsente(e: { code?: string; message?: string } | null | undefined): boolean {
  if (!e) return false;
  return e.code === "42P01" || e.code === "PGRST205" || /collab_mails/.test(e.message ?? "");
}
