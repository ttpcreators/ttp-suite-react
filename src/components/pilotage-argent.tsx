import { useEffect, useState } from "react";
import { Picker } from "@/components/ui/form";
import { HelpTip } from "@/components/ui/help-tip";
import { toast } from "@/components/ui/toast";
import { formatEuro, mergeAppStateKey, useAppState, type AppState } from "@/lib/appState";
import { cibleDuMois } from "@/lib/apporteurs";
import { commissionMap, DEFAULT_COMMISSION, rateFor } from "@/lib/commission";
import type { InvoiceDetailLike } from "@/lib/invoice";
import { bilanPerdus, RAISONS_PERTE, rentabilite, type InvoiceRow, type ProspectPerdu, type RaisonPerte } from "@/lib/pilotage";
import { supabase } from "@/lib/supabase";
import { useCreators } from "@/lib/useCreators";
import { useLiveKey } from "@/lib/useLive";
import { cn, titleCase } from "@/lib/utils";
import { previsionMois } from "../../supabase/functions/_shared/croissance.ts";
import { lireObjectifs, trimestre } from "@/lib/creatorPlus";
import { nichesQuiRapportent } from "@/lib/talentScore";

/**
 * Pilotage en € (lot 5, 2026-12-01), page Objectifs : prévision du mois (encaissé, factures en
 * attente, pipeline pondéré), qui rapporte sur 12 mois (créateurs, marques), et les deals
 * perdus par raison (raison notée ici, blob `prospectPerte`).
 */
