// ============================================================================
// _shared/envoiDouble.ts : un même mail ne part pas deux fois (13 décembre 2026).
// Le 11 décembre, un mail de prospection est parti deux fois de l'app à 12 secondes d'écart
// (même adresse, même objet, deux fils) : un double toucher sur « Envoyer », ou le même
// brouillon envoyé deux fois. gmail-send refuse maintenant un nouveau mail (pas une réponse
// dans un fil, pas une réaction) identique à un envoi des 3 dernières minutes.
// Logique PURE, testée par envoiDouble.test.ts.
// ============================================================================

export const FENETRE_DOUBLE_MS = 3 * 60_000;

type Envoi = { contact_email?: string | null; subject?: string | null; created_at?: string | null };

const net = (s: unknown) => String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/** Vrai si l'un des envois récents a la même adresse et le même objet, dans la fenêtre. */
export function envoiEnDouble(recents: Envoi[], to: string, objet: string, maintenant = Date.now()): boolean {
  const a = net(to), o = net(objet);
  if (!a || !o) return false;
  return recents.some((e) => {
    const t = Date.parse(String(e.created_at ?? ""));
    return net(e.contact_email) === a && net(e.subject) === o && Number.isFinite(t) && maintenant - t >= 0 && maintenant - t < FENETRE_DOUBLE_MS;
  });
}
