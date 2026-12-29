// ============================================================================
// _shared/activityLien.ts : où mène une ligne du journal de l'équipe (table agency_activity).
// Le journal garde la table et le nom de l'objet, pas son identifiant : l'objet est retrouvé
// par son nom, la fiche la plus récente d'abord. Partagé par la cloche de l'app et team-notify.
// Testé par src/lib/activityLien.test.ts.
// ============================================================================
import { deepLinkUrl } from "./pushPayload.ts";

export type LigneActivite = { verb: string; entity: string; label: string; creator?: string | null };

/** Page de chaque table ; `noms` : colonnes où le journal a pris le nom, dans l'ordre. */
const CIBLES: Record<string, { page: string; noms?: string[]; parCreateur?: boolean }> = {
  todos: { page: "todo", noms: ["text"] },
  todo_routines: { page: "todo" },
  ideas: { page: "ideas", noms: ["text"], parCreateur: true },
  events: { page: "planning", noms: ["title"] },
  contacts: { page: "contacts", noms: ["brand", "person", "email"] },
  creators: { page: "roster", noms: ["name"] },
  collabs: { page: "collabs", noms: ["brand"], parCreateur: true },
  briefs: { page: "briefs", noms: ["brand"], parCreateur: true },
  invoices: { page: "facturation", noms: ["ref", "party"] },
  documents: { page: "documents", noms: ["name"] },
  gifting: { page: "gifting", noms: ["brand"], parCreateur: true },
  creator_pool: { page: "vivier" },
  prospects: { page: "prospection", noms: ["brand"], parCreateur: true },
};
/** Nom coupé par la base (200 caractères) : il ne retrouve plus rien. */
const NOM_MAX = 199;
const SANS_TITRE = "(sans titre)";

/** Page d'une ou plusieurs actions : la leur si elles parlent de la même chose, sinon Activité. */
export function pageActivite(lignes: readonly LigneActivite[]): string {
  const pages = new Set(lignes.map((l) => CIBLES[l.entity]?.page ?? "activite"));
  return pages.size === 1 ? [...pages][0] : "activite";
}

/** Recherches à faire, dans l'ordre, pour retrouver l'objet ; [] s'il n'existe plus ou n'a pas de fiche. */
export function recherchesActivite(l: LigneActivite): { colonne: string; valeur: string; createur?: string }[] {
  const c = CIBLES[l.entity];
  const nom = l.label.trim();
  if (!c?.noms || l.verb === "delete" || !nom || nom === SANS_TITRE || l.label.length > NOM_MAX) return [];
  const createur = c.parCreateur && l.creator ? { createur: l.creator } : {};
  if (l.entity !== "invoices") return c.noms.map((colonne) => ({ colonne, valeur: l.label, ...createur }));
  // Facture : « numéro · client ».
  const [ref] = l.label.split(" · ");
  return [{ colonne: "ref", valeur: ref }, { colonne: "party", valeur: l.label }];
}

// deno-lint-ignore no-explicit-any
type Lecteur = { from: (table: string) => any };

/** Adresse à ouvrir : l'objet de l'action s'il est retrouvé, sinon sa page. */
export async function lienActivite(sb: Lecteur, lignes: readonly LigneActivite[]): Promise<string> {
  const page = pageActivite(lignes);
  const memeObjet = lignes.length > 0 && lignes.every((l) => l.entity === lignes[0].entity && l.label === lignes[0].label && l.verb !== "delete");
  if (memeObjet) {
    for (const r of recherchesActivite(lignes[0])) {
      try {
        let q = sb.from(lignes[0].entity).select("id").eq(r.colonne, r.valeur);
        if (r.createur) q = q.eq("creator", r.createur);
        const { data } = await q.order("created_at", { ascending: false }).limit(1);
        const id = (data as { id: string }[] | null)?.[0]?.id;
        if (id) return deepLinkUrl({ open: "view", view: page, item: String(id) });
      } catch {
        /* lecture ratée : la page suffit */
      }
    }
  }
  return deepLinkUrl({ open: "view", view: page });
}
