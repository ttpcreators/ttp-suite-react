import { useIosPhone } from "@/components/mobile/ios-sheet";
import { GROUPE_LIGNES, LigneEtat, SectionLignes } from "@/components/ui/ligne-reglage";
import { EmptyState } from "@/components/ui/empty-state";
import { useState } from "react";
import { CheckCircle2, RefreshCw, Sunrise, XCircle } from "@/components/icons";
import { HelpTip } from "@/components/ui/help-tip";
import { toast } from "@/components/ui/toast";
import { refreshAppState, useAppState } from "@/lib/appState";
import { fmtDayTime } from "@/lib/dates";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { CONTROLE_MATIN_KEY, NOMS_SERVICES, SERVICES, lireControle, pannes } from "../../supabase/functions/_shared/controleMatin.ts";

/**
 * « Contrôle du matin » (page Diagnostic) : le dernier passage de la fonction controle-matin
 * (clé `controleMatin` du blob), service par service, et « Vérifier » pour le relancer tout de
 * suite (fondateurs ; aucun message n'est envoyé depuis ce bouton).
 */
export function ControleMatinPanel() {
  const { data } = useAppState((s) => s[CONTROLE_MATIN_KEY]);
  const [busy, setBusy] = useState(false);
  const telephone = useIosPhone();
  const c = lireControle(data);
  const enPanne = c ? pannes(c.verifs) : [];

  const verifier = async () => {
    setBusy(true);
    try {
      const { data: r, error } = await supabase.functions.invoke("controle-matin", { body: {}, timeout: 60_000 });
      if (error) {
        const ctx = (error as { context?: { status?: number } }).context;
        toast(ctx?.status === 404 ? "Contrôle pas encore installé : la fonction controle-matin n'est pas déployée." : ctx?.status === 401 ? "Réservé aux fondateurs." : "Contrôle impossible, réessaie dans un instant.");
        return;
      }
      const n = pannes(lireControle(r)?.verifs ?? []).length;
      toast(n ? `${n} service${n > 1 ? "s" : ""} en panne` : "Tout répond ✓");
    } finally {
      setBusy(false);
      void refreshAppState().catch(() => {});
    }
  };

  const ligne = !c ? "Pas encore passé" : `${fmtDayTime(c.at)} · ${enPanne.length ? `${enPanne.length} en panne` : "tout répond"}`;
  if (telephone) {
    return (
      <SectionLignes titre="Contrôle du matin" action={{ label: busy ? "Vérification…" : "Vérifier", onClick: () => void verifier(), occupe: busy }}>
        {c ? (
          <div className={cn(GROUPE_LIGNES, "iphone:[--retrait:1rem]")}>
            {SERVICES.map((s) => {
              const v = c.verifs.find((x) => x.service === s);
              const etat = v?.etat ?? "non_regle";
              return <LigneEtat key={s} titre={NOMS_SERVICES[s]} detail={etat === "ok" ? undefined : v?.detail || "Pas installé"} etat={etat === "ok" ? "ok" : etat === "panne" ? "alerte" : "neutre"} alerte="En panne" />;
            })}
          </div>
        ) : (
          <EmptyState title="Pas encore passé" />
        )}
      </SectionLignes>
    );
  }

  return (
    <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-full", enPanne.length ? "bg-danger/10 text-dangertext" : "bg-muted text-muted-foreground")}>
          <Sunrise className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            Contrôle du matin
            <HelpTip title="Contrôle du matin">
              Chaque jour à 8 h, le serveur vérifie que l'app, Alfred, Telegram, Instagram et les deux boîtes Gmail répondent, et que la sauvegarde du mois est faite (sinon il la relance). Tu reçois un message seulement si quelque chose est en panne.
            </HelpTip>
          </div>
          <div className={cn("text-[11px]", enPanne.length ? "text-dangertext" : "text-faint")}>{ligne}</div>
        </div>
        <button
          type="button"
          onClick={() => void verifier()}
          disabled={busy}
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 text-[12px] font-semibold text-foreground shadow-sm transition-colors hover:bg-rowhover disabled:opacity-60"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", busy && "animate-spin")} /> {busy ? "Vérification…" : "Vérifier"}
        </button>
      </div>
      {c && (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {SERVICES.map((s) => {
            const v = c.verifs.find((x) => x.service === s);
            const etat = v?.etat ?? "non_regle";
            return (
              <li key={s} className="flex items-start gap-2.5 px-3 py-2.5">
                {etat === "ok" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" />
                ) : etat === "panne" ? (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-dangertext" />
                ) : (
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-muted-foreground/40" aria-hidden />
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold text-foreground">{NOMS_SERVICES[s]}</div>
                  <div className={cn("text-[12px] leading-snug", etat === "panne" ? "text-dangertext" : "text-muted-foreground")}>
                    {v?.detail || (etat === "non_regle" ? "Pas installé" : "—")}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
