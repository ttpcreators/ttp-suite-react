import { useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ChevronRight } from "@/components/icons";
import { CochonTirelire } from "@/components/cochon-tirelire";
import { NewDot } from "@/components/ui/new-dot";
import { useT } from "@/lib/i18n";
import { hauteursBarres, type MoisTotal } from "@/lib/serieMois";
import { cn } from "@/lib/utils";

/*
 * Accueil, Collabs et Gains du créateur dans l'app iPhone (pistes choisies par Marc le 29 déc. 2026).
 *
 * Cinq tailles de texte, pas une de plus : 60 le montant des gains, 28 un chiffre, 21 un titre,
 * 17 une ligne, 15 son détail (13 sous les barres). Trois cartes : la grande (marge de 20), la
 * tuile et la ligne (marge de 16). Les tailles s'écrivent `text-[length:15px]` : `text-[15px]` est
 * agrandi à 17 px par les règles de l'app iPhone (src/index.css).
 *
 * Présentation seulement : les règles sont dans src/lib/creatorIphone.ts.
 */

const PETIT = "text-[length:15px] leading-[1.35]";

/** Ce qu'il y a à faire maintenant : la seule grande carte de l'accueil, avec le seul bouton bleu. */
export function CarteEtape({ titre, detail, late, bouton, boutonInactif, busy, onAction, onOpen }: {
  titre: string;
  detail: ReactNode;
  /** Échéance passée. */
  late?: boolean;
  bouton?: string;
  /** Aperçu de l'agence : ce que le créateur aura, sans action. */
  boutonInactif?: string;
  busy?: boolean;
  onAction?: () => void;
  onOpen?: () => void;
}) {
  const t = useT();
  return (
    <section aria-label={t("Ta prochaine étape")} className="rounded-[24px] bg-surface p-5">
      <button type="button" onClick={onOpen ?? onAction} disabled={!onOpen && !onAction} className="block w-full py-0! text-left">
        <span role="heading" aria-level={2} className="block text-balance text-[21px] font-semibold leading-[1.2] tracking-[-0.015em] text-foreground [overflow-wrap:anywhere]">{titre}</span>
        {detail && <span className={cn("mt-1.5 line-clamp-2", PETIT, late ? "text-foreground" : "text-muted-foreground")}>{detail}</span>}
      </button>
      {bouton && (
        <button type="button" onClick={onAction} disabled={busy} className="mt-[18px] h-[50px] w-full truncate rounded-full bg-primary px-6 text-[17px] text-primary-foreground transition-opacity active:opacity-80 disabled:opacity-60">
          {bouton}
        </button>
      )}
      {!bouton && boutonInactif && <span aria-disabled className="mt-[18px] flex h-[50px] w-full items-center justify-center truncate rounded-full bg-field px-6 text-[17px] text-muted-foreground">{boutonInactif}</span>}
    </section>
  );
}

/** L'argent à venir, avec la tirelire : la carte de l'accueil quand aucun rendez-vous n'est prévu. */
export function CarteArgent({ label, valeur, note, retard, ouvrir, onOpen }: {
  label: string;
  valeur: string;
  note: string;
  retard?: boolean;
  /** Nom de la page ouverte, lu par VoiceOver. */
  ouvrir: string;
  onOpen: () => void;
}) {
  return (
    <button type="button" data-haptic="nav" onClick={onOpen} className="flex w-full items-end justify-between gap-3 overflow-hidden rounded-[24px] bg-surface p-4! pt-[18px]! text-left transition-colors active:bg-muted">
      <span className="min-w-0">
        <span className={cn("block truncate text-muted-foreground", PETIT)}>{label}</span>
        <span className="montant mt-0.5 block truncate text-[36px] font-medium leading-[1.2] tracking-[-0.03em] tabular-nums text-foreground">{valeur}</span>
        <span className={cn("block truncate", PETIT, retard ? "text-late" : "text-muted-foreground")}>{note}</span>
        <span className="sr-only">{ouvrir}</span>
      </span>
      <CochonTirelire className="-mb-1 w-[84px]" />
    </button>
  );
}

/** Un chiffre, son nom au-dessus, et ce qu'il veut dire en dessous. Un dessin en haut à droite. */
export function TuileAccueil({ label, valeur, texte, note, ton, dessin, onOpen }: {
  label: string;
  valeur: string;
  texte: string;
  note?: string;
  ton?: "retard";
  dessin: ReactNode;
  onOpen: () => void;
}) {
  return (
    <button type="button" data-haptic="nav" onClick={onOpen} className="flex min-w-0 flex-col overflow-hidden rounded-[24px] bg-surface p-4! text-left transition-colors active:bg-muted">
      <span className="flex h-9 w-full items-start justify-between gap-1">
        <span className={cn("block min-w-0 truncate text-muted-foreground", PETIT)}>{label}</span>
        {dessin}
      </span>
      <span className="mb-2 mt-1 block w-full truncate text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] tabular-nums text-foreground">{valeur}</span>
      <span className={cn("w-full text-foreground", PETIT, note ? "block truncate" : "line-clamp-2")}>{texte}</span>
      {note && <span className={cn("block w-full truncate", PETIT, ton === "retard" ? "text-late" : "text-muted-foreground")}>{note}</span>}
    </button>
  );
}

