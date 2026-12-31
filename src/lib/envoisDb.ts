import { useCallback, useEffect, useState } from "react";
import { base64EnFichier } from "./fichierNavigateur";
import { derniersEnvois, jetonsDuMail, type Envoi } from "./envois";
import type { OutAttachment } from "./mailSend";
import { chargerPdfJs } from "./pdfJs";
import { supabase } from "./supabase";
import { myDisplayName } from "./team";
import { useLiveKey } from "./useLive";
import { getCache, setCache } from "./viewCache";
import { envoiArgent, lienEnvoi, lireJeton } from "../../supabase/functions/_shared/envoi.ts";

/*
 * Les documents envoyés par lien : préparer un lien, noter qu'il est parti, lire où il en est (règles : envois.ts).
 * Table `envois`, fonction `envoi`, page /recu/. Table ou fonction pas encore en ligne, réseau coupé, PDF trop
 * lourd : `preparerEnvoi` rend null et le mail part sans lien, comme avant.
 */

const COLONNES = "id, jeton, type, titre, ref, marque, createur, objet_id, vers, destinataire, nom_attendu, langue, chemin, envoye_le, recu_le, recu_par, relance_le, ferme_le, expire_le";
const JOUR = 86_400_000;
const auPlus = <T,>(ms: number, p: Promise<T>): Promise<T | null> => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);

let pret: { ok: boolean; vu: number } | null = null;
/** La page qu'ouvrira la marque répond-elle ? Un lien mort ne part jamais dans un mail. */
export async function envoisPrets(): Promise<boolean> {
  if (pret && Date.now() - pret.vu < (pret.ok ? 10 : 1) * 60_000) return pret.ok;
  const r = await auPlus(5000, supabase.functions.invoke("envoi?ping=1", { method: "GET" })).catch(() => null);
  pret = { ok: (r?.data as { ok?: boolean } | null)?.ok === true, vu: Date.now() };
  return pret.ok;
}

/** La première page en image : ce que la marque voit avant d'ouvrir. */
async function premierePage(pdf: File): Promise<Blob | null> {
  const pdfjs = await chargerPdfJs();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await pdf.arrayBuffer()) }).promise;
  try {
    const page = await doc.getPage(1);
    const v = page.getViewport({ scale: 900 / page.getViewport({ scale: 1 }).width });
    const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(v.width), height: Math.round(v.height) });
    await page.render({ canvasContext: canvas.getContext("2d")!, viewport: v }).promise;
    return await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.82));
  } finally {
    void doc.loadingTask.destroy();
  }
}

export type NouvelEnvoi = Pick<Envoi, "type" | "titre"> & Partial<Pick<Envoi, "ref" | "marque" | "createur" | "objet_id" | "vers" | "destinataire" | "nom_attendu" | "langue">> & {
  /** Le PDF n'a pas pu changer (facture émise, relance) : son lien déjà parti sert encore. */
  reprendre?: boolean;
};

async function preparer({ reprendre, ...d }: NouvelEnvoi, piece: OutAttachment): Promise<Envoi | null> {
  if (!(await envoisPrets())) return null;
  if (reprendre && d.objet_id) {
    const { data } = await supabase.from("envois").select(COLONNES).eq("type", d.type).eq("objet_id", d.objet_id).eq("titre", d.titre).eq("vers", d.vers ?? "marque")
      .is("ferme_le", null).gt("expire_le", new Date(Date.now() + 14 * JOUR).toISOString()).order("created_at", { ascending: false }).limit(1);
    const deja = (data as Envoi[] | null)?.[0];
    if (deja) return deja;
  }
  const pdf = base64EnFichier(piece.contentBase64, "document.pdf", "application/pdf");
  const id = crypto.randomUUID(), dossier = envoiArgent(d.type) ? "argent" : "doc", depot = supabase.storage.from("envois");
  const image = await premierePage(pdf).catch(() => null);
  const [f, i] = await Promise.all([
    depot.upload(`${dossier}/${id}.pdf`, pdf, { contentType: "application/pdf" }),
    image ? depot.upload(`${dossier}/${id}.jpg`, image, { contentType: "image/jpeg" }) : Promise.resolve(null),
  ]);
  if (f.error) return null;
  const { data, error } = await supabase.from("envois").insert({
    ...d, titre: d.titre.slice(0, 160), expediteur: (await myDisplayName().catch(() => "")).slice(0, 60) || "TTP Creators",
    chemin: `${dossier}/${id}.pdf`, apercu: i && !i.error ? `${dossier}/${id}.jpg` : null,
  }).select(COLONNES).single();
  return error || !lireJeton((data as Envoi).jeton) ? null : (data as Envoi);
}

