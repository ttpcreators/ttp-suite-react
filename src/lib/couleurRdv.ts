import type { Teinte } from "./teintes";

/*
 * Le code couleur des rendez-vous : une couleur par type, la même dans le Planning et sur l'accueil
 * (Marc, 29 déc. 2026 : « je veux des codes couleurs pour ça »). Un rendez-vous passé garde sa
 * couleur, seul son titre devient gris. Le type reste toujours écrit à côté : la couleur aide à le
 * repérer, elle ne le remplace pas.
 */
const TEINTE: Record<string, Teinte> = {
  call: "bleu",
  reunion: "cyan",
  collab: "vert",
  shoot: "orange",
  event: "violet",
  voyage: "rose",
  deadline: "rouge",
};

/** La couleur d'un rendez-vous ; un type inconnu prend celle d'un événement. */
export function teinteRdv(type: string | null | undefined): Teinte {
  const cle = (type ?? "").trim().toLowerCase();
  return Object.hasOwn(TEINTE, cle) ? TEINTE[cle] : TEINTE.event;
}

/** Le trait de couleur d'un rendez-vous. */
export function traitRdv(type: string | null | undefined): string {
  return `t-${teinteRdv(type)} bg-[var(--teinte)]`;
}
