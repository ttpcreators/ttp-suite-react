import type { ReactNode } from "react";
import { ChevronRight } from "@/components/icons";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { TONE_TEXT } from "@/lib/statusTone";

/*
 * Accueil de l'espace créateur (docs/PARCOURS.md, lot 2) : une phrase, la prochaine étape en
 * bordeaux, puis des listes. Présentation seulement ; les règles sont dans
 * src/lib/creatorAccueil.ts et les données dans src/views/CreatorSpace.tsx.
 */

/** La phrase du haut : l'important dans la couleur du texte (<b>), le reste en gris. */
export function PhraseAccueil({ children }: { children: ReactNode }) {
  return (
    <h1 className="page-title min-w-0 max-w-[780px] text-pretty text-[25px] font-medium leading-[1.22] tracking-mid text-muted-foreground [overflow-wrap:anywhere] md:text-[34px] md:tracking-title [&_b]:font-medium [&_b]:text-foreground">
      {children}
    </h1>
  );
}

/** « Ta prochaine étape » : le seul aplat bordeaux de l'app, et un seul bouton. Le titre ouvre le détail. */
export function ProchaineEtape({ quand, titre, detail, bouton, busy, onAction, onOpen }: {
  quand: string | null;
  titre: string;
  detail: ReactNode;
  /** Sans bouton : aperçu de l'agence, l'action n'appartient qu'au créateur. */
  bouton?: string;
  busy?: boolean;
  onAction?: () => void;
  /** Absent : le titre n'ouvre rien de plus que le bouton. */
  onOpen?: () => void;
}) {
  const t = useT();
  return (
    <section aria-label={t("Ta prochaine étape")} className="rounded-[22px] bg-brand p-5 text-white md:p-6">
      <div className="flex items-center justify-between gap-3 text-[13px] font-semibold text-white/80">
        <span>{t("Ta prochaine étape")}</span>
        {quand && <span className="shrink-0 tabular-nums">{quand}</span>}
      </div>
      <button type="button" onClick={onOpen ?? onAction} disabled={!onOpen && !onAction} className="mt-3 block w-full text-left">
        <h2 className="text-[24px] font-semibold leading-tight tracking-[-0.02em] [overflow-wrap:anywhere] md:text-[28px]">{titre}</h2>
        <span className="mt-1.5 line-clamp-3 text-[14px] leading-snug text-white/80 [overflow-wrap:anywhere]">{detail}</span>
      </button>
      {bouton && <button
        type="button"
        onClick={onAction}
        disabled={busy}
        className="mt-5 h-11 w-full truncate rounded-full bg-white px-6 text-[14px] font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-60 md:w-auto"
      >
        {bouton}
      </button>}
    </section>
  );
}

/** Un titre gris, « Tout voir » (ou une note) à droite, et une carte blanche de lignes. */
export function ListeAccueil({ titre, note, onToutVoir, children }: { titre: string; note?: string; onToutVoir?: () => void; children: ReactNode }) {
  const t = useT();
  return (
    <section aria-label={titre} className="min-w-0">
      <div className="flex items-baseline justify-between gap-3 px-1 pb-2">
        <h2 className="text-[14px] font-semibold text-muted-foreground">{titre}</h2>
        {note && <span className="text-[14px] tabular-nums text-muted-foreground">{note}</span>}
        {onToutVoir && (
          <button type="button" onClick={onToutVoir} aria-label={`${t("Tout voir")} : ${titre}`} className="-my-3 py-3 text-[14px] text-muted-foreground transition-colors hover:text-foreground">
            {t("Tout voir")}
          </button>
        )}
      </div>
      <div className="divide-y divide-border overflow-hidden rounded-[22px] bg-surface">{children}</div>
    </section>
  );
}

/** Une ligne : titre, détail, et à droite un verbe, un montant ou un chevron. Toute la ligne s'ouvre. */
export function LigneAccueil({ titre, detail, late, verbe, montant, note, onClick }: {
  titre: string;
  detail: string;
  /** Échéance passée : le détail passe en orange. */
  late?: boolean;
  verbe?: string;
  montant?: string;
  note?: string;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-16 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-rowhover md:px-5">
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-semibold text-foreground">{titre}</span>
        {detail && <span className={cn("mt-0.5 block text-[13px] leading-snug", late ? TONE_TEXT.wait : "text-muted-foreground")}>{detail}</span>}
      </span>
      {verbe ? (
        <span className="shrink-0 rounded-full bg-field px-4 py-2.5 text-[13.5px] font-semibold text-foreground">{verbe}</span>
      ) : montant ? (
        <span className="shrink-0 text-right">
          <span className="block text-[15px] font-semibold tabular-nums text-foreground">{montant}</span>
          {note && <span className="block text-[12px] text-muted-foreground">{note}</span>}
        </span>
      ) : (
        <ChevronRight className="h-4 w-4 shrink-0 text-faint" />
      )}
    </button>
  );
}
