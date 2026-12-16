import { formatEuro } from "@/lib/money";
import type { Morceau, Palier } from "@/lib/marquesDuJour";

/** La phrase du haut d'Aujourd'hui : l'important dans la couleur du texte, le reste en gris. */
export function PhraseDuJour({ morceaux }: { morceaux: Morceau[] }) {
  return (
    <p className="mb-7 max-w-[780px] text-pretty px-1 text-[25px] font-medium leading-[1.22] tracking-[-0.025em] text-muted-foreground md:mb-8 md:px-0 md:text-[34px]">
      {morceaux.map((m, i) => (m.fort ? <span key={i} className="text-foreground">{m.texte}</span> : m.texte))}
    </p>
  );
}

/** « Du contact au paiement » : combien de marques à chaque palier ; un palier ouvre sa page. */
export function CheminPaiement({ paliers, onOpen }: { paliers: Palier[]; onOpen: (id: Palier["id"]) => void }) {
  if (!paliers.length) return null;
  return (
    <section aria-label="Du contact au paiement">
      <h2 className="px-1 pb-1.5 text-[14px] font-semibold text-muted-foreground">Du contact au paiement</h2>
      <ul className="divide-y divide-border overflow-hidden rounded-[22px] bg-surface">
        {paliers.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => onOpen(p.id)} className="flex min-h-12 w-full items-center justify-between gap-3 px-5 py-3 text-left text-[15px] transition-colors hover:bg-rowhover">
              <span className="text-muted-foreground">{p.label}</span>
              <span className="font-semibold tabular-nums text-foreground">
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
