/*
 * Pages de vente (docs/pages-de-vente.md) : lecture et écriture. Le contenu, ce qui sort vers la
 * marque et les contrôles vivent dans _shared/pageVente.ts (pur, testé, partagé avec le serveur).
 *
 * Tables du SQL 2026-12-28-pages-de-vente. Avant lui : `{ absente: true }`, la page le dit.
 */
import { supabase } from "@/lib/supabase";
import { getAppState } from "@/lib/appState";
import { myDisplayName } from "@/lib/team";
import { downscaleImage } from "@/components/ui/image-field";
import { grilleDuCreateur } from "@/lib/prixGrilleDb";
import { readTarifGrid } from "@/lib/pricingTTP";
import { composer } from "../../supabase/functions/_shared/prixGrille.ts";
import type { ReleveLu } from "../../supabase/functions/_shared/pointsCreateur.ts";
import {
  BUCKET_PAGES, COMPOS, lireFiche, nouvellePage, unitesGrille, type Unites,
  type FicheVente, type LigneCreateur, type LigneSuivi, type PageVente,
} from "../../supabase/functions/_shared/pageVente.ts";
import type { LanguePage } from "../../supabase/functions/_shared/pageVenteLangue.ts";

export type Proposition = {
  id: string; jeton: string; marque: string; contact_id: string | null; prospect_id: string | null;
  brouillon: unknown; publie: unknown; publie_le: string | null; coupe_le: string | null;
  version: number; maj_par: string | null; maj_le: string; created_at: string;
};
export type SuiviLigne = LigneSuivi & { id: string; proposition_id: string };

export const tableAbsente = (e: { code?: string } | null | undefined) => e?.code === "42P01" || e?.code === "PGRST205";

export type Lecture = { absente: true } | { erreur: true } | { pages: Proposition[]; suivi: SuiviLigne[] };
export async function lirePages(): Promise<Lecture> {
  const [p, s] = await Promise.all([
    supabase.from("propositions").select("*").order("created_at", { ascending: false }).limit(300),
    supabase.from("propositions_suivi").select("*").order("created_at", { ascending: false }).limit(2000),
  ]);
  if (tableAbsente(p.error) || tableAbsente(s.error)) return { absente: true };
  if (p.error || s.error) return { erreur: true };
  return { pages: p.data as Proposition[], suivi: s.data as SuiviLigne[] };
}

export type Ecrit = { ligne: Proposition } | { conflit: true } | { erreur: true };
/** Écrit une page si elle n'a pas bougé depuis (`version`) : une écriture d'Alfred ou d'un collègue n'est jamais effacée. */
export async function ecrirePage(p: Pick<Proposition, "id" | "version">, patch: Partial<Proposition>): Promise<Ecrit> {
  const { data, error } = await supabase.from("propositions").update({ ...patch, maj_par: await myDisplayName() }).eq("id", p.id).eq("version", p.version).select("*");
  if (error) return { erreur: true };
  return data?.length ? { ligne: data[0] as Proposition } : { conflit: true };
}

export async function relirePage(id: string): Promise<Proposition | null> {
  const { data } = await supabase.from("propositions").select("*").eq("id", id).maybeSingle();
  return (data as Proposition | null) ?? null;
}

const COLONNES = "id, name, handle, niche, ville, photo_url, mediakit, ig";
/** Fiche et media kit des créateurs choisis, dans l'ordre demandé. */
async function lireCreateurs(ids: string[]): Promise<{ ligne: LigneCreateur; fiche: unknown; releves: ReleveLu[] }[] | null> {
  const [c, f, r] = await Promise.all([
    supabase.from("creators").select(COLONNES).in("id", ids),
    supabase.from("fiches_vente").select("creator_id, contenu").in("creator_id", ids),
    // Ses captures (fondateurs, sql/2027-01-01-dossiers-createurs.sql). Table absente ou compte membre : la relève seule.
    supabase.from("releves_createurs").select("creator_id, reseau, chiffre, valeur, detail, releve_le").in("creator_id", ids).order("releve_le", { ascending: false }).limit(300),
  ]);
  if (c.error || f.error) return null;
  const lignes = (c.data ?? []) as unknown as LigneCreateur[];
  return ids.flatMap((id) => {
    const ligne = lignes.find((x) => x.id === id);
    return ligne ? [{ ligne, fiche: f.data?.find((x) => x.creator_id === id)?.contenu, releves: ((r.data ?? []) as (ReleveLu & { creator_id: string })[]).filter((x) => x.creator_id === id) }] : [];
  });
}