/** Un titre posé sur le fond, puis une seule carte de lignes. */
export function ListeIphone({ titre, droite, children }: { titre: string; droite?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={titre}>
      <div className="flex min-h-11 items-end justify-between gap-3">
        <h2>{titre}</h2>
        {droite}
      </div>
      <div className="lignes">{children}</div>
    </section>
  );
}

/** Une ligne de l'accueil : ce qu'il faut faire, et à droite l'heure, la date ou une flèche. */
export function LigneJour({ titre, detail, quand, onOpen }: { titre: string; detail?: string; quand?: string; onOpen: () => void }) {
  return (
    <button type="button" data-haptic="nav" onClick={onOpen} className="flex min-h-[52px] w-full items-center gap-3 px-4 py-3 text-left transition-colors active:bg-muted">
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[17px] leading-snug text-foreground [overflow-wrap:anywhere]">{titre}</span>
        {detail && <span className={cn("block truncate text-muted-foreground", PETIT)}>{detail}</span>}
      </span>
      {quand ? <span className="shrink-0 text-[17px] tabular-nums text-muted-foreground">{quand}</span> : <ChevronRight className="h-[18px] w-[18px] shrink-0 text-foreground/25" aria-hidden />}
    </button>
  );
}

/** Une collab : la marque, où elle en est en une phrase, les 5 étapes en barre, et son bouton s'il y a une chose à faire. */
export function LigneCollab({ marque, initiales, phrase, etape, quand, late, nouveau, action, premier, onAction, onOpen }: {
  marque: string;
  initiales: string;
  phrase: string;
  /** Dernière étape faite, de -1 à 4. Absente : pas de barre (collab terminée, accueil). */
  etape?: number;
  /** Date de rendu ou montant, à droite. */
  quand?: string;
  late?: boolean;
  nouveau?: boolean;
  action?: string;
  /** Le premier bouton de la liste est bleu, les suivants gris : un seul geste à la fois. */
  premier?: boolean;
  onAction?: () => void;
  onOpen: () => void;
}) {
  const t = useT();
  return (
    <div className={cn("iphone:[--retrait:70px]", action && "pb-4")}>
      <button type="button" data-haptic="nav" onClick={onOpen} className={cn("flex w-full gap-3 px-4 pt-3.5! text-left", action ? "pb-0!" : "pb-3.5!", etape !== undefined && "flex-wrap", "items-center")}>
        <span aria-hidden className={cn("grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[13px] bg-field text-muted-foreground", PETIT)}>{initiales}</span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5 text-[17px] leading-snug text-foreground">
            {nouveau && <NewDot label={t("Du nouveau de ton agence")} />}
            <span className="truncate">{marque}</span>
          </span>
          <span className={cn("block truncate text-muted-foreground", PETIT)}>{phrase}</span>
        </span>
        {quand ? (
          <span className={cn("shrink-0 tabular-nums", PETIT, late ? "text-foreground" : "text-muted-foreground")}>{quand}</span>
        ) : (
          <ChevronRight className="h-[18px] w-[18px] shrink-0 text-foreground/25" aria-hidden />
        )}
        {etape !== undefined && (
          <span role="img" aria-label={t("Étape {n} sur 5", { n: Math.max(0, etape + 1) })} className="ml-[54px] flex basis-full gap-1">
            {[0, 1, 2, 3, 4].map((i) => <span key={i} className={cn("h-[5px] flex-1 rounded-full", i <= etape ? "bg-primary" : "bg-foreground/[0.1]")} />)}
          </span>
        )}
      </button>
      {action && (
        <div className="mt-3.5 pl-[70px] pr-4">
          <button type="button" onClick={onAction} className={cn("h-11 w-full truncate rounded-full px-4 text-[17px] transition-opacity active:opacity-80", premier ? "bg-primary text-primary-foreground" : "bg-field text-foreground")}>{action}</button>
        </div>
      )}
    </div>
  );
}

