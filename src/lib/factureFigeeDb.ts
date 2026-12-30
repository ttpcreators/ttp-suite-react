import { supabase } from "./supabase";
import { loadAvoirs } from "./avoir";
import { cheminPdf, docAvoir, docFigee, nomPdf, type DocEmis, type FactureFigee } from "./factureFigee";
import type { AvoirContenu } from "./factureHtml";
import { copierDansDrive } from "./driveDb";
import { base64EnFichier } from "./fichierNavigateur";
import { dejaEmise } from "../../supabase/functions/_shared/factureNumero.ts";

/*
 * Factures figées : lecture des copies, copie à l'émission, PDF rangé (supabase/sql/2026-12-30-factures-figees.sql).
 * Avant ce SQL, tout rend null et la page Facturation marche comme avant. Réservé aux fondateurs.
 */

/** Copies des factures émises, par facture ; null si la lecture échoue (ou avant le SQL). */
export async function loadFigees(): Promise<Record<string, FactureFigee> | null> {
  try {
    const { data, error } = await supabase.from("factures_figees").select("*").order("figee_at", { ascending: false });
    return error ? null : Object.fromEntries(((data as FactureFigee[] | null) ?? []).map((f) => [f.invoice_id, f]));
  } catch {
    return null;
  }
}

/** Fige une facture émise. null : pas encore possible (SQL pas lancé, facture à compléter, réseau) ; le rattrapage la reprendra. */
export async function figerFacture(id: string): Promise<FactureFigee | null> {
  try {
    const { data, error } = await supabase.rpc("facture_figer", { p_invoice: id });
    if (error) {
      if (error.code !== "PGRST202") console.warn("[factures] figer", error.message);
      return null;
    }
    const f = (Array.isArray(data) ? data[0] : data) as FactureFigee | null;
    return f?.invoice_id ? f : null;
  } catch {
    return null;
  }
}

/** Cette facture a-t-elle sa copie figée ? null : lecture impossible. Avant le SQL : non. */
export async function estFigee(id: string): Promise<boolean | null> {
  const { data, error } = await supabase.from("factures_figees").select("invoice_id").eq("invoice_id", id).maybeSingle();
  return error ? (["PGRST205", "42P01"].includes(error.code) ? false : null) : !!data;
}

/** Un PDF à la fois, et jamais deux fois le même en même temps (émission et rattrapage). Le numéro compte : corrigé, le PDF est refait. */
const enCours = new Map<string, Promise<string | null>>();
let file: Promise<unknown> = Promise.resolve();

/**
 * Fabrique le PDF d'une facture figée ou d'un avoir et le range pour toujours (stockage, dossier factures/),
 * puis l'envoie dans Drive. Rend son chemin, ou null : réessayé au prochain rattrapage.
 */
export function rangerPdf(d: DocEmis): Promise<string | null> {
  const cle = `${d.id} ${d.ref}`;
  const deja = enCours.get(cle);
  if (deja) return deja;
  const p = file.then(() => fabriquerEtRanger(d)).catch((e) => {
    console.warn("[factures] pdf", d.ref, e instanceof Error ? e.message : e);
    return null;
  }).finally(() => enCours.delete(cle));
  file = p;
  enCours.set(cle, p);
  return p;
}

async function fabriquerEtRanger(d: DocEmis): Promise<string | null> {
  const { htmlToPdfAttachment } = await import("./htmlPdf");
  const pdf = await htmlToPdfAttachment(d.html);
  const chemin = cheminPdf(d);
  const envoi = await supabase.storage.from("documents").upload(chemin, base64EnFichier(pdf.contentBase64, pdf.filename, pdf.mimeType), { upsert: false, contentType: "application/pdf" });
  // Déjà déposé (autre poste, ou essai précédent coupé avant la ligne suivante) : on le retient.
  if (envoi.error && !/exist|duplicate/i.test(envoi.error.message)) throw new Error(envoi.error.message);
  const { data, error } = await supabase.rpc("facture_pdf", { p_id: d.id, p_path: chemin });
  if (error) throw new Error(error.message);
  copierDansDrive(chemin);
  return typeof data === "string" ? data : null;
}

/** Le PDF rangé d'un document émis (rangé à l'instant s'il manquait) ; null : l'appelant refait le document. */
export async function lirePdf(d: DocEmis): Promise<File | null> {
  try {
    const chemin = d.chemin ?? (d.chemin === null ? await rangerPdf(d) : null);
    if (!chemin) return null;
    const { data, error } = await supabase.storage.from("documents").download(chemin);
    return error || !data?.size ? null : new File([data], nomPdf(d.html), { type: "application/pdf" });
  } catch {
    return null;
  }
}

/** Factures et avoirs dont le PDF est rangé, pour la page Documents. Vide pour un membre (règle de la base) et avant le SQL. */
export async function documentsEmis(): Promise<{ id: string; nom: string; createur: string; chemin: string; jour: string }[]> {
  const [figees, avoirs] = await Promise.all([loadFigees(), loadAvoirs<AvoirContenu>()]);
  const range = (d: DocEmis, createur: string | null) => (d.chemin ? [{ id: d.id, nom: nomPdf(d.html), createur: createur ?? "", chemin: d.chemin, jour: d.jour }] : []);
  return [...Object.values(figees ?? {}).flatMap((f) => range(docFigee(f), f.contenu.creator)), ...(avoirs ?? []).flatMap((a) => range(docAvoir(a), a.contenu.creator))];
}

let rattrape = false;
const attendre = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/**
 * Rattrapage, une fois par ouverture de l'app : une facture émise ailleurs (Alfred, ancienne app iPhone) est
 * figée, puis les PDF qui manquent sont fabriqués un par un. Une facture vue émise n'est figée qu'une minute
 * après : qui vient de l'émettre a le temps de finir d'écrire ses lignes.
 */
export async function rattraperFactures(pause = 60_000): Promise<void> {
  if (rattrape) return;
  rattrape = true;
  const { data } = await supabase.from("invoices").select("id, ref, status");
  const emises = ((data as { id: string; ref: string | null; status: string | null }[] | null) ?? []).filter(dejaEmise);
  if (!emises.length) return;
  await attendre(pause);
  const figees = await loadFigees();
  if (!figees) return;
  for (const f of emises) {
    const g = figees[f.id] ?? (await figerFacture(f.id));
    if (g && !g.pdf_path) await rangerPdf(docFigee(g));
  }
  for (const a of (await loadAvoirs<AvoirContenu>()) ?? []) {
    if (a.pdf_path === null) await rangerPdf(docAvoir(a));
  }
}
