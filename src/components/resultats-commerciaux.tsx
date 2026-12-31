import { useEffect, useState } from "react";
import { HelpTip } from "@/components/ui/help-tip";
import { formatEuro, useAppState, type AppState } from "@/lib/appState";
import { resultatsMois, type Apporteur, type CollabSigne } from "@/lib/apporteurs";
import { cachetAmount } from "@/lib/collabLinks";
import { supabase } from "@/lib/supabase";
import { useLiveKey } from "@/lib/useLive";
import { CarteTotal } from "@/components/ui/carte-total";
import { JaugeObjectif } from "@/components/jauge-objectif";
import { GroupeChiffres, LigneChiffre } from "@/components/ui/lignes-chiffres";
import { useIsPhone } from "@/lib/iosUi";
import { pourcentObjectif } from "@/lib/jauge";
import { getCache, setCache } from "@/lib/viewCache";
import { cn } from "@/lib/utils";

const moisCourant = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date()).slice(0, 7);

/**
 * Résultats commerciaux du mois (lot 4, 2026-12-01), en tête de la page Objectifs : signé
 * face à la cible de la stratégie, réparti par apporteur (Gianni, Marc, Alfred…). La commission
 * de Gianni (réglage `gianniCommission`) est dans le tableau de Gianni (tableau-gianni.tsx,
 * idée 20 du 13/12).
 */
export function ResultatsCommerciaux() {
  const telephone = useIsPhone();
  const live = useLiveKey();
  const [collabs, setCollabs] = useState<CollabSigne[] | null>(() => getCache<CollabSigne[]>(`stats:signes:${moisCourant()}`));
  const { data: app } = useAppState<AppState>();
  const mois = moisCourant();

  useEffect(() => {
    let alive = true;
    void supabase
      .from("collabs")
      .select("id,brand,cachet,created_at,status")
      .gte("created_at", `${mois}-01`)
      .then(({ data }) => {
        if (!alive || !data) return;
        const signes = (data as { id: string; brand: string | null; cachet: string | null; created_at: string | null; status: string | null }[]).map((c) => ({
          id: c.id,
          brand: c.brand,
          ht: cachetAmount(c.cachet),
          created_at: c.created_at,
          status: c.status,
        }));
        setCache(`stats:signes:${mois}`, signes);
        setCollabs(signes);
      });
    return () => {
      alive = false;
    };
  }, [live, mois]);

  // Téléphone : la carte garde sa place pendant le chargement, le reste de la page ne saute pas.
  if (!collabs) return telephone ? <div aria-hidden className="tuile-verre tuile-mate h-[214px] rounded-[24px]" /> : null;
  const r = resultatsMois(collabs, (app?.collabApporteur as Record<string, Apporteur> | undefined) ?? {}, mois);
  const moisLabel = new Intl.DateTimeFormat("fr-FR", { month: "long" }).format(new Date(`${mois}-15T12:00:00`));

  if (telephone) {
    const apporteurs = r.parApporteur.filter((p) => p.apporteur);
    return (
      <>
        <CarteTotal
          label={`Signé en ${moisLabel}`}
          valeur={formatEuro(r.signeHt)}
          droite={r.cible ? <span className={cn("text-[15px] tabular-nums", r.signeHt >= r.cible ? "text-ok" : "text-foreground")}>{pourcentObjectif(r.signeHt, r.cible)}</span> : undefined}
          blocs={[
            { label: "Deals", valeur: String(r.deals) },
            { label: "En moyenne", valeur: formatEuro(r.panierMoyen) },
            ...(r.cible ? [{ label: "Objectif", valeur: formatEuro(r.cible) }] : []),
          ]}
        >
          {!!r.cible && <JaugeObjectif signe={r.signeHt} cible={r.cible} className="mt-3" />}
        </CarteTotal>
        {apporteurs.length > 0 && (
          <GroupeChiffres titre="Apporté par">
            {apporteurs.map((p) => <LigneChiffre key={p.label} titre={p.label} valeur={formatEuro(p.ht)} sous={`${p.deals} deal${p.deals > 1 ? "s" : ""}`} />)}
          </GroupeChiffres>
        )}
      </>
    );
  }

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
        {r.cible ? ` · ${pourcentObjectif(r.signeHt, r.cible)} de la cible` : ""}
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
    </section>
  );
}
