import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * Un long texte montre ses premières lignes, puis « Voir plus » (Marc, 30 déc. 2026 : « un bouton qui
 * permet d'afficher le reste, partout où il y a beaucoup de texte »). Un texte court s'affiche en
 * entier, sans bouton ; un texte qui dépasse d'une seule ligne aussi : le bouton prendrait sa place.
 *
 * Jamais dans une ligne qui s'ouvre déjà d'un toucher (un bouton ne va pas dans un bouton) : là, le
 * texte se coupe et la suite est dans la fiche. Pour plusieurs textes qui ont chacun un titre, voir
 * `Accordeon`.
 */
export function TexteRepliable({ children, lignes = 4, className }: { children: ReactNode; lignes?: number; className?: string }) {
  const t = useT();
  const texte = useRef<HTMLParagraphElement>(null);
  const [ouvert, setOuvert] = useState(false);
  const [long, setLong] = useState(false);

  // Mesuré à l'écran : la même note tient en trois lignes sur un ordinateur et en sept sur un téléphone.
  useLayoutEffect(() => {
    const el = texte.current;
    if (!el) return;
    const mesurer = () => {
      const s = getComputedStyle(el);
      const ligne = parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.45;
      if (el.clientWidth) setLong(el.scrollHeight > ligne * (lignes + 1) + ligne / 2);
    };
    mesurer();
    const taille = new ResizeObserver(mesurer);
    taille.observe(el);
    return () => taille.disconnect();
  }, [children, lignes]);

  const basculer = () => {
    setOuvert(!ouvert);
    // Refermé alors que le début était déjà passé en haut de l'écran : on y revient.
    if (ouvert && (texte.current?.getBoundingClientRect().top ?? 0) < 60) texte.current?.scrollIntoView({ block: "center" });
  };

  return (
    <div className="min-w-0">
      <p
        ref={texte}
        className={cn("whitespace-pre-line [overflow-wrap:anywhere]", className)}
        style={long && !ouvert ? { display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: lignes, overflow: "hidden" } : undefined}
      >
        {children}
      </p>
      {long && (
        <button
          type="button"
          aria-expanded={ouvert}
          onClick={(e) => {
            e.stopPropagation();
            basculer();
          }}
          className="relative mt-1 inline-flex h-7 items-center text-[13px] text-primary after:absolute after:-inset-x-3 after:-inset-y-2"
        >
          {ouvert ? t("Voir moins") : t("Voir plus")}
        </button>
      )}
    </div>
  );
}
