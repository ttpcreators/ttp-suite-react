// ============================================================================
// _shared/suiviMarque.ts : le verrou anti-doublon de contacts entre Alfred et les agents de Gianni
// (demande de Marc, 1er décembre 2026, lot H). Une marque déjà suivie par l'équipe (une séquence
// en cours, ou un échange noté depuis moins de 30 jours sur une de ses fiches) ne reçoit pas une
// fiche de plus d'un agent : il complète la fiche existante au lieu d'ouvrir un second front.
// Logique PURE, testée par suiviMarque.test.ts.
// ============================================================================

export type FicheSuivie = { id: string; brand?: unknown; person?: unknown; email?: unknown; sequence?: unknown; touches?: unknown };

const J = 86400000;

/** La fiche qui montre que la marque est déjà suivie, avec la raison, ou null. */
export function dejaSuivie(fiches: FicheSuivie[], maintenant: number): { fiche: FicheSuivie; raison: string } | null {
  for (const f of fiches) {
    const s = f.sequence && typeof f.sequence === "object" ? (f.sequence as Record<string, unknown>) : null;
    if (s && String(s.statut ?? "") === "en_cours") return { fiche: f, raison: `séquence en cours (${String(s.etape ?? "?")}, prochaine étape le ${String(s.prochaine ?? "?")})` };
    const touches = Array.isArray(f.touches) ? (f.touches as Record<string, unknown>[]) : [];
    const recent = touches.map((t) => Date.parse(String(t.date ?? ""))).filter((t) => Number.isFinite(t) && maintenant - t <= 30 * J).sort((a, b) => b - a)[0];
    if (recent) return { fiche: f, raison: `échange noté le ${new Date(recent).toISOString().slice(0, 10)}` };
  }
  return null;
}

export function texteDejaSuivie(d: { fiche: FicheSuivie; raison: string }, marque: string): string {
  const qui = [d.fiche.person, d.fiche.email].filter(Boolean).join(", ");
  return `Contact non créé : ${marque} est déjà suivie par l'équipe (${d.raison}, fiche ${qui || d.fiche.id} [contact ${d.fiche.id}]). Complète cette fiche (noter_echange_contact, ou la tâche « Gianni : … ») au lieu d'en ouvrir une autre. Seulement si Marc le demande pour une autre personne de la marque : forcer: true.`;
}
