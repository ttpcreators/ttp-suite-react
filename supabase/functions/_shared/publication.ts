// ============================================================================
// _shared/publication.ts : la date de publication d'une collab (règles pures).
// ----------------------------------------------------------------------------
// `collabs.publication_le` (sql/2026-12-30-collabs-date-publication.sql) : le jour où le créateur
// doit publier pour la marque. Ce n'est pas `briefs.due`, qui dit quand rendre le contenu.
// Lue par l'app (Collabs, Planning, Aujourd'hui, espace créateur) et par le rappel du matin :
// une seule copie des règles. Sans réseau ni API Deno.
// ============================================================================

/** Le contenu est validé par la marque : il ne reste qu'à publier. */
export const ETAPE_PRETE = 5;
/** Le contenu est en ligne (un lien ajouté par le créateur y amène la collab). */
export const ETAPE_PUBLIEE = 6;

export type CollabDatee = { step: number | null; status: string | null; publication_le?: string | null };

/** La date de publication (« AAAA-MM-JJ ») d'une collab suivie ; "" : inconnue, ou collab perdue ou archivée. */
export function datePublication(c: CollabDatee): string {
  if (c.status === "perdue" || c.status === "archivee") return "";
  return /^\d{4}-\d{2}-\d{2}/.exec(String(c.publication_le ?? ""))?.[0] ?? "";
}

/** La date, tant que rien n'est publié ; "" sinon. */
export function publicationAttendue(c: CollabDatee): string {
  return (c.step ?? 1) < ETAPE_PUBLIEE ? datePublication(c) : "";
}

/** La date, seulement quand le créateur peut publier (contenu validé) : on ne lui dit jamais de publier avant. */
export function aPublier(c: CollabDatee): string {
  return c.step === ETAPE_PRETE ? datePublication(c) : "";
}

/**
 * La date reçue d'un outil du connecteur, prête à ranger : « AAAA-MM-JJ » ou « JJ/MM/AAAA » ; vide :
 * la date s'efface. Un jour qui n'existe pas ou une date floue : refusé, jamais deviné.
 */
export function verifierDatePublication(v: unknown): { valeur: string | null } | { erreur: string } {
  const s = String(v ?? "").trim();
  if (!s) return { valeur: null };
  const fr = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  const iso = fr ? `${fr[3]}-${fr[2].padStart(2, "0")}-${fr[1].padStart(2, "0")}` : s;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00Z`) : null;
  if (d && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso) return { valeur: iso };
  return { erreur: `Date de publication illisible (« ${s.slice(0, 40)} ») : AAAA-MM-JJ, sans heure.` };
}

/** Ce que répond un outil qui crée ou avance une collab dont la date manque : sans elle, rien ne prévient d'un retard. */
export function manqueDate(c: CollabDatee): string {
  if ((c.step ?? 1) >= ETAPE_PUBLIEE || c.status === "perdue" || c.status === "archivee" || datePublication(c)) return "";
  return "Sa date de publication manque : cherche la (fil, brief, contrat) et note la (modifier_element, collabs, publication_le), sinon personne ne verra venir un retard.";
}

type Erreur = { code?: string; message?: string } | null;

/**
 * Lit des collabs avec leur date de publication, ou sans elle tant que son SQL n'est pas lancé.
 * `lire` reçoit la liste des colonnes.
 */
export async function lireAvecPublication<R extends { error: Erreur }>(cols: string, lire: (cols: string) => PromiseLike<R>): Promise<R & { avecDate: boolean }> {
  const r = await lire(`${cols},publication_le`);
  if (!r.error || !/publication_le/.test(r.error.message ?? "")) return { ...r, avecDate: !r.error };
  return { ...(await lire(cols)), avecDate: false };
}
