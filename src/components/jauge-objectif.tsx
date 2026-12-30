import { useEffect, useId, useState } from "react";
import { useReducedMotion } from "motion/react";
import { traitsAllumes } from "@/lib/jauge";
import { rangerTraits } from "@/lib/mailsPourToi";
import { cn } from "@/lib/utils";

/*
 * L'objectif du mois en petits traits qui s'allument, comme une batterie qui se charge (Marc,
 * 30 déc. 2026, d'après une image de jauge). Ils s'allument l'un après l'autre à l'ouverture, puis plus
 * rien ne bouge. Les teintes suivent la couleur principale de l'app (--jauge-1 à --jauge-3).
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
  const degrade = useId().replace(/[^a-zA-Z0-9]/g, "");
  const allume = useAllumage();
  const pleins = traitsAllumes(signe, cible, TRAITS);
  const traits = Array.from({ length: TRAITS }, (_, i) => i);
  return (
    <svg aria-hidden viewBox={`0 0 ${TRAITS * PAS - (PAS - LARGE)} ${haut}`} className={cn("block w-full", className)}>
      <linearGradient id={degrade} gradientUnits="userSpaceOnUse" x1="0" x2={Math.max(1, pleins) * PAS}>
        <stop offset="0" stopColor="var(--jauge-1)" />
        <stop offset="0.55" stopColor="var(--jauge-2)" />
        <stop offset="1" stopColor="var(--jauge-3)" />
      </linearGradient>
      {traits.map((i) => (
        <rect key={i} x={i * PAS} width={LARGE} height={haut} rx="2" className={attendu ? "fill-primary/25" : "fill-foreground/[0.09]"} />
      ))}
      {traits.map((i) => (
        <rect key={i} x={i * PAS} width={LARGE} height={haut} rx="2" fill={`url(#${degrade})`} className="trait-jauge" data-allume={allume && i < pleins} style={{ transitionDelay: `${i * 16}ms` }} />
      ))}
    </svg>
  );
}

/**
 * Un trait par mail envoyé pour un créateur, les plus récents d'abord : ceux des 7 derniers jours sont
 * vifs, les autres pâles. Les nombres sont écrits à côté : le dessin est muet pour VoiceOver.
 */
export function TraitsMails({ mails, recents, className }: { mails: number; recents: number; className?: string }) {
  const degrade = useId().replace(/[^a-zA-Z0-9]/g, "");
  const allume = useAllumage();
  const { traits, vifs, colonnes, rangs } = rangerTraits(mails, recents);
  const RANG = 24;
  return (
    <svg aria-hidden viewBox={`0 0 ${colonnes * PAS - (PAS - LARGE)} ${rangs * RANG - 6}`} className={cn("block w-full", className)}>
      <linearGradient id={degrade} gradientUnits="userSpaceOnUse" x1="0" x2={Math.min(colonnes, Math.max(1, vifs)) * PAS}>
        <stop offset="0" stopColor="var(--jauge-1)" />
        <stop offset="0.55" stopColor="var(--jauge-2)" />
        <stop offset="1" stopColor="var(--jauge-3)" />
      </linearGradient>
      {Array.from({ length: traits }, (_, i) => (
        <rect key={i} x={(i % colonnes) * PAS} y={Math.floor(i / colonnes) * RANG} width={LARGE} height={RANG - 6} rx="2"
          fill={i < vifs ? `url(#${degrade})` : undefined} className={cn("trait-jauge", i >= vifs && "fill-primary/40")} data-allume={allume} style={{ transitionDelay: `${Math.round((i / traits) * 640)}ms` }} />
      ))}
    </svg>
  );
}
