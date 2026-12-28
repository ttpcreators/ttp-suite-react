import { barreEtatNative } from "@/lib/appNative";
import { CLE_LOCALE_FOND, barreGardee } from "./fondVerre";

/**
 * Thème de l'appareil (Clair, Verre, Noir, Auto). La couleur d'accent est toujours le bleu
 * du thème : l'ancien choix de couleur et de dégradé (« ttp:accent ») est effacé au
 * démarrage.
 */

const KEY = "ttp:accent";

/** À appeler au démarrage (avant le rendu) pour éviter tout flash de bleu. */
export function initAccent(): void {
  // Couleur d'accent et dégradés retirés (22/12/2026) : bleu pour tout le monde.
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* stockage indispo */
  }
  // Thème mémorisé : posé AVANT le premier rendu (pas de flash blanc).
  applyTheme(resolveTheme(getThemeChoice()));
  // L'ancien réglage « style sombre » (Minuit / Classique) n'existe plus.
  try {
    localStorage.removeItem("ttp:darkStyle");
  } catch {
    /* stockage indispo */
  }
}

// ── Thème mémorisé par appareil : Clair (par défaut, valeur « studio »), Verre (un verre fumé posé
// sur une photo, sombre, à choisir soi-même), Noir, ou Auto (suit l'appareil) ──
const THEME_KEY = "ttp:theme";
export type ThemeChoice = "studio" | "verre" | "noir" | "auto";
export type ResolvedTheme = Exclude<ThemeChoice, "auto">;

export const THEME_CHOICES: { value: ThemeChoice; label: string }[] = [
  { value: "studio", label: "Clair" },
  { value: "verre", label: "Verre" },
  { value: "noir", label: "Noir" },
  { value: "auto", label: "Auto" },
];

export function getThemeChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(THEME_KEY);
    // « dark » = l'ancien réglage sombre, devenu Noir.
    if (v === "dark" || v === "noir") return "noir";
    if (v === "auto" || v === "verre") return v;
    // Rien d'enregistré (ou l'ancien « clair », retiré le 22/12/2026) : Clair.
    return "studio";
  } catch {
    return "studio";
  }
}

/** Auto : Noir si l'appareil est en sombre, Clair sinon. */
export function resolveTheme(choice: ThemeChoice): ResolvedTheme {
  if (choice !== "auto") return choice;
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "noir" : "studio";
  } catch {
    return "studio";
  }
}

export function setThemeChoice(choice: ThemeChoice): void {
  try {
    if (choice === "studio") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, choice);
  } catch {
    /* stockage indispo : le thème reste valable pour la session */
  }
}

/** Verre : teinte du haut de l'écran sur téléphone (la même que dans index.html), ou celle
 *  de la photo choisie par l'équipe, lue dans la copie gardée sur l'appareil. */
const VERRE_BAR = "#22272b";
function verreBar(): string {
  try {
    return barreGardee(localStorage.getItem(CLE_LOCALE_FOND)) ?? VERRE_BAR;
  } catch {
    return VERRE_BAR;
  }
}

/** La photo du Verre vient de changer : la teinte du haut de l'écran la suit. */
export function syncVerreBar(): void {
  if (document.documentElement.dataset.theme === "verre") document.querySelector('meta[name="theme-color"]')?.setAttribute("content", verreBar());
}

/** Style de barre d'état lu au lancement (iPhone : l'app installée ne le relit qu'au prochain lancement). */
let launchBarStyle: string | null = null;
let relaunchToldFor: string | null = null;
const isStandalone = () =>
  (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia?.("(display-mode: standalone)").matches === true;

/** Pose le thème sur <html> : attribut data-theme, classe .dark (variante Tailwind) et barre d'état. */
export function applyTheme(theme: ResolvedTheme): void {
  const el = document.documentElement;
  // Noir et Verre sont deux thèmes sombres : même classe .dark (jetons et variantes « dark: »
  // du Noir, que le bloc VERRE de index.css complète), même barre d'état.
  const dark = theme !== "studio";
  const bar = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
  launchBarStyle ??= bar?.getAttribute("content") ?? "default";
  const wanted = dark ? "black-translucent" : "default";
  // App installée sur iPhone : passer de clair à noir (ou l'inverse) ne change le haut de
  // l'écran (heure, batterie) qu'au prochain lancement. On le dit une fois, clairement.
  if (wanted !== launchBarStyle && relaunchToldFor !== wanted && isStandalone()) {
    relaunchToldFor = wanted;
    window.setTimeout(() => void import("@/components/ui/toast").then(({ toast }) =>
      toast("Ferme puis rouvre l'app : le haut de l'écran prendra aussi ce thème.", { duration: 7000 })), 300);
  }
  el.dataset.theme = theme;
  el.classList.toggle("dark", dark);
  // Posée au lancement par index.html pour le squelette : elle suit ensuite le thème choisi.
  el.classList.toggle("boot-verre", theme === "verre");
  // Couleur de la barre d'état (iPhone : appliquée au prochain lancement de l'app installée).
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "verre" ? verreBar() : dark ? "#0e0e10" : "#f4f5f7");
  document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.setAttribute("content", dark ? "black-translucent" : "default");
  barreEtatNative(dark);
}
