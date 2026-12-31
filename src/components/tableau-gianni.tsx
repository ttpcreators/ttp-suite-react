// Le tableau de Gianni (idée 20 du 13/12/2026), page Objectifs, mois en cours :
//   - marques contactées et taux de réponse : le journal de contact des fiches, même calcul que
//     le tableau du lundi (_shared/tableauLundi.ts, `mois.gianni`) ;
//   - passées à Marc : fiches « Passer à Marc » du mois (clé `prospectRelais`) et tâches « Visio : … » ;
//   - signé grâce à lui : collabs du mois « apportées par » Gianni (clé `collabApporteur`) ;
//   - sa commission du mois au taux du réglage `gianniCommission`. Taux vide : « taux à
//     renseigner », jamais un taux inventé (src/lib/tableauGianni.ts). Comme dans la lecture
//     d'Alfred (docs/LECTURE-ALFRED.md), la commission est réservée aux comptes fondateurs.
// Rendu par MondayBoard, qui lit le carnet de contacts une seule fois pour les deux tableaux.
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { cachedAppStateValue, formatEuro, saveAppStateKeyIf, useAppState, type AppState } from "@/lib/appState";
import { resultatsMois, type Apporteur, type CollabSigne } from "@/lib/apporteurs";
import { cachetAmount } from "@/lib/collabLinks";
import { useLiveKey } from "@/lib/useLive";
import { useIsFounder } from "@/lib/useFounder";
import { toast } from "@/components/ui/toast";
import { CarteTotal } from "@/components/ui/carte-total";
import { GroupeChiffres, LigneChiffre } from "@/components/ui/lignes-chiffres";
import { useIsPhone } from "@/lib/iosUi";
import { HelpTip } from "@/components/ui/help-tip";
import { TitreChamp } from "@/components/ui/titre-champ";
import { commission, lireTaux, relaisDuMois, tauxCommission } from "@/lib/tableauGianni";
import type { Semaine } from "../../supabase/functions/_shared/tableauLundi.ts";

const moisCourant = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date()).slice(0, 7);
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

function Tuile({ label, valeur, sous }: { label: string; valeur: string; sous?: string }) {
  return (
    <div className="rounded-xl bg-panel px-3 py-2.5">
      <div className="text-[12px] text-muted-foreground">{label}</div>
      <div className="text-[16px] font-semibold tabular-nums text-foreground">{valeur}</div>
      {sous && <div className="text-[11px] text-faint">{sous}</div>}
    </div>
  );
}

