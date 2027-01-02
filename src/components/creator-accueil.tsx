import { SwipeRow, type SwipeAction } from "@/components/mobile/swipe-row";
import type { ReactNode } from "react";
import { ChevronRight } from "@/components/icons";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { TONE_TEXT } from "@/lib/statusTone";

/*
 * Accueil de l'espace créateur (docs/PARCOURS.md, lot 2) : une phrase, la prochaine étape,
 * puis des listes. Mêmes cartes que l'espace agence (Marc, 22/12/2026 : « que ça ressemble à
 * celui de l'agence ») : carte blanche, titre dans la carte, bleu pour l'action, pas de gras. Présentation seulement ; les règles sont dans
 * src/lib/creatorAccueil.ts et les données dans src/views/CreatorSpace.tsx.
 */

/** La phrase du haut : l'important dans la couleur du texte (<b>), le reste en gris. */
export function PhraseAccueil({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <h1 className={cn("page-phrase min-w-0 max-w-[780px] text-pretty text-[25px] font-medium leading-[1.22] tracking-mid text-muted-foreground [overflow-wrap:anywhere] md:text-[34px] md:tracking-title [&_b]:font-medium [&_b]:text-foreground", className)}>
      {children}
    </h1>
  );
}

/** « Ta prochaine étape » : une carte blanche mise en avant, un seul bouton bleu. Le titre ouvre le détail. */
export function ProchaineEtape({ quand, titre, detail, bouton, boutonInactif, busy, onAction, onOpen }: {
  quand: string | null;
  titre: string;
  detail: ReactNode;
  /** Sans bouton : aperçu de l'agence, l'action n'appartient qu'au créateur. */
  bouton?: string;
  /** Aperçu de l'agence : le bouton grisé, pour voir ce que le créateur aura (sans action). */
  boutonInactif?: string;
  busy?: boolean;
  onAction?: () => void;
  /** Absent : le titre n'ouvre rien de plus que le bouton. */
  onOpen?: () => void;
}) {
  const t = useT();
  return (
    <section aria-label={t("Ta prochaine étape")} className="rounded-[20px] border border-border bg-surface p-5 shadow-card iphone:px-4 md:p-6">
      <div className="flex items-center justify-between gap-3 text-[13px] font-medium">
        <span className="inline-flex items-center gap-1.5 text-primary"><span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden />{t("Ta prochaine étape")}</span>
        {quand && <span className={cn("shrink-0 tabular-nums", /retard|late/i.test(quand) ? "text-late" : "text-muted-foreground")}>{quand}</span>}
      </div>
      <button type="button" onClick={onOpen ?? onAction} disabled={!onOpen && !onAction} className="mt-3 block w-full text-left">
        <h2 className="text-[24px] font-medium leading-tight tracking-[-0.02em] text-foreground [overflow-wrap:anywhere] md:text-[28px]">{titre}</h2>
        <span className="mt-1.5 line-clamp-3 text-[14px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">{detail}</span>
      </button>
      {bouton && <button
        type="button"
        onClick={onAction}
        disabled={busy}
        className="mt-5 h-11 w-full truncate rounded-full bg-primary px-6 text-[14px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60 md:w-auto"
      >
        {bouton}
      </button>}
      {!bouton && boutonInactif && (
        <span aria-disabled className="mt-5 flex h-11 w-full cursor-default items-center justify-center truncate rounded-full bg-panel px-6 text-[14px] text-muted-foreground md:inline-flex md:w-auto">
          {boutonInactif}
        </span>
      )}
    </section>
  );
}

/** Une carte blanche : le titre et « Tout voir » (ou une note) en tête, puis les lignes (comme « Mes tâches » de l'agence). */
export function ListeAccueil({ titre, note, onToutVoir, ouvert, children }: {
  titre: string; note?: string; onToutVoir?: () => void;
  /** La liste s'ouvre sur place : le bouton devient « Voir moins ». */
  ouvert?: boolean; children: ReactNode;
}) {
  const t = useT();
  return (
    <section aria-label={titre} className="min-w-0 overflow-hidden rounded-[20px] border border-border bg-surface shadow-card">
      <div className="flex items-baseline justify-between gap-3 border-b border-border px-4 py-3 md:px-5">
        <h2 className="text-[17px] font-medium leading-tight text-foreground">{titre}</h2>
        {note && <span className="text-[14px] tabular-nums text-muted-foreground">{note}</span>}
        {onToutVoir && (
          <button type="button" onClick={onToutVoir} aria-expanded={ouvert} aria-label={`${ouvert ? t("Voir moins") : t("Tout voir")}, ${titre}`} className="-my-3 py-3 text-[14px] text-muted-foreground transition-colors hover:text-foreground">
            {ouvert ? t("Voir moins") : t("Tout voir")}
          </button>
        )}
      </div>
      <div className="divide-y divide-border">{children}</div>
    </section>
  );
}

/** Une ligne : titre, détail, et à droite un verbe, un montant ou un chevron. Toute la ligne s'ouvre. */
export function LigneAccueil({ titre, detail, late, verbe, montant, note, fait, onClick }: {
  titre: string;
  detail: string;
  /** Échéance passée : le détail passe en orange. */
  late?: boolean;
  verbe?: string;
  montant?: string;
  note?: string;
  /** Une tâche : balayée vers la droite, elle est faite (app iPhone et téléphone). */
  fait?: SwipeAction;
  onClick: () => void;
}) {
  const ligne = (
    <button type="button" onClick={onClick} className="flex min-h-16 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-rowhover md:px-5">
      <span className="min-w-0">
        <span className="block truncate text-[14px] font-medium text-foreground iphone:line-clamp-2 iphone:text-[15px] iphone:leading-snug iphone:whitespace-normal">{titre}</span>
        {detail && <span className={cn("mt-0.5 block text-[13px] leading-snug", late ? TONE_TEXT.wait : "text-muted-foreground")}>{detail}</span>}
      </span>
      {verbe ? (
        <>
          {/* App iPhone : la ligne entière s'ouvre, une flèche suffit (comme dans Réglages). */}
          <span className="shrink-0 rounded-full border border-border bg-surface px-3.5 py-1.5 text-[13px] font-medium text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.05)] iphone:hidden">{verbe}</span>
          <ChevronRight aria-hidden className="hidden h-[18px] w-[18px] shrink-0 text-faint iphone:block" />
        </>
      ) : montant ? (
        <span className="shrink-0 text-right">
          <span className="block text-[14px] font-medium tabular-nums text-foreground">{montant}</span>
          {note && <span className="block text-[12px] text-muted-foreground">{note}</span>}
        </span>
      ) : (
        <ChevronRight className="h-4 w-4 shrink-0 text-faint" />
      )}
    </button>
  );
  return fait ? <SwipeRow actions={[]} avant={fait}>{ligne}</SwipeRow> : ligne;
}
