import { useEffect, useMemo, useState } from "react";
import { TtpBrief, TtpFiles, TtpGains, TtpMail, TtpPlanning, TtpSpark, TtpTodo } from "@/components/icons/ttp-icons";
import { Check, CheckCheck, Settings2, type LucideIcon } from "@/components/icons";
import { AnneauLueur } from "@/components/ui/anneau-lueur";
import { CadreCloche, type VarianteCloche } from "@/components/ui/notifications";
import { estMiseEnPageIphone } from "@/lib/appNative";
import { fmtDay, fmtTime, toISODate, todayISO } from "@/lib/dates";
import { openDeepLink } from "@/lib/deepLink";
import { useLocale, useT } from "@/lib/i18n";
import type { GenreCreateur, NotifCreateur } from "@/lib/notifCreateur";
import { toggleIds, useNotifLocal, writeIds } from "@/lib/notifLocal";
import { markActivityRead } from "@/lib/useActivityEvents";
import { cn } from "@/lib/utils";

const ICONE: Record<GenreCreateur, LucideIcon> = {
  tache: TtpTodo,
  idee: TtpSpark,
  brief: TtpBrief,
  mail: TtpMail,
  document: TtpFiles,
  versement: TtpGains,
  rdv: TtpPlanning,
};

/** « 14:32 » aujourd'hui, « Hier », sinon « 21 déc. ». */
function useMoment(): (quand: string) => string {
  const t = useT();
  const locale = useLocale();
  return (quand) => {
    if (!quand) return "";
    const jour = toISODate(quand);
    if (jour === todayISO()) return quand.length > 10 ? fmtTime(quand, locale) : t("Aujourd'hui");
    const hier = new Date();
    hier.setDate(hier.getDate() - 1);
    return jour === toISODate(hier.toISOString()) ? t("Hier") : fmtDay(quand, locale);
  };
}

/**
 * La cloche d'un créateur (Marc, 30/12/2026) : à gauche de sa photo, tout ce qui est nouveau pour
 * lui, au même endroit. Toucher une ligne ouvre l'objet. Ce qu'il a lu reste en dessous, en plus
 * discret, jusqu'à ce que ça sorte de la liste. Pas d'onglets ni d'archives : une seule liste.
 */
export function ClocheCreateur({ items, variant, onReglages }: { items: NotifCreateur[]; variant: VarianteCloche; onReglages: () => void }) {
  const t = useT();
  const moment = useMoment();
  const [open, setOpen] = useState(false);
  const { read } = useNotifLocal();
  // Une ligne lue pendant la visite reste affichée : sans ça, elle disparaîtrait sous le doigt.
  const [gardees, setGardees] = useState<NotifCreateur[]>([]);
  useEffect(() => {
    if (!open) setGardees([]);
  }, [open]);
  const nouvelles = useMemo(() => items.filter((n) => !read.has(n.id)), [items, read]);
  const lues = useMemo(() => {
    const vues = [...items.filter((n) => read.has(n.id)), ...gardees];
    return vues.filter((n, i) => vues.findIndex((x) => x.id === n.id) === i && !nouvelles.some((x) => x.id === n.id));
  }, [items, read, gardees, nouvelles]);

  const lire = (l: NotifCreateur[]) => {
    setGardees((g) => [...g, ...l]);
    writeIds("read", toggleIds(read, l.map((n) => n.id), true));
    for (const n of l) if (n.repere) void markActivityRead(n.repere.type, n.repere.id);
  };
  const ouvrir = (n: NotifCreateur) => {
    lire([n]);
    setOpen(false);
    openDeepLink(n.lien);
  };

  const nb = nouvelles.length;
  const feuille = variant === "bar" && estMiseEnPageIphone();
  const ligne = (n: NotifCreateur, neuve: boolean) => {
    const Icone = ICONE[n.genre];
    const quand = moment(n.quand);
    return (
      <button key={n.id} type="button" data-haptic="nav" onClick={() => ouvrir(n)} className="flex w-full items-center gap-3 rounded-[20px] px-3 py-3 text-left transition-colors hover:bg-rowhover active:bg-rowhover">
        <span aria-hidden className={cn("rond-trait grid h-10 w-10 shrink-0 place-items-center rounded-full", neuve ? "bg-primary text-primary-foreground" : "bg-field text-muted-foreground")}>
          <Icone className="h-[19px] w-[19px]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-3">
            <span className={cn("min-w-0 truncate text-[16px] leading-snug", neuve ? "font-semibold text-foreground" : "text-muted-foreground")}>{n.titre}</span>
            {quand && <span className="shrink-0 text-[13px] tabular-nums text-muted-foreground">{quand}</span>}
          </span>
          {n.texte && <span className="mt-0.5 line-clamp-2 text-[14px] leading-snug text-muted-foreground">{n.texte}</span>}
        </span>
      </button>
    );
  };

  return (
    <CadreCloche variant={variant} open={open} onOpenChange={setOpen} aLire={nb} label={nb ? t("Notifications, {n} à lire", { n: nb }) : t("Notifications")}>
      <div className={cn("text-foreground", !feuille && "bg-background")}>
        <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-5">
          <h2 className="min-w-0 truncate text-[22px] font-semibold tracking-[-0.02em]">{t("Notifications")}</h2>
          <div className="flex shrink-0 items-center gap-2">
            {nb > 0 && (
              <button type="button" onClick={() => lire(nouvelles)} className="relative inline-flex h-9 items-center gap-1.5 rounded-full bg-surface px-3.5 text-[14px] font-medium text-foreground transition-colors after:absolute after:-inset-1 after:content-[''] hover:bg-rowhover">
                <CheckCheck className="h-4 w-4" />
                {t("Tout lire")}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onReglages();
              }}
              aria-label={t("Réglages des notifications")}
              className="relative grid h-9 w-9 place-items-center rounded-full bg-surface text-foreground transition-colors after:absolute after:-inset-1 after:content-[''] hover:bg-rowhover"
            >
              <Settings2 className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className={cn("px-4 pb-6", feuille ? "min-h-[50dvh]" : "max-h-[440px] overflow-y-auto overscroll-contain [scrollbar-width:thin]")}>
          {nb > 0 ? (
            <div className="lignes rounded-[24px] bg-surface p-1.5">{nouvelles.map((n) => ligne(n, true))}</div>
          ) : (
            // À jour : l'anneau se referme, comme dans les messages.
            <div className="flex items-center gap-4 rounded-[24px] bg-surface p-4">
              <span className="rond-message grid h-14 w-14 shrink-0 place-items-center rounded-full">
                <AnneauLueur ton="ok" etat="ferme" taille={36}>
                  <Check className="h-4 w-4" />
                </AnneauLueur>
              </span>
              <span className="min-w-0">
                <span className="block text-[17px] font-semibold leading-snug">{t("Tu es à jour")}</span>
                <span className="block text-[14px] leading-snug text-muted-foreground">{t("Rien de nouveau pour toi.")}</span>
              </span>
            </div>
          )}
          {lues.length > 0 && (
            <>
              <h3 className="px-1 pb-2 pt-6 text-[15px] font-medium text-muted-foreground">{t("Déjà vues")}</h3>
              <div className="lignes rounded-[24px] bg-surface p-1.5">{lues.slice(0, 20).map((n) => ligne(n, false))}</div>
            </>
          )}
        </div>
      </div>
    </CadreCloche>
  );
}
