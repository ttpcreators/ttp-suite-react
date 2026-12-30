import { createContext, useContext, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { InPageHeaderContext } from "@/lib/navAction";
import { HelpTip } from "@/components/ui/help-tip";
import { useT } from "@/lib/i18n";

/**
 * En-tête de page dans le langage de l'Aperçu : le titre à gauche, les actions
 * de la page (compteur, boutons, filtres de période…) à droite, sur LA MÊME ligne.
 *
 *   • `PageFrame` (posé par App autour de chaque page) rend le titre + un
 *     emplacement vide à droite, qu'il transmet par contexte ;
 *   • `PageHeaderRow` (dans chaque page) téléporte son contenu dans cet
 *     emplacement. Sans PageFrame (volet partagé, espace créateur…), il se
 *     rend simplement sur place, comme l'ancienne rangée.
 *
 * L'emplacement est posé via une ref de rappel : la mise à jour se fait pendant
 * le commit, avant l'affichage, donc aucun saut visible.
 */

/** Téléphone : le nombre de lettres du titre, pour qu'un long titre rétrécisse au lieu de passer à la ligne (index.css). */
export function longueurTitre(titre: ReactNode): CSSProperties | undefined {
  return typeof titre === "string" ? ({ "--lettres": Math.max(titre.length, 6) } as CSSProperties) : undefined;
}

const PageSlotContext = createContext<HTMLElement | null>(null);

/** `hideHead` : masque le titre sans démonter la page (ex. un échange ouvert en plein écran). */
export function PageFrame({ title, emoji, surtitre, hint, hideHead, children }: { title: ReactNode; /** À la fin du titre (accueil). */ emoji?: string; /** Petite ligne grise au-dessus du titre (la date, sur l'accueil de l'app iPhone). */ surtitre?: string; hint?: string; hideHead?: boolean; children: ReactNode }) {
  const t = useT();
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  // Emplacement vide à l'écran (téléphone : ses actions sont montées dans la barre de titre) :
  // plus d'écart sous le titre, la page remonte.
  const [slotEmpty, setSlotEmpty] = useState(false);
  useEffect(() => {
    if (!slot || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setSlotEmpty(slot.offsetHeight === 0));
    ro.observe(slot);
    return () => ro.disconnect();
  }, [slot]);
  return (
    <>
      <div className={hideHead ? "hidden" : `page-head mb-4 flex flex-wrap items-center justify-between gap-x-4 md:mb-7 ${slotEmpty ? "gap-y-0" : "gap-y-3"}`}>
        <div className="min-w-0">
          {surtitre && <p className="surtitre">{surtitre}</p>}
          <div className="flex items-center gap-2.5 max-md:gap-1">
            <h1 style={longueurTitre(title)} className="page-title min-w-0 text-[34px] font-normal leading-[1.05] tracking-title md:text-title">
              {title}
              {emoji && <span className="emoji-titre" aria-hidden>{emoji}</span>}
            </h1>
            {/* À quoi sert la page (src/lib/viewHints.ts) : derrière un « ? », jamais affiché en permanence. */}
            {hint && (
              <HelpTip title={t("À quoi sert cette page")} className="page-hint h-6 w-6 border-transparent bg-transparent text-[12px] text-faint hover:border-transparent hover:bg-rowhover hover:text-foreground">
                {hint}
              </HelpTip>
            )}
          </div>
        </div>
        {/* Mobile : pleine largeur sous le titre, compteur à gauche / actions à
            droite, et les groupes d'actions passent à la ligne au lieu de déborder.
            ≥ sm : collé à droite du titre. */}
        <div
          ref={setSlot}
          className="flex w-full min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 empty:hidden sm:w-auto sm:justify-end [&>div]:flex-wrap [&>div]:gap-y-2"
        />
      </div>
      <PageSlotContext.Provider value={slot}>{children}</PageSlotContext.Provider>
    </>
  );
}

/** L'en-tête des pages qu'il contient s'affiche là où elles l'écrivent, pas sous le titre de la page. */
export function EnTeteSurPlace({ actif, children }: { actif: boolean; children: ReactNode }) {
  const slot = useContext(PageSlotContext);
  return <PageSlotContext.Provider value={actif ? null : slot}>{children}</PageSlotContext.Provider>;
}

export function PageHeaderRow({ children }: { children: ReactNode }) {
  const slot = useContext(PageSlotContext);
  // Contexte « en-tête de page » : sur iPhone, le bouton « + » qui s'y trouve monte dans la barre de titre.
  const body = <InPageHeaderContext.Provider value>{children}</InPageHeaderContext.Provider>;
  if (slot) return createPortal(body, slot);
  return <RangeeEnTete>{body}</RangeeEnTete>;
}

/** L'en-tête écrit sur place. Téléphone : souvent plus rien à y voir (le « + » est dans la barre) : aucun écart. */
function RangeeEnTete({ children }: { children: ReactNode }) {
  const [vide, setVide] = useState(false);
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setVide(el.offsetHeight === 0));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return <div ref={setEl} className={`flex flex-wrap items-center justify-between gap-3 ${vide ? "" : "mb-4"}`}>{children}</div>;
}
