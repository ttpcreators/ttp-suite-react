import { useEffect, useRef, useState, type RefObject } from "react";
import { estAppNative } from "./appNative";
import { pourBlanc } from "./couleurPrincipale";
import { natif } from "./natif";

/**
 * La barre du bas de l'app iPhone est un vrai composant d'iOS (`ios/App/App/TTPBarre.swift`).
 *
 * La barre web (`IosTabBar`) reste la source : elle dit quels onglets montrer, lequel est ouvert
 * et combien de nouveautés. Elle garde sa place à l'écran, invisible, ce qui sert de témoin : dès
 * qu'une feuille, une fenêtre ou l'écran d'ouverture la recouvre, la barre d'iOS s'efface. Si le
 * pont ne répond pas, la barre web reste visible : l'app a toujours un menu.
 */
export type OngletNatif = { id: string; titre: string; pastille: string | null };
export type RondNatif = { titre: string; pastille: string | null; actif: boolean; actions: { id: string; titre: string }[] };
export type BarreNative = { onglets: OngletNatif[]; actif: string; rond: RondNatif | null };
type Gestes = { onglet: (id: string) => void; /** Ligne du menu du rond ; vide : le rond lui-même. */ action: (id: string) => void };

/**
 * La barre d'iOS survit à un rechargement de la page (déconnexion, mise à jour) : elle est rangée
 * quand la page part et quand une autre démarre, puis revient si la nouvelle page a un menu.
 */
export function initBarreNative(): void {
  if (!estAppNative()) return;
  const ranger = () => void natif((p) => p.barreVisible({ visible: false, anime: false }));
  ranger();
  window.addEventListener("pagehide", ranger);
}

/**
 * Les icônes de la barre et du menu « + » sont celles d'iOS (SF Symbols), comme dans une app
 * d'Apple (Marc, 29/12/2026) : au trait fin partout, barre comprise (les pleines ont été refusées). Sans symbole ici, ou
 * sur un iOS qui ne le connaît pas, l'icône de la barre web est dessinée à sa place.
 */
const SYMBOLES: Record<string, string> = {
  "onglet:aujourdhui": "house",
  "onglet:accueil": "house",
  "onglet:collabs": "briefcase",
  "onglet:missions": "briefcase",
  "onglet:roster": "person.2",
  "onglet:createurs": "person.2",
  "onglet:mails": "envelope",
  "onglet:todo": "checkmark.circle",
  "action:todo:new": "checkmark.circle",
  "action:mail:new": "envelope",
  "action:event:new": "calendar",
  "action:collab:new": "briefcase",
  "action:brief:new": "doc.text",
  "action:contact:new": "person.crop.circle",
  "action:roster:new": "person.badge.plus",
  "action:tache": "checkmark.circle",
  "action:idee": "lightbulb",
  "action:gains": "eurosign.circle",
  "action:mediakit": "photo",
  "action:menu": "line.3.horizontal",
  "action:page": "plus",
  "action:nouvelles": "bubble.left",
  "action:signer": "signature",
};
const symbole = (cle: string): string | null => SYMBOLES[cle] ?? null;

