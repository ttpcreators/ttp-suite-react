// ============================================================================
// _shared/raccourci.ts : la porte d'entrée Siri d'Alfred (demande de Marc, 2 décembre 2026).
// Un raccourci de l'iPhone (« Dis Siri, Alfred ») envoie la phrase dictée à la fonction
// alfred-raccourci, avec un code secret posé une fois dans le raccourci. Elle arrive chez Alfred
// comme une demande écrite dans l'app. Logique PURE, testée par raccourci.test.ts.
// ============================================================================

/** Compare deux codes sans trahir, par le temps de réponse, combien de caractères sont justes. */
export function cleValide(recue: string | null, attendue: string | undefined): boolean {
  if (!recue || !attendue || attendue.length < 24) return false;
  const a = new TextEncoder().encode(recue);
  const b = new TextEncoder().encode(attendue);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

export const RACCOURCIS_PAR_HEURE = 30;

/** Le texte de la demande, nettoyé (1 à 2 000 caractères), ou la raison du refus. */
export function lireRaccourci(corps: unknown): { texte: string } | { erreur: string } {
  const o = corps && typeof corps === "object" ? (corps as Record<string, unknown>) : {};
  const texte = String(o.texte ?? o.text ?? "").replace(/\s+/g, " ").trim();
  if (!texte) return { erreur: "Rien à envoyer : dicte ta demande." };
  if (texte.length > 2000) return { erreur: "Demande trop longue (2 000 caractères au plus)." };
  return { texte };
}
