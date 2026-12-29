import { useState, type ReactNode } from "react";
import { Check, ChevronRight } from "@/components/icons";
import { SwipeRow } from "@/components/mobile/swipe-row";
import { hauteursBarres, type MoisTotal } from "@/lib/serieMois";
import { cn } from "@/lib/utils";

/*
 * Les briques des deux accueils de l'app iPhone (maquette « claire façon Apple », choisie par Marc
 * le 29 déc. 2026) : un gros chiffre et ses six barres, une liste à cocher, une carte par
 * rendez-vous. Présentation seulement : les chiffres viennent de la page.
 */

/** Le chiffre du mois : son nom, le montant, une note, et six barres (la dernière en bleu). */
export function CarteMontant({ label, valeur, note, ton, serie, ouvrir, onOpen }: {
  label: string;
  valeur: string;
  note?: string;
  /** Vert : objectif atteint. Rouge : argent en retard. */
  ton?: "ok" | "retard";
  serie: MoisTotal[];
  /** Nom de la page ouverte, lu par VoiceOver. */
  ouvrir: string;
  onOpen: () => void;
}) {
  const barres = hauteursBarres(serie);
  return (
    <button type="button" data-haptic="nav" onClick={onOpen} className="flex w-full items-end justify-between gap-4 rounded-[24px] bg-surface px-4 pb-4 pt-[18px] text-left transition-colors active:bg-muted">
      <span className="min-w-0">
        <span className="block truncate text-[15px] text-muted-foreground">{label}</span>
        <span className="mt-0.5 montant block truncate text-[36px] font-medium leading-[1.2] tracking-[-0.03em] tabular-nums text-foreground">{valeur}</span>
        {note && <span className={cn("block truncate text-[15px]", ton === "ok" ? "text-ok" : ton === "retard" ? "text-late" : "text-muted-foreground")}>{note}</span>}
        <span className="sr-only">{ouvrir}</span>
      </span>
      {barres.length > 0 && (
        <span className="flex h-20 shrink-0 items-end gap-[7px] pb-1" aria-hidden>
          {barres.map((h, i) => (
            <span key={i} className={cn("w-3.5 rounded-[5px]", i === barres.length - 1 ? "bg-primary" : "bg-foreground/[0.1]")} style={{ height: `${h * 100}%` }} />
          ))}
        </span>
      )}
    </button>
  );
}

/** Un titre posé sur le fond (son nombre en gris à côté), puis ce qu'il range. */
export function BlocAccueil({ titre, compte, droite, children }: { titre: string; compte?: number; droite?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={titre}>
      <div className="flex min-h-11 items-end justify-between gap-3">
        <h2>
          {titre}
          {!!compte && <span className="font-normal text-muted-foreground"> {compte}</span>}
        </h2>
        {droite}
      </div>
      {children}
    </section>
  );
}

/** Une ligne à cocher : le rond termine la tâche, le reste de la ligne l'ouvre. */
export function LigneACocher({ titre, detail, late, cocher, onCocher, onOpen }: {
  titre: string;
  detail?: string;
  late?: boolean;
  /** Nom de l'action du rond, lu par VoiceOver. */
  cocher: string;
  onCocher: () => Promise<unknown> | void;
  onOpen?: () => void;
}) {
  const [faite, setFaite] = useState(false);
  const finir = () => {
    setFaite(true);
    void Promise.resolve(onCocher()).finally(() => setFaite(false));
  };
  return (
    // Le même geste que dans la to-do : balayée vers la droite, la tâche est faite.
    <SwipeRow actions={[]} avant={faite ? undefined : { key: "fait", label: cocher, icon: Check, tone: "green", onClick: finir }}>
    <div className="flex items-stretch transition-colors has-[[data-ouvrir]:active]:bg-muted">
      <button
        type="button"
        aria-label={`${cocher} : ${titre}`}
        disabled={faite}
        onClick={finir}
        className="grid w-[52px] shrink-0 place-items-center"
      >
        <span className={cn("grid h-[23px] w-[23px] place-items-center rounded-full border-[1.5px] transition-colors", faite ? "border-primary bg-primary text-primary-foreground" : "border-foreground/25")}>
          {faite && <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />}
        </span>
      </button>
      <button type="button" data-ouvrir onClick={onOpen} disabled={!onOpen} className="flex min-w-0 flex-1 items-center gap-2 py-3 pr-4 text-left">
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-[17px] leading-snug text-foreground">{titre}</span>
          {detail && <span className={cn("block truncate text-[15px] leading-snug", late ? "text-late" : "text-muted-foreground")}>{detail}</span>}
        </span>
        <ChevronRight className="h-[18px] w-[18px] shrink-0 text-foreground/25" strokeWidth={2} aria-hidden />
      </button>
    </div>
    </SwipeRow>
  );
}

/** Un rendez-vous : le trait à la couleur de son type, le titre et son détail, l'heure (ou le jour) à droite. */
export function CarteRdv({ titre, detail, quand, trait, fait, onClick }: {
  titre: string;
  detail?: string;
  quand: string;
  /** La couleur du type (`traitRdv`). Absente : rien de prévu, le trait reste gris. */
  trait?: string;
  /** Déjà passé : le titre devient gris, la couleur reste. */
  fait?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" data-haptic="nav" onClick={onClick} className="flex w-full items-center gap-3 rounded-[24px] bg-surface px-[18px] py-3.5 text-left transition-colors active:bg-muted">
      <span className={cn("h-9 w-1 shrink-0 rounded-full", trait ?? "bg-foreground/20")} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-[17px] leading-snug", fait ? "text-muted-foreground" : "text-foreground")}>{titre}</span>
        {detail && <span className="line-clamp-2 text-[15px] leading-snug text-muted-foreground">{detail}</span>}
      </span>
      <span className="shrink-0 text-[17px] tabular-nums text-muted-foreground">{quand}</span>
    </button>
  );
}
