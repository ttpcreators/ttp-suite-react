import { anneeParis, trousNumerotation } from "../../supabase/functions/_shared/factureNumero.ts";

/*
 * « Changer le numéro » d'une facture, d'un devis ou d'un contrat (demande de Marc, 30 décembre 2026).
 * Trois séries, une seule forme : une tête (rien, « D- », « TTP- »), l'année, un numéro sur trois chiffres
 * au moins. Règles PURES, testées ; l'écriture : `changerNumeroFacture` (factureStatutDb.ts), la page
 * Facturation pour un devis, `changerNumeroContrat` (contractRegistryDb.ts).
 */

export type QuoiNumero = "facture" | "devis" | "contrat";
/** Un document de la même série : son numéro, et de quoi le reconnaître s'il porte déjà celui qu'on demande. */
export type NumeroPris = { ref: string; nom: string };

/** « TTP-2026-014 » → tête « TTP- », année, numéro. null : un ancien numéro écrit autrement. */
export function decouper(ref: string): { tete: string; annee: string; numero: string } | null {
  const m = /^(\D*)(20\d{2})-(\d{1,6})$/.exec(ref.trim());
  return m && { tete: m[1], annee: m[2], numero: m[3] };
}

const former = (tete: string, annee: string, n: number): string => `${tete}${annee}-${String(n).padStart(3, "0")}`;

/** Le numéro demandé, ou pourquoi il est refusé. `ref` et `erreur` vides : rien à changer pour l'instant. */
export function lireNumero(o: { actuel: string; tete: string; annee: string; numero: string; autres: readonly NumeroPris[] }): { ref: string; erreur: string } {
  const annee = o.annee.trim(), numero = o.numero.trim();
  if (!annee || !numero) return { ref: "", erreur: "" };
  if (!/^20\d{2}$/.test(annee)) return { ref: "", erreur: "L'année s'écrit avec quatre chiffres." };
  if (!/^\d{1,6}$/.test(numero) || !Number(numero)) return { ref: "", erreur: "Le numéro s'écrit en chiffres." };
  const ref = former(o.tete, annee, Number(numero));
  if (ref === o.actuel.trim()) return { ref: "", erreur: "" };
  const pris = o.autres.find((a) => a.ref.trim() === ref);
  return pris ? { ref: "", erreur: `Le ${ref} est déjà pris : ${pris.nom || "un autre document"}.` } : { ref, erreur: "" };
}

/** Derniers numéros donnés par série et par année (« TTP-2026- » → 14), même à un contrat supprimé depuis. */
type Compteurs = Readonly<Record<string, unknown>>;

/** Le numéro que prendra le document d'après : au-dessus de tous ceux de l'année. */
function suivant(refs: readonly string[], tete: string, annee: string, compteurs: Compteurs): string {
  const debut = `${tete}${annee}-`;
  const vus = refs.map((r) => r.trim()).map((r) => (r.startsWith(debut) && /^\d+$/.test(r.slice(debut.length)) ? Number(r.slice(debut.length)) : 0));
  return former(tete, annee, Math.max(Number(compteurs[debut]) || 0, ...vus) + 1);
}

const PROCHAIN: Record<QuoiNumero, string> = { facture: "La prochaine facture sera la", devis: "Le prochain devis sera le", contrat: "Le prochain contrat sera le" };

/**
 * Ce que le nouveau numéro entraîne, à dire avant : le numéro que prendra le document suivant s'il change,
 * et, pour une facture, les numéros qui manqueront (la loi demande une suite sans trou, un contrôle les relève).
 */
export function suitesNumero(o: { quoi: QuoiNumero; actuel: string; nouveau: string; autres: readonly NumeroPris[]; compteurs?: Compteurs; annee?: string }): string[] {
  const autres = o.autres.map((a) => a.ref);
  const avant = [...autres, o.actuel], apres = [...autres, o.nouveau];
  const annee = o.annee ?? String(anneeParis());
  const out: string[] = [];
  const tete = decouper(o.nouveau)?.tete ?? "";
  const apresLui = suivant(apres, tete, annee, o.compteurs ?? {});
  if (apresLui !== suivant(avant, tete, annee, o.compteurs ?? {})) out.push(`${PROCHAIN[o.quoi]} ${apresLui}.`);
  if (o.quoi === "facture") {
    const annees = [...new Set([decouper(o.actuel)?.annee, decouper(o.nouveau)?.annee])].filter((a): a is string => !!a);
    const trous = (refs: string[]) => annees.flatMap((a) => trousNumerotation(refs, Number(a)));
    const deja = new Set(trous(avant));
    const neufs = trous(apres).filter((t) => !deja.has(t));
    if (neufs.length === 1) out.push(`Le ${neufs[0]} manquera dans la suite : garde l'explication pour ton comptable.`);
    else if (neufs.length) out.push(`${neufs.length} numéros manqueront dans la suite : garde l'explication pour ton comptable.`);
  }
  return out;
}

/** Ce texte cite-t-il ce numéro ? « 2026-014 » n'est ni dans « D-2026-014 » ni dans « 2026-0145 ». */
export const cite = (texte: string, ref: string): boolean =>
  !!ref.trim() && new RegExp(`(^|[^\\w-])${ref.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\d)`).test(texte);

/** Le document d'un contrat avec son nouveau numéro : le titre du fichier et « Réf. … » en tête, rien d'autre. */
export function renumeroterContrat(html: string, avant: string, apres: string): string {
  if (!avant.trim()) return html;
  return html
    .replace(/<title>[^<]*<\/title>/i, (t) => t.split(avant).join(apres))
    .split(`Réf. ${avant} `).join(`Réf. ${apres} `);
}
