/**
 * Quels créateurs reçoivent les notifications de l'agence (logique PURE, testée) : un compte, et au
 * moins un appareil abonné. Lecture : appareilsCreateursDb.ts.
 */
export type CompteCreateur = { user_id: string; creator_name: string | null };
export type Abonnement = { user_id: string | null; ua: string | null };
export type Prevenu = { nom: string; compte: boolean; appareils: string[] };

const cle = (n: string) => n.trim().toLowerCase();

export function appareilDe(ua: string | null): string {
  if (/iPhone|iPad|iPod/i.test(ua ?? "")) return "iPhone";
  if (/Android/i.test(ua ?? "")) return "Android";
  return "ordinateur";
}

/** Dans l'ordre utile : ceux qu'une notification n'atteint pas d'abord. */
export function createursPrevenus(noms: readonly string[], comptes: readonly CompteCreateur[], abonnements: readonly Abonnement[]): Prevenu[] {
  const rang = (p: Prevenu) => (p.appareils.length ? 2 : p.compte ? 0 : 1);
  return noms
    .map((nom) => {
      const ids = new Set(comptes.filter((c) => c.creator_name && cle(c.creator_name) === cle(nom)).map((c) => c.user_id));
      return { nom, compte: ids.size > 0, appareils: [...new Set(abonnements.filter((a) => a.user_id && ids.has(a.user_id)).map((a) => appareilDe(a.ua)))] };
    })
    .sort((a, b) => rang(a) - rang(b) || a.nom.localeCompare(b.nom, "fr"));
}

/** Une ligne courte : « Activées · iPhone », « Pas activées », « Pas d'espace ». */
export const etatPrevenu = (p: Prevenu): string => (p.appareils.length ? `Activées · ${p.appareils.join(", ")}` : p.compte ? "Pas activées" : "Pas d'espace");
