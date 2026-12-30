import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ETAPES_REFONTE, type EtapeRefonte } from "@/lib/collabs";
import { traitRdv } from "@/lib/couleurRdv";

/*
 * Blocs de l'Accueil de la refonte (21 déc. 2026, toile Design validée par Marc) : cartes
 * blanches bordées, titre 17 px medium, chiffres resserrés, une couleur par étape de collab.
 * Rien d'inventé : chaque bloc reçoit ses chiffres de la page (src/views/Aujourdhui.tsx).
 */

/** Carte blanche de la refonte, avec un titre et un petit texte à droite (compte, lien). */
export function CarteAccueil({ titre, droite, children, className, corps }: {
  titre: string;
  droite?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Classes du contenu (par défaut sans marge : les lignes portent la leur). */
  corps?: string;
}) {
  return (
    <section aria-label={titre} className={cn("overflow-hidden rounded-[20px] border border-border bg-surface shadow-card", className)}>
      <div className="flex items-baseline justify-between gap-3 px-4 pb-2 pt-3.5 md:px-5">
        <h2 className="text-[17px] font-medium leading-tight text-foreground">{titre}</h2>
        {droite != null && <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">{droite}</span>}
      </div>
      <div className={corps}>{children}</div>
    </section>
  );
}

export type ChiffreCle = { label: string; valeur: number | string; note?: string; ton?: "retard" | "hausse"; onClick?: () => void };

/** Les chiffres clés sous la phrase : une carte, une case par chiffre (2 × 2 sur téléphone). */
export function ChiffresCles({ items }: { items: ChiffreCle[] }) {
  if (!items.length) return null;
  return (
    <div className={cn("tuiles mb-6 grid grid-cols-2 overflow-hidden rounded-[20px] border border-border bg-surface shadow-card", items.length === 3 ? "lg:grid-cols-3" : items.length >= 4 && "lg:grid-cols-4")}>
      {items.map((c, i) => {
        const body = (
          <>
            <span className="text-[12px] text-muted-foreground md:text-[13px]">{c.label}</span>
            {/* Chiffre en grand (40 px, resserré à -0,04 em) : il porte la case, le libellé et la note restent petits. */}
            <span className={cn("mt-1.5 text-[30px] leading-none tabular-nums tracking-title md:mt-2 md:text-[40px] md:tracking-num", c.ton === "retard" ? "text-late" : "text-foreground")}>{c.valeur}</span>
            {/* Note toujours présente (vide au besoin) : les quatre cases gardent la même hauteur et les chiffres la même ligne. */}
            <span className={cn("mt-1.5 min-h-[18px] self-start rounded-[5px] text-[12px] leading-[18px]", c.ton === "hausse" ? "bg-mint-soft px-1.5 text-ok" : c.ton === "retard" ? "text-late" : "text-muted-foreground")}>{c.note ?? ""}</span>
          </>
        );
        const cls = cn(
          "flex min-w-0 flex-col px-4 py-3.5 text-left md:px-6 md:py-5",
          i % 2 === 1 && "border-l border-border",
          i > 1 && "border-t border-border lg:border-t-0",
          i === 2 && "lg:border-l",
          c.onClick && "transition-colors hover:bg-rowhover",
        );
        return c.onClick ? (
          <button key={c.label} type="button" onClick={c.onClick} className={cls}>{body}</button>
        ) : (
          <div key={c.label} className={cls}>{body}</div>
        );
      })}
    </div>
  );
}

/** Couleur de chaque grande étape (jetons `--stage-*`). */
export const ETAPE_BG: Record<EtapeRefonte, string> = {
  contrat: "bg-stage-contrat",
  brief: "bg-stage-brief",
  contenu: "bg-stage-contenu",
  publication: "bg-stage-publication",
  facture: "bg-stage-facture",
};

/** « Collabs par étape » : une barre empilée, puis une ligne par étape avec sa jauge. */
export function CollabsParEtape({ compte, onOpen }: { compte: Record<EtapeRefonte, number>; onOpen?: () => void }) {
  const total = ETAPES_REFONTE.reduce((s, e) => s + compte[e.key], 0);
  const max = Math.max(1, ...ETAPES_REFONTE.map((e) => compte[e.key]));
  return (
    <CarteAccueil titre="Collabs par étape" droite={total} corps="flex flex-col gap-3 px-4 pb-4 md:px-5">
      {total > 0 ? (
        <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-[5px]" aria-hidden>
          {ETAPES_REFONTE.filter((e) => compte[e.key] > 0).map((e) => (
            <span key={e.key} className={ETAPE_BG[e.key]} style={{ flex: compte[e.key] }} />
          ))}
        </div>
      ) : (
        <p className="text-[13px] text-muted-foreground">Aucune collab en cours.</p>
      )}
      {ETAPES_REFONTE.map((e) => (
        <button key={e.key} type="button" onClick={onOpen} className="flex flex-col gap-1.5 rounded-[6px] text-left">
          <span className="flex w-full items-center justify-between text-[13px]">
            <span className="flex items-center gap-2">
              <span className={cn("h-2 w-2 rounded-full", ETAPE_BG[e.key])} aria-hidden />
              {e.label}
            </span>
            <span className="tabular-nums text-foreground/70">{compte[e.key]}</span>
          </span>
          <span className="block h-1.5 w-full rounded-[3px] bg-field" aria-hidden>
            <span className={cn("block h-1.5 rounded-[3px]", ETAPE_BG[e.key])} style={{ width: `${Math.round((compte[e.key] / max) * 100)}%` }} />
          </span>
        </button>
      ))}
    </CarteAccueil>
  );
}

export type RdvDuJour = { id: string; heure: string; titre: string; detail?: string; type: string | null };

/** « Agenda » : les rendez-vous du jour, l'heure à gauche, devant elle le trait à la couleur du type. */
export function AgendaDuJour({ rdv, onOpen }: { rdv: RdvDuJour[]; onOpen: () => void }) {
  return (
    <CarteAccueil
      titre="Agenda"
      droite={
        <button type="button" onClick={onOpen} className="text-[13px] text-foreground/70 transition-colors hover:text-foreground">
          Planning
        </button>
      }
    >
      {rdv.length === 0 ? (
        <p className="border-t border-border px-4 py-3 text-[13px] text-muted-foreground md:px-5">Rien de prévu aujourd'hui.</p>
      ) : (
        rdv.map((r) => (
          <button key={r.id} type="button" onClick={onOpen} className="flex w-full gap-3 border-t border-border px-4 py-2.5 text-left transition-colors hover:bg-rowhover md:px-5">
            <span className={cn("w-[3px] shrink-0 rounded-[2px]", traitRdv(r.type))} aria-hidden />
            <span className="w-11 shrink-0 pt-0.5 text-[12px] tabular-nums text-foreground/70">{r.heure || "—"}</span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate text-[14px] text-foreground">{r.titre}</span>
              {r.detail && <span className="truncate text-[12px] text-muted-foreground">{r.detail}</span>}
            </span>
          </button>
        ))
      )}
    </CarteAccueil>
  );
}