export function TableauGianni({ acquisition }: { acquisition: Semaine["gianni"] }) {
  const live = useLiveKey();
  const telephone = useIsPhone();
  const fondateur = useIsFounder() === true;
  const { data: app } = useAppState<AppState>();
  const [collabs, setCollabs] = useState<CollabSigne[] | null>(null);
  const [saisie, setSaisie] = useState<string | null>(null);
  const [mois] = useState(moisCourant);

  useEffect(() => {
    let vivant = true;
    void supabase
      .from("collabs")
      .select("id,brand,cachet,created_at,status")
      .gte("created_at", `${mois}-01`)
      .then(({ data }) => {
        if (!vivant || !data) return;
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
      vivant = false;
    };
  }, [live, mois]);

  const taux = tauxCommission(app?.gianniCommission);
  const lui = collabs ? resultatsMois(collabs, (app?.collabApporteur as Record<string, Apporteur> | undefined) ?? {}, mois).parApporteur.find((p) => p.apporteur === "gianni") : undefined;
  const ht = lui?.ht ?? 0;
  const deals = lui?.deals ?? 0;
  const passees = relaisDuMois(app?.prospectRelais, mois) + acquisition.passesAMarc;
  const com = commission(ht, taux);
  const moisLabel = new Intl.DateTimeFormat("fr-FR", { month: "long" }).format(new Date(`${mois}-15T12:00:00`));

  async function enregistrer() {
    const n = lireTaux(saisie ?? "");
    if (n == null) {
      toast("Taux invalide : un nombre entre 0 et 100.");
      return;
    }
    // Refusé si le taux a changé ailleurs entre-temps (rechargé, et une ligne prévient).
    const r = await saveAppStateKeyIf("gianniCommission", n, cachedAppStateValue("gianniCommission"));
    if (r === "ok") {
      setSaisie(null);
      toast("Taux enregistré ✓");
    } else if (r === "erreur") toast("Taux non enregistré, réessaie.");
  }

  if (telephone)
    return (
      <>
        <CarteTotal
          label={`Signé grâce à lui en ${moisLabel}`}
          valeur={collabs ? formatEuro(ht) : "…"}
          note={collabs ? pluriel(deals, "deal") : undefined}
          blocs={[
            { label: "Contactées", valeur: String(acquisition.contactsTouches) },
            { label: "Réponses", valeur: acquisition.tauxReponse != null ? `${acquisition.tauxReponse} %` : "—" },
            { label: "Passées à Marc", valeur: String(passees) },
          ]}
        />
        {fondateur && (
          <GroupeChiffres titre="Sa commission" aide={<p>Le taux noté ici, sur ce montant HT. Sans taux noté, rien n'est calculé.</p>}>
            <LigneChiffre titre="Ce mois-ci" valeur={taux == null ? <span className="text-muted-foreground">Taux à noter</span> : com != null && collabs ? formatEuro(com) : "…"} />
            {saisie !== null ? (
              <div className="flex min-h-[52px] items-center gap-2 px-4 py-2 text-[16px]">
                <span className="min-w-0 flex-1">Taux</span>
                <input autoFocus value={saisie} onChange={(e) => setSaisie(e.target.value)} inputMode="decimal" aria-label="Taux de commission de Gianni, en %" className="h-10 w-20 rounded-[12px] border border-border bg-field px-3 text-right text-[16px] tabular-nums text-foreground" />
                <span className="text-muted-foreground">%</span>
                <button type="button" onClick={() => void enregistrer()} className="h-10 pl-1 font-medium text-primary">OK</button>
              </div>
            ) : (
              <LigneChiffre titre="Taux" valeur={taux == null ? <span className="text-primary">Noter</span> : `${String(taux).replace(".", ",")} %`} onClick={() => setSaisie(taux == null ? "" : String(taux).replace(".", ","))} />
            )}
          </GroupeChiffres>
        )}
      </>
    );

  return (
    <section className="rounded-[24px] bg-surface p-5">
      <div className="flex items-center gap-1.5">
        <h2 className="text-[17px] font-semibold text-foreground">Tableau de Gianni</h2>
        <HelpTip title="Tableau de Gianni">
          <p>Son mois en {moisLabel}, jusqu'à aujourd'hui. Marques contactées et réponses : le journal de contact des fiches, comme le tableau du lundi.</p>
          <p>Passées à Marc : les fiches « Passer à Marc » du mois et les tâches « Visio : … ». Signé grâce à lui : les collabs du mois dont « Apporté par » est Gianni.</p>
          {fondateur && <p>La commission suit le taux noté ici, sur ce montant HT. Sans taux noté, rien n'est calculé.</p>}
        </HelpTip>
      </div>
      <p className="text-[12px] text-muted-foreground">Ce mois-ci, jusqu'à aujourd'hui.</p>
      <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
        <Tuile label="Marques contactées" valeur={String(acquisition.contactsTouches)} sous={pluriel(acquisition.envois, "envoi")} />
        <Tuile
          label="Taux de réponse"
          valeur={acquisition.tauxReponse != null ? `${acquisition.tauxReponse} %` : "aucun envoi"}
          sous={acquisition.envois ? pluriel(acquisition.reponses, "réponse") : undefined}
        />
        <Tuile label="Passées à Marc" valeur={String(passees)} />
        <Tuile label="Signé grâce à lui" valeur={collabs ? formatEuro(ht) : "…"} sous={collabs ? pluriel(deals, "deal") : undefined} />
      </div>
      {fondateur && (
      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[13px] text-muted-foreground">
        {saisie !== null ? (
          <>
            <span><TitreChamp>Taux de commission de Gianni</TitreChamp></span>
            <input
              autoFocus
              value={saisie}
              onChange={(e) => setSaisie(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void enregistrer();
                if (e.key === "Escape") setSaisie(null);
              }}
              inputMode="decimal"
              aria-label="Taux de commission de Gianni, en %"
              className="h-8 w-16 rounded-md border border-border bg-field px-2 text-right tabular-nums text-foreground"
            />
            <span>%</span>
            <button type="button" onClick={() => void enregistrer()} className="font-semibold text-primary">
              Enregistrer
            </button>
          </>
        ) : taux != null ? (
          <>
            <span>
              Commission du mois : <b className="font-semibold tabular-nums text-foreground">{com != null && collabs ? formatEuro(com) : "…"}</b> ({String(taux).replace(".", ",")} % de {collabs ? formatEuro(ht) : "…"} HT)
            </span>
            <button type="button" onClick={() => setSaisie(String(taux).replace(".", ","))} className="font-semibold text-primary">
              Modifier
            </button>
          </>
        ) : (
          <>
            <span>
              Commission du mois : <b className="font-semibold text-foreground">taux à renseigner</b>
            </span>
            <button type="button" onClick={() => setSaisie("")} className="font-semibold text-primary">
              Renseigner
            </button>
          </>
        )}
      </div>
      )}
    </section>
  );
}
