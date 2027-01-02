// La fiabilité d'Alfred, dans la page Agents (demande de Marc, 1er décembre 2026, lot F) : ses
// refus du serveur sur 7 jours comparés à la semaine d'avant, les erreurs qui reviennent, et son
// permis à points (familles de propositions validées sans faute). Mêmes calculs que les outils
// qualite_alfred et permis_alfred du connecteur (_shared/qualiteAgent.ts, _shared/permis.ts).

import { useEffect, useState } from "react";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { supabase } from "@/lib/supabase";
import { lireConnexionsClaude } from "@/lib/connexionsClaudeDb";
import { secondAgent } from "../../supabase/functions/_shared/connexionsClaude.ts";
import { TONE_PILL } from "@/lib/statusTone";
import { cn } from "@/lib/utils";
import { semaine, type Appel, type Semaine } from "../../supabase/functions/_shared/qualiteAgent.ts";
import { permisParFamille, PERMIS, type Proposition } from "../../supabase/functions/_shared/permis.ts";

type Etat =
  | { etat: "chargement" }
  | { etat: "vide" }
  | { etat: "erreur"; message: string }
  | { etat: "ok"; cette: Semaine; avant: Semaine; permis: ReturnType<typeof permisParFamille> };

const taux = (s: Semaine) => (s.appels ? Math.round((s.refus / s.appels) * 1000) / 10 : 0);

export function FiabiliteAlfred() {
  const [e, setE] = useState<Etat>({ etat: "chargement" });
  useEffect(() => {
    let vivant = true;
    (async () => {
      const lc = await lireConnexionsClaude();
      if (lc.etat !== "ok") return vivant && setE({ etat: "erreur", message: lc.etat === "sql" ? "Mise à jour de la base en attente." : lc.message });
      const ids = lc.liste.filter((c) => c.agent && !c.coupeeLe && !secondAgent(c)).map((c) => c.id);
      if (!ids.length) return vivant && setE({ etat: "vide" });
      const maintenant = Date.now();
      const d14 = new Date(maintenant - 14 * 86400000).toISOString();
      const d7 = new Date(maintenant - 7 * 86400000).toISOString();
      const d30 = new Date(maintenant - 30 * 86400000).toISOString();
      // 13 000 appels en deux semaines : la base les compte, seuls les refus et les retours en arrière se lisent.
      // Avant le 2 janvier 2027, les taux portaient sur 1 000 appels pris au hasard (fetchAllRows.ts).
      const compte = () => supabase.from("mcp_log").select("id", { count: "exact", head: true }).in("grant_id", ids);
      const [logs, n7, n14, actions] = await Promise.all([
        fetchAllRows<Appel>((de, fin) => supabase.from("mcp_log").select("tool, ok, error, summary, at").in("grant_id", ids).gte("at", d14).or("ok.eq.false,tool.in.(avancer_collab,cocher_tache)").order("id").range(de, fin)),
        compte().gte("at", d7),
        compte().gte("at", d14).lt("at", d7),
        fetchAllRows<Proposition & { cree_le: string }>((de, fin) => supabase.schema("agent").from("actions").select("type, contexte, cible, statut, cree_le").in("grant_id", ids).gte("cree_le", d30).order("id").range(de, fin)),
      ]);
      if (!vivant) return;
      const rate = logs.error ?? n7.error ?? n14.error ?? actions.error;
      if (rate) return setE({ etat: "erreur", message: rate.message || "la base n'a pas répondu." });
      const l = logs.data;
      const a = actions.data;
      const ecartees = (depuis: string, jusqua?: string) => a.filter((x) => x.statut === "ecarte" && x.cree_le >= depuis && (!jusqua || x.cree_le < jusqua)).length;
      setE({
        etat: "ok",
        cette: { ...semaine(l.filter((x) => x.at >= d7), ecartees(d7)), appels: n7.count ?? 0 },
        avant: { ...semaine(l.filter((x) => x.at < d7), ecartees(d14, d7)), appels: n14.count ?? 0 },
        permis: permisParFamille(a),
      });
    })().catch((err: Error) => vivant && setE({ etat: "erreur", message: err.message }));
    return () => {
      vivant = false;
    };
  }, []);

  if (e.etat === "chargement") return <div className="text-[13px] text-muted-foreground">Chargement…</div>;
  if (e.etat === "vide") return <div className="text-[13px] text-muted-foreground">Aucune connexion « agent autonome » active.</div>;
  if (e.etat === "erreur") return <div className="text-[13px] text-muted-foreground">Fiabilité illisible : {e.message}</div>;
  const t = taux(e.cette);
  const tAvant = taux(e.avant);
  const sens = t < tAvant ? "en baisse" : t > tAvant ? "en hausse" : "stable";
  return (
    <div className="space-y-4 text-[13px]">
      <div>
        <div className="text-[15px] font-medium tabular-nums text-foreground">
          {e.cette.refus} refus sur {e.cette.appels} appels ({t} %)
        </div>
        <div className="mt-0.5 text-muted-foreground">
          7 derniers jours · {sens} (semaine d'avant : {tAvant} %) · {e.cette.ecartees} proposition(s) écartée(s)
        </div>
      </div>
      {e.cette.familles.length > 0 && (
        <div>
          <div className="mb-1 font-medium text-foreground">Les erreurs qui reviennent</div>
          <ul className="space-y-0.5 text-muted-foreground">
            {e.cette.familles.slice(0, 4).map(([f, n]) => (
              <li key={f} className="flex justify-between gap-3">
                <span>{f}</span>
                <span className="tabular-nums">{n}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <div className="mb-1 font-medium text-foreground">Permis à points (30 jours)</div>
        {e.permis.length ? (
          <ul className="space-y-1">
            {e.permis.slice(0, 6).map((f) => (
              <li key={f.famille} className="flex items-center justify-between gap-3 text-muted-foreground">
                <span>{f.famille}</span>
                <span className="flex items-center gap-2 tabular-nums">
                  {f.envoyees} validée(s) · {f.ecartees} écartée(s)
                  {f.permis && <span className={cn("rounded-[6px] px-2 py-0.5 text-[12px]", TONE_PILL.ok)}>Permis</span>}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="text-muted-foreground">Aucune proposition sur 30 jours.</div>
        )}
        <div className="mt-2 text-[12px] text-muted-foreground">
          Permis : {PERMIS.envoyees} validées au moins, moins de {Math.round(PERMIS.tauxEcart * 100)} % écartées. Ses cartes sont alors fiables, à valider en lot. Rien ne part sans ton oui.
        </div>
      </div>
    </div>
  );
}
