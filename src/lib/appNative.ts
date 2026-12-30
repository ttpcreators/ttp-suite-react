/**
 * App iPhone (dossier ios/, Capacitor) : les mêmes fichiers que le site, embarqués dans l'app et
 * servis depuis « capacitor://localhost ». Ce module réunit ce qui diffère du navigateur. Sur le
 * web, `estAppNative()` est faux et rien ici ne change le comportement de l'app.
 */
import { apercuIphone } from "./fichierSur";
import { lienInstagram, type LienInstagram } from "./lienInstagram";

type PontCapacitor = { isNativePlatform?: () => boolean };

/** Ouverte depuis l'app iPhone ? (le pont est posé par iOS avant le premier script) */
export function estAppNative(): boolean {
  if (typeof window === "undefined") return false;
  return (window as Window & { Capacitor?: PontCapacitor }).Capacitor?.isNativePlatform?.() === true;
}

/** Mise en page propre à l'app iPhone (classe posée au lancement, réglages dans index.css) ? */
export function estMiseEnPageIphone(): boolean {
  return typeof document !== "undefined" && document.documentElement.classList.contains("app-iphone");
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
  // Réglages propres à l'iPhone dans index.css (police d'Apple, titres).
  document.documentElement.classList.add("app-iphone");
  fermerClavierAuToucher();
  remonterAuToucherDuHaut();
  instagramDansSonApp();
  window.open = (url) => {
    const cible = String(url ?? "");
    const instagram = lienInstagram(cible);
    if (instagram) {
      ouvrirInstagram(instagram);
      return null;
    }
    const fichier = apercuIphone(cible);
    // Un fichier de l'agence s'ouvre dans l'app (visionneuse d'iOS) ; s'il résiste, comme un lien.
    if (fichier)
      void import("./natif")
        .then(({ natif }) => natif((p) => p.apercu(fichier)))
        .then((r) => {
          if (!r && fichier.url !== "demo") window.location.href = cible;
        });
    else if (estLienExterne(cible)) window.location.href = cible;
    return null;
  };
}

/** L'app Instagram ; Safari seulement si elle n'est pas installée. */
function ouvrirInstagram(l: LienInstagram): void {
  void import("./natif")
    .then(({ natif }) => natif((p) => p.ouvrirLien(l.app ? { lien: l.lien, app: l.app } : { lien: l.lien })))
    .then((r) => {
      if (!r?.ouvert) window.location.href = l.lien;
    });
}

/** Tout lien Instagram touché dans l'app, où qu'il soit. Pris avant la page : un lien posé dans une ligne arrête souvent le geste. */
function instagramDansSonApp(): void {
  document.addEventListener("click", (e) => {
    const a = e.target instanceof Element ? e.target.closest("a[href]") : null;
    const l = a && lienInstagram((a as HTMLAnchorElement).href);
    if (!l) return;
    e.preventDefault();
    ouvrirInstagram(l);
  }, { capture: true });
}

/** Ce qu'on peut toucher sans fermer le clavier : un champ, un bouton, un menu, un choix. */
const GARDE_CLAVIER = "input, textarea, select, button, a, label, summary, [contenteditable], [role=button], [role=option], [role=menuitem], [role=tab], [role=switch]";

/**
 * L'app n'a pas la barre de Safari au-dessus du clavier (CapacitorView.swift) : comme dans
 * Messages ou Mail, le clavier se ferme en touchant la page ou en la faisant glisser vers le bas.
 */
function fermerClavierAuToucher(): void {
  let depart: { x: number; y: number; libre: boolean; glisse: boolean } | null = null;
  const fermer = () => {
    const champ = document.activeElement;
    if (champ instanceof HTMLElement && champ !== document.body) champ.blur();
  };
  document.addEventListener("touchstart", (e) => {
    const doigt = e.touches[0];
    const cible = e.target instanceof Element ? e.target : null;
    depart = document.documentElement.classList.contains("kb-open") && e.touches.length === 1
      ? { x: doigt.clientX, y: doigt.clientY, libre: !cible?.closest(GARDE_CLAVIER), glisse: !cible?.closest("input, textarea, select, [contenteditable]") }
      : null;
  }, { passive: true });
  document.addEventListener("touchmove", (e) => {
    if (!depart?.glisse) return;
    // Une recherche : faire défiler ses résultats, dans un sens ou dans l'autre, ferme le clavier.
    const dy = e.touches[0].clientY - depart.y;
    const recherche = (document.activeElement as HTMLInputElement | null)?.type === "search";
    if ((recherche ? Math.abs(dy) : dy) < 48) return;
    depart = null;
    fermer();
  }, { passive: true });
  document.addEventListener("touchend", (e) => {
    const doigt = e.changedTouches[0];
    if (depart?.libre && Math.hypot(doigt.clientX - depart.x, doigt.clientY - depart.y) < 10) fermer();
    depart = null;
  }, { passive: true });
}

/** Toucher l'heure, tout en haut : la page (ou la feuille ouverte) remonte au début, comme partout sur iPhone. */
function remonterAuToucherDuHaut(): void {
  void import("@capacitor/core")
    .then(({ SystemBars }) => SystemBars.addListener("statusTap", () => {
      let el: Element | null = document.elementFromPoint(window.innerWidth / 2, window.innerHeight * 0.6);
      for (; el; el = el.parentElement) {
        if (el.scrollTop > 0 && el.scrollHeight > el.clientHeight) {
          el.scrollTo({ top: 0, behavior: "smooth" });
          return;
        }
      }
    }))
    .catch(() => {});
}

function styleBarre(sombre: boolean): void {
  void import("@capacitor/core")
    .then(({ SystemBars, SystemBarsStyle }) => SystemBars.setStyle({ style: sombre ? SystemBarsStyle.Dark : SystemBarsStyle.Light }))
    .catch(() => {});
}

/** Heure et batterie lisibles sur le thème choisi (le site le fait par ses balises meta). */
export function barreEtatNative(sombre: boolean): void {
  if (!estAppNative()) return;
  styleBarre(sombre);
}
