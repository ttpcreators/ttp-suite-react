import { useState, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/ui/action-menu";
import { Spin } from "@/components/ui/loader";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { useT } from "@/lib/i18n";

/**
 * Carte d'un réseau dans « Mes réseaux » (espace créateur, demande de Marc 2026-12-01) :
 * l'état en clair (connecté ou pas), un gros bouton « Connecter », et un bouton
 * « Déconnecter » visible, avec une confirmation. Même carte dans « Envoyer mes stats ».
 */
export function NetworkConnectCard({
  platform,
  name,
  account,
  since,
  connected,
  gets,
  promise,
  notice,
  help,
  busy,
  preview,
  connectLabel,
  disconnectWarning,
  onConnect,
  onDisconnect,
}: {
  platform: "instagram" | "tiktok" | "youtube";
  name: string;
  /** Compte relié (« @compte » ou nom de chaîne), si connecté. */
  account?: string | null;
  /** Date de connexion (ISO), si connue. */
  since?: string | null;
  connected: boolean;
  /** Ce que l'agence reçoit (une phrase). */
  gets: string;
  /** Ce qu'elle ne fait jamais (une phrase). */
  promise: string;
  /** Message à mettre en avant (échec récent, lien qui expire…). */
  notice?: ReactNode;
  /** Aide à côté du titre (ex. page Facebook pour Instagram). */
  help?: ReactNode;
  busy: boolean;
  /** Vue agence : boutons visibles mais désactivés. */
  preview?: boolean;
  connectLabel?: string;
  /** Phrase de la confirmation avant de déconnecter. */
  disconnectWarning: string;
  onConnect: () => void;
  onDisconnect: () => void;
}) {
  const t = useT();
  const [confirm, setConfirm] = useState(false);
  const jour = since ? new Date(since).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : null;
  return (
    <div className="rounded-[20px] border border-border bg-surface p-5 shadow-card">
      <div className="flex items-center gap-3.5">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-field">
          <PlatformIcon platform={platform} className="h-6 w-6" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[17px] font-medium text-foreground">
            {name}
            {help}
          </div>
          {connected ? (
            <div className="flex min-w-0 items-center gap-1.5 text-[14px] text-signaltext">
              <span aria-hidden className="size-2 shrink-0 rounded-full bg-current" />
              <span className="truncate">
                {t("Connecté")}
                {account ? ` · ${account}` : ""}
                {jour ? ` · ${t("depuis le {date}", { date: jour })}` : ""}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[14px] text-muted-foreground">
              <span aria-hidden className="size-2 shrink-0 rounded-full border border-current" />
              {t("Pas connecté")}
            </div>
          )}
        </div>
      </div>

      <p className="mt-3.5 text-[14px] leading-relaxed text-muted-foreground">
        {gets} {promise}
      </p>

      {notice && <div role="status" className="mt-3 rounded-xl bg-panel px-3.5 py-2.5 text-[13px] leading-relaxed text-foreground">{notice}</div>}

      <div className="mt-4">
        {connected ? (
          <button
            type="button"
            onClick={() => setConfirm(true)}
            disabled={busy || !!preview}
            title={preview ? "Le créateur le fait depuis son espace" : undefined}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-full border border-danger/40 text-[15px] font-medium text-dangertext transition-colors hover:bg-danger/10 disabled:opacity-40"
          >
            {busy && <Spin size={16} />} {t("Déconnecter {name}", { name })}
          </button>
        ) : (
          <button
            type="button"
            onClick={onConnect}
            disabled={busy || !!preview}
            title={preview ? "Le créateur le fait depuis son espace" : undefined}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-[15px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {busy ? <Spin size={16} /> : <PlatformIcon platform={platform} className="h-[18px] w-[18px]" />} {connectLabel ?? t("Connecter mon {name}", { name })}
          </button>
        )}
      </div>

      {confirm && (
        <ConfirmDialog
          title={t("Déconnecter {name} ?", { name })}
          message={disconnectWarning}
          confirmLabel={t("Déconnecter")}
          danger
          onCancel={() => setConfirm(false)}
          onConfirm={() => {
            setConfirm(false);
            onDisconnect();
          }}
        />
      )}
    </div>
  );
}
