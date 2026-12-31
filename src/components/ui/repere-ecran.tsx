import { useLayoutEffect } from "react";
import { usePageActive } from "@/lib/useLive";

const poses = new Map<string, number>();

/**
 * Dit à toute l'app ce qui se passe sur l'écran (`<html data-mail-ouvert>`), tant qu'il est monté et que sa page est
 * affichée. À préférer à `:has(…)` posé sur la page entière (`body:has`, `.ios-ui:has`…) : le téléphone refait alors
 * le style de tous les éléments à la moindre ligne ajoutée, plusieurs fois par changement de page (31/12/2026).
 */
export function RepereEcran({ nom }: { nom: "mail-ouvert" | "bandeau-reseau" }) {
  const actif = usePageActive();
  useLayoutEffect(() => {
    if (!actif) return;
    const attribut = `data-${nom}`;
    poses.set(nom, (poses.get(nom) ?? 0) + 1);
    document.documentElement.setAttribute(attribut, "");
    return () => {
      const reste = (poses.get(nom) ?? 1) - 1;
      poses.set(nom, reste);
      if (reste <= 0) document.documentElement.removeAttribute(attribut);
    };
  }, [actif, nom]);
  return null;
}
