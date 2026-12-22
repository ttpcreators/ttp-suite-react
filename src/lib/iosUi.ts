import { useSyncExternalStore } from "react";

/*
 * Affichage iPhone : sur un écran de téléphone (< 768 px), l'app prend la forme
 * d'une app iOS (barre d'onglets en bas, grands titres, écran « Plus », feuilles…).
 * C'est le SEUL affichage téléphone (l'ancien menu flottant a été retiré).
 * La classe `ios-ui` sur <html> porte les règles CSS (index.css), toutes limitées
 * aux petits écrans.
 */

/** À appeler une fois au démarrage (avant le premier rendu). */
export function initIosUi(): void {
  document.documentElement.classList.add("ios-ui");
  try {
    localStorage.removeItem("ttp:ios"); // ancien réglage « Mode iPhone (bêta) »
  } catch {
    /* stockage indisponible */
  }
  // Clavier ouvert (un champ a le focus) : classe `kb-open`, qui cache la barre d'onglets
  // du bas. Sinon, sur iPhone, elle remonte au-dessus du clavier et masque le champ.
  const sync = () => document.documentElement.classList.toggle("kb-open", isTextEntry(document.activeElement));
  document.addEventListener("focusin", sync);
  // Au départ d'un champ, le focus passe parfois par <body> : on regarde au tour suivant.
  document.addEventListener("focusout", () => window.setTimeout(sync, 0));
  suivreClavier();
}

/** Zone encore visible quand le clavier est ouvert, ou null s'il est fermé (ou si on a zoomé). */
export function zoneSansClavier(v: { page: number; height: number; top: number; scale: number }): { top: number; height: number } | null {
  if (v.scale > 1.05 || v.page - v.height < 120) return null;
  return { top: Math.max(0, Math.round(v.top)), height: Math.round(v.height) };
}

/**
 * L'iPhone pose son clavier PAR-DESSUS la page et la fait glisser vers le haut : « Annuler » et
 * « Ajouter », en tête d'une feuille, sortaient de l'écran. On donne la zone visible au CSS
 * (classe `kb-sheet`, --kb-top, --kb-h) : la feuille s'y range, et le champ reste en vue.
 */
function suivreClavier(): void {
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement;
  const montrerChamp = () => {
    const champ = document.activeElement;
    if (root.classList.contains("kb-sheet") && isTextEntry(champ) && champ?.closest(".ios-sheet")) champ.scrollIntoView({ block: "nearest" });
  };
  const maj = () => {
    const zone = isPhoneNow() && isTextEntry(document.activeElement)
      ? zoneSansClavier({ page: root.clientHeight, height: vv.height, top: vv.offsetTop, scale: vv.scale })
      : null;
    const ouvre = !!zone && !root.classList.contains("kb-sheet");
    root.classList.toggle("kb-sheet", !!zone);
    if (!zone) return;
    root.style.setProperty("--kb-top", `${zone.top}px`);
    root.style.setProperty("--kb-h", `${zone.height}px`);
    if (ouvre) requestAnimationFrame(montrerChamp);
  };
  vv.addEventListener("resize", maj);
  vv.addEventListener("scroll", maj);
  // D'un champ à l'autre, clavier déjà ouvert.
  document.addEventListener("focusin", () => window.setTimeout(montrerChamp, 80));
  // Un appui sur un bouton retire d'abord le curseur : on attend que l'appui soit reçu avant de
  // réorganiser l'écran, sinon le bouton bouge sous le doigt et l'appui tombe à côté.
  document.addEventListener("focusout", () => window.setTimeout(maj, 120));
}

const NO_KEYBOARD = new Set(["checkbox", "radio", "range", "button", "submit", "reset", "file", "color", "image", "hidden"]);

/** Ce champ ouvre-t-il le clavier (ou la roue de choix) de l'iPhone ? */
export function isTextEntry(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") return !NO_KEYBOARD.has(((el as HTMLInputElement).type || "text").toLowerCase());
  return (el as HTMLElement).isContentEditable === true;
}

const phoneMq = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(max-width: 767px)") : null;

/** Écran de téléphone (moins de 768 px de large) ? Suit la rotation / le redimensionnement. */
export function isPhoneNow(): boolean {
  return !!phoneMq?.matches;
}

const wideMq = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(min-width: 1024px)") : null;

/** Écran large (1024 px et plus), où une liste et son détail tiennent côte à côte. */
export function useIsWide(): boolean {
  return useSyncExternalStore(
    (fn) => {
      wideMq?.addEventListener("change", fn);
      return () => wideMq?.removeEventListener("change", fn);
    },
    () => !!wideMq?.matches,
    () => false,
  );
}

export function useIsPhone(): boolean {
  return useSyncExternalStore(
    (fn) => {
      phoneMq?.addEventListener("change", fn);
      return () => phoneMq?.removeEventListener("change", fn);
    },
    () => !!phoneMq?.matches,
    () => false,
  );
}
