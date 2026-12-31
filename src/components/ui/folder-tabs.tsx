import { createContext, useContext, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Tabs } from "@/components/ui/animated-tabs";
import { EnTeteSurPlace } from "@/components/ui/page-header";
import { useIsPhone } from "@/lib/iosUi";

/** Téléphone : la place à droite du menu des sous-pages (4 et plus), pour la recherche de la page. */
const PlaceContext = createContext<HTMLElement | null>(null);

/** La recherche d'une page, sur la ligne du menu de ses sous-pages ; ailleurs, là où elle est écrite. */
export function ACoteDesOnglets({ actif = true, children }: { actif?: boolean; children: ReactNode }) {
  const place = useContext(PlaceContext);
  if (!place) return <>{children}</>;
  return actif ? createPortal(children, place) : null;
}

export type FolderTabItem = {
  value: string;
  label: string;
  count?: number;
  /** Libellé court sur téléphone (sinon `label`). */
  short?: string;
};

/**
 * Sous-pages d'une page (Roster, Contrats, Planning, Paramètres…) : le même sélecteur blanc
 * que Collabs et Compta (`Tabs`), au-dessus du contenu, qui garde ses propres cartes blanches.
 * Tour visuel du 22/12 : l'ancien classeur (cadre gris arrondi, panneau crème, pastilles de
 * couleur, libellés rognés) est retiré ; un seul sélecteur d'onglets dans toute l'app.
 *
 * `children` = le contenu de l'onglet actif, monté une seule fois (pas remonté au
 * changement d'onglet). `phoneTabs={false}` : sur téléphone la page affiche son propre
 * sélecteur, seul `children` est rendu.
 */
type FolderTabsProps = {
  items: FolderTabItem[];
  value: string;
  onValueChange: (value: string) => void;
  /** Nom accessible de la barre d'onglets (ex. « Sous-pages Contrats »). */
  label: string;
  phoneTabs?: boolean;
  /** Barre étirée sur toute la largeur. */
  fullWidth?: boolean;
  children: ReactNode;
};

export function FolderTabs({ items, value, onValueChange, label, phoneTabs = true, fullWidth, children }: FolderTabsProps) {
  const phone = useIsPhone();
  const [place, setPlace] = useState<HTMLElement | null>(null);
  const menu = phone && !fullWidth && items.length >= 4;
  if (phone && !phoneTabs) return <>{children}</>;
  const barre = (
    <Tabs
      fullWidth={fullWidth}
      label={label}
      value={value}
      onValueChange={onValueChange}
      items={items.map((it) => ({ value: it.value, label: phone ? it.short ?? it.label : it.label, count: it.count || undefined }))}
    />
  );
  return (
    <div className="flex min-w-0 flex-col gap-5">
      {menu ? <div data-onglets-page className="flex items-center gap-2">{barre}<div ref={setPlace} className="min-w-0 flex-1 empty:hidden" /></div> : <div data-onglets-page className="contents">{barre}</div>}
      {/* Téléphone : l'en-tête de la sous-page passe sous les onglets, qui restent au même endroit quand on en change. */}
      <PlaceContext.Provider value={menu ? place : null}>
        <EnTeteSurPlace actif={phone}><div className="min-w-0">{children}</div></EnTeteSurPlace>
      </PlaceContext.Provider>
    </div>
  );
}

/** Même sélecteur pour l'espace créateur (l'ancien classeur lisait les réglages de l'agence). */
export const StaticFolderTabs = FolderTabs;
