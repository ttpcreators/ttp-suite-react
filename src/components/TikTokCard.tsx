import { useState } from "react";
import { Spin } from "@/components/ui/loader";
import { ExternalLink, Link2, RefreshCw, Unlink } from "@/components/icons";
import { cn } from "@/lib/utils";
import { toast } from "@/components/ui/toast";
import { fmtCompact } from "@/lib/timeSeries";
import { BTN_RESEAU, BTN_RESEAU_DISCRET, CARTE_RESEAU, NOTE_RESEAU, PIED_RESEAU, PRECISION_RESEAU, TitreReseau, Tuile, Tuiles, VignetteVideo } from "@/components/carte-reseau";
import { fmtAgo, fmtEr, fmtPerWeek, followersDelta } from "@/lib/instagram";
import { ttConnect, ttDisconnect, ttRefresh, ttWhyText, type TtCreator } from "@/lib/tiktok";

/**
 * Fiche créatrice (agence) : son TikTok, quand elle l'a connecté (Login Kit) :
 * abonnés, j'aime cumulés, vues moyennes et engagement de ses dernières vidéos,
 * mis à jour chaque jour (tt-sync).
 */
export function TikTokCard({ creatorId, name, tt, onChange, className }: {
  creatorId: string;
  name: string;
  tt: TtCreator | null | undefined;
  onChange: (tt: TtCreator) => void;
  className?: string;
}) {
  const [busy, setBusy] = useState<"" | "sync" | "link">("");
  const linked = !!tt?.link;
  const refresh = async () => {
    setBusy("sync");
    const r = await ttRefresh(creatorId);
    setBusy("");
    if (r.tt) {
      onChange(r.tt);
      toast(r.tt.why ? `TikTok : ${ttWhyText(r.tt.why)}` : "Chiffres TikTok à jour ✓");
    } else toast(ttWhyText(r.error) || "Mise à jour impossible, réessaie");
  };
  const connect = async () => {
    setBusy("link");
    const err = await ttConnect(name);
    setBusy("");
    if (err) toast(err);
  };
  const disconnect = async () => {
    setBusy("link");
    const ok = await ttDisconnect(name);
    setBusy("");
    if (ok && tt) onChange({ ...tt, link: null });
    toast(ok ? "TikTok déconnecté" : "Erreur, réessaie");
  };

  const delta = followersDelta(tt?.history, 30);
  const cell = (label: string, value: string, sub?: string) => <Tuile key={label} label={label} value={value} sub={sub} />;

  return (
    <section className={cn(CARTE_RESEAU, className)}>
      <TitreReseau
        platform="tiktok"
        action={linked && (
          <button type="button" onClick={refresh} disabled={!!busy} title="Redemander les chiffres à TikTok" className={BTN_RESEAU_DISCRET}>
            {busy === "sync" ? <Spin size={14} /> : <RefreshCw className="h-3.5 w-3.5" />} Actualiser
          </button>
        )}
      >
        TikTok du jour
      </TitreReseau>

      {linked && tt?.followers != null ? (
        <>
          <Tuiles>
            {cell("Abonnés", fmtCompact(tt.followers), delta ? `${delta > 0 ? "+" : "−"}${fmtCompact(Math.abs(delta))} en 30 j` : undefined)}
            {cell("Vues moyennes", tt.avgViews != null ? fmtCompact(tt.avgViews) : "—", "12 dernières vidéos")}
            {cell("Engagement", fmtEr(tt.er), "sur les vues")}
            {cell("J'aime cumulés", tt.likes != null ? fmtCompact(tt.likes) : "—", fmtPerWeek(tt.perWeek))}
          </Tuiles>
          {!!tt.recent?.length && (
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
              {tt.recent.slice(0, 8).map((v) => (
                <VignetteVideo key={v.id} url={v.url} title={v.title} cover={v.cover} views={v.views != null ? fmtCompact(v.views) : "—"} className="w-[64px]" />
              ))}
            </div>
          )}
          <div className={cn("mt-2.5", PRECISION_RESEAU)}>
            Donné par TikTok {fmtAgo(tt.ok)}{tt.username ? ` · @${tt.username}` : ""}{tt.why ? ` · dernier essai : ${ttWhyText(tt.why)}` : ""}
          </div>
        </>
      ) : linked ? (
        <div className={NOTE_RESEAU}>
          {tt?.why ? `Pas de chiffres : ${ttWhyText(tt.why)}.` : "Ses chiffres arrivent dans quelques instants (ou touche « Actualiser »)."}
        </div>
      ) : (
        <div className={NOTE_RESEAU}>
          TikTok ne donne les chiffres que si le créateur connecte son compte : abonnés, j'aime, et les vues de chacune de ses vidéos (y compris celles des collabs).
        </div>
      )}

      <div className={PIED_RESEAU}>
        {linked ? (
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-start gap-1.5 text-[13px] font-medium leading-snug text-signaltext">
              <Link2 className="mt-px h-4 w-4 shrink-0" /> <span className="min-w-0 [overflow-wrap:anywhere]">Compte connecté{tt?.link?.username ? ` (@${tt.link.username})` : ""}</span>
            </span>
            <button type="button" onClick={disconnect} disabled={!!busy} className={cn(BTN_RESEAU_DISCRET, "-mr-2.5 hover:text-dangertext")}>
              <Unlink className="h-3.5 w-3.5" /> Déconnecter
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5">
            <span className="min-w-0 flex-1 basis-[240px] text-[13px] leading-snug text-muted-foreground">Il connecte son TikTok depuis son espace (« Envoyer mes stats »), ou ici avec lui.</span>
            <button type="button" onClick={connect} disabled={!!busy} className={BTN_RESEAU}>
              {busy === "link" ? <Spin size={14} /> : <ExternalLink className="h-3.5 w-3.5" />} Connecter
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
