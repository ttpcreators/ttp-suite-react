/** La liste des appels, rangée par moment : aujourd'hui, hier, les sept derniers jours, puis mois par mois. */
const JOUR = 86_400_000;
const majuscule = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export function momentAppel(jour: string, aujourdhui: string): string {
  const ecart = Math.round((Date.parse(aujourdhui) - Date.parse(jour)) / JOUR);
  if (Number.isNaN(ecart)) return "Sans date";
  if (ecart <= 0) return "Aujourd'hui";
  if (ecart === 1) return "Hier";
  if (ecart < 7) return "Ces derniers jours";
  const memeAnnee = jour.slice(0, 4) === aujourdhui.slice(0, 4);
  return majuscule(new Intl.DateTimeFormat("fr-FR", { month: "long", ...(memeAnnee ? {} : { year: "numeric" }), timeZone: "UTC" }).format(new Date(`${jour}T12:00:00Z`)));
}

/** Les appels arrivent déjà du plus récent au plus ancien : on garde cet ordre. */
export function parMoment<A extends { jour: string }>(appels: readonly A[], aujourdhui: string): { titre: string; appels: A[] }[] {
  const groupes: { titre: string; appels: A[] }[] = [];
  for (const a of appels) {
    const titre = momentAppel(a.jour, aujourdhui);
    const dernier = groupes.at(-1);
    if (dernier?.titre === titre) dernier.appels.push(a);
    else groupes.push({ titre, appels: [a] });
  }
  return groupes;
}
