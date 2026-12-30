import { dbTrash } from "./trash";
import { supabase } from "@/lib/supabase";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { getAppState, invalidateAppState, listAppStateKey, updateAppStateKey } from "@/lib/appState";
import { decouper, renumeroterContrat } from "@/lib/changerNumero";
import { aRanger, aRefaire, aSignatureAuto, dejaParti, memeContrat, numeroSuivant, refDe, teteRef, type DocSigne, type Rangement, type Suivi } from "@/lib/contratCircuit";
import { findBrandContact, historyOverflow, type BrandContact, type ContractRow, type HistKey } from "@/lib/contractRegistry";
import { memeValeur } from "@/lib/ecritureConditionnelle";
import type { SourcesCoords } from "@/lib/partiesContrat";

/*
 * Écritures de la page d'arrivée Contrats. Toujours PARTIELLES (listAppStateKey) :
 * seule l'entrée touchée est envoyée, les autres contrats ne sont jamais réécrits.
 */

export type Entry = { id: string } & Record<string, unknown>;

async function freshEntry(key: HistKey, id: string): Promise<Entry | null> {
  invalidateAppState();
  const list = (await getAppState())[key];
  if (!Array.isArray(list)) return null;
  const e = list.find((x) => x && typeof x === "object" && (x as Entry).id === id);
  return (e as Entry) ?? null;
}

/** Change des champs d'un contrat (relecture fraîche de SON entrée, puis remplacement sur place). */
export async function patchContrat(key: HistKey, id: string, change: Record<string, unknown>): Promise<boolean> {
  try {
    const cur = await freshEntry(key, id);
    return !!cur && (await listAppStateKey(key, [{ ...cur, ...change, id }]));
  } catch {
    return false;
  }
}

/** Dernier numéro donné par série et par année (« TTP-2026- » → 14), gardé même si le contrat est supprimé. */
export const REFS_KEY = "contractRefs";
/** Compteurs relus du blob, quelle que soit leur forme. */
export const lireCompteurs = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Réserve le numéro suivant : deux postes n'obtiennent jamais le même. null : la base n'a pas répondu. */
export async function reserverRef(tete: string, refs: readonly string[]): Promise<string | null> {
  let n = 0;
  const r = await updateAppStateKey<Record<string, unknown>>(REFS_KEY, (cur) => {
    const c = lireCompteurs(cur);
    n = numeroSuivant(tete, refs, c[tete]);
    return { ...c, [tete]: n };
  });
  return r.etat === "ok" ? refDe(tete, n) : null;
}

/**
 * Corrige le numéro d'un contrat de marque, UGC ou d'apporteur (« Changer le numéro »), sur la fiche et dans
 * le document. Déjà signé par l'agence ou envoyé : il est à signer de nouveau, comme un contrat modifié.
 * Signé par tous : on n'y touche plus. Le compteur suit, pour que ce numéro ne soit jamais redonné.
 */
export async function changerNumeroContrat(id: string, avant: string, nouveau: string): Promise<{ change: Record<string, unknown> } | { erreur: string }> {
  const KEY: HistKey = "brandContractHistory";
  const RATE = { erreur: "Numéro non enregistré, réessaie" };
  try {
    invalidateAppState();
    const lue = (await getAppState())[KEY];
    const liste = (Array.isArray(lue) ? lue : []) as Entry[];
    const cur = liste.find((h) => h?.id === id);
    if (!cur || String(cur.ref ?? "").trim() !== avant.trim()) return { erreur: "Ce contrat a changé sur un autre appareil : recharge la page" };
    if (cur.status === "signed") return { erreur: "Contrat signé par tous : son numéro ne change plus" };
    if (liste.some((h) => h?.id !== id && String(h?.ref ?? "").trim() === nouveau)) return { erreur: `Le ${nouveau} est déjà pris par un autre contrat` };
    const change = { ref: nouveau, html: renumeroterContrat(String(cur.html ?? ""), avant.trim(), nouveau), ...(dejaParti(cur) ? aRefaire : {}) };
    const d = decouper(nouveau);
    if (d) {
      const tete = `${d.tete}${d.annee}-`;
      // Dernier numéro donné : le plus grand de la série, l'ancien compris.
      const dernier = (c: Record<string, unknown>) => Math.max(numeroSuivant(tete, [...liste.map((h) => String(h?.ref ?? "")), nouveau], c[tete]) - 1, 0);
      const r = await updateAppStateKey<Record<string, unknown>>(REFS_KEY, (c) => ({ ...lireCompteurs(c), [tete]: dernier(lireCompteurs(c)) }));
      if (r.etat !== "ok") return RATE;
    }
    return (await listAppStateKey(KEY, [{ ...cur, ...change, id }])) ? { change } : RATE;
  } catch {
    return RATE;
  }
}

