/**
 * Suivi des créateurs, lot 1 (23 déc. 2026) : ce que la fiche et le tableau Accompagnement lisent
 * EN PLUS de l'état partagé (journal, fiche éditoriale, fins de contrat) :
 *   - les collabs et l'historique de leurs étapes (les mêmes lectures que la page Aujourd'hui,
 *     dont elles partagent le cache : la fiche s'affiche tout de suite) ;
 *   - pour les FONDATEURS seulement, ce que l'agence doit à chaque créateur, avec les mêmes
 *     factures et le même calcul que la page Reversements. Un autre compte ne lit ni les
 *     factures ni les montants : `reversements` reste à null.
 * Une lecture ratée garde ce qui est affiché ; rien de lu : pas de ligne ni d'alerte, jamais
 * d'erreur à l'écran.
 * Les règles sont dans lib/suiviCreateur.ts et lib/creatorTracking.ts (pures, testées) : ici, on lit.
 */
import { useEffect, useMemo, useState } from "react";
import { supabase } from "./supabase";
import { useAppState, type AppState } from "./appState";
import type { AujCollab, AujCollabStep } from "./aujourdhui";
import { commissionMap, DEFAULT_COMMISSION } from "./commission";
import type { ComptaDetail } from "./compta";
import { JOURNAL_KEY, MONTHLY_KEY, PROFILES_KEY, norm, type Alert, type EditorialProfile, type JournalEntry, type MonthEntry } from "./creatorTracking";
import { todayISO } from "./dates";
import { activeRosterNames, reversementRows, type PayoutsMap, type RevInvoice, type RevRow } from "./reversements";
import { alertesCreateur, collabsDe, duDepuis, finDeContrat, ligneReversement, nomsInactifs, ouOnEnEst, type BlobsSuivi, type LigneSuivi } from "./suiviCreateur";
import { useCreators } from "./useCreators";
import { useIsFounder } from "./useFounder";
import { useLiveKey } from "./useLive";
import { getCache, setCache } from "./viewCache";

export type SignauxSuivi = {
  /** Toutes les collabs de l'agence ; null tant qu'elles ne sont pas lues. */
  collabs: AujCollab[] | null;
  /** Historique des étapes, rangé par collab (ordre chronologique). */
  etapes: Record<string, AujCollabStep[]>;
  /** Lignes « Reversements » ; null : pas encore lues, ou compte non fondateur. */
  reversements: RevRow[] | null;
  /** Les créateurs sortis du roster (statut « inactif »), par leur nom en minuscules. */
  inactifs: ReadonlySet<string>;
};

/** Valeurs vides stables : un objet neuf à chaque rendu relancerait les calculs. */
const SANS_ETAPE: Record<string, AujCollabStep[]> = {};