/** Le montant en géant, posé sur le fond : la première chose qu'on voit dans Gains. */
export function MontantGeant({ label, valeur, note, retard, aide }: { label: string; valeur: string; note?: string; retard?: string; aide?: ReactNode }) {
  return (
    <header className="px-1 pb-3 pt-2">
      <div className="flex items-center gap-1 text-[17px] text-muted-foreground">{label}{aide}</div>
      {/* Un très gros montant rétrécit au lieu d'être coupé. */}
      <div className={cn("-ml-0.5 whitespace-nowrap font-normal tracking-[-0.035em] tabular-nums text-foreground", valeur.length > 10 ? "text-[44px]/[1.1]" : "text-[60px]/[1.1]")}>{valeur}</div>
      {note && <p className="mt-1 text-[17px] leading-snug text-muted-foreground">{note}</p>}
      {retard && <p className="mt-1 text-[17px] leading-snug text-late">{retard}</p>}
    </header>
  );
}

/** Les versements mois par mois. Toucher un mois affiche son montant ; la barre bleue est ce qui arrive. */
export function GraphiqueMois({ titre, total, serie, aVenir, montant, court, long, pied }: {
  titre: string;
  /** Absent quand il est déjà écrit en grand au-dessus. */
  total?: string;
  /** Les mois, puis ce qui arrive en dernier s'il y a `aVenir`. */
  serie: MoisTotal[];
  /** Nom de la dernière barre (« à venir ») ; absent : que des mois passés. */
  aVenir?: string;
  montant: (n: number) => string;
  /** « nov. » puis « Novembre », pour un mois AAAA-MM. */
  court: (mois: string) => string;
  long: (mois: string) => string;
  /** Une ligne sous les barres. */
  pied?: { label: string; valeur: string };
}) {
  const calme = useReducedMotion() ?? false;
  const [choisi, setChoisi] = useState<number | null>(null);
  const h = hauteursBarres(serie);
  const fin = aVenir ? serie.length - 1 : -1;
  const nom = (i: number, f: (mois: string) => string) => (i === fin ? aVenir! : f(serie[i].mois));
  const vu = choisi === null ? null : serie[choisi];
  return (
    <div className="rounded-[24px] bg-surface p-5">
      <div className="flex items-baseline justify-between gap-3 text-[17px] text-foreground" aria-live="polite">
        <span className="truncate first-letter:uppercase">{vu ? nom(choisi!, long) : titre}</span>
        {(vu || total) && <span className="shrink-0 font-semibold tabular-nums">{vu ? montant(vu.total) : total}</span>}
      </div>
      {h.length > 0 && (
        <div className="mt-4 flex gap-2.5">
          {serie.map((m, i) => (
            <button
              key={m.mois}
              type="button"
              aria-pressed={choisi === i}
              aria-label={`${nom(i, long)} : ${montant(m.total)}`}
              onClick={() => setChoisi(choisi === i ? null : i)}
              className="flex min-w-0 flex-1 flex-col items-stretch gap-2 py-0!"
            >
              {/* Hauteur animée, pas une translation : WebKit laissait la barre cachée hors du cadre. */}
              <span className="flex h-[122px] items-end">
                <motion.span
                  data-barre
                  initial={calme ? false : { height: "3%" }}
                  animate={{ height: `${m.total ? h[i] * 100 : 3}%` }}
                  transition={{ duration: calme ? 0 : 0.5, delay: calme ? 0 : i * 0.03, ease: [0.16, 1, 0.3, 1] }}
                  className={cn("w-full rounded-[10px] transition-colors", (choisi === null ? i === fin : i === choisi) ? "bg-primary" : i === fin ? "bg-primary/30" : "bg-foreground/[0.12]")}
                />
              </span>
              <span className={cn("truncate text-center text-[length:13px] leading-tight", (choisi === null ? i === fin : i === choisi) ? "text-primary" : "text-muted-foreground")}>{nom(i, court)}</span>
            </button>
          ))}
        </div>
      )}
      {pied && (
        <div className="mt-4 flex items-baseline justify-between gap-3 border-t border-[color:var(--filet)] pt-3.5 text-[17px]">
          <span className="truncate text-muted-foreground">{pied.label}</span>
          <span className="shrink-0 tabular-nums text-foreground">{pied.valeur}</span>
        </div>
      )}
    </div>
  );
}

/** Un versement : la marque, sa date, le montant. */
export function LigneVersement({ marque, detail, montant, retard, objet }: { marque: string; detail: string; montant: string; retard?: boolean; /** Collab visée par une notification. */ objet?: string }) {
  return (
    <div data-objet={objet} className="flex min-h-16 items-center gap-3 px-4 py-3">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[17px] leading-snug text-foreground">{marque}</span>
        {detail && <span className={cn("block", PETIT, retard ? "text-late" : "text-muted-foreground")}>{detail}</span>}
      </span>
      <span className="shrink-0 text-[17px] tabular-nums text-foreground">{montant}</span>
    </div>
  );
}
