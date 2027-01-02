import { useEffect, useSyncExternalStore } from "react";
import { COPIE_FICHIERS_KEY, pdfDuContrat } from "../../supabase/functions/_shared/copieFichiers.ts";
import { getAppState } from "./appState";
import { contratsSansPdf } from "./contractRegistry";
import { base64EnFichier } from "./fichierNavigateur";
import { supabase } from "./supabase";
import { readIsFounder } from "./useFounder";
import { useLiveKey } from "./useLive";

/*
 * L'app et le Google Drive de l'agence : une facture émise et un contrat signé y partent tout de suite
 * (fonction copie-fichiers ; le reste, chaque nuit), et « Voir dans Drive » mène au fichier. Tant que la
 * copie n'est pas en service (sql/2026-12-29-copie-fichiers.sql), rien n'est appelé et rien ne s'affiche.
 */

type Drive = { /** Chemin ou document → identifiant dans Drive. */ liens: Record<string, string>; /** Le dossier de l'app. */ dossier: string };
const VIDE: Drive = { liens: {}, dossier: "" };
let drive = VIDE;
let luLe = 0;
const abonnes = new Set<() => void>();
const poser = (d: Drive) => {
  drive = d;
  for (const f of abonnes) f();
};

/** Le dossier que l'app a créé dans Drive ; "" tant que la copie n'a jamais tourné. */
async function dossierDrive(): Promise<string> {
  const etat = (await getAppState())[COPIE_FICHIERS_KEY] as { dossier?: unknown } | null | undefined;
  const id = etat && typeof etat === "object" ? etat.dossier : "";
  return typeof id === "string" && /^[A-Za-z0-9_-]{10,}$/.test(id) ? id : "";
}

async function charger(frais = false): Promise<void> {
  if (!frais && Date.now() - luLe < 60_000) return;
  luLe = Date.now();
  try {
    if (!(await readIsFounder())) return poser(VIDE);
    const dossier = await dossierDrive();
    if (!dossier) return;
    const { data, error } = await supabase.rpc("liens_drive");
    if (!error) poser({ dossier, liens: data && typeof data === "object" ? (data as Record<string, string>) : {} });
  } catch {
    /* hors ligne : les liens déjà lus restent */
  }
}

/** Où sont les fichiers de l'app dans Drive (fondateurs). `lien` prend le premier qui y est ; "" sinon. */
export function useDrive(): { lien: (...cles: (string | null | undefined)[]) => string; dossier: string } {
  const d = useSyncExternalStore((f) => (abonnes.add(f), () => void abonnes.delete(f)), () => drive);
  const live = useLiveKey();
  useEffect(() => void charger(), [live]);
  return {
    lien: (...cles) => {
      const id = cles.map((c) => (c ? d.liens[c] : "")).find(Boolean);
      return id ? `https://drive.google.com/file/d/${encodeURIComponent(id)}/view` : "";
    },
    dossier: d.dossier ? `https://drive.google.com/drive/folders/${d.dossier}` : "",
  };
}

/** Un fichier à la fois : deux copies en même temps créeraient deux dossiers du même nom. */
let file: Promise<unknown> = Promise.resolve();

/** Ce fichier part dans Drive maintenant. Un échec ne dérange personne : la copie de nuit le reprend. */
export function copierDansDrive(chemin: string | null | undefined): void {
  if (!chemin || /\.html?$/i.test(chemin)) return;
  file = file
    .then(async () => {
      if (!(await dossierDrive())) return;
      const { data } = await supabase.functions.invoke("copie-fichiers", { body: { chemin }, timeout: 120_000 });
      if ((data as { ok?: boolean } | null)?.ok) await charger(true);
    })
    .catch(() => {});
}

let rattrapage: Promise<void> | null = null;
/**
 * Les contrats marqués signés sans PDF (signés sur papier, ou avant le circuit) : le PDF de leur texte est
 * fabriqué une seule fois, rangé à part et envoyé dans Drive, « (non signé) » dans son nom. Rien ne change
 * dans l'app ni chez le créateur.
 */
export function rattraperContrats(): Promise<void> {
  rattrapage ??= (async () => {
    if (!(await dossierDrive())) return;
    const s = await getAppState();
    const sans = contratsSansPdf(s["brandContractHistory"], s["contractHistory"]);
    if (!sans.length) return;
    const seau = supabase.storage.from("documents");
    for (const c of sans) {
      const chemin = pdfDuContrat(c.id);
      // `search` cherche le DÉBUT du nom : « .pdf » ne trouvait jamais rien, et chaque ouverture de l'app
      // refabriquait tous les PDF pour un dépôt refusé (125 en une journée, 2 janv. 2027).
      const { data: ranges } = await seau.list("contracts", { limit: 100, search: c.id });
      if (!ranges || ranges.some((f) => `contracts/${f.name}` === chemin)) continue;
      // Une représentation est relue telle qu'elle a été enregistrée : les modèles ont pu changer depuis.
      const html = c.path ? await (await seau.download(c.path)).data?.text() : c.html;
      if (!html) continue;
      const pdf = await (await import("./htmlPdf")).htmlToPdfAttachment(html);
      const { error } = await seau.upload(chemin, base64EnFichier(pdf.contentBase64, pdf.filename, pdf.mimeType), { upsert: false, contentType: "application/pdf" });
      if (!error) copierDansDrive(chemin);
    }
  })()
    .catch((e) => console.warn("[contrats] pdf pour Drive", e instanceof Error ? e.message : e))
    .finally(() => (rattrapage = null));
  return rattrapage;
}
