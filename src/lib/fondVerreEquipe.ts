import { useEffect } from "react";
import { supabase, SUPABASE_URL } from "@/lib/supabase";
import { updateAppStateKey, useAppState, type AppState } from "@/lib/appState";
import { syncVerreBar } from "@/lib/accent";
import { CLE_FOND_VERRE, CLE_LOCALE_FOND, FLOU_MAX, VOILE_MAX, barreDe, flouPourVerre, fondVerreValide, recadrage1610, voilePhoto, type FondVerre } from "@/lib/fondVerre";

/**
 * Photo de fond du thème Verre, côté app : lue dans le réglage d'équipe, posée sur la page,
 * et préparée dans le navigateur quand quelqu'un en choisit une autre (Paramètres →
 * Apparence). Les calculs (recadrage, flou, lisibilité) sont dans fondVerre.ts.
 *
 * Le choix du thème reste propre à chaque appareil ; la photo, elle, vaut pour toute l'agence.
 */

/** La photo de l'équipe écrite dans le blob agence, ou null (photo d'origine). */
export const fondVerreDe = (s: AppState): FondVerre | null => fondVerreValide(s[CLE_FOND_VERRE], SUPABASE_URL);

/** Dernière photo posée par ce module ("" = celle d'origine) : on ne repose pas la même. */
let posee: string | undefined;

/**
 * Pose la photo sur la page (null = celle d'origine) et en garde une copie sur l'appareil :
 * index.html la reprend au prochain lancement, avant même que le réglage soit relu.
 * `fond` sort toujours de `fondVerreValide` : ses valeurs vont telles quelles dans le style.
 */
export function poserFondVerre(fond: FondVerre | null): void {
  const texte = fond ? JSON.stringify(fond) : "";
  if (texte === posee) return;
  posee = texte;
  const style = document.documentElement.style;
  if (fond) {
    style.setProperty("--fond-net-choisi", `url("${fond.net}")`);
    style.setProperty("--fond-flou-choisi", `url("${fond.flou}")`);
    style.setProperty("--voile-choisi", String(fond.voile ?? VOILE_MAX));
  } else {
    style.removeProperty("--fond-net-choisi");
    style.removeProperty("--fond-flou-choisi");
    style.removeProperty("--voile-choisi");
  }
  try {
    if (fond) localStorage.setItem(CLE_LOCALE_FOND, texte);
    else localStorage.removeItem(CLE_LOCALE_FOND);
  } catch {
    /* stockage indispo : la photo vaut pour cette session */
  }
  syncVerreBar();
}

type Lu = { lu: boolean; fond: FondVerre | null };
// Bloc vide : lecture partie avant la session. On ne sait rien, la copie de l'appareil reste.
const lire = (s: AppState): Lu => ({ lu: Object.keys(s).length > 0, fond: fondVerreDe(s) });

/**
 * À monter une fois dans l'app : ce poste suit le réglage de l'équipe, y compris quand un
 * collègue change la photo. `actif` : compte de l'agence (les autres gardent la photo d'origine).
 */
export function useFondVerre(actif: boolean): void {
  const { data } = useAppState<Lu>(lire);
  useEffect(() => {
    if (actif && data?.lu) poserFondVerre(data.fond);
  }, [actif, data]);
}

/** Largeur de la photo nette : elle ne se voit qu'entre les vitres, pas besoin de plus. */
const NET_MAX = 1920;
/**
 * Taille de la photo floutée. Petite exprès : elle est écrite dans le réglage d'équipe, que
 * tous les postes relisent souvent. Agrandie à l'écran, elle donne le même rendu qu'en
 * 640 × 400 (mesuré : 3 niveaux d'écart sur 255 au plus), le flou ne laissant aucun détail.
 */
const FLOU_L = 320;
const FLOU_H = 200;
/** Sous une image à fond transparent : le fond sombre du thème. */
const FOND_SOMBRE = "#1d2123";

function charger(fichier: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const adresse = URL.createObjectURL(fichier);
    img.onload = () => resolve(img);
    img.onerror = () => {
      URL.revokeObjectURL(adresse);
      reject(new Error("illisible"));
    };
    img.src = adresse;
  });
}

function toile(l: number, h: number): { toile: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(l));
  c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("toile");
  ctx.imageSmoothingQuality = "high";
  return { toile: c, ctx };
}

const enBlob = (c: HTMLCanvasElement, type: string, qualite: number) =>
  new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("encodage"))), type, qualite));