export function useSuiviSignals(): SignauxSuivi {
  const founder = useIsFounder() === true;
  const live = useLiveKey();
  const creators = useCreators();
  const { data: app } = useAppState<AppState>();

  const [collabs, setCollabs] = useState<AujCollab[] | null>(() => getCache<AujCollab[]>("aujourdhui:collabs"));
  const [steps, setSteps] = useState<AujCollabStep[] | null>(() => getCache<AujCollabStep[]>("aujourdhui:collabSteps"));
  const [lues, setLues] = useState<RevInvoice[] | null>(() => getCache<RevInvoice[]>("revInvoices"));
  // Les factures (et leurs montants) : fondateurs seulement, comme la page Reversements.
  const invoices = founder ? lues : null;

  useEffect(() => {
    let alive = true;
    // Mêmes colonnes que la page Aujourd'hui : le cache est commun aux deux écrans.
    Promise.all([
      supabase.from("collabs").select("id,brand,creator,step,status,updated_at,cachet,created_at").order("sort_order"),
      supabase.from("collab_steps").select("collab_id,step,reached_at").order("reached_at"),
    ])
      .then(([co, st]) => {
        if (!alive) return;
        if (!co.error) {
          const list = (co.data as AujCollab[]) ?? [];
          setCache("aujourdhui:collabs", list);
          setCollabs(list);
        }
        if (!st.error) {
          const list = (st.data as AujCollabStep[]) ?? [];
          setCache("aujourdhui:collabSteps", list);
          setSteps(list);
        }
      })
      .catch(() => {
        /* réseau : on garde ce qui est affiché */
      });
    return () => {
      alive = false;
    };
  }, [live]);

  useEffect(() => {
    // Un autre compte qu'un fondateur ne demande pas les factures.
    if (!founder) return;
    let alive = true;
    void supabase
      .from("invoices")
      .select("id,amount,status,creator,collab_id,party,ref,date,paid_at")
      .then(
        ({ data, error }) => {
          if (!alive || error) return;
          const list = (data as RevInvoice[]) ?? [];
          setCache("revInvoices", list);
          setLues(list);
        },
        () => {
          /* réseau : on garde ce qui est affiché */
        },
      );
    return () => {
      alive = false;
    };
  }, [founder, live]);

  const etapes = useMemo(() => {
    if (!steps) return SANS_ETAPE;
    const out: Record<string, AujCollabStep[]> = {};
    for (const s of steps) (out[s.collab_id] ??= []).push(s);
    return out;
  }, [steps]);

  // Mêmes entrées que la page Reversements (views/Reversements.tsx) : le reste à verser de la
  // fiche est celui de la page, au centime.
  const reversements = useMemo(() => {
    // Sans le roster, les taux de commission manquent : on attend, plutôt qu'un montant faux un instant.
    if (!founder || !invoices || !app || creators.length === 0) return null;
    return reversementRows({
      invoices,
      details: (app.invoiceDetails as Record<string, ComptaDetail>) ?? {},
      payouts: (app.creatorPayouts as PayoutsMap) ?? {},
      rosterRates: commissionMap(creators),
      savedRates: (app.creatorCommission as Record<string, number>) ?? {},
      defaultRate: DEFAULT_COMMISSION,
      collabModes: (app.collabCashMode as Record<string, string>) ?? {},
      contractHistory: app.contractHistory,
      activeNames: activeRosterNames(creators),
    });
  }, [founder, invoices, app, creators]);

  // Sortis du roster : ni alerte « aucun échange noté » ni « aucune collab » pour eux.
  const inactifs = useMemo(() => nomsInactifs(creators), [creators]);

  return { collabs, etapes, reversements, inactifs };
}

type Contrat = { id: string; creator: string; start: string; months: number };

/** Ce que l'état partagé de l'agence dit du suivi : fiches éditoriales, mois suivis, journaux, contrats. */
export function useSuiviBlobs(): BlobsSuivi & {
  profiles: Record<string, EditorialProfile>; monthly: Record<string, MonthEntry[]>; journal: Record<string, JournalEntry[]>; deadlines: Contrat[];
  /** Les journaux sont lus (sinon, on ne sait pas encore s'il y a eu un échange). */
  pret: boolean;
} {
  const { data: profiles } = useAppState<Record<string, EditorialProfile>>((s: AppState) => (s[PROFILES_KEY] as Record<string, EditorialProfile>) ?? {});
  const { data: monthly } = useAppState<Record<string, MonthEntry[]>>((s: AppState) => (s[MONTHLY_KEY] as Record<string, MonthEntry[]>) ?? {});
  const { data: journal } = useAppState<Record<string, JournalEntry[]>>((s: AppState) => (s[JOURNAL_KEY] as Record<string, JournalEntry[]>) ?? {});
  const { data: deadlines } = useAppState<Contrat[]>((s: AppState) => (s["contractDeadlines"] as Contrat[]) ?? []);
  return { profiles: profiles ?? {}, monthly: monthly ?? {}, journal: journal ?? {}, deadlines: deadlines ?? [], pret: journal !== null };
}

/**
 * Le suivi d'UN créateur, pour le haut de sa fiche : ses alertes, et les lignes du bloc
 * « Où on en est ». `taches` : ses tâches, déjà lues par la fiche.
 */
export function useSuiviFiche(name: string, taches?: readonly { text: string; done: boolean }[]): {
  alertes: Alert[];
  lignes: LigneSuivi[];
  /** Rien n'est encore lu : la fiche montre un squelette plutôt qu'un bloc vide. */
  chargement: boolean;
} {
  const blobs = useSuiviBlobs();
  const signaux = useSuiviSignals();
  const today = todayISO();
  const rev = ligneReversement(signaux.reversements, name);
  return {
    alertes: alertesCreateur(name, blobs, signaux, today),
    lignes: ouOnEnEst({
      today,
      collabs: signaux.collabs ? collabsDe(signaux.collabs, name) : null,
      etapes: signaux.etapes,
      argent: rev ? { reste: rev.reste, depuis: duDepuis(rev) } : null,
      journal: blobs.pret ? (blobs.journal[norm(name)] ?? []) : undefined,
      taches,
      finContrat: finDeContrat(blobs.deadlines, name),
      inactif: signaux.inactifs.has(norm(name)),
    }),
    chargement: signaux.collabs === null && !blobs.pret,
  };
}
