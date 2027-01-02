// Les comptes de marques lus à chaque passage d'ig-sync (20 places : Meta limite les demandes par heure).

/**
 * La moitié des places aux comptes jamais lus, l'autre à ceux dont la lecture est la plus ancienne ; les places
 * libres vont aux autres. Sans ce partage, 1 083 comptes jamais lus (2 janvier 2027) auraient fait attendre un
 * mois ceux dont on montre déjà les chiffres. `age` : depuis quand le compte a été lu, Infinity si jamais.
 */
export function marquesDuPassage<T>(comptes: readonly T[], age: (c: T) => number, places: number): T[] {
  const nouveaux = comptes.filter((c) => age(c) === Infinity);
  const connus = comptes.filter((c) => age(c) !== Infinity).sort((a, b) => age(b) - age(a));
  const pourNouveaux = Math.min(nouveaux.length, Math.max(Math.ceil(places / 2), places - connus.length));
  return [...nouveaux.slice(0, pourNouveaux), ...connus.slice(0, places - pourNouveaux)];
}
