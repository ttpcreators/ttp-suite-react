import { useEffect, useMemo, useState } from "react";
import { useAppState, type AppState } from "./appState";
import { useCreators } from "./useCreators";
import { useLiveKey } from "./useLive";
import { getCache, setCache } from "./viewCache";
import { commissionMap, DEFAULT_COMMISSION, rateFor } from "./commission";
import { comptaLines, comptePro, mandatesFrom, readDeclared, readSettings, type ComptaCollab, type ComptaDetail, type ComptaInvoice, type PendingDeclaration } from "./compta";
import { loadComptaCollabs, loadComptaInvoices } from "./comptaDb";
import { localISO } from "./aujourdhui";

/**
 * Déclarations URSSAF et TVA pas encore faites, avec les mêmes chiffres que la page Compta
 * (mêmes lectures, même cache, même calcul) : pour le rappel de l'Accueil. `enabled` : seulement
 * pour ceux qui voient la page Compta (fondateurs). null tant que rien n'est lu, ou si
 * désactivé ; une lecture ratée garde ce qui est affiché, jamais d'erreur à l'écran.
 *
 * Les factures bougent peu pour ce rappel : relues au plus toutes les 5 minutes (la page Compta,
 * elle, les relit à chaque passage et remplit le même cache). Un « C'est déclaré » se voit
 * tout de suite : il vit dans le blob, relu à chaque passage.
 */
const REFRESH_MS = 5 * 60_000;
let lastLoad = 0;

export function useComptaDeclarations(enabled: boolean): PendingDeclaration[] | null {
  const live = useLiveKey();
  const creators = useCreators();
  const { data: app } = useAppState<AppState>();
  const [invoices, setInvoices] = useState<ComptaInvoice[] | null>(() => getCache<ComptaInvoice[]>("comptaInvoices"));
  const [collabs, setCollabs] = useState<ComptaCollab[] | null>(() => getCache<ComptaCollab[]>("comptaCollabs"));

  useEffect(() => {
    if (!enabled) return;
    // Déjà lu il y a moins de 5 minutes : l'état de départ vient du cache (useState ci-dessus).
    if (getCache<ComptaInvoice[]>("comptaInvoices") && Date.now() - lastLoad < REFRESH_MS) return;
    let alive = true;
    lastLoad = Date.now();
    void Promise.all([loadComptaInvoices(), loadComptaCollabs()])
      .then(([inv, rows]) => {
        if (!alive) return;
        if (inv) {
          setCache("comptaInvoices", inv);
          setInvoices(inv);
        } else lastLoad = 0; // lecture ratée : on réessaiera au prochain passage
        if (rows) {
          setCache("comptaCollabs", rows);
          setCollabs(rows);
        }
      })
      .catch(() => {
        lastLoad = 0;
      });
    return () => {
      alive = false;
    };
  }, [enabled, live]);

  // Date du jour relue à chaque passage (minuit, retard qui commence).
  const today = localISO(new Date());
  return useMemo(() => {
    if (!enabled || !invoices || !app) return null;
    const settings = readSettings(app.comptaSettings);
    const roster = commissionMap(creators);
    const saved = (app.creatorCommission as Record<string, number> | undefined) ?? {};
    const lines = comptaLines({
      invoices,
      collabs: collabs ?? [],
      details: (app.invoiceDetails as Record<string, ComptaDetail> | undefined) ?? {},
      modes: (app.collabCashMode as Record<string, string> | undefined) ?? {},
      mandates: mandatesFrom(app.contractHistory),
      rateOf: (name) => rateFor(name, roster, saved, DEFAULT_COMMISSION),
      settings,
    });
    return comptePro(lines, {}, settings, today, readDeclared(app.comptaSettings)).pending;
  }, [enabled, invoices, collabs, app, creators, today]);
}
