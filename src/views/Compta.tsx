import { PhoneMenu } from "@/components/ui/phone-bar";
import { loadAvoirs, type Avoir } from "@/lib/avoir";
import { EmptyState } from "@/components/ui/empty-state";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronDown, Settings2, X } from "@/components/icons";
import { useAppState, mergeAppStateKey, formatEuro, type AppState } from "@/lib/appState";
import { useCreators } from "@/lib/useCreators";
import { useLiveKey } from "@/lib/useLive";
import { getCache, setCache } from "@/lib/viewCache";
import { collabRateFor, commissionMap, contractRatesFrom, dealOriginOf, DEFAULT_COMMISSION, rateFor } from "@/lib/commission";
import {
  billingFor, cashModeFor, collabTake, comptaLines, comptePro, mandatesFrom, periodName, readDeclared, readSettings, readTvaReglees, recentDeclarations, socialRate, thresholdAlerts,
  type Billing, type CashMode, type ComptaCollab, type ComptaDetail, type ComptaInvoice, type ComptaSettings, type Declared, type DeclKind, type Payout,
  type PendingDeclaration, type RecentDeclaration,
} from "@/lib/compta";
import { loadComptaCollabs, loadComptaInvoices, setDeclared, setTvaReglee } from "@/lib/comptaDb";
import { ACTIVITIES, RATE_SOURCES, RATES_CHECKED, type Activity } from "@/lib/comptaRates";
import { PageHeaderRow } from "@/components/ui/page-header";
import { HelpTip } from "@/components/ui/help-tip";
import { CarteTotal } from "@/components/ui/carte-total";
import { GroupeChiffres, LigneChiffre } from "@/components/ui/lignes-chiffres";
import { useIsPhone } from "@/lib/iosUi";
import { StatusPill } from "@/components/ui/status-pill";
import { Overlay } from "@/components/mobile/ios-sheet";
import { toast } from "@/components/ui/toast";
import { haptic } from "@/lib/haptics";
import { fmtDay } from "@/lib/dates";
import { cn, titleCase } from "@/lib/utils";
import { CONCENTRATION_MAX, concentration, delaisParMarque, tresorerie90, type Tranche } from "@/lib/tresorerie";
import { acomptesDuDevis, lignesAcompte } from "@/lib/devisPlus";
import { totalsOf, type LineItem } from "@/lib/invoice";
import type { Emetteur, Versements } from "@/lib/comptaAnnee";
import { useStickyState } from "@/lib/useStickyState";
import { ComptaAnnee } from "@/components/compta-annee";
import { Tabs } from "@/components/ui/animated-tabs";
import { LoadingFigures, LoadingRows } from "@/components/ui/loading";

/**
 * Compta de l'agence (micro-entreprise), fondateurs seulement : ce qu'il devrait y avoir sur
 * le compte pro, ce qu'il faut mettre de côté (créateurs, URSSAF, TVA), ce qui est vraiment
 * disponible, et ce que l'agence prend sur chaque collab. Deuxième onglet, « L'année » : les
 * 12 mois, les seuils, ce qui est à vérifier et le dossier du comptable (compta-annee.tsx). Calculs : src/lib/compta.ts ;
 * taux et seuils officiels : src/lib/comptaRates.ts (sources dans docs/compta-micro.md).
 */

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const pct = (n: number) => `${String(Math.round(n * 100) / 100).replace(".", ",")} %`;

