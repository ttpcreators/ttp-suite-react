import { useState } from "react";
import { HelpTip } from "@/components/ui/help-tip";
import { cn } from "@/lib/utils";

/*
 * Les cartes à comparer (mêmes repères que `carte-courbe.tsx`) : un libellé, un gros chiffre, puis
 *   - CarteRangs : qui pèse le plus, une barre fine par ligne ;
 *   - CarteParts : un tout et ses parts, une seule barre coupée en morceaux.
 */

export type LigneRang = { cle: string; nom: string; valeur: number; texte: string; couleur?: string; onOpen?: () => void };

function Tete({ titre, aide, valeur, detail }: { titre: string; aide?: string; valeur: string; detail?: string }) {
  return (
    <>
      <h3 className="flex items-center gap-2 text-[15px] font-normal leading-snug text-muted-foreground">
        <span className="min-w-0 truncate">{titre}</span>
        {aide && <HelpTip title={titre}>{aide}</HelpTip>}
      </h3>
      <p className="mt-0.5 truncate text-[30px] font-medium leading-[38px] tracking-[-0.03em] tabular-nums text-foreground">{valeur}</p>
      {detail && <p className="truncate text-[14px] leading-5 text-muted-foreground">{detail}</p>}
    </>
  );
}

export function CarteRangs({ titre, aide, valeur, detail, lignes, visibles = 5 }: { titre: string; aide?: string; valeur: string; detail?: string; lignes: LigneRang[]; visibles?: number }) {
  const [tout, setTout] = useState(false);
  const max = Math.max(1, ...lignes.map((l) => l.valeur));
  const montrees = tout ? lignes : lignes.slice(0, visibles);
  return (
    <section aria-label={titre} className="min-w-0 rounded-[24px] bg-surface px-5 pb-4 pt-[18px]">
      <Tete titre={titre} aide={aide} valeur={lignes.length ? valeur : "—"} detail={lignes.length ? detail : "Aucun"} />
      <ul className="-mx-2 mt-3">
        {montrees.map((l) => {
          const contenu = (
            <>
              <span className="flex items-baseline justify-between gap-3 text-[15px]">
                <span className="min-w-0 truncate text-foreground">{l.nom}</span>
                <span className="shrink-0 font-medium tabular-nums text-foreground">{l.texte}</span>
              </span>
              <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-foreground/[0.07]" aria-hidden>
                <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.max(2, (l.valeur / max) * 100)}%` }} />
              </span>
            </>
          );
          return (
            <li key={l.cle}>
              {l.onOpen ? (
                <button type="button" data-haptic="nav" onClick={l.onOpen} className="block min-h-11 w-full rounded-xl px-2 py-2 text-left transition-colors hover:bg-rowhover active:bg-muted">
                  {contenu}
                </button>
              ) : (
                <div className="px-2 py-2">{contenu}</div>
              )}
            </li>
          );
        })}
      </ul>
      {lignes.length > visibles && (
        <button type="button" onClick={() => setTout((v) => !v)} className="mt-1 min-h-11 text-[15px] font-medium text-primary">
          {tout ? "Réduire" : "Voir tout"}
        </button>
      )}
    </section>
  );
}

export function CarteParts({ titre, aide, valeur, detail, parts }: { titre: string; aide?: string; valeur: string; detail?: string; parts: LigneRang[] }) {
  const total = parts.reduce((s, p) => s + p.valeur, 0) || 1;
  return (
    <section aria-label={titre} className="min-w-0 rounded-[24px] bg-surface px-5 pb-4 pt-[18px]">
      <Tete titre={titre} aide={aide} valeur={parts.length ? valeur : "—"} detail={parts.length ? detail : "Aucun"} />
      {parts.length > 0 && (
        <div className="mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>
          {parts.map((p) => (
            <span key={p.cle} className="h-full min-w-1.5" style={{ background: p.couleur, flexGrow: p.valeur / total, flexBasis: 0 }} />
          ))}
        </div>
      )}
      <ul className="mt-2">
        {parts.map((p) => (
          <li key={p.cle} className="border-b border-border last:border-b-0">
            <button type="button" data-haptic="nav" disabled={!p.onOpen} onClick={p.onOpen} className={cn("flex min-h-11 w-full items-center gap-2.5 text-left text-[15px]", p.onOpen && "active:opacity-60")}>
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: p.couleur }} aria-hidden />
              <span className="min-w-0 flex-1 truncate text-foreground">{p.nom}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">{Math.round((p.valeur / total) * 100)} %</span>
              <span className="min-w-20 shrink-0 text-right font-medium tabular-nums text-foreground">{p.texte}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
