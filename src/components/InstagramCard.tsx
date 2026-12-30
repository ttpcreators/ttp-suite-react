import { EMPTY, fmtAgoSince } from "@/lib/dates";
import { useState } from "react";
import { Spin } from "@/components/ui/loader";
import { Copy, ExternalLink, Link2, RefreshCw, Unlink } from "@/components/icons";
import { cn, titleCase } from "@/lib/utils";
import { toast } from "@/components/ui/toast";
import { fmtCompact } from "@/lib/timeSeries";
import { actionAgence, essaisRates, etatConnexion, fmtAgo, fmtEr, fmtPerWeek, followersDelta, igConnect, igDisconnect, igLien, igRefresh, igWhyText, lireRaison, RAISON_AGENCE, useIgConnexions, type IgCreator, type IgSplit } from "@/lib/instagram";
import { useIsFounder } from "@/lib/useFounder";
import { FEATURES } from "@/lib/features";
import { IgStatsExportButton } from "@/components/IgStatsExportButton";
import { BRUT_RESEAU, BTN_RESEAU, BTN_RESEAU_DISCRET, CARTE_RESEAU, NOTE_RESEAU, PIED_RESEAU, PRECISION_RESEAU, TitreReseau, Tuile, Tuiles } from "@/components/carte-reseau";

const jour = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "—");

/**
 * Fiche créatrice (agence) : ses chiffres Instagram du jour, donnés par Meta et
 * mis à jour chaque nuit (ig-sync). Si elle a connecté son compte : couverture,
 * vues et audience en plus (statistiques privées, avec son accord).
 */
