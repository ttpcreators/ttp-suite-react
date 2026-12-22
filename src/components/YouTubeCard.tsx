import { useState } from "react";
import { Spin } from "@/components/ui/loader";
import { ExternalLink, Link2, RefreshCw, Unlink } from "@/components/icons";
import { cn } from "@/lib/utils";
import { toast } from "@/components/ui/toast";
import { fmtCompact } from "@/lib/timeSeries";
import { BTN_RESEAU, BTN_RESEAU_DISCRET, CARTE_RESEAU, NOTE_RESEAU, PIED_RESEAU, PRECISION_RESEAU, TitreReseau, Tuile, Tuiles, VignetteVideo } from "@/components/carte-reseau";
import { fmtAgo, fmtEr, fmtPerWeek, followersDelta } from "@/lib/instagram";
import { fmtDuration, ytConnect, ytDisconnect, ytRefresh, ytWhyText, type YtCreator } from "@/lib/youtube";

const COUNTRY = new Intl.DisplayNames(["fr"], { type: "region" });
/** 38,2 → « 38 % » (espace insécable : jamais coupé en fin de ligne). */
const pct = (n: number) => `${Math.round(n)}\u00a0%`;
const countryName = (k: string) => {
  try {
    return COUNTRY.of(k) ?? k;
  } catch {
    return k;
  }
};

/**
 * Fiche créatrice (agence) : sa chaîne YouTube, quand elle l'a connectée (Google) :
 * abonnés, vues moyennes (vidéos et Shorts), stats YouTube Studio des 30 derniers
 * jours (vues, heures regardées, abonnés gagnés) et audience (âge, sexe, pays),
 * mises à jour chaque jour (yt-sync).
 */
