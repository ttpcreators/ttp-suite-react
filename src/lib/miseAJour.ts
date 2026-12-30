/**
 * L'app iPhone est-elle en retard ? Règles pures. Le site se met à jour tout seul (appUpdate.ts),
 * mais l'app iPhone embarque sa copie et se met à jour dans l'App Store : elle compare donc son
 * numéro à celui de la dernière version publiée par Apple, écrit dans `public/app-iphone.json`.
 */
const NUMERO = /^\d+(\.\d+){0,2}$/;

/** Le numéro publié (« 1.2 »), ou null si le fichier est vide, coupé ou mal écrit. */
export function lireVersionPubliee(brut: unknown): string | null {
  const v = (brut as { version?: unknown } | null)?.version;
  return typeof v === "string" && NUMERO.test(v) ? v : null;
}

/** « 1.10 » passe après « 1.9 », et « 1.0 » vaut « 1 ». Un numéro illisible ne compte jamais. */
export function plusRecente(publiee: string, installee: string): boolean {
  if (!NUMERO.test(publiee) || !NUMERO.test(installee)) return false;
  const a = publiee.split(".").map(Number);
  const b = installee.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const ecart = (a[i] ?? 0) - (b[i] ?? 0);
    if (ecart) return ecart > 0;
  }
  return false;
}

/** Faut-il proposer la mise à jour ? Jamais à une version d'essai : elle ne vient pas de l'App Store. */
export function aMettreAJour(installee: { version: string; essai: boolean } | null, fichier: unknown): boolean {
  const publiee = lireVersionPubliee(fichier);
  return !!installee && !installee.essai && !!publiee && plusRecente(publiee, installee.version);
}
