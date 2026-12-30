import { insecable } from "@/lib/typo";
import { cn } from "@/lib/utils";
import { formatEuro } from "@/lib/money";
import type { Morceau, Palier } from "@/lib/marquesDuJour";

/** La phrase du haut d'Aujourd'hui : l'important dans la couleur du texte, le reste en gris. Même taille que celle de Collabs. */
export function PhraseDuJour({ morceaux, className }: { morceaux: Morceau[]; className?: string }) {
  return (
    <p className={cn("page-phrase mb-6 max-w-[780px] text-pretty text-[24px] font-medium leading-[1.25] tracking-mid text-muted-foreground md:text-[34px] md:tracking-title", className)}>
      {morceaux.map((m, i) => (m.fort ? <span key={i} className="text-foreground">{insecable(m.texte)}</span> : insecable(m.texte)))}
    </p>
  );
}

/** « Du contact au paiement » : combien de marques à chaque palier ; un palier ouvre sa page. */
export function CheminPaiement({ paliers, onOpen }: { paliers: Palier[]; onOpen: (id: Palier["id"]) => void }) {
  if (!paliers.length) return null;
  return (
    <section aria-label="Du contact au paiement" className="overflow-hidden rounded-[20px] border border-border bg-surface shadow-card">
      <h2 className="px-4 pb-2 pt-3.5 text-[17px] font-medium leading-tight text-foreground md:px-5">Du contact au paiement</h2>
      <ul className="divide-y divide-border border-t border-border">
        {paliers.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => onOpen(p.id)} className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-[14px] transition-colors hover:bg-rowhover md:px-5">
              <span className="text-foreground/75">{p.label}</span>
              <span className="tabular-nums text-foreground">
                {p.nombre}
                {p.montant > 0 ? ` · ${formatEuro(p.montant)}` : ""}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
