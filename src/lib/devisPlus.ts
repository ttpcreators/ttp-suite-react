/**
 * Devis qui rapportent plus (lot 1 de la feuille de route, demande de Marc 2026-12-01).
 * Logique PURE, testée par devisPlus.test.ts :
 *   - options en plus d'un devis (droits, pub, exclusivité, lien, urgence, retouche), chiffrées
 *     avec le barème de l'agence (page Tarifs, méthode TARIF) en % des prestations ;
 *   - alerte sous le plancher du créateur ou sous le minimum de l'agence ;
 *   - acompte (marque nouvelle = jamais de facture payée), retiré ensuite de la facture finale ;
 *   - relances des devis envoyés qui n'ont pas encore été faites.
 */
import { libellePub, pubPct, type TarifGrid } from "../../supabase/functions/_shared/tarif.ts";
import { devisARelancer, type DevisARelancer, type DevisIn } from "../../supabase/functions/_shared/devisRelances.ts";
import { numeroDe } from "../../supabase/functions/_shared/factureNumero.ts";
import { totalsOf, type LineItem } from "./invoice";

/** Minimum d'un deal pour l'agence (stratégie du 20/11/2026 : 500 € HT). */
export const DEAL_MINIMUM_HT = 500;
/** Acompte proposé par défaut à la signature (%). */
export const ACOMPTE_DEFAUT = 50;
/** Libellés des options : servent aussi à ne pas compter une option dans la base des suivantes. */
export const OPTION_PREFIX = "Option : ";

export type DevisOption = { id: string; label: string; amount: number; hint: string };

const r = (n: number) => Math.round(n);

/** Base des options : les prestations, sans les options déjà ajoutées. */
export function baseHorsOptions(items: { label: string; qty: number; unit: number }[]): number {
  return items.filter((i) => !String(i.label ?? "").startsWith(OPTION_PREFIX)).reduce((s, i) => s + (i.qty || 0) * (i.unit || 0), 0);
}

export function devisOptions(grid: TarifGrid, base: number): DevisOption[] {
  if (!(base > 0)) return [];
  const pct = (p: number) => r((base * p) / 100);
  return [
    { id: "droits3", label: `${OPTION_PREFIX}droits d'utilisation organiques 3 mois`, amount: pct(grid.rightsPct), hint: `+${grid.rightsPct} %` },
    { id: "pub1", label: `${OPTION_PREFIX}droits publicitaires, ${libellePub(3, grid.paidFree).toLowerCase()}`, amount: pct(pubPct(grid, 3)), hint: `+${pubPct(grid, 3)} %` },
    { id: "exclu1", label: `${OPTION_PREFIX}exclusivité concurrents directs 1 mois`, amount: pct(grid.exclRestrictedPct), hint: `+${grid.exclRestrictedPct} %` },
    { id: "lien", label: `${OPTION_PREFIX}lien en bio ou code promo`, amount: pct(grid.linkPct), hint: `+${grid.linkPct} %` },
    { id: "rush", label: `${OPTION_PREFIX}urgence (publication sous ${grid.rushDays} jours)`, amount: pct(grid.rushPct), hint: `+${grid.rushPct} %` },
    { id: "retouche", label: `${OPTION_PREFIX}retouche supplémentaire`, amount: r(grid.extraRetouch), hint: `${r(grid.extraRetouch)} €` },
  ].filter((o) => o.amount > 0);
}

/** Alerte de prix : sous le plancher du créateur (par contenu × contenus) ou sous le minimum de l'agence. */
export function alertePrix(ht: number, o: { floor?: number | null; contents?: number }): string | null {
  if (!(ht > 0)) return null;
  const floorTotal = (o.floor ?? 0) * Math.max(1, o.contents ?? 1);
  if (floorTotal > 0 && ht < floorTotal) return `Sous le plancher du créateur (${floorTotal} € HT). Vérifie avant d'envoyer.`;
  if (ht < DEAL_MINIMUM_HT) return `Sous le minimum de l'agence (${DEAL_MINIMUM_HT} € HT par deal). Vérifie avant d'envoyer.`;
  return null;
}

const norm = (s: string | null | undefined) => String(s ?? "").trim().toLowerCase();

/** Marque nouvelle : aucune facture payée à son nom (client ou marque de la facture). */
export function marqueNouvelle(brand: string, paidParties: (string | null | undefined)[]): boolean {
  const b = norm(brand);
  if (!b) return false;
  return !paidParties.some((p) => {
    const x = norm(p);
    return !!x && (x === b || x.startsWith(b + " ") || x.includes(b));
  });
}

/** Montants de l'acompte (en % du devis). */
export function acompte(pct: number, ht: number, ttc: number): { ht: number; ttc: number } {
  const p = Math.min(100, Math.max(0, pct)) / 100;
  return { ht: Math.round(ht * p * 100) / 100, ttc: Math.round(ttc * p * 100) / 100 };
}

/** Une facture d'acompte : `ref` vide tant qu'elle est en brouillon, `ht` dans la devise du devis. */
export type AcompteFacture = { id: string; ref: string; le: string; ht: number };

/** Factures d'acompte d'un devis (`acompteDevis` de leurs détails), sans les annulées. */
export function acomptesDuDevis(
  devisId: string,
  factures: readonly { id: string; ref?: string | null; status: string | null }[],
  details: Record<string, { acompteDevis?: string; items?: LineItem[] | null; issueDate?: string | null } | undefined>,
): AcompteFacture[] {
  return factures.flatMap((f) => {
    const d = details[f.id];
    return d?.acompteDevis === devisId && f.status !== "annulee" ? [{ id: f.id, ref: numeroDe(f.ref), le: d.issueDate ?? "", ht: totalsOf(d.items ?? [], true, 0, 0).ht }] : [];
  });
}

/** Lignes de la facture finale qui retirent les acomptes déjà facturés : la marque n'est pas facturée deux fois. */
export function lignesAcompte(acomptes: readonly AcompteFacture[]): LineItem[] {
  return acomptes.map((a) => ({ id: a.id, label: `Acompte déjà facturé (facture n° ${a.ref})`, qty: 1, unit: -a.ht }));
}

/** Relances dues aujourd'hui, sans celles déjà faites (`relances` du devis : « J+2 »…). */
export function relancesAFaire(quotes: readonly (DevisIn & { id: string; relances?: string[] })[], today: string): (DevisARelancer & { id: string })[] {
  const byRef = new Map(quotes.map((q) => [String(q.ref ?? ""), q]));
  return devisARelancer(quotes, today)
    .map((d) => ({ ...d, id: byRef.get(d.ref)?.id ?? "" }))
    .filter((d) => d.id && !(byRef.get(d.ref)?.relances ?? []).includes(d.relance));
}
