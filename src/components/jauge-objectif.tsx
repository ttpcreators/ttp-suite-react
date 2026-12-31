import { useEffect, useState } from "react";
import { useReducedMotion } from "motion/react";
import { traitsAllumes } from "@/lib/jauge";
import { rangerTraits } from "@/lib/mailsPourToi";
import { cn } from "@/lib/utils";

/*
 * L'objectif du mois en petits traits qui s'allument, comme une batterie qui se charge (Marc,
 * 30 déc. 2026, d'après une image de jauge). Ils s'allument l'un après l'autre à l'ouverture, puis plus
 * rien ne bouge. Une seule teinte (31 déc. 2026 : le dégradé violet et turquoise faisait « fait par une IA »),
 * `--progres` : la couleur principale, et dans l'app iPhone un vert vif, pour que l'avancée ressorte du bordeaux.
 */

/** Faux au premier rendu, puis vrai : les traits partent éteints et s'allument. */
function useAllumage(): boolean {
  const calme = useReducedMotion() ?? false;
  const [pret, setPret] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setPret(true), 120);
    return () => clearTimeout(t);
  }, []);
  return calme || pret;
}

const TRAITS = 40;
const PAS = 8;
const LARGE = 5.2;
const HAUT = 38;

/**
 * Toute la largeur de la carte. Le montant et le pourcentage sont écrits à côté : la jauge est muette pour VoiceOver.
 * `attendu` : ce qui manque est déjà promis (une facture envoyée), ses traits sont pâles au lieu de gris.
 */
export function JaugeObjectif({ signe, cible, haut = HAUT, attendu, className }: { signe: number; cible: number; haut?: number; attendu?: boolean; className?: string }) {
  const allume = useAllumage();
  const pleins = traitsAllumes(signe, cible, TRAITS);
  const traits = Array.from({ length: TRAITS }, (_, i) => i);
  return (
    <svg aria-hidden viewBox={`0 0 ${TRAITS * PAS - (PAS - LARGE)} ${haut}`} className={cn("jauge-traits block w-full", className)}>
      {traits.map((i) => (
        <rect key={i} x={i * PAS} width={LARGE} height={haut} rx="2" className={cn("trait-vide", attendu ? "fill-primary/25" : "fill-foreground/[0.09]")} />
      ))}
      {traits.map((i) => (
        <rect key={i} x={i * PAS} width={LARGE} height={haut} rx="2" className="trait-jauge fill-[var(--progres)]" data-allume={allume && i < pleins} style={{ transitionDelay: `${i * 16}ms` }} />
      ))}
    </svg>
  );
}

/**
 * Un trait par mail envoyé pour un créateur, les plus récents d'abord : ceux des 7 derniers jours sont
 * vifs, les autres pâles. Les nombres sont écrits à côté : le dessin est muet pour VoiceOver.
 */
export function TraitsMails({ mails, recents, className }: { mails: number; recents: number; className?: string }) {
  const allume = useAllumage();
  const { traits, vifs, colonnes, rangs } = rangerTraits(mails, recents);
  const RANG = 24;
  return (
    <svg aria-hidden viewBox={`0 0 ${colonnes * PAS - (PAS - LARGE)} ${rangs * RANG - 6}`} className={cn("block w-full", className)}>
      {Array.from({ length: traits }, (_, i) => (
        <rect key={i} x={(i % colonnes) * PAS} y={Math.floor(i / colonnes) * RANG} width={LARGE} height={RANG - 6} rx="2"
          className={cn("trait-jauge", i < vifs ? "fill-[var(--progres)]" : "fill-[var(--progres-avant)]")} data-allume={allume} style={{ transitionDelay: `${Math.round((i / traits) * 640)}ms` }} />
      ))}
    </svg>
  );
}
