import { useEffect, useState } from "react";

/** Vrai quand au moins `px` pixels du haut de l'élément sont visibles à l'écran. */
export function useSeen(el: HTMLElement | null, px = 96): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!el || typeof IntersectionObserver === "undefined") return;
    // Le bas de l'écran est rogné : une zone qui affleure sous la barre d'onglets ne compte pas.
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { rootMargin: `0px 0px -${px + 90}px 0px` });
    io.observe(el);
    return () => {
      io.disconnect();
      setSeen(false);
    };
  }, [el, px]);
  return seen;
}
