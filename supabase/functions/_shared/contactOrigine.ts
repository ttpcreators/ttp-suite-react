// D'où vient un contact (colonne contacts.origine, SQL 2026-12-14-contacts-origine).
// Partagé avec l'app (page Contacts : badge et formulaire), comme contactTags.ts.
// Module pur, testé dans contactOrigine.test.ts.

export const ORIGINES = [
  { key: "fullenrich", label: "FullEnrich" },
  { key: "site", label: "Site de la marque" },
  { key: "web", label: "Recherche web" },
  { key: "claude", label: "Trouvé par Claude" },
  { key: "instagram", label: "Instagram" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "whatsapp", label: "WhatsApp" },
  { key: "mail", label: "Échange de mails" },
  { key: "recommandation", label: "Recommandation" },
  { key: "formulaire", label: "Formulaire du site" },
  { key: "createur", label: "Ajouté par un créateur" },
  { key: "app", label: "Ajouté dans l'app" },
  { key: "import", label: "Ancien carnet" },
] as const;

export const ORIGINE_CLES = ORIGINES.map((o) => o.key);

export type Origine = (typeof ORIGINES)[number]["key"];

const LIBELLES = new Map<string, string>(ORIGINES.map((o) => [o.key, o.label]));

/** Libellé d'une origine ; null si la fiche n'en a pas (SQL pas appliqué). Clé inconnue : affichée telle quelle. */
export function origineLabel(key: unknown): string | null {
  const k = typeof key === "string" ? key.trim().toLowerCase() : "";
  if (!k) return null;
  return LIBELLES.get(k) ?? k;
}

/** Texte d'aide du badge : le libellé, puis la précision s'il y en a une. */
export function origineTitre(key: unknown, detail: unknown): string | null {
  const l = origineLabel(key);
  if (!l) return null;
  const d = typeof detail === "string" ? detail.trim() : "";
  return d ? `${l} : ${d}` : l;
}

/** Description pour les outils du connecteur. */
export const ORIGINE_AIDE =
  "D'où vient ce contact : fullenrich (crédits FullEnrich), site (site de la marque, lire_site_marque), web (annuaire, liste, presse, recherche web), " +
  "instagram, linkedin, whatsapp, mail (la personne nous a écrit ou un échange de mails), recommandation (on nous a donné le contact). " +
  "Toujours le remplir.";

/** Une origine reçue d'un outil : clé connue en minuscules, sinon null (le déclencheur SQL en mettra une). */
export function lireOrigine(v: unknown): Origine | null {
  const k = typeof v === "string" ? v.trim().toLowerCase().replace(/[\s_-]+/g, "") : "";
  const alias: Record<string, Origine> = { siteweb: "site", internet: "web", recherche: "web", email: "mail", recommande: "recommandation" };
  const c = alias[k] ?? k;
  return LIBELLES.has(c) ? (c as Origine) : null;
}

/** La base n'a pas encore les colonnes d'origine (SQL pas appliqué) ? */
export function origineAbsente(e: { message?: string; code?: string } | null | undefined): boolean {
  if (!e) return false;
  return e.code === "42703" || e.code === "PGRST204" || /origine/i.test(e.message ?? "");
}
