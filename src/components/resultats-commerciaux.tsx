import { useEffect, useState } from "react";
import { HelpTip } from "@/components/ui/help-tip";
import { toast } from "@/components/ui/toast";
import { formatEuro, saveAppStateKey, useAppState, type AppState } from "@/lib/appState";
import { resultatsMois, type Apporteur, type CollabSigne } from "@/lib/apporteurs";
import { cachetAmount } from "@/lib/collabLinks";
import { supabase } from "@/lib/supabase";
import { useLiveKey } from "@/lib/useLive";
import { cn } from "@/lib/utils";

/**
 * Résultats commerciaux du mois (lot 4, 2026-12-01), en tête de la page Objectifs : signé
 * face à la cible de la stratégie, réparti par apporteur (Gianni, Marc, Alfred…), et la
 * commission de Gianni si son taux est noté (réglage `gianniCommission`, en %).
 */
export function ResultatsCommerciaux() {
  const live = useLiveKey();
  const [collabs, setCollabs] = useState<CollabSigne[] | null>(null);
  const { data: app } = useAppState<AppState>();
  const [tauxDraft, setTauxDraft] = useState<string | null>(null);
  const mois = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date()).slice(0, 7);

  useEffect(() => {
    let alive = true;
    void supabase
      .from("collabs")
      .select("id,brand,cachet,created_at,status")
      .gte("created_at", `${mois}-01`)
      .then(({ data }) => {
        if (!alive || !data) return;
        setCollabs(
          (data as { id: string; brand: string | null; cachet: string | null; created_at: string | null; status: string | null }[]).map((c) => ({
            id: c.id,
            brand: c.brand,
            ht: cachetAmount(c.cachet),
            created_at: c.created_at,
            status: c.status,
          })),
        );
      });
    return () => {
      alive = false;
    };
  }, [live, mois]);

  if (!collabs) return null;
  const r = resultatsMois(collabs, (app?.collabApporteur as Record<string, Apporteur> | undefined) ?? {}, mois);
  const taux = typeof app?.gianniCommission === "number" ? (app.gianniCommission as number) : null;
  const gianni = r.parApporteur.find((p) => p.apporteur === "gianni");
  const moisLabel = new Intl.DateTimeFormat("fr-FR", { month: "long" }).format(new Date(`${mois}-15T12:00:00`));

  return (
    <section className="mb-5 rounded-2xl border border-border bg-surface p-5">
      <div className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
        Signé en {moisLabel}
        <HelpTip title="Signé ce mois-ci">
          <p>Les collabs créées ce mois-ci (hors perdues), au montant de leur cachet HT. La cible vient de la stratégie de l'agence.</p>
          <p>Pour savoir qui a apporté chaque deal, choisis « Apporté par » dans la carte dépliée de la collab (page Collabs).</p>
        </HelpTip>
      </div>
      <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-[28px] font-semibold leading-none tracking-tight tabular-nums text-foreground">{formatEuro(r.signeHt)}</span>
        {r.cible && <span className="text-[14px] text-muted-foreground">sur {formatEuro(r.cible)} HT visés</span>}
      </div>
      {r.avancement !== null && (
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-field">
          <div className={cn("h-full rounded-full", r.avancement >= 100 ? "bg-signal" : "bg-primary")} style={{ width: `${Math.min(100, r.avancement)}%` }} />
        </div>
      )}
      <div className="mt-2 text-[12px] tabular-nums text-muted-foreground">
        {r.deals} deal{r.deals > 1 ? "s" : ""} · panier moyen {formatEuro(r.panierMoyen)}
        {r.sousMinimum > 0 ? ` · ${r.sousMinimum} sous 500 € HT` : ""}
        {r.avancement !== null ? ` · ${r.avancement} % de la cible` : ""}
      </div>

      {r.parApporteur.length > 0 && (
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {r.parApporteur.map((p) => (
            <div key={p.label} className="rounded-xl bg-panel px-3 py-2.5">
              <div className="text-[12px] text-muted-foreground">{p.label}</div>
              <div className="text-[16px] font-semibold tabular-nums text-foreground">{formatEuro(p.ht)}</div>
              <div className="text-[11px] text-faint">{p.deals} deal{p.deals > 1 ? "s" : ""}</div>
            </div>
          ))}
        </div>
      )}

      <div className="mt-3 text-[12px] text-muted-foreground">
        {taux !== null && tauxDraft === null ? (
          <>
            Commission de Gianni ({String(taux).replace(".", ",")} % de ses deals) : <b className="font-semibold text-foreground tabular-nums">{formatEuro(Math.round(((gianni?.ht ?? 0) * taux) / 100))}</b> ce mois-ci.{" "}
            <button type="button" onClick={() => setTauxDraft(String(taux))} className="font-medium text-primary">
              Modifier
            </button>
          </>
        ) : tauxDraft !== null ? (
          <span className="inline-flex items-center gap-2">
            Taux de commission de Gianni
            <input
              autoFocus
              value={tauxDraft}
              onChange={(e) => setTauxDraft(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void saveTauxReal(tauxDraft, setTauxDraft)}
              inputMode="decimal"
              className="h-7 w-16 rounded-md border border-border bg-field px-2 text-right tabular-nums text-foreground"
            />
            %
            <button type="button" onClick={() => void saveTauxReal(tauxDraft, setTauxDraft)} className="font-medium text-primary">
              Enregistrer
            </button>
          </span>
        ) : (
          <button type="button" onClick={() => setTauxDraft("")} className="font-medium text-primary">
            Noter le taux de commission de Gianni
          </button>
        )}
      </div>
    </section>
  );
}

async function saveTauxReal(draft: string, setDraft: (v: string | null) => void) {
  const n = Number(String(draft).replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n > 100) return toast("Taux invalide (entre 0 et 100)");
  if (await saveAppStateKey("gianniCommission", n)) {
    setDraft(null);
    toast("Taux enregistré ✓");
  } else toast("Non enregistré, réessaie");
}