/** Le lien d'un document, prêt à partir. null : on l'envoie sans lien. */
export function preparerEnvoi(d: NouvelEnvoi, piece: OutAttachment | null): Promise<Envoi | null> {
  if (!piece || piece.mimeType !== "application/pdf") return Promise.resolve(null);
  return auPlus(20_000, preparer(d, piece)).catch(() => null);
}

/** Un mail vient de partir : ses liens passent « Envoyé », ou « relancé » s'ils l'étaient déjà. */
export async function noterEnvois(html: string, a: string): Promise<void> {
  const jetons = jetonsDuMail(html);
  for (const jeton of jetons) {
    const le = new Date().toISOString();
    const { data, error } = await supabase.from("envois").update({ envoye_le: le, destinataire: a.slice(0, 320) }).eq("jeton", jeton).is("envoye_le", null).select("id");
    if (!error && !data?.length) await supabase.from("envois").update({ relance_le: le }).eq("jeton", jeton);
  }
}

/** « Copier le lien » : il part par WhatsApp ou ailleurs, l'app le compte envoyé. À appeler dans le clic. */
export async function copierLienEnvoi(e: Envoi): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(lienEnvoi(e, e.jeton));
  } catch {
    return false;
  }
  if (!e.envoye_le) await supabase.from("envois").update({ envoye_le: new Date().toISOString() }).eq("id", e.id).is("envoye_le", null);
  return true;
}

export const fermerEnvoi = async (id: string, ferme: boolean): Promise<boolean> =>
  !(await supabase.from("envois").update({ ferme_le: ferme ? new Date().toISOString() : null }).eq("id", id)).error;

/** L'adresse du PDF envoyé, pour le relire. */
export async function adresseEnvoi(e: Envoi): Promise<string | null> {
  return (await supabase.storage.from("envois").createSignedUrl(e.chemin, 3600)).data?.signedUrl ?? null;
}

export type LectureEnvois = { etat: "lecture" | "absente" | "erreur" | "ok"; envois: Envoi[]; relire: () => void };
/** Les documents partis, le plus récent d'abord. Une lecture ratée garde ce qui est déjà affiché. */
export function useEnvois(): LectureEnvois {
  const [lu, setLu] = useState<Omit<LectureEnvois, "relire">>(() => {
    const l = getCache<Envoi[]>("envois");
    return { etat: l ? "ok" : "lecture", envois: l ?? [] };
  });
  const [tour, setTour] = useState(0);
  const live = useLiveKey();
  useEffect(() => {
    let vif = true;
    void supabase.from("envois").select(COLONNES).not("envoye_le", "is", null).order("envoye_le", { ascending: false }).limit(1000).then(({ data, error }) => {
      if (!vif) return;
      if (error) return setLu((x) => (x.etat === "ok" ? x : { etat: /42P01|PGRST205/.test(error.code ?? "") ? "absente" : "erreur", envois: [] }));
      const envois = derniersEnvois((data as Envoi[] | null) ?? []);
      setCache("envois", envois);
      setLu({ etat: "ok", envois });
    });
    return () => {
      vif = false;
    };
  }, [live, tour]);
  return { ...lu, relire: useCallback(() => setTour((n) => n + 1), []) };
}
