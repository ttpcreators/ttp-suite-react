import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronDown } from "@/components/icons";
import { cleanSignature } from "@/lib/mailSignature";
import { cn } from "@/lib/utils";

/*
 * La signature qui partira avec le mail, montrée sous le texte (Marc, 29 déc. 2026) : la vraie,
 * logo compris, comme la marque la verra, ou « Sans signature ». Posée dans toutes les fenêtres
 * d'écriture : `html` est exactement ce que l'envoi ajoute ("" = rien).
 */

/** La signature dessinée : jamais cliquable, réduite si elle est plus large que l'écran. */
function Dessin({ html }: { html: string }) {
  const cadre = useRef<HTMLDivElement>(null);
  const dedans = useRef<HTMLDivElement>(null);
  const propre = useMemo(() => cleanSignature(html), [html]);
  const ajuster = useCallback(() => {
    const c = cadre.current;
    const d = dedans.current;
    if (!c || !d) return;
    d.style.zoom = "1";
    const large = d.scrollWidth;
    if (c.clientWidth && large > c.clientWidth) d.style.zoom = String(Math.max(0.5, c.clientWidth / large));
  }, []);
  useLayoutEffect(() => {
    ajuster();
    const c = cadre.current;
    if (!c || typeof ResizeObserver === "undefined") return;
    const o = new ResizeObserver(ajuster);
    o.observe(c);
    return () => o.disconnect();
  }, [ajuster, propre]);
  return (
    // Fond blanc dans tous les thèmes : une signature est dessinée pour une page blanche.
    <div className="rounded-xl bg-white p-3 text-[13px] leading-normal text-zinc-900">
      <div ref={cadre} className="overflow-hidden">
        {/* Un logo change la largeur une fois chargé. */}
        <div ref={dedans} inert onLoadCapture={ajuster} className="[&_img]:inline-block [&_img]:h-auto [&_img]:max-w-full" dangerouslySetInnerHTML={{ __html: propre }} />
      </div>
    </div>
  );
}

export function ApercuSignature({ html, replie = false, vide = "Sans signature", className }: {
  /** Ce que l'envoi ajoute sous le texte ("" = pas de signature). */
  html: string;
  /** Une seule ligne, la signature s'ouvre d'un appui (zone de réponse, plus petite). */
  replie?: boolean;
  /** Ce qu'on lit quand rien n'est ajouté. */
  vide?: string;
  className?: string;
}) {
  const [ouvert, setOuvert] = useState(false);
  if (!html.trim()) return <p className={cn("text-[12.5px] text-muted-foreground", className)}>{vide}</p>;
  if (!replie) {
    return (
      <div className={className}>
        <p className="mb-1.5 text-[12.5px] text-muted-foreground">Signature</p>
        <Dessin html={html} />
      </div>
    );
  }
  return (
    <div className={className}>
      <button type="button" onClick={() => setOuvert((v) => !v)} aria-expanded={ouvert}
        className="-my-1.5 flex min-h-9 items-center gap-1 text-[12.5px] text-muted-foreground transition-colors hover:text-foreground">
        Avec signature
        <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", ouvert && "rotate-180")} aria-hidden />
      </button>
      {ouvert && <div className="mt-2"><Dessin html={html} /></div>}
    </div>
  );
}
