import { cn } from "@/lib/utils";

/*
 * Squelettes de chargement à la forme du contenu (tour visuel du 22/12) : plus de pastille
 * « Chargement… ». Une page passe directement du squelette au contenu, à la même place.
 * Barres grises qui pulsent doucement (coupé si l'appareil demande moins d'animations) ;
 * le texte n'est lu que par les lecteurs d'écran (`label`).
 */
const bar = "rounded-full bg-field motion-safe:animate-pulse";
const card = "rounded-[20px] bg-surface";

/** Une barre grise seule (titre, chiffre, sous-titre réservé). */
export function LoadingBar({ className }: { className?: string }) {
  return <span aria-hidden className={cn("block", bar, "h-3.5 w-32", className)} />;
}

/** Une liste dans une carte blanche : une ligne par élément (rond, deux traits, un trait à droite). */
export function LoadingRows({ rows = 4, label = "Chargement", bare = false, className }: { rows?: number; label?: string; bare?: boolean; className?: string }) {
  return (
    <div role="status" aria-label={label} className={cn(!bare && card, "divide-y divide-border overflow-hidden", className)}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} aria-hidden className="flex items-center gap-3 px-4 py-3.5">
          <span className="size-9 shrink-0 rounded-full bg-field motion-safe:animate-pulse" />
          <span className="flex min-w-0 flex-1 flex-col gap-2">
            <span className={cn(bar, "h-3.5")} style={{ width: `${46 - ((i * 13) % 20)}%` }} />
            <span className={cn(bar, "h-3")} style={{ width: `${30 - ((i * 7) % 12)}%` }} />
          </span>
          <span className={cn(bar, "hidden h-3 w-16 sm:block")} />
        </div>
      ))}
    </div>
  );
}

/** Une bande de chiffres (2 à 4) dans une carte blanche. */
export function LoadingFigures({ count = 4, className }: { count?: number; className?: string }) {
  return (
    <div aria-hidden className={cn(card, "grid grid-cols-2 gap-5 p-5", count >= 4 && "md:grid-cols-4", count === 3 && "md:grid-cols-3", className)}>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="flex flex-col gap-3">
          <span className={cn(bar, "h-3 w-24")} />
          <span className={cn(bar, "h-8 w-16")} />
          <span className={cn(bar, "h-3 w-28")} />
        </span>
      ))}
    </div>
  );
}

/** Un tableau par étapes (Collabs) : des colonnes grises avec quelques cartes blanches. */
export function LoadingBoard({ columns = 5, label = "Chargement" }: { columns?: number; label?: string }) {
  const cards = [1, 2, 3, 1, 1, 2];
  return (
    <div role="status" aria-label={label} className="flex gap-3 overflow-hidden">
      {Array.from({ length: columns }, (_, c) => (
        <div key={c} aria-hidden className="flex min-w-[200px] flex-1 flex-col gap-2 rounded-[20px] bg-field/60 p-2">
          <span className={cn(bar, "mx-2 my-2 h-3.5 w-20")} />
          {Array.from({ length: cards[c % cards.length] }, (_, k) => (
            <span key={k} className={cn(card, "flex flex-col gap-2.5 p-3")}>
              <span className={cn(bar, "h-3.5 w-3/5")} />
              <span className={cn(bar, "h-3 w-4/5")} />
              <span className={cn(bar, "h-1.5 w-full")} />
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * La grande phrase d'une page (PhraseAccueil) : des lignes grises à sa hauteur exacte.
 * `lines` = lignes sur téléphone ; `desk` = lignes sur ordinateur (la phrase y est plus large).
 */
export function LoadingPhrase({ className, lines = 1, desk }: { className?: string; lines?: number; desk?: number }) {
  const d = desk ?? lines;
  return (
    <div aria-hidden className={cn("flex flex-col", className)}>
      {Array.from({ length: Math.max(lines, d) }, (_, i) => (
        <div key={i} className={cn("flex h-[25px] items-center md:h-[41px]", i >= lines && "max-md:hidden", i >= d && "md:hidden")}>
          <span className={cn(bar, "h-[18px] md:h-7")} style={{ width: i === Math.max(lines, d) - 1 && i > 0 ? "min(360px,55%)" : "min(620px,88%)" }} />
        </div>
      ))}
    </div>
  );
}

/** Une rangée d'outils (Filtres à gauche, affichage à droite) à la hauteur des vrais boutons. */
export function LoadingToolbar({ className, right = true }: { className?: string; right?: boolean }) {
  return (
    <div aria-hidden className={cn("flex h-9 items-center justify-between gap-3", className)}>
      <span className="h-9 w-24 rounded-[12px] bg-field motion-safe:animate-pulse" />
      {right && <span className="hidden h-9 w-72 rounded-[12px] bg-field motion-safe:animate-pulse sm:block" />}
    </div>
  );
}

/** Une case de chiffre (BigStat) : mêmes lignes de texte, barres grises à la place. */
export function LoadingStat() {
  const fill = "absolute left-0 rounded-full bg-field motion-safe:animate-pulse";
  return (
    <span aria-hidden className="block min-w-0 p-3">
      <span className="relative block text-[12.5px]">{"\u00A0"}<span className={cn(fill, "inset-y-[3px] w-20")} /></span>
      <span className="relative mt-1 block text-[30px] leading-none sm:text-[40px]">{"\u00A0"}<span className={cn(fill, "inset-y-[4px] w-10")} /></span>
    </span>
  );
}
