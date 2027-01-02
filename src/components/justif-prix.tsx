/**
 * Tarifs › Grille : pourquoi chaque prix, à dire au créateur au téléphone (Gianni, 1er janvier 2027).
 * Tout vient de sa grille (_shared/justifPrix.ts) : rien à écrire, rien à tenir à jour.
 */
import { Accordeon } from "@/components/ui/accordeon";
import { HelpTip } from "@/components/ui/help-tip";
import { formatEuro } from "@/lib/appState";
import { type Composition, type Devis, type FormatCompo, type Grille, type PrixPack } from "@/lib/prixGrille";
import { cn } from "@/lib/utils";
import { justifDevis, justifFormat, justifPack, RUBRIQUES, type Justif } from "../../supabase/functions/_shared/justifPrix.ts";

const NOMS: [FormatCompo, string][] = [["reel", "Reel"], ["post", "Post"], ["carrousel", "Carrousel"], ["stories", "3 stories"], ["ugc", "UGC"]];

function Texte({ j }: { j: Justif }) {
  return (
    <div className="flex flex-col gap-3">
      {RUBRIQUES.filter(([k]) => j[k].length).map(([k, titre]) => (
        <div key={k} className={cn(k === "pourMarc" && "rounded-[14px] bg-field px-3 py-2.5")}>
          <h4 className="text-[14px] font-semibold text-foreground">{titre}</h4>
          {j[k].map((x) => <p key={x} className="mt-1 text-[14px] leading-relaxed text-muted-foreground">{x}</p>)}
        </div>
      ))}
    </div>
  );
}

export function JustifPrix({ g, packs, devis, compo, titre }: { g: Grille; packs: readonly PrixPack[]; /** Le devis sur mesure en cours, s'il y en a un. */ devis?: Devis | null; compo: Composition; titre: string }) {
  return (
    <div>
      <h3 className={titre}>
        Pourquoi ces prix
        <HelpTip title="Pourquoi ces prix"><p>Quoi répondre à un créateur qui trouve un prix trop bas, ou trop haut. Ça suit ses chiffres tout seul.</p></HelpTip>
      </h3>
      <Accordeon lignes={[
        ...(devis ? [{ cle: "devis", titre: "Ce devis", droite: formatEuro(devis.total), contenu: <Texte j={justifDevis(g, devis, compo)} /> }] : []),
        ...NOMS.map(([f, nom]) => ({ cle: f, titre: nom, droite: formatEuro(g.prix[f]), contenu: <Texte j={justifFormat(g, f)} /> })),
        ...packs.map((p) => ({ cle: p.id, titre: p.nom, droite: formatEuro(p.prix), contenu: <Texte j={justifPack(g, p)} /> })),
      ]} />
    </div>
  );
}