export function InstagramCard({ creatorId, name, ig, onChange, className }: {
  creatorId: string;
  name: string;
  ig: IgCreator | null | undefined;
  onChange: (ig: IgCreator) => void;
  className?: string;
}) {
  const [busy, setBusy] = useState<"" | "sync" | "link" | "lien">("");
  const founder = useIsFounder();
  const essais = useIgConnexions(creatorId);
  const dernier = essais?.[0] ?? null;
  const { etat, joursRestants } = etatConnexion({ link: ig?.link ?? null, jetonInvalide: ig?.insightsWhy === "jeton", dernier });
  const rates = essaisRates(essais ?? []);
  const [lien, setLien] = useState<string | null>(null);
  // Lien de connexion à envoyer par WhatsApp (7 jours, cette créatrice seulement).
  const copierLien = async () => {
    setBusy("lien");
    const r = await igLien(name);
    setBusy("");
    if ("error" in r) return toast(r.error, { variant: "error" });
    setLien(r.url);
    // Safari peut refuser la copie après l'attente : le lien reste affiché, sélectionnable.
    const copie = await navigator.clipboard?.writeText(r.url).then(() => true, () => false);
    toast(copie ? "Lien copié ✓ Valable 7 jours, à envoyer par WhatsApp" : "Lien prêt : copie-le ci-dessous");
  };
  const refresh = async () => {
    setBusy("sync");
    const r = await igRefresh<IgCreator>("creator", creatorId);
    setBusy("");
    if (r.ig) {
      onChange(r.ig);
      toast(r.ig.why ? `Instagram : ${igWhyText(r.ig.why)}` : "Chiffres Instagram à jour ✓");
    } else toast(r.error === "meta_non_configure" ? "Instagram n'est pas encore relié à Meta" : "Mise à jour impossible, réessaie");
  };
  const connect = async () => {
    setBusy("link");
    const err = await igConnect(name);
    setBusy("");
    if (err) toast(err);
  };
  const disconnect = async () => {
    setBusy("link");
    const ok = await igDisconnect(name);
    setBusy("");
    if (ok && ig) onChange({ ...ig, link: null, insights: null, insightsWhy: null, insightsErr: null });
    toast(ok ? "Instagram déconnecté" : "Erreur, réessaie");
  };

  const delta = followersDelta(ig?.history, 30);
  const ins = ig?.insights;
  const topOf = (s?: IgSplit, n = 2) => (s ?? []).slice(0, n).map((x) => `${x.label.split(",")[0]} ${String(x.pct).replace(".", ",")} %`).join(" · ");
  const cell = (label: string, value: string, sub?: string) => <Tuile key={label} label={label} value={value} sub={sub} />;

  return (
    <section className={cn(CARTE_RESEAU, className)}>
      <TitreReseau
        platform="instagram"
        action={
          <button type="button" onClick={refresh} disabled={!!busy} title="Redemander les chiffres à Meta" className={BTN_RESEAU_DISCRET}>
            {busy === "sync" ? <Spin size={14} /> : <RefreshCw className="h-3.5 w-3.5" />} Actualiser
          </button>
        }
      >
        Instagram du jour
      </TitreReseau>

      {ig?.followers ? (
        <>
          <Tuiles>
            {cell("Abonnés", fmtCompact(ig.followers), delta ? `${delta > 0 ? "+" : "−"}${fmtCompact(Math.abs(delta))} en 30 j` : undefined)}
            {cell("Engagement", fmtEr(ig.er), "Meta · 12 derniers posts")}
            {cell("Rythme", fmtPerWeek(ig.perWeek))}
            {cell("Dernier post", fmtAgoSince(ig.lastPost) || EMPTY)}
          </Tuiles>
          <div className={cn("mt-2.5", PRECISION_RESEAU)}>
            Donné par Meta {fmtAgo(ig.ok)}{ig.username ? ` · @${ig.username}` : ""}{ig.why ? ` · dernier essai : ${igWhyText(ig.why)}` : ""}
          </div>
        </>
      ) : (
        <div className={NOTE_RESEAU}>
          {ig?.why ? `Pas de chiffres : ${igWhyText(ig.why)}.` : "Les chiffres arrivent avec le prochain passage (chaque nuit), ou touche « Actualiser »."}
        </div>
      )}

      {/* Statistiques privées : seulement pour un compte relié. Connexion retirée le 30 décembre 2026
          (features.ts) : ni « Connecter » ni lien à envoyer, ses vues viennent de ses captures. */}
      {(FEATURES.connect.instagram || ig?.link) && (
      <div className={PIED_RESEAU}>
        {ig?.link ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className={cn("flex min-w-0 items-start gap-1.5 text-[13px] font-medium leading-snug", etat === "connecte" ? "text-signaltext" : "text-dangertext")}>
                <Link2 className="mt-px h-4 w-4 shrink-0" /> <span className="min-w-0 [overflow-wrap:anywhere]">{etat === "expire" ? "Connexion expirée" : "Compte connecté"}{ig.link.username ? ` (@${ig.link.username})` : ""}</span>
              </span>
              <button type="button" onClick={disconnect} disabled={!!busy} className={cn(BTN_RESEAU_DISCRET, "-mr-2.5 hover:text-dangertext")}>
                <Unlink className="h-3.5 w-3.5" /> Déconnecter
              </button>
            </div>
            <div className={PRECISION_RESEAU}>
              Connecté le {jour(ig.link.at)}
              {ig.link.expires ? ` · jeton valable jusqu'au ${jour(ig.link.expires)}` : ""}
              {etat === "bientot_expire" ? ` · expire dans ${joursRestants} j sans avoir pu être prolongé : envoyer le lien` : ""}
              {etat === "expire" ? " · à reconnecter : envoyer le lien" : ""}
            </div>
            {ins ? (
              <Tuiles className="mt-3">
                {cell("Couverture 28 j", ins.reach != null ? fmtCompact(ins.reach) : "—")}
                {cell("Vues 28 j", ins.views != null ? fmtCompact(ins.views) : "—")}
                {ins.reelViews ? cell("Vues par reel", fmtCompact(ins.reelViews), "moyenne des derniers reels") : null}
                {ins.age?.length ? cell("Âge", topOf(ins.age, 1) || "—", "tranche principale") : null}
                {ins.city?.length ? cell("Ville", topOf(ins.city, 1) || "—", "ville principale") : null}
              </Tuiles>
            ) : (
              <div className={cn("mt-2", PRECISION_RESEAU)}>
                {ig.insightsWhy === "jeton"
                  ? "Le lien a expiré : il doit reconnecter son Instagram."
                  : ig.insightsWhy === "insights"
                    ? "Meta refuse ses statistiques privées. À vérifier : instagram_manage_insights dans la configuration Facebook Login for Business, son accès avancé (ou un rôle sur l'app pour ce compte), puis le reconnecter avec le lien."
                    : "Ses statistiques privées arrivent au prochain passage."}
                {ig.insightsWhy === "insights" && ig.insightsErr && (
                  <div className={cn("mt-2", BRUT_RESEAU)}>Meta : {ig.insightsErr}</div>
                )}
              </div>
            )}
            {ins && <div className={cn("mt-2.5", PRECISION_RESEAU)}>Reportées dans son media kit (vues, âge, villes, pays) · {fmtAgo(ins.at)}</div>}
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5">
              <span className="min-w-0 flex-1 basis-[240px] text-[13px] leading-snug text-muted-foreground">
                {etat === "echec" && dernier
                  ? <>
                      <span className="font-medium text-dangertext">Connexion ratée</span> le {jour(dernier.at)}
                      {rates > 1 ? ` (${rates} essais)` : ""} : {RAISON_AGENCE[lireRaison(dernier.raison)]}.
                      {" "}À faire : {actionAgence(lireRaison(dernier.raison), ig?.username ?? dernier.ig_username, dernier.message)}.
                    </>
                  : "Pas encore relié. Envoie le lien pour voir ses vues et son audience."}
              </span>
              <button type="button" onClick={connect} disabled={!!busy} className={BTN_RESEAU}>
                {busy === "link" ? <Spin size={14} /> : <ExternalLink className="h-3.5 w-3.5" />} Connecter
              </button>
            </div>
            {etat === "echec" && dernier?.message && (
              <div className={cn("mt-2.5", BRUT_RESEAU)}>Meta : {dernier.message}</div>
            )}
          </>
        )}
        {/* Les deux actions, côte à côte : la preuve pour une marque (fondateurs et membres, aucun
            montant dans le document), et le lien de connexion à envoyer (fondateurs). */}
        <div className="mt-3 flex flex-wrap items-center gap-2 empty:hidden">
          {ig?.link && <IgStatsExportButton name={titleCase(name)} ig={ig} />}
          {founder && FEATURES.connect.instagram && (
            <button
              type="button"
              onClick={copierLien}
              disabled={!!busy}
              title="Lien signé, valable 7 jours, pour ce créateur seulement : il l'ouvre sans se connecter à TTP Suite"
              className={BTN_RESEAU}
            >
              {busy === "lien" ? <Spin size={14} /> : <Copy className="h-3.5 w-3.5" />} Copier le lien de connexion
            </button>
          )}
        </div>
        {founder && lien && (
          <input
            readOnly
            value={lien}
            onFocus={(e) => e.currentTarget.select()}
            aria-label="Lien de connexion Instagram"
            className="mt-2 h-9 w-full rounded-[12px] border border-input bg-field px-3 font-mono text-[12px] text-foreground"
          />
        )}
      </div>
      )}
    </section>
  );
}