export function PilotageArgent() {
  const live = useLiveKey();
  const creators = useCreators();
  const { data: app } = useAppState<AppState>();
  const [invoices, setInvoices] = useState<InvoiceRow[] | null>(null);
  const [prospects, setProspects] = useState<(ProspectPerdu & { stage: string | null })[]>([]);
  const [localRaisons, setLocalRaisons] = useState<Record<string, RaisonPerte>>({});
  // Avis du trimestre des créateurs (colonne `objectifs`, SQL du 2026-12-01 ; rien avant).
  const [avis, setAvis] = useState<{ name: string; note: number; commentaire?: string }[]>([]);
  const [niches, setNiches] = useState<{ name: string; niche: string | null }[]>([]);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
  const mois = today.slice(0, 7);

  useEffect(() => {
    let alive = true;
    void Promise.all([
      supabase.from("invoices").select("id,party,creator,amount,status,paid_at,date"),
      supabase.from("prospects").select("id,brand,value,stage,updated_at"),
    ]).then(([iv, pr]) => {
      if (!alive) return;
      if (iv.data) setInvoices(iv.data as InvoiceRow[]);
      if (pr.data) setProspects(pr.data as (ProspectPerdu & { stage: string | null })[]);
    });
    void supabase
      .from("creators")
      .select("name,niche,objectifs")
      .then(({ data, error }) => {
        if (!alive || error || !data) return;
        setNiches((data as { name: string; niche: string | null }[]).map((c) => ({ name: c.name, niche: c.niche })));
        const t = trimestre(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date()));
        setAvis(
          (data as { name: string; objectifs: unknown }[])
            .map((c) => ({ name: c.name, a: lireObjectifs(c.objectifs).avis?.[t] }))
            .filter((x): x is { name: string; a: NonNullable<typeof x.a> } => !!x.a)
            .map((x) => ({ name: x.name, note: x.a.note, commentaire: x.a.commentaire }))
            .sort((a, b) => a.note - b.note),
        );
      });
    return () => {
      alive = false;
    };
  }, [live]);

  if (!invoices) return null;
  const details = (app?.invoiceDetails as Record<string, InvoiceDetailLike> | undefined) ?? {};
  const roster = commissionMap(creators);
  const saved = (app?.creatorCommission as Record<string, number> | undefined) ?? {};
  const renta = rentabilite(invoices, details, (c) => rateFor(c, roster, saved, DEFAULT_COMMISSION), today);
  // Lot 8 : niches du roster qui rapportent le plus par créateur (où recruter).
  const parNiche = nichesQuiRapportent(niches, new Map(renta.createurs.map((c) => [c.name.trim().toLowerCase(), c.ht])));

  const finMois = `${mois}-31`;
  const prev = previsionMois({
    payees: invoices.filter((i) => i.status === "payee" && (i.paid_at ?? "").slice(0, 7) === mois),
    enAttente: invoices.filter((i) => (i.status === "attente" || i.status === "retard") && String(i.date ?? "") <= finMois),
    collabsAFacturer: [],
    prospects: prospects.filter((p) => !["signé", "signe", "perdu"].includes(String(p.stage ?? "").trim().toLowerCase())),
  });
  const cible = cibleDuMois(mois);

  const raisons = { ...((app?.prospectPerte as Record<string, RaisonPerte> | undefined) ?? {}), ...localRaisons };
  const perdus = bilanPerdus(prospects, raisons);
  const perdusListe = prospects.filter((p) => String(p.stage ?? "").trim().toLowerCase() === "perdu");
  const aExpliquer = perdusListe.filter((p) => !raisons[p.id]);
  const noter = async (id: string, r: RaisonPerte) => {
    setLocalRaisons((m) => ({ ...m, [id]: r }));
    if (!(await mergeAppStateKey("prospectPerte", { [id]: r }))) toast("Non enregistré, réessaie");
  };

  const top = <T,>(xs: T[]) => xs.slice(0, 5);
  return (
    <div className="mb-5 grid grid-cols-1 gap-3 lg:grid-cols-3">
      {/* Prévision du mois */}
      <section className="rounded-2xl border border-border bg-surface p-5">
        <div className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
          Prévision du mois
          <HelpTip title="Prévision du mois">
            <p>Montants facturés aux marques : déjà encaissé ce mois-ci, factures en attente à 70 %, et pipeline pondéré par l'étape (contact 15 %, proposition 40 %…). Même calcul qu'Alfred.</p>
          </HelpTip>
        </div>
        <div className="mt-1.5 text-[26px] font-semibold leading-none tracking-tight tabular-nums text-foreground">{formatEuro(Math.round(prev.total))}</div>
        {cible && <div className="mt-1 text-[12px] text-muted-foreground">{Math.round((prev.total / cible) * 100)} % de la cible ({formatEuro(cible)})</div>}
        <div className="mt-3 flex flex-col gap-1 text-[12px] tabular-nums text-muted-foreground">
          <span>Encaissé {formatEuro(Math.round(prev.encaisse))}</span>
          <span>Factures en attente (70 %) {formatEuro(Math.round(prev.factures))}</span>
          <span>Pipeline pondéré {formatEuro(Math.round(prev.pipeline))}</span>
        </div>
      </section>

      {/* Qui rapporte */}
      <section className="rounded-2xl border border-border bg-surface p-5">
        <div className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
          Qui rapporte (12 mois)
          <HelpTip title="Qui rapporte">
            <p>Factures payées des 12 derniers mois. Créateurs : la commission de l'agence sur leurs factures. Marques : le HT payé.</p>
          </HelpTip>
        </div>
        <div className="mt-1 text-[12px] tabular-nums text-muted-foreground">
          {formatEuro(renta.totalHt)} HT · {formatEuro(renta.totalCommission)} de commission
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 text-[12px]">
          <div>
            <div className="mb-1 font-medium text-foreground">Créateurs</div>
            {top(renta.createurs).map((c) => (
              <div key={c.name} className="flex justify-between gap-2 py-0.5">
                <span className="truncate">{titleCase(c.name)}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{formatEuro(c.commission)}</span>
              </div>
            ))}
          </div>
          <div>
            <div className="mb-1 font-medium text-foreground">Marques</div>
            {top(renta.marques).map((m) => (
              <div key={m.brand} className="flex justify-between gap-2 py-0.5">
                <span className="truncate">{m.brand}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{formatEuro(m.ht)}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Deals perdus : le compte par raison, puis ceux à expliquer (Alfred les note aussi, outil noter_perte) */}
      <section className="flex flex-col rounded-2xl border border-border bg-surface p-5">
        <div className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
          Deals perdus
          <HelpTip title="Deals perdus">
            <p>Les prospects passés à « Perdu », groupés par raison. Alfred note la raison quand la marque l'écrit ; sinon, choisis-la ici.</p>
          </HelpTip>
        </div>
        <div className="mt-1.5 text-[26px] font-semibold leading-none tracking-tight tabular-nums text-foreground">{perdus.total}</div>
        <div className={cn("mt-1 text-[12px]", perdus.sansRaison > 0 ? "text-wait" : "text-muted-foreground")}>
          {perdus.total === 0 ? "Aucun deal perdu" : perdus.sansRaison > 0 ? `${perdus.sansRaison} sans raison notée` : "Toutes les raisons sont notées"}
        </div>
        {perdus.parRaison.length > 0 && (
          <div className="mt-4 flex flex-col gap-2.5">
            {perdus.parRaison.map((r) => (
              <div key={r.raison} className="text-[12px]">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-foreground">{r.raison}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {r.n}
                    {r.valeur > 0 && ` · ${formatEuro(r.valeur)}`}
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-panel">
                  <div className="h-full rounded-full bg-foreground/70" style={{ width: `${Math.max(6, Math.round((r.n / Math.max(1, perdus.total)) * 100))}%` }} />
                </div>
              </div>
            ))}
          </div>
        )}
        {aExpliquer.length > 0 && (
          <div className="mt-4 border-t border-border pt-3">
            <div className="mb-1.5 text-[12px] text-muted-foreground">À expliquer</div>
            <ul className="flex flex-col divide-y divide-border">
              {aExpliquer.slice(0, 5).map((p) => (
                <li key={p.id} className="flex items-center gap-2 py-1.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium text-foreground">{p.brand || "Marque"}</div>
                    {p.value && p.value !== "—" && <div className="truncate text-[11.5px] tabular-nums text-muted-foreground">{p.value}</div>}
                  </div>
                  <Picker
                    size="xs"
                    className="w-40 shrink-0"
                    ariaLabel={`Raison de la perte, ${p.brand || "marque"}`}
                    value=""
                    onChange={(v) => v && void noter(p.id, v as RaisonPerte)}
                    options={[{ value: "", label: "Choisir la raison" }, ...RAISONS_PERTE.map((r) => ({ value: r, label: r }))]}
                  />
                </li>
              ))}
            </ul>
            {aExpliquer.length > 5 && <div className="pt-1.5 text-[11.5px] text-muted-foreground">+ {aExpliquer.length - 5} autres</div>}
          </div>
        )}
      </section>
      {/* Avis des créateurs ce trimestre (lot 6) */}
      {avis.length > 0 && (
        <section className="rounded-2xl border border-border bg-surface p-5 lg:col-span-3">
          <div className="text-[13px] text-muted-foreground">
            Avis des créateurs ce trimestre · moyenne {String(Math.round((avis.reduce((s, a) => s + a.note, 0) / avis.length) * 10) / 10).replace(".", ",")} / 5 ({avis.length})
          </div>
          <div className="mt-2 flex flex-col gap-1 text-[12px]">
            {avis.map((a) => (
              <div key={a.name} className={cn("flex gap-2", a.note <= 3 && "text-dangertext")}>
                <span className="w-32 shrink-0 truncate font-medium">{titleCase(a.name)}</span>
                <span className="w-10 shrink-0 tabular-nums">{a.note}/5</span>
                <span className="min-w-0 flex-1 text-muted-foreground">{a.commentaire ?? ""}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {parNiche.length > 1 && (
        <section className="rounded-2xl border border-border bg-surface p-5 lg:col-span-3">
          <div className="text-[13px] text-muted-foreground">Niches qui rapportent le plus par créateur (12 mois) : recrute en priorité là où ça paie</div>
          <div className="mt-2 flex flex-wrap gap-2 text-[12px]">
            {parNiche.slice(0, 6).map((n) => (
              <span key={n.niche} className="rounded-full bg-panel px-3 py-1.5 tabular-nums text-foreground">
                {n.niche} · {formatEuro(n.parCreateur)} par créateur · {n.createurs} créateur{n.createurs > 1 ? "s" : ""}
              </span>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
