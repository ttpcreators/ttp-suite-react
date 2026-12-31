import { LogoMarque } from "@/components/ui/logo-marque";
import { useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { BarChart3, ChevronRight, PenLine, Send, Upload, type LucideIcon } from "@/components/icons";
import { TtpGains, TtpPlanning, TtpTodo } from "@/components/icons/ttp-icons";
import { TuileVive } from "@/components/ui/tuile-vive";
import { CochonTirelire } from "@/components/cochon-tirelire";
import { MissionStages } from "@/components/creator-missions";
import { NewDot } from "@/components/ui/new-dot";
import { StatusPill } from "@/components/ui/status-pill";
import { useT } from "@/lib/i18n";
import { hauteursBarres, type MoisTotal } from "@/lib/serieMois";
import type { StatusTone } from "@/lib/statusTone";
import type { Teinte } from "@/lib/teintes";
import { cn } from "@/lib/utils";

/*
 * Accueil, Collabs et Gains du créateur dans l'app iPhone (pistes choisies par Marc le 29 déc. 2026).
 *
 * Cinq tailles de texte, pas une de plus : 48 le montant des gains, 24 un chiffre, 18 un titre,
 * 15 une ligne, 13 son détail (12 sous les barres), celles de l'échelle du téléphone (src/index.css).
 * Trois cartes : la grande (marge de 20), la tuile et la ligne (marge de 16).
 *
 * Présentation seulement : les règles sont dans src/lib/creatorIphone.ts.
 */

const PETIT = "text-[13px] leading-[1.35]";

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
    <section aria-label={t("Ta prochaine étape")} data-cote="long" className="tuile-verre rounded-[24px] p-5">
      <button type="button" onClick={onOpen ?? onAction} disabled={!onOpen && !onAction} className="block w-full py-0! text-left">
        <span role="heading" aria-level={2} className="block text-balance text-[18px] font-semibold leading-[1.2] tracking-[-0.015em] text-foreground [overflow-wrap:anywhere]">{titre}</span>
        {detail && <span className={cn("mt-1.5 line-clamp-2", PETIT, late ? "text-foreground" : "text-muted-foreground")}>{detail}</span>}
      </button>
      {bouton && (
        <button type="button" onClick={onAction} disabled={busy} className="mt-[18px] h-[50px] w-full truncate rounded-full bg-primary px-6 text-[15px] text-primary-foreground transition-opacity active:opacity-80 disabled:opacity-60">
          {bouton}
        </button>
      )}
      {!bouton && boutonInactif && <span aria-disabled className="mt-[18px] flex h-[50px] w-full items-center justify-center truncate rounded-full bg-field px-6 text-[15px] text-muted-foreground">{boutonInactif}</span>}
    </section>
  );
}

/**
 * En haut d'une collab : quand rendre, où elle en est (les 5 étapes) et la seule chose à faire maintenant,
 * dans la même carte de verre. Sans échéance, il reste les étapes.
 */
