import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** Largeur d'une page A4 à l'écran (210 mm à 96 ppp). */
const A4_PX = 794;

/**
 * Un document (contrat, facture, bilan) posé comme une feuille A4, réduite à la largeur disponible :
 * sur téléphone, on voit la page entière telle qu'elle sortira en PDF, jamais des colonnes coupées.
 * `delai` : courte pause pendant la saisie, avant de redessiner. La hauteur vient de `className`.
 */
export function FeuilleA4({ html, title, className, delai = 0, sandbox = "allow-same-origin" }: { html: string; title: string; className?: string; delai?: number; /** Aucun script n'est jamais autorisé. */ sandbox?: "" | "allow-same-origin" }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const scrollY = useRef(0);
  const [shown, setShown] = useState(html);
  const [dim, setDim] = useState({ w: 0, h: 0 });

  // On garde l'endroit où l'on lisait : sinon chaque lettre saisie ramènerait en haut.
  useEffect(() => {
    if (html === shown) return;
    const t = window.setTimeout(() => {
      try {
        scrollY.current = frameRef.current?.contentWindow?.scrollY ?? 0;
      } catch {
        scrollY.current = 0;
      }
      setShown(html);
    }, delai);
    return () => window.clearTimeout(t);
  }, [html, shown, delai]);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const update = () => setDim({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const scale = dim.w ? Math.min(1, dim.w / A4_PX) : 0;

  return (
    // Toujours blanche, même en sombre : c'est le papier.
    <div ref={boxRef} className={cn("relative mx-auto w-full max-w-[794px] overflow-hidden bg-white", className)}>
      {scale > 0 && (
        <iframe
          ref={frameRef}
          title={title}
          srcDoc={shown}
          // allow-same-origin : les polices du document (public/fonts) se chargent, et on peut
          // relire la position de lecture.
          sandbox={sandbox}
          onLoad={() => {
            try {
              frameRef.current?.contentWindow?.scrollTo(0, scrollY.current);
            } catch {
              /* rien : on reste en haut */
            }
          }}
          style={{ width: A4_PX, maxWidth: "none", height: dim.h / scale, transform: `scale(${scale})`, transformOrigin: "top left", border: 0 }}
        />
      )}
    </div>
  );
}
