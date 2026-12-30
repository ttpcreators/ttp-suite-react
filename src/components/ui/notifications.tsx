import * as React from "react";
import { TtpBell, TtpBrief, TtpContract, TtpInvoice, TtpMail, TtpPerson, TtpPlanning, TtpPulse, TtpSpark } from "@/components/icons/ttp-icons";
import { type LucideIcon } from "@/components/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { NotificationPanel, type PanelItem } from "@/components/ui/notification-panel";
import { notifsAutorisees, usePush } from "@/lib/push";
import { toast } from "@/components/ui/toast";
import { viewTitle } from "@/lib/nav";
import { estMiseEnPageIphone } from "@/lib/appNative";
import { IosSheet } from "@/components/mobile/ios-sheet";
import { actorInitials, toggleIds, unreadCount as countUnread, useNotifLocal, writeIds } from "@/lib/notifLocal";
import type { StatusTone } from "@/lib/statusTone";
import { syncMailsRead, type MailRef } from "@/lib/mailReadSync";
import { openDeepLink } from "@/lib/deepLink";

export type NotifKind = "team" | "creator" | "email" | "facture" | "brief" | "event" | "contrat" | "bug";

export interface NotificationItem {
  id: string;
  title: string;
  description: string;
  time: string;
  kind?: NotifKind;
  /** Page concernée (id du menu). Les choses à traiter (briefs, factures, contrats, bugs) comptent dans sa pastille. */
  page?: string;
  /** Déjà lue ailleurs (mail ouvert dans Gmail ou Spark) : jamais comptée comme non lue. */
  read?: boolean;
  /** Mail reçu : la lire ici la marque lue dans Gmail (et Spark). */
  mail?: MailRef;
  /** Lien interne ouvert au toucher, à la place de la page (fiche d'un créateur, src/lib/deepLink.ts). */
  link?: string;
  /** Lien à chercher au toucher (action de l'équipe : l'objet est retrouvé par son nom). */
  lien?: () => Promise<string>;
}

/** Types de notifications (ordre d'affichage des filtres). */
export const NOTIF_KINDS: { value: NotifKind; label: string }[] = [
  { value: "team", label: "Équipe" },
  { value: "creator", label: "Créateurs" },
  { value: "email", label: "Mails" },
  { value: "facture", label: "Factures" },
  { value: "brief", label: "Briefs" },
  { value: "event", label: "Agenda" },
  { value: "contrat", label: "Contrats" },
  { value: "bug", label: "Bugs" },
];

/** Bouton d'activation des notifications push (par téléphone), au-dessus de la liste. `discret` : rien quand elles marchent déjà. */
function PushRow({ discret }: { discret?: boolean }) {
  const { state, busy, enable, disable, sendTest } = usePush();
  const [testing, setTesting] = React.useState(false);
  // Rien à régler ici, ou déjà en marche quand la rangée doit rester discrète.
  if (state === "unsupported" || state === "dans-app" || (discret && state === "enabled")) return null;
  const runTest = async () => {
    if (testing) return;
    setTesting(true);
    try {
      const r = await sendTest();
      if (!r.ok) toast(`Échec de l'appel${r.detail ? ` : ${r.detail}` : ", réessaie"}`);
      else if (r.total === 0) toast("Aucun appareil abonné, active d'abord sur ce téléphone");
      else if (r.sent === 0) toast(`Envoi refusé${r.detail ? ` : ${r.detail}` : ""}`);
      else toast(`Notification test envoyée (${r.sent}) ✓`);
    } finally {
      setTesting(false);
    }
  };
  return (
    <div className="mx-4 mb-3 rounded-[20px] bg-surface px-4 py-2.5">
      {state === "enabled" ? (
        // Une seule ligne discrète : état à gauche, « Tester » et « Désactiver » à droite.
        <div className="flex items-center gap-3 text-[13px]">
          <span className="flex min-w-0 flex-1 items-center gap-2 font-medium text-signaltext">
            <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-ok" />
            <span className="truncate">Activées sur cet appareil</span>
          </span>
          <button
            type="button"
            onClick={runTest}
            disabled={testing}
            className="shrink-0 font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
          >
            {testing ? "Envoi…" : "Tester"}
          </button>
          <button
            type="button"
            onClick={disable}
            disabled={busy}
            className="shrink-0 font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
          >
            Désactiver
          </button>
        </div>
      ) : state === "needs-install" ? (
        <p className="text-[12px] leading-snug text-muted-foreground">
          Pour recevoir les alertes sur iPhone :{" "}
          <span className="font-medium text-foreground">Partager → Ajouter à l'écran d'accueil</span>, puis ouvre l'app depuis son icône.
        </p>
      ) : state === "denied" ? (
        <p className="text-[12px] leading-snug text-muted-foreground">
          <span className="font-medium text-foreground">Notifications bloquées.</span> Autorise-les dans Réglages › Notifications › TTP Suite.
        </p>
      ) : (
        <button
          type="button"
          onClick={async () => {
            const ok = await enable();
            if (!ok && notifsAutorisees()) toast("Activation échouée, réessaie");
          }}
          disabled={busy}
          className="flex w-full items-center justify-center gap-2 rounded-full bg-primary px-3 py-2 text-[13px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {busy ? "Activation…" : "Activer les notifications sur cet appareil"}
        </button>
      )}
    </div>
  );
}

