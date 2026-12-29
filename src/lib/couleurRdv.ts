/*
 * Le code couleur des rendez-vous : une couleur par type, la même dans le Planning et sur l'accueil
 * (Marc, 29 déc. 2026 : « je veux des codes couleurs pour ça »). Un rendez-vous passé garde sa
 * couleur, seul son titre devient gris. Le type reste toujours écrit à côté : la couleur aide à le
 * repérer, elle ne le remplace pas.
 */
const TRAIT: Record<string, string> = {
  call: "bg-stage-brief",
  reunion: "bg-sky-400",
  collab: "bg-stage-contrat",
  shoot: "bg-stage-contenu",
  event: "bg-violet-500",
  voyage: "bg-amber-500",
  deadline: "bg-late",
};

/** La couleur du trait d'un rendez-vous ; un type inconnu prend celle d'un événement. */
export function traitRdv(type: string | null | undefined): string {
  const cle = (type ?? "").trim().toLowerCase();
  return Object.hasOwn(TRAIT, cle) ? TRAIT[cle] : TRAIT.event;
}
