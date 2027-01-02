// ============================================================================
// _shared/sauvegardeAgentDb.ts : la mémoire d'Alfred dans le stockage privé `backups` (règles et noms :
// sauvegardeAgent.ts). Écrite par son programme (alfred-pont), relue par lire_sauvegarde (ttp-mcp).
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { enBase64 } from "./piecesJointes.ts";
import {
  archivesAEffacer, archiveSure, autreMac, BUCKET, CHEMIN_DERNIERE, CHEMIN_ETAT, cheminArchive, cheminJour, DOSSIER_ARCHIVES, DOSSIER_JOURS, fiches, joursAEffacer, jourSur, lireMemoire, MEMOIRE_MAX,
  memoireMaigre, PAQUET_MAX, vieuxJours, type EtatSauvegarde, type Memoire,
} from "./sauvegardeAgent.ts";

const jourParis = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });

/** Ouvre un paquet compressé, sans jamais dépasser `max` une fois ouvert. */
export async function ouvrir(octets: Uint8Array, max = MEMOIRE_MAX): Promise<string> {
  const flux = new Blob([octets as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
  const lecteur = new TextDecoder();
  let texte = "", total = 0;
  for (let m = await flux.read(); !m.done; m = await flux.read()) {
    total += m.value.length;
    if (total > max) throw new Error("paquet trop gros une fois ouvert");
    texte += lecteur.decode(m.value, { stream: true });
  }
  return texte + lecteur.decode();
}
/** Le fichier, null s'il n'existe pas ; une panne du stockage est une erreur, jamais « rien ». */
async function telecharger(sb: SupabaseClient, chemin: string): Promise<Uint8Array | null> {
  const { data, error } = await sb.storage.from(BUCKET).download(chemin);
  if (data) return new Uint8Array(await data.arrayBuffer());
  const statut = Number((error as { status?: number; originalError?: { status?: number } } | null)?.status ?? (error as { originalError?: { status?: number } } | null)?.originalError?.status ?? 0);
  if (!error || statut === 400 || statut === 404 || /not.?found/i.test(error.message)) return null;
  throw new Error(`stockage : ${error.message}`);
}
async function ranger(sb: SupabaseClient, chemin: string, corps: Uint8Array | string, type: string): Promise<void> {
  const { error } = await sb.storage.from(BUCKET).upload(chemin, new Blob([corps as BlobPart], { type }), { upsert: true, contentType: type });
  if (error) throw new Error(`stockage : ${error.message}`);
}
async function noms(sb: SupabaseClient, dossier: string): Promise<string[]> {
  const { data } = await sb.storage.from(BUCKET).list(dossier, { limit: 1000 });
  return ((data ?? []) as { name: string }[]).map((f) => f.name);
}
const octetsDe = (paquet: unknown): Uint8Array | null => {
  const b64 = typeof paquet === "string" ? paquet : "";
  if (!b64 || b64.length > (PAQUET_MAX * 4) / 3 || !/^[A-Za-z0-9+/]+=*$/.test(b64)) return null;
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
};

export async function lireEtat(sb: SupabaseClient): Promise<EtatSauvegarde | null> {
  const o = await telecharger(sb, CHEMIN_ETAT);
  try {
    return o ? (JSON.parse(new TextDecoder().decode(o)) as EtatSauvegarde) : null;
  } catch {
    return null;
  }
}
/** La mémoire sauvegardée : la dernière, ou celle d'un jour. null : pas de copie. */
export async function lireCopie(sb: SupabaseClient, jour?: string): Promise<Memoire | null> {
  const o = await telecharger(sb, jour ? cheminJour(jour) : CHEMIN_DERNIERE);
  if (!o) return null;
  const lu = lireMemoire(await ouvrir(o));
  if ("erreur" in lu) throw new Error(lu.erreur);
  return lu.memoire;
}
export const joursGardes = async (sb: SupabaseClient): Promise<string[]> => (await noms(sb, DOSSIER_JOURS)).map((n) => n.slice(0, 10)).filter(jourSur).sort().reverse();
export const archivesGardees = async (sb: SupabaseClient): Promise<string[]> => (await noms(sb, DOSSIER_ARCHIVES)).map((n) => n.replace(/\.gz$/, "")).filter(archiveSure).sort().reverse();
export async function lireArchive(sb: SupabaseClient, nom: string): Promise<string | null> {
  const o = archiveSure(nom) ? await telecharger(sb, cheminArchive(nom)) : null;
  return o ? await ouvrir(o) : null;
}

/** Un dépôt du Mac : contrôlé, puis rangé (la dernière, et celle du jour). `reprendre` : ce Mac doit d'abord la relire. */
export async function deposer(sb: SupabaseClient, x: { paquet?: unknown; vu?: unknown; repris?: unknown }): Promise<{ ok: true; le: string; octets: number } | { reprendre: true } | { error: string }> {
  const octets = octetsDe(x.paquet);
  if (!octets) return { error: "paquet absent ou trop lourd" };
  const lu = lireMemoire(await ouvrir(octets).catch(() => ""));
  if ("erreur" in lu) return { error: lu.erreur };
  const m = lu.memoire;
  const avant = await lireEtat(sb);
  if (autreMac(avant, m.machine, x.vu) || (x.repris !== true && memoireMaigre(avant, fiches(m.fichiers).length))) return { reprendre: true };
  const jour = jourParis();
  await ranger(sb, cheminJour(jour), octets, "application/gzip");
  await ranger(sb, CHEMIN_DERNIERE, octets, "application/gzip");
  const etat: EtatSauvegarde = { le: m.le, machine: m.machine, mac: m.mac, fichiers: fiches(m.fichiers).length, octets: octets.length, reglages: m.reglages };
  await ranger(sb, CHEMIN_ETAT, JSON.stringify(etat), "application/json");
  // Le ménage, à la première sauvegarde du jour ; un raté ne compte pas.
  if (avant?.le?.slice(0, 10) !== m.le.slice(0, 10)) await menage(sb, jour).catch((e) => console.warn("sauvegarde menage", (e as Error).message));
  return { ok: true, le: m.le, octets: octets.length };
}
async function menage(sb: SupabaseClient, jour: string): Promise<void> {
  const aRetirer = [
    ...joursAEffacer((await joursGardes(sb)), jour).map(cheminJour),
    ...archivesAEffacer(await noms(sb, DOSSIER_ARCHIVES), jour).map((n) => `${DOSSIER_ARCHIVES}/${n}`),
  ];
  // Les copies de l'ancien outil (treize fichiers chaque soir, avant le 2 janvier 2027) partent à leur tour au bout de 30 jours.
  const anciens = await noms(sb, "alfred/historique");
  for (const j of vieuxJours(anciens, jour).slice(0, 10)) aRetirer.push(...(await noms(sb, `alfred/historique/${j}`)).map((n) => `alfred/historique/${j}/${n}`));
  if (!anciens.length) aRetirer.push(...(await noms(sb, "alfred/dernier")).map((n) => `alfred/dernier/${n}`));
  if (aRetirer.length) await sb.storage.from(BUCKET).remove(aRetirer);
}
/** Le paquet tel quel, pour le remettre en place sur un Mac. */
export async function reprendre(sb: SupabaseClient, jour?: unknown): Promise<{ paquet: string } | { vide: true } | { error: string }> {
  const o = await telecharger(sb, jourSur(jour) ? cheminJour(jour) : CHEMIN_DERNIERE);
  return o ? { paquet: enBase64(o.buffer as ArrayBuffer) } : jour ? { error: "pas de copie ce jour là" } : { vide: true };
}
export async function archiver(sb: SupabaseClient, nom: unknown, paquet: unknown): Promise<{ ok: true } | { error: string }> {
  const octets = octetsDe(paquet);
  if (!archiveSure(nom) || !octets) return { error: "archive refusée" };
  await ranger(sb, cheminArchive(nom), octets, "application/gzip");
  return { ok: true };
}