export function YouTubeCard({ creatorId, name, yt, onChange, className }: {
  creatorId: string;
  name: string;
  yt: YtCreator | null | undefined;
  onChange: (yt: YtCreator) => void;
  className?: string;
}) {
  const [busy, setBusy] = useState<"" | "sync" | "link">("");
  const linked = !!yt?.link;
  const refresh = async () => {
    setBusy("sync");
    const r = await ytRefresh(creatorId);
    setBusy("");
    if (r.yt) {
      onChange(r.yt);
      toast(r.yt.why ? `YouTube : ${ytWhyText(r.yt.why)}` : "Chiffres YouTube à jour ✓");
    } else toast(ytWhyText(r.error) || "Mise à jour impossible, réessaie");
  };
  const connect = async () => {
    setBusy("link");
    const err = await ytConnect(name);
    setBusy("");
    if (err) toast(err);
  };
  const disconnect = async () => {
    setBusy("link");
    const ok = await ytDisconnect(name);
    setBusy("");
    if (ok) onChange({ link: null }); // tout ce qui venait de sa chaîne est effacé côté serveur
    toast(ok ? "YouTube déconnecté, ses données YouTube sont effacées" : "Erreur, réessaie");
  };

  const delta = followersDelta(yt?.history, 30);
  const a = yt?.a30;
  const net = a?.subsGained != null ? a.subsGained - (a.subsLost ?? 0) : null;
  const shortsShare = a?.byType && a.views ? Math.round(((a.byType.SHORTS ?? a.byType.shorts ?? 0) / a.views) * 100) : null;
  const aud = yt?.audience;
  const cell = (label: string, value: string, sub?: string) => <Tuile key={label} label={label} value={value} sub={sub} />;

  return (
    <section className={cn(CARTE_RESEAU, className)}>
      <TitreReseau
        platform="youtube"
        action={linked && (
          <button type="button" onClick={refresh} disabled={!!busy} title="Redemander les chiffres à YouTube" className={BTN_RESEAU_DISCRET}>
            {busy === "sync" ? <Spin size={14} /> : <RefreshCw className="h-3.5 w-3.5" />} Actualiser
          </button>
        )}
      >
        YouTube du jour
      </TitreReseau>

      {linked && yt?.ok ? (
        <>
          <Tuiles>
            {cell("Abonnés", yt.subscribers != null ? fmtCompact(yt.subscribers) : "masqués", delta ? `${delta > 0 ? "+" : "−"}${fmtCompact(Math.abs(delta))} en 30 j` : net != null ? `${net >= 0 ? "+" : "−"}${fmtCompact(Math.abs(net))} sur 30 j (Studio)` : undefined)}
            {cell("Vues moyennes", yt.avgViews != null ? fmtCompact(yt.avgViews) : yt.avgShortViews != null ? fmtCompact(yt.avgShortViews) : "—", yt.avgViews != null ? "par vidéo (hors Shorts)" : "par Short")}
            {yt.avgViews != null && yt.avgShortViews != null && cell("Vues moyennes Shorts", fmtCompact(yt.avgShortViews), "par Short")}
            {cell("Engagement", fmtEr(yt.er), "sur les vues")}
            {a?.views != null && cell("Vues sur 30 j", fmtCompact(a.views), shortsShare != null ? `dont ${shortsShare} % en Shorts` : "YouTube Studio")}
            {a?.minutes != null && cell("Heures regardées", fmtCompact(Math.round(a.minutes / 60)), "30 j")}
            {a?.avgDuration != null && cell("Durée moyenne regardée", fmtDuration(a.avgDuration), a.avgPct != null ? `${Math.round(a.avgPct)} % de la vidéo` : undefined)}
            {cell("Rythme", fmtPerWeek(yt.perWeek), yt.videos != null ? `${fmtCompact(yt.videos)} vidéos en tout` : undefined)}
          </Tuiles>

          {aud && (aud.gender || aud.age?.length || aud.countries?.length) ? (
            <div className="mt-2 rounded-[12px] bg-field px-3 py-2.5 text-[13px] leading-relaxed text-muted-foreground">
              <div className="mb-0.5 font-medium text-foreground">Audience (90 j)</div>
              {aud.gender && <div>Femmes {pct(aud.gender.female)} · Hommes {pct(aud.gender.male)}</div>}
              {!!aud.age?.length && <div>Âge : {aud.age.filter((x) => x.pct >= 1).map((x) => `${x.k.replace(/-$/, "+")}\u00a0ans\u00a0${pct(x.pct)}`).join(" · ")}</div>}
              {!!aud.countries?.length && <div>Pays : {aud.countries.slice(0, 4).map((x) => `${countryName(x.k)}\u00a0${pct(x.pct)}`).join(" · ")}</div>}
            </div>
          ) : null}

          {!!yt.recent?.length && (
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
              {yt.recent.slice(0, 8).map((v) => (
                <VignetteVideo key={v.id} url={v.url} title={v.title} cover={v.cover} views={v.views != null ? fmtCompact(v.views) : "—"} paid={v.paid} className={v.short ? "w-[64px]" : "w-[136px]"} />
              ))}
            </div>
          )}
          <div className={cn("mt-2.5", PRECISION_RESEAU)}>
            Donné par YouTube {fmtAgo(yt.ok)}{yt.handle ? ` · @${yt.handle}` : yt.title ? ` · ${yt.title}` : ""}{yt.why ? ` · dernier essai : ${ytWhyText(yt.why)}` : ""}
          </div>
        </>
      ) : linked ? (
        <div className={NOTE_RESEAU}>
          {yt?.why ? `Pas de chiffres : ${ytWhyText(yt.why)}.` : "Ses chiffres arrivent dans quelques instants (ou touche « Actualiser »)."}
        </div>
      ) : yt?.why === "jeton" ? (
        <div className={NOTE_RESEAU}>
          L'accès à sa chaîne a été retiré ou a expiré : ses données YouTube ont été effacées. Il doit reconnecter sa chaîne.
        </div>
      ) : (
        <div className={NOTE_RESEAU}>
          En connectant sa chaîne, le créateur nous donne ses stats YouTube Studio (lecture seule) : vues sur 30 jours, heures regardées, abonnés gagnés, âge, sexe et pays de son audience, et les vues de chacune de ses vidéos (collabs comprises).
        </div>
      )}

      <div className={PIED_RESEAU}>
        {linked ? (
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-start gap-1.5 text-[13px] font-medium leading-snug text-signaltext">
              <Link2 className="mt-px h-4 w-4 shrink-0" /> <span className="min-w-0 [overflow-wrap:anywhere]">Chaîne connectée{yt?.link?.title ? ` (${yt.link.title})` : ""}</span>
            </span>
            <button type="button" onClick={disconnect} disabled={!!busy} className={cn(BTN_RESEAU_DISCRET, "-mr-2.5 hover:text-dangertext")}>
              <Unlink className="h-3.5 w-3.5" /> Déconnecter
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5">
            <span className="min-w-0 flex-1 basis-[240px] text-[13px] leading-snug text-muted-foreground">Il connecte sa chaîne depuis son espace (« Envoyer mes stats »), ou ici avec lui.</span>
            <button type="button" onClick={connect} disabled={!!busy} className={BTN_RESEAU}>
              {busy === "link" ? <Spin size={14} /> : <ExternalLink className="h-3.5 w-3.5" />} Connecter
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
