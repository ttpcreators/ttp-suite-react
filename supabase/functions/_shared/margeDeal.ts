// ============================================================================
// _shared/margeDeal.ts : la marge RÉELLE d'un deal avant de l'accepter (demande de Marc, 1er
// décembre 2026, casquette CFO). Ce que l'agence garde vraiment : sa commission (même règle que
// la Facturation : sur le HT, rien sous 100 € HT, _shared/reversements.ts), moins les frais
// qu'elle avance, moins le temps passé dessus, et quand l'argent arrive (délai de paiement).
// Un gros chiffre d'affaires peut cacher une petite marge ou un trou de trésorerie.
// Logique PURE, testée par margeDeal.test.ts.
// ============================================================================

import { COMMISSION_FLOOR_EUR, DEFAULT_COMMISSION, cents, pctOf } from "./reversements.ts";

export type Deal = {
  prixHt: number;
  /** Taux de commission de l'agence (« 20 », « 25 % »). Défaut : celui de l'app. */
  commission?: unknown;
  /** Frais avancés par l'agence (déplacement, matériel, envoi…), en euros HT. */
  frais?: number;
  /** Heures de gestion prévues (brief, allers-retours, validations, facture, relances). */
  heures?: number;
  /** Ce que vaut une heure de l'agence, en euros. */
  coutHeure?: number;
  /** Délai de paiement de la marque, en jours après la facture (30 par défaut). */
  delaiJours?: number;
  /** L'agence paie le créateur avant d'être payée par la marque. */
  avanceCreateur?: boolean;
  /** Date d'envoi de la facture prévue (AAAA-MM-JJ), sinon aujourd'hui. */
  factureLe?: string;
};

export type Marge = {
  taux: number; commission: number; partCreateur: number; frais: number; temps: number;
  margeNette: number; margeSurCa: number; parHeure: number | null; encaisseLe: string; avance: number; alertes: string[];
};

export function margeDeal(d: Deal, aujourdhui: string): Marge {
  const prix = cents(Math.max(0, Number(d.prixHt) || 0));
  const taux = pctOf(d.commission) ?? DEFAULT_COMMISSION;
  const commission = prix < COMMISSION_FLOOR_EUR ? 0 : cents(prix * (taux / 100));
  const partCreateur = cents(prix - commission);
  const frais = cents(Math.max(0, Number(d.frais) || 0));
  const heures = Math.max(0, Number(d.heures) || 0);
  const temps = cents(heures * Math.max(0, Number(d.coutHeure) || 0));
  const margeNette = cents(commission - frais - temps);
  const delai = Math.max(0, Math.round(Number(d.delaiJours ?? 30)));
  const depart = /^\d{4}-\d{2}-\d{2}$/.test(String(d.factureLe ?? "")) ? String(d.factureLe) : aujourdhui;
  const encaisse = new Date(Date.parse(`${depart}T00:00:00Z`) + delai * 86400000).toISOString().slice(0, 10);
  const avance = d.avanceCreateur ? cents(partCreateur + frais) : frais;
  const alertes: string[] = [];
  if (prix > 0 && prix < COMMISSION_FLOOR_EUR) alertes.push(`sous ${COMMISSION_FLOOR_EUR} € HT, l'agence ne prend aucune commission`);
  if (margeNette <= 0) alertes.push("le deal fait PERDRE de l'argent à l'agence une fois le temps et les frais comptés");
  else if (commission > 0 && margeNette / commission < 0.5) alertes.push("plus de la moitié de la commission part en temps et en frais");
  if (heures > 0 && margeNette / heures < 25) alertes.push(`moins de 25 € par heure de gestion (${cents(margeNette / heures)} €)`);
  if (delai > 45) alertes.push(`paiement à ${delai} jours : l'argent n'arrive que le ${encaisse}`);
  if (d.avanceCreateur) alertes.push(`l'agence avance ${avance} € au créateur avant d'être payée : trou de trésorerie jusqu'au ${encaisse}`);
  return {
    taux, commission, partCreateur, frais, temps, margeNette,
    margeSurCa: prix ? Math.round((margeNette / prix) * 1000) / 10 : 0,
    parHeure: heures > 0 ? cents(margeNette / heures) : null,
    encaisseLe: encaisse, avance, alertes,
  };
}

const eur = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: 2 }).replace(/ /g, " ")} €`;
const jj = (iso: string) => `${Number(iso.slice(8))}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export function texteMarge(d: Deal, m: Marge, titre: string): string {
  return [
    `# ${titre}`,
    `Prix HT ${eur(cents(Number(d.prixHt) || 0))} · commission ${m.taux} % = ${eur(m.commission)} · part du créateur ${eur(m.partCreateur)}`,
    `Moins les frais ${eur(m.frais)} et le temps ${eur(m.temps)}${d.heures ? ` (${d.heures} h à ${eur(Number(d.coutHeure) || 0)})` : ""}`,
    `**Marge nette de l'agence : ${eur(m.margeNette)}** (${m.margeSurCa} % du prix${m.parHeure !== null ? `, ${eur(m.parHeure)} par heure` : ""})`,
    `Argent encaissé vers le ${jj(m.encaisseLe)}${m.avance ? ` · avancé par l'agence d'ici là : ${eur(m.avance)}` : ""}`,
    m.alertes.length ? `\nÀ VÉRIFIER : ${m.alertes.join(" ; ")}.` : "\nRien d'anormal.",
  ].join("\n");
}
