import { useId, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, type LucideIcon } from "@/components/icons";
import { TuileVive } from "@/components/ui/tuile-vive";
import type { Teinte } from "@/lib/teintes";
import { cn } from "@/lib/utils";

export type LigneAccordeon = {
  cle: string;
  titre: ReactNode;
  icone?: LucideIcon;
  /** L'icône sur sa tuile de couleur, comme dans le Menu. */
  teinte?: Teinte;
  /** À droite, avant la flèche : un état court (« Envoyé », « 3 »). */
  droite?: ReactNode;
  contenu?: ReactNode;
  /** La ligne fait quelque chose au lieu de s'ouvrir (« Voir en PDF »). */
  action?: () => void;
};

/**
 * Des lignes fermées : on lit les titres, et le texte s'ouvre d'un toucher (Marc, 30 déc. 2026 : « au
 * lieu d'avoir énormément de texte, je préfère un accordéon »). Une seule ouverte à la fois.
 * `nu` : dans une carte qui a déjà son fond et sa marge.
 */
export function Accordeon({ lignes, nu, ouvrir = null, className }: {
  lignes: LigneAccordeon[];
  nu?: boolean;
  /** Clé d'une ligne que la page ouvre elle-même (« Écrire mon script » touché ailleurs). */
  ouvrir?: string | null;
  className?: string;
}) {
  const [ouverte, setOuverte] = useState<string | null>(ouvrir);
  const [vu, setVu] = useState(ouvrir);
  if (ouvrir !== vu) {
    setVu(ouvrir);
    if (ouvrir) setOuverte(ouvrir);
  }
  const id = useId();
  return (
    <div className={cn(!nu && "lignes overflow-hidden rounded-[20px] border border-border bg-surface shadow-card", lignes.some((l) => l.teinte) ? "iphone:[--retrait:58px]" : lignes.some((l) => l.icone) && "iphone:[--retrait:52px]", className)}>
      {lignes.map((l, i) => {
        const on = ouverte === l.cle;
        const Icone = l.icone;
        return (
          <div key={l.cle} className={cn(i > 0 && "border-t border-border")}>
            <button
              type="button"
              onClick={l.action ?? (() => setOuverte(on ? null : l.cle))}
              aria-expanded={l.action ? undefined : on}
              aria-controls={l.action ? undefined : `${id}-${l.cle}`}
              className={cn("flex min-h-[52px] w-full items-center gap-3 text-left", nu ? "py-2" : "px-4 py-2")}
            >
              {Icone && (l.teinte ? <TuileVive icon={Icone} teinte={l.teinte} /> : <Icone className="h-6 w-6 shrink-0 text-foreground md:h-5 md:w-5" />)}
              <span className="min-w-0 flex-1 text-[15px] leading-snug text-foreground">{l.titre}</span>
              {l.droite && <span className="shrink-0 text-[13px] text-muted-foreground">{l.droite}</span>}
              {l.action ? <ChevronRight aria-hidden className="h-[18px] w-[18px] shrink-0 text-faint" /> : <ChevronDown aria-hidden className={cn("h-[18px] w-[18px] shrink-0 text-faint transition-transform duration-200 motion-reduce:transition-none", on && "rotate-180")} />}
            </button>
            {/* Fermé : rien à lire ni à toucher dedans, clavier et VoiceOver compris. */}
            {!l.action && <div id={`${id}-${l.cle}`} inert={!on} className={cn("grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none", on ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
              <div className="min-h-0 overflow-hidden">
                <div className={cn("pb-4 text-[14px] leading-relaxed text-muted-foreground", !nu && (l.teinte ? "pl-[58px] pr-4" : Icone ? "pl-[52px] pr-4 md:pl-12" : "px-4"))}>{l.contenu}</div>
              </div>
            </div>}
          </div>
        );
      })}
    </div>
  );
}
