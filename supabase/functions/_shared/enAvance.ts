/**
 * Lance une lecture tout de suite, pour l'attendre plus bas : les contrôles gardent leur ordre, leurs
 * lectures se font en même temps. Une lecture ratée lève son erreur là où on l'attend. Sans ce `catch`,
 * celle que personne n'attend (un refus renvoyé avant elle) arrêterait toute la fonction.
 */
export function enAvance<T>(lecture: PromiseLike<T>): Promise<T> {
  const p = Promise.resolve(lecture);
  p.catch(() => {});
  return p;
}
