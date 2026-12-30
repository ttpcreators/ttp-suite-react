import { createContext, useContext, type ReactNode } from "react";

/*
 * Feuille de formulaire du téléphone (Marc, 29 déc. 2026 : « j'aime pas comment c'est organisé ») :
 * comme dans Rappels ou Calendrier, les champs sont les LIGNES d'une carte blanche (icône, titre à
 * gauche, valeur à droite), rangées par groupes. Sur ordinateur, rien ne change.
 */

/** Vrai dans une feuille du téléphone : ses champs deviennent des lignes. */
export const DansFeuille = createContext(false);
/** Vrai dans la partie droite d'une ligne : un menu s'y pose sans cadre. */
export const DansLigne = createContext(false);
export const useDansFeuille = () => useContext(DansFeuille);
export const useDansLigne = () => useContext(DansLigne);

/** Le bouton d'un menu posé dans une ligne : la valeur à droite, sans cadre ni fond. */
export const BOUTON_LIGNE =
  "h-auto min-h-[52px] w-full min-w-0 justify-end gap-1.5 rounded-none border-0 bg-transparent p-0 text-[17px] text-foreground shadow-none hover:bg-transparent focus-visible:ring-0 iphone:bg-transparent";

/** La même valeur dans une ligne d'infos (fiche d'une tâche) : à la taille du texte, avec sa flèche. */
export const BOUTON_VALEUR =
  "relative h-7 w-auto min-w-0 max-w-full justify-end after:absolute after:-inset-2.5 after:content-[''] gap-1 rounded-none border-0 bg-transparent p-0 text-[13px] font-medium text-foreground shadow-none hover:bg-transparent focus-visible:ring-0 iphone:bg-transparent";

/** Des champs qui vont ensemble : une seule carte sur téléphone. `note` : une ligne d'aide dessous. */
export function Groupe({ children, note }: { children: ReactNode; note?: ReactNode }) {
  if (!useDansFeuille()) return <>{children}</>;
  return (
    <div>
      {children}
      {note && <p className="px-4 pt-2 text-[13px] text-muted-foreground">{note}</p>}
    </div>
  );
}
