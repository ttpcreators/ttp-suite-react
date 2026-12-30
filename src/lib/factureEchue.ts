/**
 * Brouillon de facture échu (règle `brouillon_echu` du contrôle, _shared/controle.ts) et sa
 * nouvelle échéance, pour le bouton « Émettre » de la page Facturation. Logique PURE.
 *
 * Règle absolue : seul un BROUILLON est concerné. Une facture émise (en attente, payée, en
 * retard, annulée) n'est jamais proposée ici : on ne la supprime ni ne la renumérote.
 */
import { dateIso } from "../../supabase/functions/_shared/controle.ts";

/** Délai de paiement habituel d'une facture : 30 jours après l'émission (même règle que le
 *  brouillon neuf de la page Facturation). */
export const DELAI_PAIEMENT_JOURS = 30;

/** « AAAA-MM-JJ » + n jours (calcul en UTC, sans décalage d'heure d'été). */
export function ajouterJours(iso: string, n: number): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/** Même lecture que le contrôle : brouillon dont l'échéance (colonne `date`) est passée. */
export function estBrouillonEchu(f: { status: string | null | undefined; date: string | null | undefined }, aujourdhui: string): boolean {
  if (f.status !== "brouillon") return false;
  const due = dateIso(f.date, aujourdhui);
  return !!due && due < aujourdhui;
}

/** Échéance proposée : aujourd'hui + le délai habituel. */
export const nouvelleEcheance = (aujourdhui: string): string => ajouterJours(aujourdhui, DELAI_PAIEMENT_JOURS);

/** Échéance d'une facture qu'on émet : une vraie date, pas encore passée (le jour même : paiement à réception). */
export function erreurEcheance(due: string, aujourdhui: string): string | null {
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(due) && !Number.isNaN(Date.parse(`${due}T00:00:00Z`));
  if (!ok) return "Choisis une date d'échéance";
  if (due < aujourdhui) return "Cette échéance est déjà passée";
  return null;
}