/** La photo floutée en texte (data:), assez légère pour vivre dans le réglage d'équipe. */
function enTexte(c: HTMLCanvasElement): string {
  for (const qualite of [0.86, 0.72, 0.58]) {
    let texte = c.toDataURL("image/webp", qualite);
    // Safari n'écrit pas le WebP : il rend un PNG à la place. JPEG alors, un peu moins compressé.
    if (!texte.startsWith("data:image/webp;")) texte = c.toDataURL("image/jpeg", qualite + 0.06);
    if (texte.length <= FLOU_MAX) return texte;
  }
  throw new Error("flou trop lourd");
}

type PhotoPrete = { net: Blob; ext: "webp" | "jpg"; flou: string; barre: string; voile: number };

/**
 * Prépare une photo dans le navigateur : recadrée en 16:10, une copie nette (le fond de la
 * fenêtre) et une petite copie floutée, réglée pour que le texte reste lisible dessus.
 */
export async function preparerFondVerre(fichier: Blob): Promise<PhotoPrete> {
  const img = await charger(fichier);
  try {
    if (!img.naturalWidth || !img.naturalHeight) throw new Error("illisible");
    const cadre = recadrage1610(img.naturalWidth, img.naturalHeight);
    const echelle = Math.min(1, NET_MAX / cadre.l);
    const nette = toile(cadre.l * echelle, cadre.h * echelle);
    nette.ctx.fillStyle = FOND_SOMBRE;
    nette.ctx.fillRect(0, 0, nette.toile.width, nette.toile.height);
    nette.ctx.drawImage(img, cadre.x, cadre.y, cadre.l, cadre.h, 0, 0, nette.toile.width, nette.toile.height);
    let net = await enBlob(nette.toile, "image/webp", 0.82);
    let ext: PhotoPrete["ext"] = "webp";
    if (net.type !== "image/webp") {
      net = await enBlob(nette.toile, "image/jpeg", 0.86);
      ext = "jpg";
    }

    const petite = toile(FLOU_L, FLOU_H);
    petite.ctx.drawImage(nette.toile, 0, 0, FLOU_L, FLOU_H);
    const image = petite.ctx.getImageData(0, 0, FLOU_L, FLOU_H);
    const voile = voilePhoto(image.data);
    const { pixels } = flouPourVerre(image.data, FLOU_L, FLOU_H);
    image.data.set(pixels);
    petite.ctx.putImageData(image, 0, 0);
    return { net, ext, flou: enTexte(petite.toile), barre: barreDe(pixels, FLOU_L, FLOU_H), voile };
  } finally {
    URL.revokeObjectURL(img.src);
  }
}

/** « illisible » : le navigateur ne sait pas lire ce fichier ; « envoi » : la photo n'est pas partie. */
export type IssueFond = { etat: "ok"; fond: FondVerre | null } | { etat: "illisible" | "envoi" | "erreur" };

async function enregistrer(fond: FondVerre | null): Promise<IssueFond> {
  const r = await updateAppStateKey<FondVerre | null>(CLE_FOND_VERRE, () => fond);
  if (r.etat !== "ok") return { etat: "erreur" };
  poserFondVerre(fond);
  return { etat: "ok", fond };
}

/** Change la photo du Verre pour toute l'agence. */
export async function changerFondVerre(fichier: Blob): Promise<IssueFond> {
  let prete: PhotoPrete;
  try {
    prete = await preparerFondVerre(fichier);
  } catch {
    return { etat: "illisible" };
  }
  // Un nom neuf à chaque photo : rien n'est écrasé dans « avatars » (pas de droit de
  // remplacer), et l'adresse peut rester en cache très longtemps. Les anciennes photos
  // restent dans le stockage, comme les anciens avatars.
  const v = Date.now();
  const chemin = `verre/${v}.${prete.ext}`;
  try {
    const { error } = await supabase.storage
      .from("avatars")
      .upload(chemin, prete.net, { upsert: false, cacheControl: "31536000", contentType: prete.ext === "webp" ? "image/webp" : "image/jpeg" });
    if (error) return { etat: "envoi" };
  } catch {
    return { etat: "envoi" };
  }
  const net = supabase.storage.from("avatars").getPublicUrl(chemin).data.publicUrl;
  const fond = fondVerreValide({ v, net, flou: prete.flou, barre: prete.barre, voile: prete.voile }, SUPABASE_URL);
  return fond ? enregistrer(fond) : { etat: "erreur" };
}

/** Rend à toute l'agence la photo d'origine du thème. */
export const remettreFondOrigine = (): Promise<IssueFond> => enregistrer(null);