/** Icône et couleur de chaque genre de notification (statuts : rouge = argent en retard seulement). */
const KIND_META: Record<NotifKind, { icon: LucideIcon; tone: StatusTone }> = {
  team: { icon: TtpPerson, tone: "progress" },
  creator: { icon: TtpSpark, tone: "info" },
  email: { icon: TtpMail, tone: "progress" },
  facture: { icon: TtpInvoice, tone: "late" },
  brief: { icon: TtpBrief, tone: "info" },
  event: { icon: TtpPlanning, tone: "progress" },
  contrat: { icon: TtpContract, tone: "wait" },
  bug: { icon: TtpPulse, tone: "wait" },
};
/** Ce qui attend un geste (onglet « À traiter ») et le bouton proposé dans la ligne. */
const KIND_ACTION: Partial<Record<NotifKind, string>> = {
  facture: "Relancer",
  brief: "Valider le brief",
  contrat: "Voir le contrat",
  bug: "Voir le diagnostic",
};

export function Notifications({
  items = [],
  onDismiss,
  onOpenPage,
  variant = "default",
}: {
  /** « bar » : simple icône pour la barre de titre du mode iPhone ; « sidebar » : bouton du pied de menu (s'ouvre à droite). */
  variant?: VarianteCloche;
  items?: NotificationItem[];
  /** Effacement PERSISTANT (mémorisé côté serveur) — sinon la notif revient au refresh. */
  onDismiss?: (ids: string[]) => void;
  /** Ouvre la page concernée (clic sur une ligne, bouton d'action, réglages). */
  onOpenPage?: (page: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  // Lue / archivée : propre à cet appareil (lib/notifLocal).
  // Partagé avec les autres cloches de l'écran et la pastille de l'icône.
  const { read, archived } = useNotifLocal();
  const mark = (ids: string[], on: boolean) => {
    writeIds("read", toggleIds(read, ids, on));
    // Mails : même état dans Gmail et Spark (lue ici → lue là-bas, et inversement).
    const want = new Set(ids);
    const refs = items.filter((n) => want.has(n.id) && n.mail && (on ? !n.read : true)).map((n) => n.mail!);
    if (refs.length) {
      void syncMailsRead(refs, on).then((done) => {
        if (done.length < new Set(refs.map((r) => r.threadId)).size) toast(on ? "Pas pu marquer lu dans Gmail, réessaie" : "Pas pu remettre en non lu dans Gmail");
      });
    }
  };
  const archive = (ids: string[], on: boolean) => writeIds("archived", toggleIds(archived, ids, on));

  const panelItems: PanelItem[] = items.map((n) => {
    const kind = n.kind ?? "team";
    const meta = KIND_META[kind];
    const action = KIND_ACTION[kind];
    return {
      id: n.id,
      title: n.title,
      description: n.description,
      time: n.time,
      context: n.page ? viewTitle(n.page) : undefined,
      initials: kind === "team" ? actorInitials(n.title) || undefined : undefined,
      icon: meta.icon,
      tone: meta.tone,
      unread: !n.read && !read.has(n.id),
      archived: archived.has(n.id),
      actionable: !!action,
      actions: action && n.page && onOpenPage ? [{ id: "open", label: action, tone: "primary" }] : undefined,
    };
  });
  const unreadCount = countUnread(items.filter((n) => !n.read).map((n) => n.id), read, archived);
  const go = (id: string) => {
    const n = items.find((x) => x.id === id);
    if (n?.link && openDeepLink(n.link)) {
      setOpen(false);
      return;
    }
    if (n?.lien) {
      setOpen(false);
      void n.lien().then((l) => openDeepLink(l));
      return;
    }
    const page = n?.page;
    if (page && onOpenPage) {
      onOpenPage(page);
      setOpen(false);
    }
  };

  const feuille = variant === "bar" && estMiseEnPageIphone();
  return (
    <CadreCloche variant={variant} open={open} onOpenChange={setOpen} aLire={unreadCount} label={unreadCount ? `Notifications, ${unreadCount} non lues` : "Notifications"}>
      <NotificationPanel
        items={panelItems}
        maxHeight={feuille ? "none" : 440}
        top={<PushRow discret={feuille} />}
        onOpenItem={(it) => go(it.id)}
        onAction={(it) => go(it.id)}
        onReadChange={(it, unread) => mark([it.id], !unread)}
        onArchiveChange={(it, on) => archive([it.id], on)}
        onDelete={onDismiss ? (it) => onDismiss([it.id]) : undefined}
        onMarkAllRead={() => mark(items.map((n) => n.id), true)}
        onSettings={onOpenPage ? () => {
          onOpenPage("parametres");
          setOpen(false);
        } : undefined}
      />
    </CadreCloche>
  );
}

export type VarianteCloche = "default" | "bar" | "sidebar";

/** La cloche, son chiffre et ce qu'elle ouvre : une grande feuille dans l'app iPhone, une bulle ailleurs. Agence et créateurs. */
export function CadreCloche({ variant, open, onOpenChange, aLire, label, children }: {
  variant: VarianteCloche;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  aLire: number;
  label: string;
  children: React.ReactNode;
}) {
  if (variant === "bar" && estMiseEnPageIphone()) {
    return (
      <>
        <button type="button" data-haptic="nav" onClick={() => onOpenChange(true)} aria-label={label} className="relative grid h-11 w-11 place-items-center text-foreground">
          <TtpBell className="h-[23px] w-[23px]" strokeWidth={1.7} />
          {aLire > 0 && (
            <span aria-hidden className="absolute -right-1.5 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-badge px-1 text-[12px] font-medium leading-none tabular-nums text-on-badge ring-2 ring-background">
              {aLire > 9 ? "9+" : aLire}
            </span>
          )}
        </button>
        {open && <IosSheet onClose={() => onOpenChange(false)} label={label}><div className="bg-panel pt-3">{children}</div></IosSheet>}
      </>
    );
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className={variant === "bar"
            ? "relative grid h-11 w-11 place-items-center text-foreground"
            : variant === "sidebar"
              ? "relative grid h-9 w-9 shrink-0 place-items-center rounded-full text-foreground/60 transition-colors hover:bg-rowhover hover:text-foreground"
              : "relative grid h-10 w-10 place-items-center rounded-full bg-surface text-foreground shadow-sm transition-colors hover:bg-rowhover"}
        >
          <TtpBell className={variant === "bar" ? "h-[22px] w-[22px]" : "h-4 w-4"} strokeWidth={variant === "bar" ? 1.9 : 2} />
          {aLire > 0 && (
            <span className={(variant === "bar" ? "absolute left-[25px] top-[5px] h-4 min-w-4 !text-[11px]" : variant === "sidebar" ? "absolute -right-0.5 -top-0.5 h-5 min-w-5" : "absolute -right-1 -top-1 h-5 min-w-5") + " grid place-items-center rounded-full bg-badge px-1 text-[12px] font-medium leading-none text-on-badge"}>
              {aLire > 9 ? "9+" : aLire}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[440px] max-w-[calc(100vw-1rem)] overflow-hidden p-0"
        side={variant === "sidebar" ? "right" : undefined}
        align="end"
        sideOffset={variant === "sidebar" ? 14 : 8}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