/** Ce que ranger ferait de ce formulaire : rien, remplacer le contrat qu'il modifie, ou en faire un nouveau. */
export const rangementDe = (avant: Entry | undefined, form: unknown, html: (ref: string) => string): Rangement =>
  aRanger(avant, { memesReglages: memeValeur(avant?.form, form), memeTexte: !!avant && avant.html === html(String(avant.ref ?? "")) });

let rang = 0;
/**
 * Range un contrat de marque, UGC ou d'apporteur : à la place de celui qu'on modifie (`suivi`), sinon
 * avec le numéro suivant. `html` : le document avec cette référence. null : rien n'est enregistré.
 */
export async function archiverContrat(o: { suivi: Suivi | null; serie: "TTP" | "TTP-AA"; ctType: string; ctName: string; brand: string; title: string; form: unknown; html: (ref: string) => string }): Promise<{ entree: Entry; quoi: Rangement } | null> {
  const KEY: HistKey = "brandContractHistory";
  try {
    invalidateAppState();
    const lue = (await getAppState())[KEY];
    const liste = (Array.isArray(lue) ? lue : []) as Entry[];
    const avant = memeContrat(o.suivi, o) ? liste.find((h) => h?.id === o.suivi!.id) : undefined;
    const quoi = rangementDe(avant, o.form, o.html);
    if (avant && quoi === "garder") return { entree: avant, quoi };
    const ref = quoi === "remplacer" ? String(avant!.ref ?? "") : await reserverRef(teteRef(o.serie), liste.map((h) => String(h?.ref ?? "")));
    if (ref === null) return null;
    const html = o.html(ref);
    const entree: Entry = {
      ...(quoi === "remplacer" ? avant : {}),
      id: quoi === "remplacer" ? avant!.id : `c${Date.now().toString(36)}${(rang += 1)}`,
      ts: Date.now(), ctType: o.ctType, ctName: o.ctName, brand: o.brand, ref, title: o.title, html, form: o.form, ...aRefaire, signeAuto: aSignatureAuto(html),
    };
    const ok = await listAppStateKey(KEY, [entree], quoi === "nouveau" ? historyOverflow(liste) : [], true);
    return ok ? { entree, quoi } : null;
  } catch {
    return null;
  }
}

/** Supprime un contrat de la liste. Représentation : retire aussi son document (espace créateur) et son fichier,
 *  comme le fait la page Représentation. Renvoie « partial » si le document n'a pas pu être retiré. */
export async function deleteContractRow(row: Pick<ContractRow, "key" | "id">): Promise<"ok" | "partial" | "error"> {
  try {
    const cur = row.key === "contractHistory" ? await freshEntry(row.key, row.id) : null;
    if (!(await listAppStateKey(row.key, [], [row.id]))) return "error";
    if (row.key !== "contractHistory") return "ok";
    // Document par la Corbeille (fichier gardé, restaurable) ; pas de document : rien à faire.
    const { data } = await supabase.from("documents").select("id").eq("id", row.id).limit(1);
    if (!data?.length) return "ok";
    const label = typeof cur?.title === "string" && cur.title ? cur.title : "Contrat de représentation";
    return (await dbTrash("documents", row.id, label)) ? "ok" : "partial";
  } catch {
    return "error";
  }
}

