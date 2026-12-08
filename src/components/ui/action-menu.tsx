import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal, AlertTriangle, type LucideIcon } from "@/components/icons";
import { cn } from "@/lib/utils";
import { IosActionSheet, useIosPhone } from "@/components/mobile/ios-sheet";
import { useT } from "@/lib/i18n";

export type ActionItem = {
  key: string;
  label: string;
  icon?: LucideIcon;
  onClick: () => void;
  danger?: boolean;
  /** Si présent, ouvre une confirmation avant de lancer l'action. */
  confirm?: { title?: string; message: string; confirmLabel?: string };
};

/** Dialogue de confirmation (destructif) — réutilisable seul. */
export function ConfirmDialog({
  title: titleProp,
  message,
  confirmLabel: confirmLabelProp,
  cancelLabel: cancelLabelProp,
  danger,
  onConfirm,
  onCancel,
}: {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  // Mode iPhone : feuille d'actions iOS (bouton rouge si destructif, « Annuler » à part).
  const ios = useIosPhone();
  const t = useT();
  const title = titleProp ?? t("Confirmer");
  const confirmLabel = confirmLabelProp ?? t("Confirmer");
  const cancelLabel = cancelLabelProp ?? t("Annuler");
  if (ios) {
    return (
      <IosActionSheet
        title={title}
        message={message}
        actions={[{ key: "ok", label: confirmLabel, danger, onClick: onConfirm }]}
        onCancel={onCancel}
        cancelLabel={cancelLabel}
      />
    );
  }
  return createPortal(
    <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" onClick={onCancel}>
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          <div className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full", danger ? "bg-danger/10 text-dangertext" : "bg-primary/10 text-primary")}>
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-foreground">{title}</div>
            <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{message}</p>
          </div>
        </div>
        <div className="mt-5 flex items-center justify-end gap-2">
          <button type="button" onClick={onCancel} className="rounded-full border border-border bg-surface px-4 py-2 text-[12px] font-semibold text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground">
            {cancelLabel}
          </button>
          <button type="button" onClick={onConfirm} className={cn("rounded-full px-4 py-2 text-[12px] font-semibold transition-opacity hover:opacity-90", danger ? "bg-danger text-white" : "bg-primary text-primary-foreground")}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Bouton d'actions compact (⋯) : regroupe plusieurs actions dans un menu déroulant
 * pour gagner de l'espace. Menu rendu en PORTAL (jamais rogné). Une action peut
 * demander une confirmation (ex. suppression). Avec `children`, le bouton affiche ce
 * contenu à la place du « ⋯ » (ex. la ligne « Téléphone » d'une fiche, `tel-field.tsx`).
 */
export function ActionMenu({
  items,
  buttonClassName,
  align = "right",
  label,
  sheetTitle,
  children,
}: {
  items: ActionItem[];
  buttonClassName?: string;
  align?: "left" | "right";
  /** Nom du bouton (info-bulle, lecteur d'écran) : « Actions » par défaut. */
  label?: string;
  /** Titre de la feuille d'actions sur iPhone (ex. le numéro à appeler). */
  sheetTitle?: string;
  /** Contenu du bouton à la place du « ⋯ » : le bouton ne garde alors que `buttonClassName`. */
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [confirmItem, setConfirmItem] = useState<ActionItem | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const ios = useIosPhone();
  const t = useT();

  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (open) {
      setOpen(false);
      return;
    }
    if (btnRef.current) setRect(btnRef.current.getBoundingClientRect());
    setOpen(true);
  };

  const runItem = (item: ActionItem) => {
    setOpen(false);
    if (item.confirm) setConfirmItem(item);
    else item.onClick();
  };
  const run = (item: ActionItem, e: React.MouseEvent) => {
    e.stopPropagation();
    runItem(item);
  };

  const W = 210;
  const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
  const vh = typeof window !== "undefined" ? window.innerHeight : 768;
  const base = rect ? (align === "left" ? rect.left : rect.right - W) : 0;
  const left = rect ? Math.min(Math.max(8, base), Math.max(8, vw - W - 8)) : 0;
  const spaceBelow = rect ? vh - rect.bottom - 8 : 0;
  const spaceAbove = rect ? rect.top - 8 : 0;
  const menuUp = !!rect && spaceBelow < 200 && spaceAbove > spaceBelow;
  const menuMaxH = Math.round(Math.max(140, Math.min(vh * 0.6, menuUp ? spaceAbove : spaceBelow)));

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={toggle}
        title={label ?? t("Actions")}
        aria-label={label ?? t("Actions")}
        aria-haspopup="menu"
        aria-expanded={open}
        className={children ? buttonClassName : cn("grid h-9 w-9 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground", buttonClassName)}
      >
        {children ?? <MoreHorizontal className="h-4 w-4" />}
      </button>

      {open && ios && (
        <IosActionSheet
          title={sheetTitle}
          actions={items.map((it) => ({ key: it.key, label: it.label, icon: it.icon, danger: it.danger, onClick: () => runItem(it) }))}
          onCancel={() => setOpen(false)}
        />
      )}
      {open &&
        !ios &&
        rect &&
        createPortal(
          <>
            {/* Au-dessus des fenêtres (Overlay, z-[90] à z-[130]) et de ConfirmDialog (z-[1100]) :
                sinon le menu d'une fiche ouverte en fenêtre s'ouvrirait dessous, invisible. */}
            <div className="fixed inset-0 z-[1150]" onClick={(e) => { e.stopPropagation(); setOpen(false); }} />
            <div
              className="fixed z-[1151] overflow-y-auto rounded-xl border border-border bg-surface p-1 shadow-xl"
              style={{ ...(menuUp ? { bottom: vh - rect.top + 6 } : { top: rect.bottom + 6 }), left, width: W, maxHeight: menuMaxH }}
            >
              {items.map((it) => (
                <button
                  key={it.key}
                  type="button"
                  onClick={(e) => run(it, e)}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors",
                    it.danger ? "text-dangertext hover:bg-danger/10" : "text-foreground hover:bg-rowhover",
                  )}
                >
                  {it.icon && <it.icon className="h-4 w-4 shrink-0" />}
                  <span className="truncate">{it.label}</span>
                </button>
              ))}
            </div>
          </>,
          document.body,
        )}

      {confirmItem && (
        <ConfirmDialog
          title={confirmItem.confirm?.title ?? t("Confirmer la suppression")}
          message={confirmItem.confirm?.message ?? t("Cette action est irréversible.")}
          // Le bouton dit exactement l'action (« Marquer gagnée », « Supprimer le devis »), jamais un « Supprimer » par défaut.
          confirmLabel={confirmItem.confirm?.confirmLabel ?? confirmItem.label}
          danger={confirmItem.danger}
          onCancel={() => setConfirmItem(null)}
          onConfirm={() => {
            const it = confirmItem;
            setConfirmItem(null);
            it.onClick();
          }}
        />
      )}
    </>
  );
}

/*
 * Question posée depuis du code (à la place de window.confirm) : feuille du bas sur
 * téléphone, fenêtre sur ordinateur, avec un bouton qui dit exactement l'action
 * (principe Apple « Simplicity », Marc, 8 déc. 2026). `<ConfirmHost />` est posé une fois
 * dans chaque espace (agence et créateur), à côté du `<Toaster />`.
 */
type AskOpts = { title?: string; message: string; confirmLabel: string; danger?: boolean };
type Ask = AskOpts & { resolve: (ok: boolean) => void };
let hosts = 0;

/** Pose la question et attend la réponse (true = l'action est confirmée). */
export function askConfirm(opts: AskOpts): Promise<boolean> {
  // Sans hôte posé (cas imprévu), repli sur la question du navigateur plutôt que de bloquer.
  if (hosts === 0) return Promise.resolve(window.confirm(`${opts.title ? `${opts.title}\n\n` : ""}${opts.message}`));
  return new Promise((resolve) => window.dispatchEvent(new CustomEvent<Ask>("ttp-confirm", { detail: { ...opts, resolve } })));
}

export function ConfirmHost() {
  const [ask, setAsk] = useState<Ask | null>(null);
  useEffect(() => {
    hosts += 1;
    const on = (e: Event) =>
      setAsk((cur) => {
        cur?.resolve(false); // une nouvelle question remplace l'ancienne, restée sans réponse
        return (e as CustomEvent<Ask>).detail;
      });
    window.addEventListener("ttp-confirm", on);
    return () => {
      hosts -= 1;
      window.removeEventListener("ttp-confirm", on);
    };
  }, []);
  if (!ask) return null;
  const done = (ok: boolean) => {
    ask.resolve(ok);
    setAsk(null);
  };
  return <ConfirmDialog title={ask.title} message={ask.message} confirmLabel={ask.confirmLabel} danger={ask.danger} onConfirm={() => done(true)} onCancel={() => done(false)} />;
}
