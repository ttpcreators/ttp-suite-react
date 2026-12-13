/**
 * Mails en série : plusieurs notifications d'affilée du même expéditeur (ex. quatre
 * « Demande reçue » de la même marque) s'affichent sur une ligne, les autres repliées
 * dessous. `key` renvoie la clé de série d'un élément, ou null s'il ne se regroupe pas
 * (mail qui attend une réponse). Logique pure, testée dans mailRuns.test.ts.
 */
export type Run<T> = { head: T; rest: T[] };

export function mailRuns<T>(items: T[], key: (t: T) => string | null): Run<T>[] {
  const out: Run<T>[] = [];
  let prevKey: string | null = null;
  for (const t of items) {
    const k = key(t);
    const last = out[out.length - 1];
    if (k !== null && last && k === prevKey) last.rest.push(t);
    else out.push({ head: t, rest: [] });
    prevKey = k;
  }
  return out;
}
