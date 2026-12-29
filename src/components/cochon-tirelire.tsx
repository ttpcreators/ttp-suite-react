import { useEffect, useRef } from "react";
import { useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

/*
 * La tirelire qui reçoit une pièce, à côté de « Tu vas toucher » (Marc, 29 déc. 2026, à la place du
 * petit graphique). Une pièce tombe à l'ouverture de la page, puis de temps en temps. Entre deux, rien
 * ne bouge : la pièce attend au-dessus de la fente, comme sur l'image. Rien ne tombe si le téléphone
 * demande moins d'animations.
 *
 * Images détourées dans public/gains/. La pièce passe derrière le bord avant de la fente grâce au
 * découpage de son cadre ; les pourcentages se lisent dans le repère de l'image d'origine.
 */
const PAUSE_MS = 7000;
/** Tout ce qui est au-dessus du bord avant de la fente. */
const FENTE = "polygon(0 0, 100% 0, 100% 53.5%, 66.5% 54.2%, 63.5% 54.9%, 54.3% 56.8%, 48.2% 58.7%, 42.8% 60.2%, 38.5% 60.2%, 0 60.2%)";
const image = (nom: string) => `${import.meta.env?.BASE_URL ?? "/"}gains/${nom}.webp`;

/** `className` donne la largeur. La pièce dépasse d'un quart de la hauteur au-dessus. */
export function CochonTirelire({ className }: { className?: string }) {
  const calme = useReducedMotion() ?? false;
  const cochon = useRef<HTMLImageElement>(null);
  const piece = useRef<HTMLImageElement>(null);

  useEffect(() => {
    if (calme) return;
    const tomber = () => {
      if (document.hidden) return;
      piece.current?.animate(
        [
          { transform: "none", easing: "cubic-bezier(0.3, 0, 0.3, 1)" },
          { transform: "translateY(-6%)", offset: 0.1, easing: "cubic-bezier(0.5, 0, 0.9, 0.6)" },
          { transform: "translate(1%, 135%) scale(0.95)", opacity: 1, offset: 0.27 },
          { transform: "translate(1%, 135%) scale(0.95)", opacity: 0, offset: 0.271 },
          { transform: "translateY(-150%)", opacity: 0, offset: 0.272 },
          { transform: "translateY(-150%)", opacity: 1, offset: 0.55, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
          { transform: "none" },
        ],
        { duration: 2200 },
      );
      cochon.current?.animate(
        [
          { transform: "none", easing: "ease-out" },
          { transform: "scale(1.035, 0.94)", offset: 0.2, easing: "ease-in-out" },
          { transform: "scale(0.985, 1.025)", offset: 0.5, easing: "ease-in-out" },
          { transform: "scale(1.006, 0.994)", offset: 0.75, easing: "ease-out" },
          { transform: "none" },
        ],
        { duration: 620, delay: 500 },
      );
    };
    const premier = setTimeout(tomber, 700);
    const suite = setInterval(tomber, PAUSE_MS);
    return () => {
      clearTimeout(premier);
      clearInterval(suite);
    };
  }, [calme]);

  return (
    <span aria-hidden className={cn("pointer-events-none relative block aspect-[436/430] shrink-0", className)}>
      <img ref={cochon} src={image("tirelire")} alt="" draggable={false} className="block h-full w-full origin-bottom" />
      <span className="absolute inset-x-0 -top-full h-[200%]" style={{ clipPath: FENTE }}>
        <img ref={piece} src={image("piece")} alt="" draggable={false} className="absolute left-[36.24%] top-[36.86%] w-[30.73%]" />
      </span>
    </span>
  );
}
