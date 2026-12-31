import type { ReactNode } from "react";

/**
 * Les initiales d'une marque ou d'une personne sans logo ni photo, à poser dans un élément `initiales-vives`.
 * Dans l'app iPhone, une grande lettre fine sur un carré blanc bordé d'un trait (Marc, 31 déc. 2026) : sa taille suit
 * celle du carré (`.lettres`, index.css). Ailleurs, elle garde la taille posée sur le carré.
 */
export function Lettres({ children }: { children: ReactNode }) {
  if (typeof children !== "string") return <>{children}</>;
  return <span className="lettres" data-seule={[...children].length === 1 || undefined}>{children}</span>;
}