export function CarteCollab({ label, valeur, detail, late, etape, publication, bouton, busy, note, onAction }: {
  label: string;
  /** « Dans 4 j ». Absent : rien à rendre. */
  valeur?: string;
  detail?: string;
  late?: boolean;
  etape: number;
  /** Le jour de publication choisi par l'agence. */
  publication?: { quand: string; aide?: ReactNode };
  bouton?: string;
  busy?: boolean;
  /** Une limite à connaître avant de toucher le bouton. */
  note?: string;
  onAction?: () => void;
}) {
  const t = useT();
  return (
    <section data-cote="long" className="tuile-verre rounded-[24px] p-4">
      {valeur && (
        <div className="px-1 pb-4">
          <p className={cn("text-muted-foreground", PETIT)}>{label}</p>
          <p className={cn("mt-0.5 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] first-letter:uppercase", late ? "text-late" : "text-foreground")}>{valeur}</p>
          {detail && <p className={cn("mt-1 text-muted-foreground first-letter:uppercase", PETIT)}>{detail}</p>}
        </div>
      )}
      <div className={valeur ? undefined : "py-1"}><MissionStages stage={etape} /></div>
      {publication && (
        <div className="vitre mt-4 flex min-h-11 items-center justify-between gap-3 rounded-[16px] px-3.5 text-[13px]">
          <span className="flex items-center gap-1 text-muted-foreground">{t("Publication")}{publication.aide}</span>
          <span className="font-medium text-foreground">{publication.quand}</span>
        </div>
      )}
      {bouton && (
        <button type="button" onClick={onAction} disabled={busy} className="mt-4 h-[50px] w-full truncate rounded-full bg-primary px-6 text-[15px] text-primary-foreground transition-opacity active:opacity-80 disabled:opacity-60">
          {bouton}
        </button>
      )}
      {bouton && note && <p className="mt-2 text-center text-[12px] text-muted-foreground">{note}</p>}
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
    <button type="button" data-haptic="nav" onClick={onOpen} data-cote="long" className="tuile-verre flex w-full items-end justify-between gap-3 rounded-[24px] p-4! pt-[18px]! text-left transition-opacity active:opacity-70">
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
export function TuileAccueil({ cote, label, valeur, texte, note, ton, dessin, onOpen }: {
  /** La moitié de la rangée : les deux verres ne montrent pas le même reflet. */
  cote: "gauche" | "droite";
  label: string;
  valeur: string;
  texte: string;
  note?: string;
  ton?: "retard";
  dessin: ReactNode;
  onOpen: () => void;
}) {
  return (
    <button type="button" data-haptic="nav" onClick={onOpen} data-cote={cote} className="tuile-verre flex min-w-0 flex-col rounded-[24px] p-4! text-left transition-opacity active:opacity-70">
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

/** Ce qu'est une ligne de l'accueil : son icône et sa couleur se retrouvent dans le Menu et le Planning. */
export type SorteLigne = "tache" | "rdv" | "publication" | "contenu" | "script" | "facture" | "stats";
const SORTES: Record<SorteLigne, { icon: LucideIcon; teinte: Teinte }> = {
  tache: { icon: TtpTodo, teinte: "bleu" },
  rdv: { icon: TtpPlanning, teinte: "rouge" },
  publication: { icon: Send, teinte: "rose" },
  contenu: { icon: Upload, teinte: "indigo" },
  script: { icon: PenLine, teinte: "orange" },
  facture: { icon: TtpGains, teinte: "vert" },
  stats: { icon: BarChart3, teinte: "cyan" },
};

/** Une ligne de l'accueil : ce qu'il faut faire, et à droite l'heure, la date ou une flèche. */
export function LigneJour({ sorte, titre, detail, quand, onOpen }: { sorte: SorteLigne; titre: string; detail?: string; quand?: string; onOpen: () => void }) {
  return (
    <button type="button" data-haptic="nav" onClick={onOpen} className="flex min-h-[52px] w-full items-center gap-3 px-4 py-3 text-left transition-colors active:bg-muted iphone:[--retrait:58px]">
      <TuileVive icon={SORTES[sorte].icon} teinte={SORTES[sorte].teinte} />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[15px] leading-snug text-foreground [overflow-wrap:anywhere]">{titre}</span>
        {detail && <span className={cn("block truncate text-muted-foreground", PETIT)}>{detail}</span>}
      </span>
      {quand ? <span className="shrink-0 text-[15px] tabular-nums text-muted-foreground">{quand}</span> : <ChevronRight className="h-[18px] w-[18px] shrink-0 text-foreground/25" aria-hidden />}
    </button>
  );
}

/** Une collab : la marque, où elle en est en une phrase, les 5 étapes en barre, et son bouton s'il y a une chose à faire. */
export function LigneCollab({ marque, phrase, etape, quand, late, nouveau, action, premier, onAction, onOpen }: {
  marque: string;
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
        <LogoMarque marque={marque} />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5 text-[15px] leading-snug text-foreground">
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
            {[0, 1, 2, 3, 4].map((i) => <span key={i} className={cn("h-[5px] flex-1 rounded-full", i > etape ? "bg-foreground/[0.1]" : etape === 4 ? "bg-pill-ok" : "bg-primary")} />)}
          </span>
        )}
      </button>
      {action && (
        <div className="mt-3.5 pl-[70px] pr-4">
          <button type="button" onClick={onAction} className={cn("h-11 w-full truncate rounded-full px-4 text-[15px] transition-opacity active:opacity-80", premier ? "bg-primary text-primary-foreground" : "bg-field text-foreground")}>{action}</button>
        </div>
      )}
    </div>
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
      <div className="flex items-baseline justify-between gap-3 text-[15px] text-foreground" aria-live="polite">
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
                  className={cn("w-full rounded-[10px] transition-colors", (choisi === null ? i === fin : i === choisi) ? "bg-primary" : "bg-primary/30")}
                />
              </span>
              <span className={cn("truncate text-center text-[12px] leading-tight", (choisi === null ? i === fin : i === choisi) ? "text-primary" : "text-muted-foreground")}>{nom(i, court)}</span>
            </button>
          ))}
        </div>
      )}
      {pied && (
        <div className="mt-4 flex items-baseline justify-between gap-3 border-t border-[color:var(--filet)] pt-3.5 text-[15px]">
          <span className="truncate text-muted-foreground">{pied.label}</span>
          <span className="shrink-0 tabular-nums text-foreground">{pied.valeur}</span>
        </div>
      )}
    </div>
  );
}

/** Un versement : la marque et sa date, le montant et où il en est. */
export function LigneVersement({ marque, detail, montant, ton, statut, objet }: { marque: string; detail: string; montant: string; ton: StatusTone; statut: string; /** Collab visée par une notification. */ objet?: string }) {
  return (
    <div data-objet={objet} className="flex min-h-16 items-center gap-3 px-4 py-3 iphone:[--retrait:70px]">
      <LogoMarque marque={marque} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] leading-snug text-foreground">{marque}</span>
        {detail && <span className={cn("block text-muted-foreground", PETIT)}>{detail}</span>}
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <span className="text-[15px] font-medium leading-snug tabular-nums text-foreground">{montant}</span>
        <StatusPill tone={ton} size="xs">{statut}</StatusPill>
      </span>
    </div>
  );
}