/** Contacts de marque ayant un e-mail. */
export async function loadBrandContacts(): Promise<BrandContact[]> {
  const { data, error } = await fetchAllRows<BrandContact>((from, to) => supabase.from("contacts").select("brand,email,person,first_name,creator").neq("email", "").order("id").range(from, to));
  if (error) return [];
  return (data as BrandContact[]) ?? [];
}

/** De quoi préremplir les coordonnées d'un contrat (`coordsConnues`). Une lecture qui échoue : ce qu'on a. */
export async function chargerCoords(): Promise<SourcesCoords> {
  const [s, c, contacts] = await Promise.all([
    getAppState().catch(() => ({}) as Record<string, unknown>),
    supabase.from("creators").select("name,address,siren,email_pro"),
    loadBrandContacts().catch(() => []),
  ]);
  return { contrats: s["brandContractHistory"], representations: s["contractHistory"], factures: s["invoiceDetails"], createurs: (c.data as SourcesCoords["createurs"] | null) ?? [], contacts };
}

export type Destinataire = { email: string; prenom: string; /** D'où vient l'adresse, à dire avant l'envoi. */ source: string; anglais?: boolean };

/**
 * À qui écrire pour ce contrat : le contact de la marque (page Contacts), le créateur (sa fiche,
 * adresse perso d'abord), ou l'adresse écrite dans le contrat d'un apporteur (`connue`).
 */
export async function destinataireContrat(r: ContractRow, connue = ""): Promise<Destinataire> {
  const prenom = r.creatorLabel === "Externe" ? "" : (r.creatorLabel.split(/\s+/)[0] ?? "");
  if (r.type === "apporteur") return { email: connue.trim(), prenom, source: connue.trim() ? "le contrat" : "" };
  if (r.type === "repr") {
    if (!r.creator) return { email: connue.trim(), prenom, source: connue.trim() ? "le contrat" : "" };
    const { data } = await supabase.from("creators").select("email,email_pro,lang").eq("name", r.creator).limit(1);
    const c = data?.[0] as { email: string | null; email_pro: string | null; lang: string | null } | undefined;
    const email = (c?.email || c?.email_pro || "").trim();
    return { email, prenom, source: email ? "sa fiche" : "", anglais: c?.lang === "en" };
  }
  const c = findBrandContact(await loadBrandContacts(), r.brand);
  return { email: (c?.email ?? "").trim(), prenom: (c?.first_name ?? "").trim(), source: c ? "Contacts" : "" };
}

/** Documents signés par les créateurs dans leur espace (leur dossier), pour les rapprocher de nos contrats. */
export async function docsSignesCreateurs(): Promise<DocSigne[]> {
  const { data, error } = await supabase.from("documents").select("id,name,creator,created_at,path").like("path", "creator-uploads/%").ilike("name", "%(signé)%").order("created_at", { ascending: false }).limit(200);
  return error ? [] : ((data as DocSigne[] | null) ?? []);
}

/** Le fichier d'une ligne de Documents : son adresse signée (une heure), ou son contenu. */
export async function cheminDocument(id: string): Promise<string | null> {
  const { data } = await supabase.from("documents").select("path").eq("id", id).maybeSingle<{ path: string | null }>();
  return data?.path ?? null;
}
export async function lienDocument(id: string): Promise<string | null> {
  const path = await cheminDocument(id);
  if (!path) return null;
  const { data } = await supabase.storage.from("documents").createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}
export async function lireDocument(id: string): Promise<Blob | null> {
  const path = await cheminDocument(id);
  if (!path) return null;
  const { data } = await supabase.storage.from("documents").download(path);
  return data ?? null;
}
