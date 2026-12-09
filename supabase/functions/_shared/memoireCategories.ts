// Catégories de la mémoire d'un créateur (agent.memoire_createurs), partagées par ttp-mcp et ses tests.
// « refus » et « envie » (9 déc. 2026) : avant, un refus allait dans preference_tournage et une
// envie dans objectif, reconnus seulement par un préfixe « REFUS : » ou « ENVIE : » dans le texte.

export const MEM_CATS = ["anniversaire", "projet", "voyage", "examen", "objectif", "preference_tournage", "disponibilite", "refus", "envie"] as const;

/** Repli tant que le SQL 2026-12-09-memoire-refus-envie n'est pas lancé : l'ancienne catégorie et le préfixe. */
const ANCIENNE: Record<string, { categorie: string; prefixe: string }> = {
  refus: { categorie: "preference_tournage", prefixe: "REFUS" },
  envie: { categorie: "objectif", prefixe: "ENVIE" },
};

/** Catégorie connue, sinon « projet » (comme avant). */
export function categorieMemoire(v: string): string {
  return (MEM_CATS as readonly string[]).includes(v) ? v : "projet";
}

/** Vrai quand la base a refusé la ligne à cause de la contrainte check sur categorie (SQL pas encore lancé). */
export function categorieRefusee(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return error.code === "23514" || /check constraint|violates check/i.test(error.message ?? "");
}

/** La ligne à réessayer avec l'ancienne catégorie et le préfixe (null si la catégorie n'a pas de repli). */
export function repliAncien(categorie: string, info: string): { categorie: string; info: string } | null {
  const r = ANCIENNE[categorie];
  if (!r) return null;
  const deja = new RegExp(`^\\s*${r.prefixe}\\s*:`, "i").test(info);
  return { categorie: r.categorie, info: deja ? info : `${r.prefixe} : ${info}` };
}

/** Le texte à montrer : préfixe ajouté pour une ligne « refus » ou « envie » qui ne l'a pas déjà. */
export function infoAffichee(categorie: unknown, info: unknown): string {
  const t = String(info ?? "");
  const r = repliAncien(String(categorie ?? ""), t);
  return r ? r.info : t;
}
