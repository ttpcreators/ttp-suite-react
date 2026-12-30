import { useEffect, useState } from "react";
import { FileText, Handshake, SquareCheckBig, Files } from "@/components/icons";
import { supabase } from "@/lib/supabase";
import { useLocale, useT } from "@/lib/i18n";
import { fmtDay } from "@/lib/dates";
import type { Carte, CarteType } from "../../supabase/functions/_shared/carteVendredi.ts";

/**
 * « Ce que l'agence a fait pour toi » : la carte du vendredi de l'espace créateur (Accueil).
 * Du vendredi au dimanche, ce que l'agence a fait pour le créateur dans la semaine : tâches
 * faites (visibles par lui), étapes de collab, briefs et documents envoyés. La liste est
 * construite ET filtrée côté serveur (fonction carte-vendredi, règles dans
 * supabase/functions/_shared/carteVendredi.ts) : rien d'interne n'arrive jusqu'ici.
 * Rien ne s'affiche hors du week-end, sans ligne, ou si la fonction n'est pas encore en ligne.
 * `creator` : le nom du créateur, envoyé seulement pour l'aperçu de l'agence (le serveur
 * prend toujours le nom du profil pour un compte créateur).
 */
const ICONE: Record<CarteType, typeof FileText> = { tache: SquareCheckBig, etape: Handshake, brief: FileText, document: Files };
const TYPE_LABEL: Record<CarteType, string> = { tache: "Tâche", etape: "Collab", brief: "Brief", document: "Document" };

export function CarteVendredi({ creator }: { creator: string }) {
  const t = useT();
  const locale = useLocale();
  const [carte, setCarte] = useState<Carte | null>(null);

  useEffect(() => {
    let alive = true;
    supabase.functions
      .invoke("carte-vendredi", { body: { creator } })
      .then(({ data, error }) => {
        if (!alive) return;
        const c = data as Carte | null;
        setCarte(!error && c && Array.isArray(c.items) ? c : null);
      })
      .catch(() => {
        if (alive) setCarte(null);
      });
    return () => {
      alive = false;
    };
  }, [creator]);

  if (!carte || !carte.visible || carte.items.length === 0) return null;
  const reste = carte.total - carte.items.length;

  return (
    <section aria-label={t("Ce que l'agence a fait pour toi")} className="flex flex-col rounded-[20px] border border-border bg-surface p-4 shadow-card">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[17px] font-medium text-foreground">{t("Ce que l'agence a fait pour toi")}</h2>
        <span className="shrink-0 text-[13px] text-muted-foreground tabular-nums">
          {t("Du {du} au {au}", { du: fmtDay(carte.du, locale), au: fmtDay(carte.au, locale) })}
        </span>
      </div>
      <ul className="mt-2 flex flex-col">
        {carte.items.map((it, i) => {
          const Icon = ICONE[it.type] ?? FileText;
          return (
            <li key={`${it.type}-${it.date}-${i}`} className="flex min-h-11 items-center gap-2.5 py-1.5">
              <Icon className="h-4 w-4 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-medium text-foreground">{t(it.cle, it.vars)}</div>
                <div className="truncate text-[12px] text-muted-foreground">
                  {t(TYPE_LABEL[it.type] ?? "Document")} · {fmtDay(it.date, locale)}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {reste > 0 && <p className="mt-1 text-[13px] text-muted-foreground">{t("Et {n} de plus", { n: String(reste) })}</p>}
    </section>
  );
}