/** L'icône en PNG (base64), 3 pixels par point : iOS la teinte lui-même. */
async function dessiner(svg: SVGElement | null | undefined, cote: number): Promise<string | null> {
  if (!svg) return null;
  const copie = svg.cloneNode(true) as SVGElement;
  copie.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copie.setAttribute("width", String(cote * 3));
  copie.setAttribute("height", String(cote * 3));
  copie.removeAttribute("class");
  copie.setAttribute("style", "color:#000");
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copie))}`;
  await image.decode();
  const toile = document.createElement("canvas");
  toile.width = toile.height = cote * 3;
  toile.getContext("2d")?.drawImage(image, 0, 0, cote * 3, cote * 3);
  return toile.toDataURL("image/png").split(",")[1] ?? null;
}

/** Une photo (la peluche d'Alfred) en PNG, coins arrondis : iOS garde ses couleurs. */
async function dessinerPhoto(photo: HTMLImageElement | null | undefined, cote: number): Promise<string | null> {
  if (!photo) return null;
  await photo.decode();
  const toile = document.createElement("canvas");
  const n = (toile.width = toile.height = cote * 3);
  const c = toile.getContext("2d");
  c?.roundRect(0, 0, n, n, n * 0.3);
  c?.clip();
  c?.drawImage(photo, 0, 0, n, n);
  return toile.toDataURL("image/png").split(",")[1] ?? null;
}

/** Une couleur du thème en « #rrggbb » (iOS ne lit pas les jetons CSS). */
function couleur(jeton: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(jeton).trim();
  const c = document.createElement("canvas").getContext("2d");
  if (!c || !v) return "#2563eb";
  c.fillStyle = v;
  const r = String(c.fillStyle);
  return /^#[0-9a-f]{6}$/i.test(r) ? r : "#2563eb";
}

/** iOS écrit toujours le nombre en blanc : une couleur choisie trop claire est foncée. Le bleu reste tel quel. */
const pastille = (): string => (document.documentElement.dataset.couleur ? pourBlanc(couleur("--badge")) : couleur("--badge"));

/** La barre web est-elle à découvert ? (rien par-dessus, clavier fermé, page affichée) */
export function decouverte(nav: HTMLElement | null, touche: (x: number, y: number) => Element | null = (x, y) => document.elementFromPoint(x, y)): boolean {
  const r = nav?.getBoundingClientRect();
  if (!nav || !r?.width || !r.height) return false;
  const y = r.top + Math.min(24, r.height / 2);
  return [0.1, 0.5, 0.9].every((p) => nav.contains(touche(r.left + r.width * p, y)));
}

/** Rend vrai quand la barre d'iOS a pris le relais : la barre web devient invisible. */
export function useBarreNative(nav: RefObject<HTMLElement | null>, barre: BarreNative, gestes: Gestes): boolean {
  const [prise, setPrise] = useState(false);
  const icones = useRef<Record<string, string | null>>({});
  const touche = useRef(gestes);
  const [theme, setTheme] = useState(0);
  useEffect(() => {
    touche.current = gestes;
  });

  const cle = JSON.stringify(barre);
  useEffect(() => {
    const el = nav.current;
    if (!estAppNative() || !el) return;
    let vif = true;
    void (async () => {
      const { onglets, actif, rond } = JSON.parse(cle) as BarreNative;
      const icone = async (sorte: "onglet" | "action" | "rond", id: string, cote: number) => {
        const cible = [...el.querySelectorAll<HTMLElement>(`[data-${sorte}]`)].find((b) => sorte === "rond" || b.dataset[sorte] === id);
        return (icones.current[`${sorte}:${id}`] ??= await dessiner(cible?.querySelector<SVGElement>("svg"), cote).catch(() => null));
      };
      const photo = async (id: string) => {
        const cible = [...el.querySelectorAll<HTMLElement>("[data-action]")].find((b) => b.dataset.action === id);
        return (icones.current[`photo:${id}`] ??= await dessinerPhoto(cible?.querySelector("img"), 26).catch(() => null));
      };
      const lignes = await Promise.all(onglets.map(async (o) => ({ ...o, symbole: symbole(`onglet:${o.id}`), icone: await icone("onglet", o.id, 22) })));
      const bouton = rond && { ...rond, symbole: rond.actions.length ? "plus" : "line.3.horizontal", icone: await icone("rond", "rond", 22), actions: await Promise.all(rond.actions.map(async (a) => ({ ...a, symbole: symbole(`action:${a.id}`), icone: await icone("action", a.id, 22), photo: await photo(a.id) }))) };
      if (!vif) return;
      const fait = await natif((p) =>
        p.barre({ onglets: lignes, actif, ...(bouton ? { rond: bouton } : {}), sombre: document.documentElement.classList.contains("dark"), pastille: pastille() }).then(() => true),
      );
      if (vif && fait) setPrise(true);
    })();
    return () => {
      vif = false;
    };
  }, [nav, cle, theme]);

  // Ce qui est touché dans la barre d'iOS : un onglet, ou le rond et son menu.
  useEffect(() => {
    if (!estAppNative()) return;
    const retirer: (() => void)[] = [];
    let vif = true;
    for (const sorte of ["onglet", "action"] as const) {
      void natif((p) => p.addListener(sorte, ({ id }) => touche.current[sorte](id))).then((h) => {
        if (!h) return;
        if (vif) retirer.push(() => void h.remove());
        else void h.remove();
      });
    }
    return () => {
      vif = false;
      retirer.forEach((f) => f());
    };
  }, []);

  // Montrée seulement quand sa place est libre. Relu à chaque changement de la page, une fois par image.
  useEffect(() => {
    if (!prise) return;
    let dernier: boolean | null = null;
    let image = 0;
    let suite = 0;
    const lire = () => {
      image = 0;
      const oui = !document.hidden && decouverte(nav.current);
      if (oui === dernier) return;
      const anime = dernier !== null;
      dernier = oui;
      void natif((p) => p.barreVisible({ visible: oui, anime }));
    };
    const bientot = () => {
      image ||= requestAnimationFrame(lire);
      // La fin d'une animation ne prévient pas : une dernière lecture une fois la page au repos.
      window.clearTimeout(suite);
      suite = window.setTimeout(lire, 360);
    };
    const obs = new MutationObserver((ms) => {
      if (ms.some((m) => (m.attributeName === "data-theme" || m.attributeName === "data-couleur") && m.target === document.documentElement)) setTheme((n) => n + 1);
      bientot();
    });
    obs.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "hidden", "data-theme", "data-couleur", "inert"] });
    window.addEventListener("resize", bientot);
    document.addEventListener("visibilitychange", bientot);
    bientot();
    return () => {
      obs.disconnect();
      cancelAnimationFrame(image);
      window.clearTimeout(suite);
      window.removeEventListener("resize", bientot);
      document.removeEventListener("visibilitychange", bientot);
      void natif((p) => p.barreVisible({ visible: false, anime: false }));
    };
  }, [nav, prise]);

  return prise;
}
