import { AnneauLueur } from "@/components/ui/anneau-lueur";

/** Anneau de la journée (page « Aujourd'hui » du créateur), `value` de 0 à 1 : vert quand tout est fait. */
export function ProgressRing({ value }: { value: number }) {
  return <AnneauLueur ton={value >= 1 ? "ok" : "encours"} etat={value >= 1 ? "ferme" : value} taille={44} />;
}