export function Compta() {
  const telephone = useIsPhone();
  const live = useLiveKey();
  const creators = useCreators();
  const { data: app } = useAppState<AppState>();
  const [avoirs, setAvoirs] = useState<Avoir[] | null>(null);
  const [invoices, setInvoices] = useState<ComptaInvoice[] | null>(() => getCache<ComptaInvoice[]>("comptaInvoices"));
  const [collabs, setCollabs] = useState<ComptaCollab[]>(() => getCache<ComptaCollab[]>("comptaCollabs") ?? []);
  const [error, setError] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Qui encaisse, changé ici ligne par ligne (même réglage que la fiche collab : blob `collabCashMode`).
  // `local` : choix déjà enregistrés mais pas encore relus, pour que les totaux suivent tout de suite.
  const [openId, setOpenId] = useState<string | null>(null);
  const [local, setLocal] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  // « C'est déclaré » enregistrés ou annulés ici, pas encore relus (null = annulé).
  const [localDecl, setLocalDecl] = useState<Record<string, Declared[string] | null>>({});
  const [declBusy, setDeclBusy] = useState<string | null>(null);
  const [onglet, setOnglet] = useStickyState<"maintenant" | "annee">("compta:onglet", ["maintenant", "annee"], "maintenant");
  // « TVA à vérifier » : factures notées réglées (ou annulées) ici, pas encore relues.
  const [localTva, setLocalTva] = useState<Record<string, boolean>>({});
  const [tvaBusy, setTvaBusy] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void loadAvoirs().then((a) => { if (alive) setAvoirs(a); });
    void Promise.all([loadComptaInvoices(), loadComptaCollabs()]).then(([inv, rows]) => {
      if (!alive) return;
      if (inv) {
        setInvoices(inv);
        setCache("comptaInvoices", inv);
        setError(false);
      } else setError(true);
      if (rows) {
        setCollabs(rows);
        setCache("comptaCollabs", rows);
      }
    });
    return () => {
      alive = false;
    };
  }, [live]);

  const rawSettings = app?.comptaSettings;
  const settings = useMemo(() => readSettings(rawSettings), [rawSettings]);
  // Nouveau blob relu : il porte déjà les déclarations faites ici.
  useEffect(() => {
    setLocalDecl({});
    setLocalTva({});
  }, [rawSettings]);
  const reglees = useMemo(() => {
    const out = readTvaReglees(rawSettings);
    for (const [id, on] of Object.entries(localTva)) {
      if (on) out.add(id);
      else out.delete(id);
    }
    return out;
  }, [rawSettings, localTva]);
  const declared = useMemo(() => {
    const out: Declared = { ...readDeclared(rawSettings) };
    for (const [key, v] of Object.entries(localDecl)) {
      if (v) out[key] = v;
      else delete out[key];
    }
    return out;
  }, [rawSettings, localDecl]);
  const computed = useMemo(() => {
    if (!invoices) return null;
    const details = (app?.invoiceDetails as Record<string, ComptaDetail>) ?? {};
    const modes = { ...((app?.collabCashMode as Record<string, string>) ?? {}), ...local };
    const mandates = mandatesFrom(app?.contractHistory);
    const roster = commissionMap(creators);
    const saved = (app?.creatorCommission as Record<string, number>) ?? {};
    const rateOf = (name: string | null) => rateFor(name, roster, saved, DEFAULT_COMMISSION);
    const contracts = contractRatesFrom(app?.contractHistory);
    const lines = comptaLines({ invoices, collabs, details, modes, mandates, rateOf, settings });
    const today = todayISO();
    const box = comptePro(lines, (app?.creatorPayouts as Record<string, Payout[]>) ?? {}, settings, today, declared, reglees);
    const takes = collabs
      .map((c) => {
        // Estimation sans facture : taux du contrat selon l'origine du deal (même règle que la fiche collab).
        const rate = collabRateFor(c.creator, dealOriginOf(c.id, app?.collabDealOrigin), contracts, roster, saved);
        return { c, billing: billingFor(c.id, modes, settings), t: collabTake(c, lines, rate, cashModeFor(c.id, c.creator, modes, mandates), settings) };
      })
      .filter((x) => x.t.commission > 0)
      .sort((a, b) => Number(a.t.received) - Number(b.t.received) || b.t.commission - a.t.commission);
    // Lot 2 (2026-12-01) : trésorerie à 90 jours, marque trop lourde, marques qui paient en retard.
    type QuoteLite = { id: string; ref?: string; brand?: string; status?: string; invoiceId?: string; items?: LineItem[]; franchise?: boolean; vatRate?: number; commissionRate?: number };
    const accepted = (((app?.quotes as QuoteLite[] | undefined) ?? []).filter((q) => q.status === "accepte" && !invoices.some((f) => f.id === q.invoiceId && f.status !== "annulee")))
      .map((q) => {
        // Reste à facturer : le devis, moins l'acompte déjà facturé.
        const t = totalsOf([...(q.items ?? []), ...lignesAcompte(acomptesDuDevis(q.id, invoices, details))], !!q.franchise, q.vatRate ?? 20, q.commissionRate ?? DEFAULT_COMMISSION);
        return { label: `${q.brand || "Devis"} ${q.ref ?? ""}`.trim(), ttc: t.ttc, owedCreator: t.reversal };
      });
    const tva = box.pending.filter((p) => p.kind === "tva").reduce((a, p) => a + p.amount, 0);
    const treso = tresorerie90({ lines, invoices, accepted, owedNow: box.aside.createurs, pending: box.pending, tvaAside: tva || box.aside.tva, today });
    const conc = concentration(lines, invoices, today);
    const alerts = [
      ...thresholdAlerts(box.caYear, settings),
      ...(conc && conc.share > CONCENTRATION_MAX
        ? [{ level: "wait" as const, text: `${conc.brand} pèse ${conc.share} % de ton chiffre des 12 derniers mois (${formatEuro(conc.ht)} HT sur ${formatEuro(conc.total)}). C'est beaucoup pour une seule marque : cherches-en 2 ou 3 du même niveau.` }]
        : []),
    ];
    const lents = delaisParMarque(invoices).filter((d) => d.retardMoyen > 0).slice(0, 6);
    return { lines, details, today, box, takes, alerts, modes, recent: recentDeclarations(declared, today), treso, lents };
  }, [invoices, collabs, app, creators, settings, local, declared, reglees]);

  if (!computed) {
    return error ? (
      <div className="rounded-[20px] bg-surface p-6 text-sm text-muted-foreground">Impossible de charger les factures.</div>
    ) : (
      <div className="flex flex-col gap-4"><LoadingFigures count={3} /><LoadingRows label="Chargement" /></div>
    );
  }
  const { lines, details, today, box, takes, alerts, modes, recent, treso, lents } = computed;

  // « C'est déclaré » / « Annuler » : affiché tout de suite, enregistré dans `comptaSettings`.
  const declare = async (kind: DeclKind, period: string, on: boolean) => {
    const key = `${kind}:${period}`;
    if (declBusy) return;
    haptic(on ? "succes" : "retrait");
    const at = new Date().toISOString();
    setDeclBusy(key);
    setLocalDecl((m) => ({ ...m, [key]: on ? { at } : null }));
    const ok = await setDeclared(kind, period, on, at);
    setDeclBusy(null);
    if (!ok) {
      setLocalDecl(({ [key]: _drop, ...rest }) => rest);
      haptic("erreur");
      toast("Erreur, réessaie");
    }
  };

  // « Réglée » / « Annuler » sur une facture de « TVA à vérifier » : la facture n'est pas modifiée.
  const reglerTva = async (id: string, on: boolean) => {
    if (tvaBusy) return;
    haptic(on ? "succes" : "retrait");
    setTvaBusy(id);
    setLocalTva((m) => ({ ...m, [id]: on }));
    const ok = await setTvaReglee(id, on);
    setTvaBusy(null);
    if (!ok) {
      setLocalTva(({ [id]: _drop, ...rest }) => rest);
      haptic("erreur");
      toast("Erreur, réessaie");
    }
  };

  const saveMode = async (collabId: string, value: string) => {
    if (savingId || modes[collabId] === value) return;
    setSavingId(collabId);
    setLocal((m) => ({ ...m, [collabId]: value }));
    const ok = await mergeAppStateKey("collabCashMode", { [collabId]: value });
    setSavingId(null);
    if (!ok) {
      setLocal(({ [collabId]: _drop, ...rest }) => rest);
      toast("Erreur, réessaie");
    }
  };
  // L'agence encaisse : garde le « au nom de » actuel ; le créateur encaisse : la question ne se pose pas.
  const setMode = (id: string, billing: Billing, next: CashMode) => void saveMode(id, next === "createur" ? "createur" : billing === "mandat" ? "mandat" : "agence");
  const setBilling = (id: string, next: Billing) => void saveMode(id, next === "mandat" ? "mandat" : "agence");
  const seg = (on: boolean) =>
    cn("h-9 flex-1 rounded-full px-3 text-[13px] font-medium transition-colors", on ? "bg-surface text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground");
  const aside = box.aside.createurs + box.aside.urssaf + box.aside.tva + box.aside.tvaHorsRegime;
  const onglets = <Tabs label="Compta" items={[{ value: "maintenant", label: "En ce moment" }, { value: "annee", label: "L'année" }]} value={onglet} onValueChange={(v) => setOnglet(v === "annee" ? "annee" : "maintenant")} />;

  if (onglet === "annee") {
    return (
      <div className="flex flex-col gap-5">
        {onglets}
        <ComptaAnnee
          lines={lines}
          invoices={invoices ?? []}
          avoirs={avoirs}
          details={details}
          payouts={(app?.creatorPayouts as Versements) ?? {}}
          settings={settings}
          reglees={reglees}
          emetteur={app?.invoiceIssuer as Emetteur}
          today={today}
          busyTva={tvaBusy}
          onTva={(id, on) => void reglerTva(id, on)}
        />
      </div>
    );
  }

  const aideDeCote = (
    <>
      <p>Créateurs : leur part des factures payées, pas encore versée.</p>
      <p>URSSAF : {pct(socialRate(settings))} du chiffre d'affaires des périodes pas encore déclarées ({box.openPeriods.map(periodName).join(", ") || "aucune"}), même si la date limite est passée : tant que tu n'as pas touché « C'est déclaré », c'est encore à payer. Le chiffre d'affaires, c'est ta commission quand le créateur encaisse ou que la facture est à son nom (mandat), mais TOUT le HT d'une facture émise au nom de l'agence : c'est pour ça que ce montant peut dépasser les cotisations de « Ce que je prends ».</p>
      <p>TVA encaissée, pas encore déclarée.</p>
      {box.aside.tvaHorsRegime > 0 && <p>TVA à vérifier : elle est sur des factures alors que l'agence n'en facture pas. Elle est en principe due à l'État. Voir « L'année ».</p>}
    </>
  );

  return (
    <div className="flex flex-col gap-5">
      {onglets}
      <PageHeaderRow>
        <PhoneMenu items={[{ key: "regler", label: "Régler", icon: Settings2, onClick: () => setSettingsOpen(true) }]} />
        <span className="ios-phone-hide text-[13px] text-muted-foreground">
          Encaissé en {new Date().getFullYear()} : <b className="font-medium text-foreground tabular-nums">{formatEuro(box.caYear)}</b>
        </span>
        <button type="button" onClick={() => setSettingsOpen(true)} className="ios-phone-hide flex h-10 items-center gap-1.5 rounded-full bg-field px-4 text-[13px] font-medium text-foreground transition-colors hover:bg-rowhover">
          <Settings2 className="h-4 w-4" /> Régler
        </button>
      </PageHeaderRow>

      {/* Téléphone : ce qu'on peut dépenser d'abord, puis d'où vient ce chiffre. */}
      {telephone && (
        <>
          <CarteTotal
            label="Vraiment disponible"
            aide={
              <HelpTip title="Vraiment disponible">
                <p>Ce qui est sur le compte pro, moins ce qu'il faut mettre de côté.</p>
                <p>Sur le compte pro : {formatEuro(box.encaisse)} arrivés (factures payées et commissions reçues), moins {formatEuro(box.verse)} versés aux créateurs. Une estimation : les autres dépenses de l'agence n'y sont pas.</p>
              </HelpTip>
            }
            valeur={formatEuro(box.dispo)}
            note={box.dispo < 0 ? undefined : "Ce que l'agence peut dépenser"}
            retard={box.dispo < 0 ? "Il manque de quoi tout mettre de côté" : undefined}
            blocs={[
              { label: "Sur le compte pro", valeur: formatEuro(box.solde) },
              { label: "À mettre de côté", valeur: formatEuro(aside) },
            ]}
          />
          <GroupeChiffres titre="À mettre de côté" aide={aideDeCote}>
            <LigneChiffre titre="Créateurs" detail="Leur part, pas encore versée" valeur={formatEuro(box.aside.createurs)} />
            <LigneChiffre titre="URSSAF" detail={`${pct(socialRate(settings))} de ${formatEuro(box.openCA)} encaissés`} valeur={formatEuro(box.aside.urssaf)} />
            {(box.aside.tva > 0 || box.tvaDeclared > 0) && <LigneChiffre titre="TVA à déclarer" detail={box.tvaDeclared > 0 ? `${formatEuro(box.tvaDeclared)} déjà déclarés cette année` : undefined} valeur={formatEuro(box.aside.tva)} />}
            {box.aside.tvaHorsRegime > 0 && <LigneChiffre titre="TVA à vérifier" valeur={<span className="text-wait">{formatEuro(box.aside.tvaHorsRegime)}</span>} onClick={() => setOnglet("annee")} />}
          </GroupeChiffres>
        </>
      )}

      {/* Ordinateur, le compte pro. Lu comme un calcul : sur le compte − à mettre de côté = vraiment disponible */}
      <section className="grid grid-cols-1 gap-x-4 gap-y-5 rounded-[20px] bg-surface p-5 max-md:hidden sm:p-6 md:grid-cols-[1fr_auto_1fr_auto_1fr]">
        <div className="px-1 py-1">
          <div className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
            Sur le compte pro
            <HelpTip title="Sur le compte pro">
              <p>Ce qui est arrivé sur le compte de l'agence ({formatEuro(box.encaisse)} : factures payées à l'agence et commissions reçues) moins ce qui a été versé aux créateurs ({formatEuro(box.verse)}).</p>
              <p>Une estimation : les autres dépenses de l'agence n'y sont pas.</p>
            </HelpTip>
          </div>
          <div className="mt-1.5 text-[26px] font-extralight leading-none tracking-[-0.03em] tabular-nums text-foreground sm:text-[36px]">{formatEuro(box.solde)}</div>
        </div>
        <Op>−</Op>
        <div className="px-1 py-1">
          <div className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
            À mettre de côté
            <HelpTip title="À mettre de côté">{aideDeCote}</HelpTip>
          </div>
          <div className="mt-1.5 text-[26px] font-extralight leading-none tracking-[-0.03em] tabular-nums text-foreground sm:text-[36px]">{formatEuro(aside)}</div>
          <div className="mt-2 flex flex-col gap-0.5 text-[12px] tabular-nums text-muted-foreground">
            <span>Créateurs {formatEuro(box.aside.createurs)}</span>
            <span>URSSAF {formatEuro(box.aside.urssaf)} · {pct(socialRate(settings))} de {formatEuro(box.openCA)} encaissés</span>
            {box.aside.tva > 0 && <span>TVA {formatEuro(box.aside.tva)} à déclarer</span>}
            {box.aside.tvaHorsRegime > 0 && (
              <button type="button" onClick={() => setOnglet("annee")} className="text-left text-wait underline-offset-2 hover:underline">TVA à vérifier {formatEuro(box.aside.tvaHorsRegime)}</button>
            )}
            {box.tvaDeclared > 0 && <span className="text-faint">TVA déjà déclarée cette année : {formatEuro(box.tvaDeclared)}</span>}
          </div>
        </div>
        <Op>=</Op>
        <div className="px-1 py-1">
          <div className="text-[13px] font-medium text-foreground">Vraiment disponible</div>
          <div className={cn("mt-1.5 text-[26px] font-medium leading-none tracking-[-0.03em] tabular-nums sm:text-[36px]", box.dispo < 0 ? "text-dangertext" : "text-foreground")}>{formatEuro(box.dispo)}</div>
          <div className="mt-2 text-[12px] text-muted-foreground">{box.dispo < 0 ? "Il manque de quoi tout mettre de côté" : "Ce que l'agence peut dépenser"}</div>
        </div>
      </section>

      {/* À surveiller : les alertes et l'avis sur les réglages, en lignes discrètes sous les chiffres */}
      {(alerts.length > 0 || !settings.saved) && (
        <section className="flex flex-col gap-2">
          <h3 className="px-1 text-[15px] font-medium text-foreground">À surveiller</h3>
          <div className="lignes overflow-hidden rounded-[20px] bg-surface">
            {alerts.map((a) => (
              <div key={a.text} className="flex items-start gap-3 border-b border-border px-4 py-3 text-[13px] leading-snug text-foreground last:border-0">
                <span aria-hidden className={cn(a.level !== "late" && a.level !== "wait" && "iphone:hidden", "mt-[5px] h-2 w-2 shrink-0 rounded-full", a.level === "late" ? "bg-danger" : a.level === "wait" ? "bg-wait" : "bg-faint")} />
                <span className="min-w-0 flex-1">{a.text}</span>
              </div>
            ))}
            {!settings.saved && (
              <div className="flex items-center gap-3 border-b border-border px-4 py-3 text-[13px] text-muted-foreground last:border-0">
                <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-faint iphone:hidden" />
                <span className="min-w-0 flex-1">
                  Réglages par défaut : {pct(socialRate(settings))} de cotisations URSSAF, pas de TVA sur tes factures. Vérifie-les une fois.
                </span>
                <button type="button" onClick={() => setSettingsOpen(true)} className="shrink-0 font-medium text-primary hover:underline">
                  Confirmer
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      <Declarations pending={box.pending} recent={recent} settings={settings} busy={declBusy} onDeclare={(kind, period, on) => void declare(kind, period, on)} />

      <TresorerieSection tranches={treso} />
      {lents.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="px-1 text-[15px] font-medium text-foreground">Marques qui paient en retard</h3>
          <div className="lignes overflow-hidden rounded-[20px] bg-surface">
            {lents.map((d, i) => (
              <div key={d.brand} className={cn("flex items-center gap-3 px-4 py-3 text-[13px]", i > 0 && "border-t border-border")}>
                <span className="min-w-0 flex-1 truncate font-medium text-foreground">{d.brand}</span>
                <span className="tabular-nums text-muted-foreground max-sm:hidden">{d.factures} facture{d.factures > 1 ? "s" : ""}</span>
                <span className={cn("shrink-0 text-right tabular-nums sm:w-40", d.retardMoyen >= 15 ? "text-dangertext" : "text-wait")}>
                  {d.retardMoyen} j de retard<span className="max-sm:hidden"> en moyenne</span>
                </span>
              </div>
            ))}
            <div className="border-t border-border px-4 py-2.5 text-[12px] text-muted-foreground">
              Au-delà de 15 jours de retard en moyenne : demande un acompte de 50 % au prochain devis (champ « Acompte à la signature »).
            </div>
          </div>
        </section>
      )}

      {/* Ce que je prends */}
      <section className="flex flex-col gap-2">
        <h3 className="flex items-center gap-1.5 px-1 text-[15px] font-medium text-foreground">
          Ce que je prends
          <HelpTip title="Ce que je prends">
            <p>Par collab : ta commission HT, les cotisations URSSAF ({pct(socialRate(settings))}) et le net. Sans facture reliée, la commission est estimée sur le cachet.</p>
            <p>Touche une ligne pour changer qui encaisse et au nom de qui la facture est faite.</p>
          </HelpTip>
        </h3>
        {takes.length === 0 ? (
          <EmptyState title="Aucune" />
        ) : (
          <div className="lignes overflow-hidden rounded-[20px] bg-surface">
            {takes.map(({ c, t, billing }) => {
              const open = openId === c.id;
              const saving = savingId === c.id;
              return (
                <div key={c.id} className="border-b border-border last:border-0">
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpenId(open ? null : c.id)}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-rowhover"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14px] font-medium text-foreground">{c.brand}{c.creator ? ` × ${titleCase(c.creator).split(" ")[0]}` : ""}</div>
                      <div className="truncate text-[12px] text-muted-foreground">
                        <span className="max-sm:hidden">{t.mode === "agence" ? (billing === "mandat" ? "Agence encaisse, au nom du créateur" : "Agence encaisse") : "Créateur encaisse"} · </span>{t.received ? "Encaissé" : t.commissionToBill ? "Commission à facturer" : "À recevoir"}{t.estimated ? " · estimé" : ""}
                      </div>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <div className="text-[14px] font-medium text-foreground">{formatEuro(t.net)}</div>
                      <div className="text-[12px] text-faint max-sm:hidden">{formatEuro(t.commission)} de commission − {formatEuro(t.social)} d'URSSAF</div>
                    </div>
                    <ChevronDown className={cn("h-4 w-4 shrink-0 text-faint transition-transform", open && "rotate-180")} />
                  </button>
                  {open && (
                    <div className="flex flex-col gap-2 px-4 pb-4">
                      <p className="text-[12px] tabular-nums text-muted-foreground sm:hidden">{formatEuro(t.commission)} de commission − {formatEuro(t.social)} d'URSSAF</p>
                      <div role="group" aria-label="Qui encaisse" className="flex rounded-full bg-field p-0.5">
                        <button type="button" aria-pressed={t.mode === "agence"} disabled={saving} onClick={() => setMode(c.id, billing, "agence")} className={seg(t.mode === "agence")}>Agence encaisse</button>
                        <button type="button" aria-pressed={t.mode === "createur"} disabled={saving} onClick={() => setMode(c.id, billing, "createur")} className={seg(t.mode === "createur")}>Créateur encaisse</button>
                      </div>
                      {t.mode === "agence" && (
                        <div role="group" aria-label="Facture à la marque" className="flex rounded-full bg-field p-0.5">
                          <button type="button" aria-pressed={billing === "agence"} disabled={saving} onClick={() => setBilling(c.id, "agence")} className={seg(billing === "agence")}>Au nom de l'agence</button>
                          <button type="button" aria-pressed={billing === "mandat"} disabled={saving} onClick={() => setBilling(c.id, "mandat")} className={seg(billing === "mandat")}>Au nom du créateur</button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {settingsOpen && <SettingsSheet settings={settings} onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}

/**
 * « À déclarer » : chaque période pas encore déclarée, écrite en clair avec ses montants et sa
 * date limite, et le bouton « C'est déclaré » une fois la période terminée. Dessous, les
 * déclarations des 30 derniers jours, pour annuler un geste fait par erreur.
 */
function Declarations({ pending, recent, settings, busy, onDeclare }: {
  pending: PendingDeclaration[];
  recent: RecentDeclaration[];
  settings: ComptaSettings;
  busy: string | null;
  onDeclare: (kind: DeclKind, period: string, on: boolean) => void;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="flex items-center gap-1.5 px-1 text-[15px] font-medium text-foreground">
        À déclarer
        <HelpTip title="À déclarer">
          <p>URSSAF : tu déclares ton chiffre d'affaires {settings.declaration === "mois" ? "chaque mois" : "chaque trimestre"} et tu paies les cotisations au plus tard à la fin du mois qui suit. Une fois fait sur le site de l'URSSAF, touche « C'est déclaré » : le montant sort de « À mettre de côté ».</p>
          <p>Touche « C'est déclaré » une fois payé. L'Accueil te le rappelle 7 jours avant.</p>
          {settings.vatRegime === "assujetti" && <p>TVA : la date dépend de ton régime. L'app ne le connaît pas.</p>}
        </HelpTip>
      </h3>
      {pending.length === 0 && recent.length === 0 ? (
        <EmptyState title="Aucune" />
      ) : (
        <div className="lignes overflow-hidden rounded-[20px] bg-surface">
          {pending.map((d) => {
            // Bouton plein quand c'est urgent (date limite sous 7 jours ou passée), gris sinon.
            const urgent = d.late || (d.daysLeft != null && d.daysLeft <= 7);
            return (
              <div key={`${d.kind}:${d.period}`} className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-0">
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="min-w-0 text-[14px] font-medium leading-snug text-foreground">{d.title}</span>
                    {d.late && <StatusPill tone="late" size="xs">En retard</StatusPill>}
                  </div>
                  <div className="mt-0.5 text-[12px] leading-snug tabular-nums text-muted-foreground">
                    {d.kind === "urssaf" && d.deadline
                      ? `${formatEuro(d.ca)} de chiffre d'affaires · ${formatEuro(d.amount)} de cotisations · à déclarer avant le ${fmtDay(d.deadline)}`
                      : `${formatEuro(d.amount)} de TVA encaissée · date selon ton régime de TVA`}
                  </div>
                </div>
                {d.ended ? (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => onDeclare(d.kind, d.period, true)}
                    className={cn(
                      "h-11 shrink-0 whitespace-nowrap rounded-full px-4 text-[13px] font-medium transition-colors disabled:opacity-50",
                      urgent ? "bg-primary text-primary-foreground hover:opacity-90" : "bg-field text-foreground hover:bg-rowhover",
                    )}
                  >
                    C'est déclaré
                  </button>
                ) : (
                  <span className="shrink-0 text-[12px] text-faint">En cours</span>
                )}
              </div>
            );
          })}
          {recent.map((r) => (
            <div key={`fait:${r.kind}:${r.period}`} className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-0">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[14px] font-medium text-muted-foreground">{r.title}</div>
                <div className="mt-0.5 text-[12px] text-faint">Déclaré le {fmtDay(r.at)}{r.by ? ` · ${r.by}` : ""}</div>
              </div>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => onDeclare(r.kind, r.period, false)}
                className="h-11 shrink-0 rounded-full px-4 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground disabled:opacity-50"
              >
                Annuler
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** Signe du calcul entre deux chiffres (− ou =), seulement sur grand écran. */
function Op({ children }: { children: ReactNode }) {
  return (
    <div aria-hidden className="hidden items-center self-center text-[28px] font-extralight leading-none text-faint md:flex">
      {children}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="text-[12px] font-medium text-muted-foreground">{label}</div>
      {children}
    </div>
  );
}

function SettingsSheet({ settings, onClose }: { settings: ComptaSettings; onClose: () => void }) {
  const [s, setS] = useState<ComptaSettings>(settings);
  const [rateText, setRateText] = useState(String(settings.urssafRate).replace(".", ","));
  const [busy, setBusy] = useState(false);
  const pickActivity = (a: Activity) => {
    const base = ACTIVITIES[a];
    setS((x) => ({ ...x, activity: a, urssafRate: base.urssaf, cfpRate: base.cfp, vlRate: base.vl }));
    setRateText(String(base.urssaf).replace(".", ","));
  };
  const save = async () => {
    const rate = Number(rateText.replace(",", "."));
    if (!(rate > 0 && rate < 100)) return toast("Taux URSSAF invalide");
    setBusy(true);
    // Fusion, pas réécriture : les « C'est déclaré » rangés dans la même clé restent.
    const ok = await mergeAppStateKey("comptaSettings", { ...s, urssafRate: rate, saved: true });
    setBusy(false);
    if (!ok) return toast("Erreur, réessaie");
    toast("Réglages enregistrés ✓");
    onClose();
  };
  const seg = (on: boolean) => cn("min-h-11 flex-1 rounded-full px-3 text-[13px] font-medium transition-colors", on ? "bg-surface text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground");
  return (
    <Overlay className="fixed inset-0 z-[100] flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onClose={onClose} label="Réglages de la compta">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-[24px] bg-surface p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] shadow-xl sm:rounded-[20px]" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <div className="text-[16px] font-medium text-foreground">Réglages de la compta</div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="grid h-11 w-11 place-items-center rounded-full bg-field text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="flex flex-col gap-4">
          <Row label="Activité déclarée à l'URSSAF">
            <div role="group" aria-label="Activité" className="flex flex-col gap-1 rounded-[20px] bg-field p-1 sm:flex-row">
              {(Object.keys(ACTIVITIES) as Activity[]).map((a) => (
                <button key={a} type="button" aria-pressed={s.activity === a} onClick={() => pickActivity(a)} className={seg(s.activity === a)}>
                  {ACTIVITIES[a].label} · {pct(ACTIVITIES[a].urssaf)}
                </button>
              ))}
            </div>
          </Row>
          <Row label="Taux de cotisations (%)">
            <input value={rateText} onChange={(e) => setRateText(e.target.value)} inputMode="decimal" className="h-11 rounded-xl border border-border bg-field px-3 text-[16px] tabular-nums text-foreground outline-none focus:border-primary" />
            <span className="text-[11px] text-faint">+ formation professionnelle {pct(s.cfpRate)}</span>
          </Row>
          <Row label="Versement libératoire de l'impôt">
            <div role="group" className="flex rounded-full bg-field p-0.5">
              <button type="button" aria-pressed={!s.vl} onClick={() => setS((x) => ({ ...x, vl: false }))} className={seg(!s.vl)}>Non</button>
              <button type="button" aria-pressed={s.vl} onClick={() => setS((x) => ({ ...x, vl: true }))} className={seg(s.vl)}>Oui · {pct(s.vlRate)}</button>
            </div>
          </Row>
          <Row label="TVA">
            <div role="group" className="flex rounded-full bg-field p-0.5">
              <button type="button" aria-pressed={s.vatRegime === "franchise"} onClick={() => setS((x) => ({ ...x, vatRegime: "franchise" }))} className={seg(s.vatRegime === "franchise")}>Franchise (293 B)</button>
              <button type="button" aria-pressed={s.vatRegime === "assujetti"} onClick={() => setS((x) => ({ ...x, vatRegime: "assujetti" }))} className={seg(s.vatRegime === "assujetti")}>TVA {s.vatRate} %</button>
            </div>
          </Row>
          <Row label="Déclaration URSSAF">
            <div role="group" className="flex rounded-full bg-field p-0.5">
              <button type="button" aria-pressed={s.declaration === "mois"} onClick={() => setS((x) => ({ ...x, declaration: "mois" }))} className={seg(s.declaration === "mois")}>Chaque mois</button>
              <button type="button" aria-pressed={s.declaration === "trimestre"} onClick={() => setS((x) => ({ ...x, declaration: "trimestre" }))} className={seg(s.declaration === "trimestre")}>Chaque trimestre</button>
            </div>
          </Row>
          <Row label="Nouvelle collab : qui encaisse">
            <div role="group" className="flex flex-col gap-1 rounded-[20px] bg-field p-1 sm:flex-row">
              <button type="button" aria-pressed={s.encaissement === "createur"} onClick={() => setS((x) => ({ ...x, encaissement: "createur" }))} className={seg(s.encaissement === "createur")}>Le créateur</button>
              <button type="button" aria-pressed={s.encaissement === "agence"} onClick={() => setS((x) => ({ ...x, encaissement: "agence" }))} className={seg(s.encaissement === "agence")}>L'agence</button>
            </div>
            <span className="text-[11px] leading-snug text-faint">Le créateur : la marque le paie, puis il te paie ta commission. Pour les nouvelles collabs seulement.</span>
          </Row>
          <Row label="Factures aux marques, par défaut">
            <div role="group" className="flex flex-col gap-1 rounded-[20px] bg-field p-1 sm:flex-row">
              <button type="button" aria-pressed={s.facturation === "agence"} onClick={() => setS((x) => ({ ...x, facturation: "agence" }))} className={seg(s.facturation === "agence")}>Au nom de l'agence</button>
              <button type="button" aria-pressed={s.facturation === "mandat"} onClick={() => setS((x) => ({ ...x, facturation: "mandat" }))} className={seg(s.facturation === "mandat")}>Au nom du créateur</button>
            </div>
            <span className="text-[11px] leading-snug text-faint">Au nom de l'agence : tout compte dans ton chiffre d'affaires. Au nom du créateur : seulement ta commission.</span>
          </Row>
          <div className="rounded-xl bg-panel px-3 py-2.5 text-[11px] leading-relaxed text-muted-foreground">
            Taux officiels vérifiés le {fmtDay(RATES_CHECKED)} :
            {RATE_SOURCES.map((src) => (
              <a key={src.url} href={src.url} target="_blank" rel="noreferrer" className="block underline underline-offset-2 hover:text-foreground">{src.label}</a>
            ))}
          </div>
          <button type="button" onClick={() => void save()} disabled={busy} className="h-12 rounded-full bg-primary text-[15px] font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50">Enregistrer</button>
        </div>
      </div>
    </Overlay>
  );
}


/** Trésorerie à 90 jours (lot 2, 2026-12-01) : entrées et sorties par tranche de 30 jours (src/lib/tresorerie.ts). */
function TresorerieSection({ tranches }: { tranches: Tranche[] }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!tranches.some((t) => t.in || t.out)) return null;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="flex items-center gap-1.5 px-1 text-[15px] font-medium text-foreground">
        Trésorerie à 90 jours
        <HelpTip title="Trésorerie à 90 jours">
          <p>Ce qui rentre : les factures pas encore payées, et les devis acceptés (en gris).</p>
          <p>Ce qui sort : les créateurs, l'URSSAF et la TVA. Les autres dépenses n'y sont pas.</p>
        </HelpTip>
      </h3>
      <div className="grid grid-cols-1 gap-x-4 gap-y-5 rounded-[20px] bg-surface p-5 sm:p-6 md:grid-cols-3">
        {tranches.map((t, i) => (
          <button key={t.label} type="button" onClick={() => setOpen(open === i ? null : i)} className="-m-2 flex flex-col rounded-[20px] p-3 text-left transition-colors hover:bg-rowhover">
            <span className="text-[13px] text-muted-foreground">{t.label}</span>
            <span className={cn("mt-1.5 text-[26px] font-extralight leading-none tracking-[-0.03em] tabular-nums sm:text-[36px]", t.net < 0 ? "text-dangertext" : "text-foreground")}>
              {t.net > 0 ? "+" : ""}
              {formatEuro(t.net)}
            </span>
            <span className="mt-2 text-[12px] tabular-nums text-muted-foreground">
              Entrées {formatEuro(t.in)} · Sorties {formatEuro(t.out)}
            </span>
          </button>
        ))}
      </div>
      {open !== null && (
        <div className="grid grid-cols-1 gap-3 rounded-[20px] bg-surface p-4 text-[13px] md:grid-cols-2">
          {(["entrees", "sorties"] as const).map((k) => (
            <div key={k}>
              <div className="mb-1.5 font-medium text-foreground">{k === "entrees" ? "Entrées" : "Sorties"} · {tranches[open].label.toLowerCase()}</div>
              {tranches[open][k].length === 0 ? (
                <div className="text-muted-foreground">Rien.</div>
              ) : (
                tranches[open][k].map((m, j) => (
                  <div key={j} className={cn("flex items-center justify-between gap-3 py-1", !m.sure && "text-muted-foreground")}>
                    <span className="min-w-0 truncate">
                      {m.label}
                      {m.day ? <span className="text-faint"> · {fmtDay(m.day)}</span> : null}
                    </span>
                    <span className="shrink-0 tabular-nums">{formatEuro(m.amount)}</span>
                  </div>
                ))
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
