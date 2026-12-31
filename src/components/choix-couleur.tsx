import { useSyncExternalStore, type ReactNode } from "react";
import { Check, Palette } from "@/components/icons";
import { choisirCouleur, couleurChoisie, resolveTheme, suivreCouleur } from "@/lib/accent";
import { estAppNative } from "@/lib/appNative";
import { COULEURS, estPerso, teintes } from "@/lib/couleurPrincipale";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

/** La couleur principale choisie sur cet appareil (vide : le bleu). */
export const useCouleur = (): string => useSyncExternalStore(suivreCouleur, couleurChoisie, () => "");

/** Un rond de couleur et son nom ; coché, il porte un anneau de sa couleur. */
function Rond({ nom, fond, sur, anneau, choisi, children }: { nom: string; fond?: string; sur?: string; anneau?: string; choisi: boolean; children?: ReactNode }) {
  return (
    <>
      <span
        aria-hidden
        className={cn("grid h-11 w-11 place-items-center rounded-full", !fond && "bg-field text-foreground")}
        style={{ background: fond, color: sur, outline: choisi ? `2px solid ${anneau ?? fond}` : undefined, outlineOffset: 2.5 }}
      >
        {choisi ? <Check className="h-5 w-5" strokeWidth={2.6} /> : children}
      </span>
      <span className={cn("max-w-full truncate text-[13px]", choisi ? "font-medium text-foreground" : "text-muted-foreground")}>{nom}</span>
    </>
  );
}

const CASE = "relative flex min-w-0 flex-col items-center gap-2 rounded-[16px] py-1 outline-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/40 focus-visible:ring-2 focus-visible:ring-primary/40";

/**
 * Couleur principale de l'app : celle d'office, six couleurs prêtes, ou « Autre », qui ouvre le nuancier de
 * l'appareil. Tout l'écran change en direct ; le choix reste sur cet appareil, comme le thème.
 */
export function ChoixCouleur() {
  const { theme } = useTheme();
  const choix = useCouleur();
  const rendu = resolveTheme(theme);
  // L'app iPhone claire est blanche et bordeaux d'office (Marc, 31/12/2026) : là, c'est le bleu qui se choisit en plus.
  const dOffice = estAppNative() && rendu === "studio" ? "bordeaux" : "bleu";
  const parDefaut = !choix || choix === dOffice;
  const perso = estPerso(choix);
  const autre = perso ? teintes(choix, rendu) : null;
  return (
    <div role="radiogroup" aria-label="Couleur principale" className="grid grid-cols-4 gap-x-2 gap-y-4 @md:grid-cols-8">
      <button type="button" role="radio" aria-checked={parDefaut} onClick={() => choisirCouleur("")} className={CASE}>
        <Rond nom={dOffice === "bordeaux" ? "Bordeaux" : "Bleu"} fond="var(--bleu)" sur="var(--sur-bleu, #ffffff)" choisi={parDefaut} />
      </button>
      {COULEURS.filter((c) => c.id !== dOffice).map((c) => {
        const t = teintes(c.id, rendu)!;
        return (
          <button key={c.id} type="button" role="radio" aria-checked={choix === c.id} onClick={() => choisirCouleur(c.id)} className={CASE}>
            <Rond nom={(rendu !== "studio" && c.nomSombre) || c.nom} fond={t.fond} sur={t.sur} choisi={choix === c.id} />
          </button>
        );
      })}
      <label className={cn(CASE, "cursor-pointer")}>
        <Rond nom="Autre" fond={autre?.fond} sur={autre?.sur} anneau={autre?.texte} choisi={perso}>
          <Palette className="h-5 w-5" />
        </Rond>
        {/* Posé par-dessus le rond : c'est lui qu'on touche, donc l'iPhone ouvre son nuancier sans détour. */}
        <input
          type="color"
          aria-label="Choisir une autre couleur"
          value={perso ? choix : (teintes(choix, rendu)?.fond ?? "#0060ff")}
          onChange={(e) => choisirCouleur(e.target.value)}
          className="absolute inset-0 h-full! w-full cursor-pointer opacity-0"
        />
      </label>
    </div>
  );
}
