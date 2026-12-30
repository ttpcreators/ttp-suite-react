// ============================================================================
// _shared/factureNumero.ts : numérotation des factures (règle PURE et UNIQUE)
// ----------------------------------------------------------------------------
// La loi impose une suite chronologique sans trou. Règles :
//   - un brouillon n'a pas de numéro ;
//   - le numéro suivant de l'année (« AAAA-NNN ») est donné au passage à « émise »
//     (en attente, payée, en retard), par la base, sous verrou
//     (supabase/sql/2026-12-01-factures-numero-a-lemission.sql, déclencheur
//     invoices_numero_emission) ; le 1er janvier, la suite repart à AAAA-001 ;
//   - une facture émise garde son numéro, ne redevient jamais un brouillon et ne se supprime
//     pas (elle s'annule). Un numéro faux se corrige à la main, par un fondateur, dans l'app
//     (« Changer le numéro » : src/lib/changerNumero.ts, fonction SQL facture_changer_numero).
// Tant que le SQL n'est pas appliqué, l'app et Alfred donnent eux-mêmes le numéro à
// l'émission avec prochainNumeroFacture (même calcul que la base).
// Partagée par l'app (Facturation, factureStatutDb) et Alfred (ttp-mcp/admin.ts).
// Testée par factureNumero.test.ts. Les devis ont leur propre suite (« D-AAAA-NNN »).
// ============================================================================

/** Statuts d'une facture émise : elle porte un numéro. */
export const STATUTS_EMIS = ["attente", "payee", "retard"] as const;

/** Statut d'une facture émise (en attente, payée, en retard). */
export const estStatutEmis = (status: unknown): boolean => (STATUTS_EMIS as readonly string[]).includes(String(status ?? ""));

/** Numéro réel (vide pour un brouillon). */
export const numeroDe = (ref: unknown): string => (typeof ref === "string" ? ref.trim() : "");

/** La facture a-t-elle déjà été émise ? (statut autre que brouillon, et un numéro). */
export function dejaEmise(f: { status?: unknown; ref?: unknown }): boolean {
  const s = String(f.status ?? "brouillon");
  return s !== "brouillon" && numeroDe(f.ref) !== "";
}

/** Ce changement de statut émet-il la facture (elle n'avait pas de numéro définitif) ? */
export function passeEmise(avant: { status?: unknown; ref?: unknown }, statut: unknown): boolean {
  return estStatutEmis(statut) && !dejaEmise(avant);
}

/** Changement refusé : une facture émise ne redevient jamais un brouillon. */
export function retourBrouillonInterdit(avant: { status?: unknown; ref?: unknown }, statut: unknown): boolean {
  return dejaEmise(avant) && String(statut ?? "brouillon") === "brouillon";
}

/** Numéro affiché : « Brouillon » quand il n'y en a pas encore. */
export const numeroAffiche = (ref: unknown, brouillon = "Brouillon"): string => numeroDe(ref) || brouillon;

/** Année de Paris (« AAAA ») d'un instant : la suite repart le 1er janvier, heure de Paris. */
export function anneeParis(d: Date = new Date()): number {
  return Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric" }).format(d));
}

/**
 * Prochain numéro « AAAA-NNN » : le plus grand numéro de l'année + 1, à partir de 001.
 * Même calcul que la base (invoices_numero_emission). Ne sert qu'avant le SQL.
 */
export function prochainNumeroFacture(refs: readonly unknown[], annee: number = anneeParis()): string {
  const re = new RegExp(`^${annee}-(\\d+)$`);
  const max = refs.reduce<number>((m, r) => {
    const x = re.exec(numeroDe(r));
    return x ? Math.max(m, Number(x[1])) : m;
  }, 0);
  return `${annee}-${String(max + 1).padStart(3, "0")}`;
}

/** Numéros manquants de l'année entre le premier et le dernier émis (les « trous »). */
export function trousNumerotation(refs: readonly unknown[], annee: number): string[] {
  const re = new RegExp(`^${annee}-(\\d+)$`);
  const n = refs.map((r) => re.exec(numeroDe(r))).filter((x): x is RegExpExecArray => !!x).map((x) => Number(x[1]));
  if (!n.length) return [];
  const pris = new Set(n);
  const out: string[] = [];
  for (let i = Math.min(...n) + 1; i < Math.max(...n); i++) if (!pris.has(i)) out.push(`${annee}-${String(i).padStart(3, "0")}`);
  return out;
}
