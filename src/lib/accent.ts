import { barreEtatNative } from "@/lib/appNative";
import { CLE_LOCALE_FOND, barreGardee } from "./fondVerre";
import { degrade, lireCouleur, teintes } from "./couleurPrincipale";

/**
 * Thème de l'appareil (Clair, Verre, Noir, Auto) et couleur principale (le bleu, ou celle choisie
 * dans Paramètres › Apparence). Les deux sont propres à l'appareil.
 */

/** L'ancien choix de couleur et de dégradé, retiré le 22/12/2026. */
const ANCIENNE_CLE = "ttp:accent";
const COULEUR_KEY = "ttp:couleur";

/** À appeler au démarrage (avant le rendu) pour éviter tout flash de bleu. */
export function initAccent(): void {
  try {
    localStorage.removeItem(ANCIENNE_CLE);
    couleur = lireCouleur(localStorage.getItem(COULEUR_KEY));
  } catch {
    /* stockage indispo */
  }
  // Thème et couleur mémorisés : posés AVANT le premier rendu (pas de flash blanc ni bleu).
  applyTheme(resolveTheme(getThemeChoice()));
  // L'ancien réglage « style sombre » (Minuit / Classique) n'existe plus.
  try {
    localStorage.removeItem("ttp:darkStyle");
  } catch {
    /* stockage indispo */
  }
}

// ── Couleur principale mémorisée par appareil : une couleur prête, « #rrggbb », ou rien (le bleu) ──
let couleur = "";
const suiveurs = new Set<() => void>();

export const couleurChoisie = (): string => couleur;

/** Prévient quand la couleur change (pour useSyncExternalStore). */
export function suivreCouleur(f: () => void): () => void {
  suiveurs.add(f);
  return () => suiveurs.delete(f);
}

/** Garde la couleur sur cet appareil et repeint l'app tout de suite. Vide : le bleu. */
export function choisirCouleur(choix: string): void {
  couleur = lireCouleur(choix);
  try {
    if (couleur) localStorage.setItem(COULEUR_KEY, couleur);
    else localStorage.removeItem(COULEUR_KEY);
  } catch {
    /* stockage indispo : la couleur reste valable pour la session */
  }
  poserCouleur(resolveTheme(getThemeChoice()));
  suiveurs.forEach((f) => f());
}

/** Pose la couleur en ligne sur <html> : elle passe devant celle du thème. Le bleu n'écrit rien. */
function poserCouleur(theme: ResolvedTheme): void {
  const el = document.documentElement;
  const t = teintes(couleur, theme);
  const jauge = t && degrade(t.fond, theme);
  const jetons = {
    "--accent": t?.fond, "--on-accent": t?.sur, "--accent-texte": t?.texte, "--badge": t?.fond, "--on-badge": t?.sur,
    "--jauge-1": jauge?.[0], "--jauge-2": jauge?.[1], "--jauge-3": jauge?.[2],
  };
  for (const [nom, valeur] of Object.entries(jetons)) {
    if (valeur) el.style.setProperty(nom, valeur);
    else el.style.removeProperty(nom);
  }
  // Suivi par la barre d'onglets d'iOS, qui ne lit pas les jetons (lib/barreNative.ts).
  if (couleur) el.dataset.couleur = couleur;
  else delete el.dataset.couleur;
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
  poserCouleur(theme);
  el.dataset.theme = theme;
  el.classList.toggle("dark", dark);
  // Posée au lancement par index.html pour le squelette : elle suit ensuite le thème choisi.
  el.classList.toggle("boot-verre", theme === "verre");
  // Couleur de la barre d'état (iPhone : appliquée au prochain lancement de l'app installée).
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "verre" ? verreBar() : dark ? "#0e0e10" : "#f4f5f7");
  document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.setAttribute("content", dark ? "black-translucent" : "default");
  barreEtatNative(dark);
}
