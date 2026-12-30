import { useState, type ReactNode } from "react";
import { JaugeObjectif } from "@/components/jauge-objectif";
import { Check, ChevronRight } from "@/components/icons";
import { SwipeRow } from "@/components/mobile/swipe-row";
import { pourcentObjectif } from "@/lib/jauge";
import { formatEuro } from "@/lib/money";
import { cn } from "@/lib/utils";

/*
 * Les briques des deux accueils de l'app iPhone (maquette « claire façon Apple », choisie par Marc
 * le 29 déc. 2026) : le signé du mois et sa jauge, une liste à cocher, une carte par rendez-vous.
 * Présentation seulement : les chiffres viennent de la page.
 */

/** Le signé du mois et sa jauge : le montant, l'objectif, et des traits qui s'allument jusqu'à lui. */
export function CarteObjectif({ mois, signe, cible, onOpen }: {
  /** « décembre » */
  mois: string;
  signe: number;
  cible: number | null;
  onOpen: () => void;
}) {
  const atteint = !!cible && signe >= cible;
  const note = !cible ? null : signe > cible ? "Objectif dépassé" : atteint ? "Objectif atteint" : `Objectif ${formatEuro(cible)}`;
  return (
    <button type="button" data-haptic="nav" onClick={onOpen} className="block w-full rounded-[24px] bg-surface px-4 pb-4 pt-3.5 text-left transition-colors active:bg-muted">
      <span className="flex items-center justify-between gap-3 text-[13px] text-muted-foreground">
        <span className="min-w-0 truncate">Signé en {mois}</span>
        {note && <span className={cn("shrink-0", atteint && "text-ok")}>{note}</span>}
      </span>
      <span className="mt-1.5 flex items-baseline justify-between gap-3">
        <span className="montant min-w-0 truncate text-[30px] font-medium leading-[1.2] tracking-[-0.03em] tabular-nums text-foreground">{formatEuro(signe)}</span>
        {!!cible && <span className="shrink-0 text-[15px] tabular-nums text-foreground">{pourcentObjectif(signe, cible)}</span>}
      </span>
      {!!cible && <JaugeObjectif signe={signe} cible={cible} className="mt-3" />}
      <span className="sr-only">Ouvrir les objectifs</span>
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
          <span className="line-clamp-2 text-[15px] leading-snug text-foreground">{titre}</span>
          {detail && <span className={cn("block truncate text-[13px] leading-snug", late ? "text-late" : "text-muted-foreground")}>{detail}</span>}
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
        <span className={cn("block truncate text-[15px] leading-snug", fait ? "text-muted-foreground" : "text-foreground")}>{titre}</span>
        {detail && <span className="line-clamp-2 text-[13px] leading-snug text-muted-foreground">{detail}</span>}
      </span>
      <span className="shrink-0 text-[15px] tabular-nums text-muted-foreground">{quand}</span>
    </button>
  );
}

/** Le nombre d'un titre, dans un rond bleu (« Collabs 9 »). Rien à zéro. */
function Rond({ n, clair }: { n: number; clair?: boolean }) {
  if (!n) return null;
  return <span className={cn("grid h-[22px] min-w-[22px] shrink-0 place-items-center rounded-full px-1.5 text-[12px] font-medium leading-none tabular-nums", clair ? "bg-primary-foreground text-primary" : "bg-primary text-primary-foreground")}>{n > 99 ? "99+" : n}</span>;
}

/** Une demi-tuile de l'accueil : le titre et son nombre, une phrase grise, un dessin en bas à droite. `noire` : une seule par écran, la plus importante ; `bleue` : dans la couleur principale. */
export function TuileDuo({ titre, nombre, texte, dessin, noire, bleue, onOpen }: { titre: string; nombre: number; texte: string; dessin: ReactNode; noire?: boolean; bleue?: boolean; onOpen: () => void }) {
  return (
    <button type="button" data-haptic="nav" onClick={onOpen} className={cn("relative flex h-[132px] min-w-0 flex-col items-start overflow-hidden rounded-[24px] p-4! text-left transition-opacity active:opacity-80", noire ? "bg-tuile-noire text-white" : bleue ? "bg-primary text-primary-foreground" : "bg-surface text-foreground")}>
      <span className="flex max-w-full items-center gap-2">
        <span className="min-w-0 truncate text-[17px] font-medium leading-tight">{titre}</span>
        <Rond n={nombre} clair={bleue} />
      </span>
      <span className={cn("relative z-[1] mt-1 text-pretty text-[13px] leading-snug", noire ? "max-w-[92px] text-white/65" : "max-w-[128px]", noire ? null : bleue ? "opacity-85" : "text-muted-foreground")}>{texte}</span>
      <span aria-hidden className={cn("absolute bottom-3.5 right-3.5", noire ? "text-white/80" : bleue ? "opacity-90" : "text-foreground/45")}>{dessin}</span>
    </button>
  );
}

/** Les collabs en cours : le total dans son rond, puis une barre par grande étape. La plus chargée est en bleu. */
export function CarteCollabs({ etapes, onOpen }: { etapes: { label: string; n: number }[]; onOpen: () => void }) {
  const total = etapes.reduce((s, e) => s + e.n, 0);
  const max = Math.max(1, ...etapes.map((e) => e.n));
  const pic = etapes.findIndex((e) => e.n === max);
  return (
    <button type="button" data-haptic="nav" onClick={onOpen} className="block w-full rounded-[24px] bg-surface p-4! text-left transition-colors active:bg-muted">
      <span className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-[17px] font-medium leading-tight text-foreground">Collabs <Rond n={total} /></span>
        <span aria-hidden className="grid h-8 place-items-center rounded-full border border-border px-3.5 text-[13px] text-foreground">Tout voir</span>
      </span>
      <span className="mt-1 block text-[13px] leading-snug text-muted-foreground">{total ? "En cours, par étape" : "Aucune en cours"}</span>
      {total > 0 && (
        <span className="mt-4 flex items-end gap-1.5">
          {etapes.map((e, i) => {
            const bleu = i === pic;
            return (
              <span key={e.label} className="flex min-w-0 flex-1 flex-col items-center">
                <span className={cn("mb-1.5 grid h-[22px] min-w-[26px] place-items-center rounded-full px-1.5 text-[12px] tabular-nums", bleu ? "bg-primary text-primary-foreground" : e.n ? "bg-field text-foreground" : "text-muted-foreground")}>{e.n}</span>
                {/* Un trait net en haut, le corps plus pâle dessous. */}
                <span className={cn("mb-[3px] block h-[2px] w-[calc(100%-10px)] rounded-full", bleu ? "bg-primary" : "bg-foreground/20")} />
                <span className={cn("block w-full rounded-[10px]", bleu ? "bg-primary/30" : "bg-field")} style={{ height: 8 + Math.round((e.n / max) * 54) }} />
                <span className="mt-1.5 w-full truncate text-center text-[12px] text-muted-foreground">{e.label}</span>
              </span>
            );
          })}
        </span>
      )}
    </button>
  );
}
