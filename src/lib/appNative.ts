/**
 * App iPhone (dossier ios/, Capacitor) : les mêmes fichiers que le site, embarqués dans l'app et
 * servis depuis « capacitor://localhost ». Ce module réunit ce qui diffère du navigateur. Sur le
 * web, `estAppNative()` est faux et rien ici ne change le comportement de l'app.
 */

type PontCapacitor = { isNativePlatform?: () => boolean };

/** Ouverte depuis l'app iPhone ? (le pont est posé par iOS avant le premier script) */
export function estAppNative(): boolean {
  if (typeof window === "undefined") return false;
  return (window as Window & { Capacitor?: PontCapacitor }).Capacitor?.isNativePlatform?.() === true;
}

/** Adresse de l'app en ligne : la seule qu'on puisse partager ou donner à Google, Instagram… */
const EN_LIGNE = "https://app.ttpcreators.pro";

/** Origine à mettre dans un lien qui sort de l'app (partage, mot de passe oublié, document). */
export function origineWeb(): string {
  return estAppNative() ? EN_LIGNE : window.location.origin;
}

/** Page où Google, Instagram, TikTok ou YouTube renvoie après l'accord. */
export function pageRetour(): string {
  return estAppNative() ? `${EN_LIGNE}/` : window.location.origin + window.location.pathname;
}

/**
 * Part vers la page d'accord d'un service. Site : la page elle-même. App iPhone : une fenêtre
 * Safari par-dessus l'app (Google refuse les vues web) ; l'accord s'enregistre côté serveur, et
 * l'app se recharge quand la fenêtre se ferme, pour relire l'état.
 */
export async function ouvrirConnexion(url: string): Promise<void> {
  if (!estAppNative()) {
    window.location.href = url;
    return;
  }
  const { Browser } = await import("@capacitor/browser");
  const suivi = await Browser.addListener("browserFinished", () => {
    void suivi.remove();
    window.location.reload();
  });
  await Browser.open({ url });
}

/** Une adresse que l'iPhone doit ouvrir hors de l'app (site, mail, téléphone, WhatsApp…). */
export function estLienExterne(url: string): boolean {
  return /^(https?|mailto|tel|sms|whatsapp|readdle-spark):/i.test(url);
}

/**
 * À appeler une fois au démarrage. Dans l'app iPhone, un `window.open` lancé après une attente
 * est bloqué : on passe par une navigation, que l'app confie à iOS (Safari, WhatsApp, Mail…)
 * sans quitter la page. L'onglet vide ouvert d'avance (openLater.ts) n'existe pas ici : `null`,
 * et l'appelant ouvre l'adresse quand elle arrive.
 */
export function initAppNative(): void {
  if (!estAppNative()) return;
  window.open = (url) => {
    const cible = String(url ?? "");
    if (estLienExterne(cible)) window.location.href = cible;
    return null;
  };
}

function styleBarre(sombre: boolean): void {
  void import("@capacitor/core")
    .then(({ SystemBars, SystemBarsStyle }) => SystemBars.setStyle({ style: sombre ? SystemBarsStyle.Dark : SystemBarsStyle.Light }))
    .catch(() => {});
}

let barreVoulue = false;
let barreTenue = false;

/** Heure et batterie lisibles sur le thème choisi (le site le fait par ses balises meta). */
export function barreEtatNative(sombre: boolean): void {
  if (!estAppNative()) return;
  barreVoulue = sombre;
  if (!barreTenue) styleBarre(sombre);
}

/** L'animation d'ouverture choisit la barre à la place du thème ; `null` : elle la rend. */
export function barreEtatOuverture(sombre: boolean | null): void {
  if (!estAppNative()) return;
  barreTenue = sombre !== null;
  styleBarre(sombre ?? barreVoulue);
}
