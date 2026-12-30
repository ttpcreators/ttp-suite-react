/**
 * « Contenus reçus » (fiche d'une collab, nouveauté du 18 décembre 2026) : les vidéos, stats et
 * documents déposés par le créateur pour cette collab, chacun avec son état : « Transmis à la
 * marque » ou « Pas encore ». Logique pure ; panneau : src/components/collab-contenus.tsx.
 *
 * Un dépôt est à la collab s'il lui est relié (`documents.collab_id`), sinon s'il cite sa marque
 * dans son nom (« Contenu Nova · … », comme `contenuDejaEnvoye`), toujours du même créateur et
 * dans son dossier (`creator-uploads/…`, jamais un fichier de l'agence). Les factures n'y sont pas.
 *
 * « Transmis » : noté dans le blob agence, clé `contenusTransmis` = { [id du dépôt]: { at, par } },
 * quand le mail « Envoyer à la marque » est parti. Avant cette nouveauté, l'étape 5 (« Contenu
 * envoyé à la marque ») vaut transmission pour les contenus déposés avant elle.
 */
import { mentionsBrand } from "./collabLinks";
import { marqueDepotContenu } from "./contenuEnvoye";

export const CLE_CONTENUS_TRANSMIS = "contenusTransmis";

export type DocDepot = { id: string; type: string | null; name: string | null; path: string | null; creator: string | null; collab_id?: string | null; created_at: string | null };

export type Transmis = { at: string; par?: string | null };

export type GenreContenu = "video" | "stats" | "document";

export type ContenuRecu = {
  id: string;
  genre: GenreContenu;
  nom: string;
  at: string | null;
  /** null : pas encore transmis. `etape` : déduit de l'étape 5 (pas de date ni d'auteur). */
  transmis: (Transmis & { etape?: boolean }) | null;
  doc: DocDepot;
};

const VIDEO = /\.(mp4|mov|m4v|webm|avi|mkv)$/i;

/** Lien collé (WeTransfer, Drive) ou contenu envoyé par mail : petits fichiers texte de l'app. */
const NOTE_ENVOI = /\/contenu-(lien|mail)-[^/]*\.txt$/;

export function genreDe(d: DocDepot): GenreContenu {
  if (d.type === "stats") return "stats";
  if (VIDEO.test(d.name ?? "") || VIDEO.test(d.path ?? "")) return "video";
  if (d.type === "contenu" && NOTE_ENVOI.test(d.path ?? "")) return "video";
  return "document";
}

/** Nom lisible : sans le préfixe « Contenu Nova · ». */
export function nomLisible(d: DocDepot): string {
  const n = String(d.name ?? "").trim();
  const sans = n.replace(/^(?:Contenu|Content|Stats)\b[^·]*·\s*/i, "").trim();
  if (NOTE_ENVOI.test(d.path ?? "")) return /contenu-mail-/.test(d.path ?? "") ? "Envoyé par mail" : "Lien envoyé";
  return sans || n || "Fichier";
}

export function contenusRecus(
  docs: readonly DocDepot[],
  c: { id: string; brand: string; creator: string | null; step?: number | null },
  transmis: Readonly<Record<string, Transmis>> = {},
  etape5At: string | null = null,
): ContenuRecu[] {
  const qui = String(c.creator ?? "").trim().toLowerCase();
  if (!qui) return [];
  const etape5 = Date.parse(etape5At ?? "");
  return docs
    .filter((d) => {
      if (!String(d.path ?? "").startsWith("creator-uploads/")) return false;
      if (d.type === "facture") return false;
      if (String(d.creator ?? "").trim().toLowerCase() !== qui) return false;
      if (d.collab_id) return d.collab_id === c.id;
      return mentionsBrand(marqueDepotContenu(d.name) || String(d.name ?? ""), c.brand);
    })
    .map((d) => {
      const t = transmis[d.id];
      const at = Date.parse(d.created_at ?? "");
      const parEtape = !t && d.type === "contenu" && (c.step ?? 0) >= 5 && Number.isFinite(etape5) && Number.isFinite(at) && at <= etape5;
      return {
        id: d.id,
        genre: genreDe(d),
        nom: nomLisible(d),
        at: d.created_at,
        transmis: t ? { at: t.at, par: t.par ?? null } : parEtape ? { at: new Date(etape5).toISOString(), etape: true } : null,
        doc: d,
      };
    })
    .sort((a, b) => String(b.at ?? "").localeCompare(String(a.at ?? "")));
}

/** Lecture prudente de la clé du blob. */
export function lireTransmis(v: unknown): Record<string, Transmis> {
  const o = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const out: Record<string, Transmis> = {};
  for (const [id, x] of Object.entries(o)) {
    const r = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
    if (typeof r.at === "string") out[id] = { at: r.at, par: typeof r.par === "string" ? r.par : null };
  }
  return out;
}