export type PrixFormules = { prix: Record<string, number>; pleins: Record<string, number>; planchers: Record<string, number>; reel: number | null; unites: Unites | null };
/** Les prix et planchers de la grille (Tarifs › Grille) pour les formules de départ. */
export async function prixFormules(creatorId: string): Promise<PrixFormules> {
  const g = await grilleDuCreateur(creatorId, Date.now()).catch(() => null);
  const sortie: PrixFormules = { prix: {}, pleins: {}, planchers: {}, reel: null, unites: null };
  if (!g || g.surDevis) return sortie;
  sortie.reel = g.prix.reel;
  sortie.unites = unitesGrille(g);
  for (const [k, compo] of Object.entries(COMPOS)) {
    const d = composer(g, compo);
    sortie.prix[k] = d.total;
    sortie.pleins[k] = d.sousTotal;
    sortie.planchers[k] = d.plancher;
  }
  return sortie;
}

/** Le bloc d'un créateur ajouté à une page qui existe déjà. */
export async function createurPourPage(id: string): Promise<({ ligne: LigneCreateur; fiche: unknown; releves: ReleveLu[] } & PrixFormules) | null> {
  const [l, p] = await Promise.all([lireCreateurs([id]), prixFormules(id)]);
  return l?.[0] ? { ...l[0], ...p } : null;
}

export async function creerPage(o: { marque: string; createurs: string[]; contact_id?: string | null; prospect_id?: string | null; jour: string; langue?: LanguePage }): Promise<Proposition | null> {
  const [lus, prix, st, par] = await Promise.all([
    lireCreateurs(o.createurs),
    Promise.all(o.createurs.map((id) => prixFormules(id))),
    getAppState().catch(() => null),
    myDisplayName(),
  ]);
  if (!lus) return null;
  const bareme = readTarifGrid((st?.pricingRates as Record<string, unknown> | undefined)?.ttp);
  const brouillon = nouvellePage({ marque: o.marque, jour: o.jour, bareme, langue: o.langue, createurs: lus.map((c) => ({ ...c, ...prix[o.createurs.indexOf(c.ligne.id)] })) });
  const { data, error } = await supabase.from("propositions")
    .insert({ jeton: "", marque: o.marque, contact_id: o.contact_id ?? null, prospect_id: o.prospect_id ?? null, brouillon, maj_par: par })
    .select("*").single();
  return error ? null : (data as Proposition);
}

export const publier = (p: Proposition, contenu: PageVente) =>
  ecrirePage(p, { marque: contenu.marque, brouillon: contenu, publie: contenu, publie_le: new Date().toISOString(), coupe_le: null });

// ── Le dossier de vente d'un créateur ────────────────────────────────────────

export type FicheLigne = { contenu: FicheVente; version: number; maj_par: string | null; maj_le: string | null };
export async function lireFicheVente(creatorId: string): Promise<FicheLigne | null | { absente: true }> {
  const { data, error } = await supabase.from("fiches_vente").select("*").eq("creator_id", creatorId).maybeSingle();
  if (tableAbsente(error)) return { absente: true };
  if (error) return null;
  return { contenu: lireFiche(data?.contenu), version: data?.version ?? 0, maj_par: data?.maj_par ?? null, maj_le: data?.maj_le ?? null };
}

/** `version` 0 : le dossier n'existe pas encore. null : écrit entre-temps par quelqu'un d'autre, ou refusé. */
export async function ecrireFicheVente(creatorId: string, version: number, contenu: FicheVente): Promise<number | null> {
  const maj_par = await myDisplayName();
  const t = supabase.from("fiches_vente");
  const { data, error } = version
    ? await t.update({ contenu, maj_par }).eq("creator_id", creatorId).eq("version", version).select("version")
    : await t.insert({ creator_id: creatorId, contenu, maj_par }).select("version");
  return error || !data?.length ? null : (data[0].version as number);
}

// ── Images et vidéos ─────────────────────────────────────────────────────────

const VIDEO_MAX = 50 * 1024 * 1024;
/** Dépose une image (réduite à 2 000 px, sans ses données cachées) ou une vidéo MP4. Renvoie l'adresse, ou la raison du refus. */
export async function deposerMedia(fichier: File, genre: "image" | "video"): Promise<{ url: string } | { refus: string }> {
  let corps: Blob = fichier;
  if (genre === "video") {
    if (fichier.type !== "video/mp4") return { refus: "Une vidéo MP4 seulement" };
    if (fichier.size > VIDEO_MAX) return { refus: "Vidéo trop lourde (50 Mo au plus)" };
  } else {
    // Toujours réencodée : l'original d'un téléphone porte le lieu de la photo, et la page est publique.
    try {
      corps = await downscaleImage(fichier, 2000, "image/jpeg", 0.86);
    } catch {
      return { refus: "Image illisible, essaie en JPEG" };
    }
  }
  const chemin = `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}.${genre === "video" ? "mp4" : "jpg"}`;
  const { error } = await supabase.storage.from(BUCKET_PAGES).upload(chemin, corps, { upsert: false, cacheControl: "31536000", contentType: genre === "video" ? "video/mp4" : "image/jpeg" });
  if (error) return { refus: "L'envoi a échoué, réessaie" };
  return { url: supabase.storage.from(BUCKET_PAGES).getPublicUrl(chemin).data.publicUrl };
}
