import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Trash2, Check, Wallet, ChevronDown } from "@/components/icons";
import { StatsBento } from "@/components/ui/stats-bento";
import { StatusPill } from "@/components/ui/status-pill";
import { TONE_PILL } from "@/lib/statusTone";
import { supabase } from "@/lib/supabase";
import { useAppState, mergeAppStateKey, getAppState, invalidateAppState, parseAmount, formatEuro, type AppState } from "@/lib/appState";
import { useCreators } from "@/lib/useCreators";
import { commissionMap, DEFAULT_COMMISSION } from "@/lib/commission";
import { cents } from "@/lib/invoice";
import type { ComptaDetail } from "@/lib/compta";
import { collabIdMissing } from "@/lib/collabLinks";
import { openCollab } from "@/lib/collabLinksDb";
import { autoVersement } from "@/lib/collabAutoDb";
import { notifyCreator } from "@/lib/push";
import { marquesDuVersement, objetMarques } from "@/lib/argentPush";
import { partyBrand } from "@/lib/brandRecord";
import { activeRosterNames, noteCourte, owesMoney, overpaid, reversementRows, reversementTotals, type Payout, type PayoutsMap, type RevInvoice, type RevRow } from "@/lib/reversements";
import { titleCase } from "@/lib/utils";
import { CreatorAvatar } from "@/components/ui/creator-avatar";
import { useLiveKey } from "@/lib/useLive";
import { getCache, setCache } from "@/lib/viewCache";
import { ConfirmDialog } from "@/components/ui/action-menu";
import { toast } from "@/components/ui/toast";
import { DateInput } from "@/components/ui/date-range-picker";
import { fmtDayAny } from "@/lib/dates";
import { HelpTip } from "@/components/ui/help-tip";
import { cn } from "@/lib/utils";
import { estMiseEnPageIphone } from "@/lib/appNative";
import { LoadingRows } from "@/components/ui/loading";
import { TitreChamp } from "@/components/ui/titre-champ";

/** Valeurs vides stables : un `{}` neuf à chaque rendu relancerait le calcul des reversements. */
const SANS_TAUX: Record<string, number> = {};
const SANS_REVERSEMENT: PayoutsMap = {};

/**
 * Suivi des reversements créateurs : combien l'agence doit à chaque créateur
 * (CA encaissé − commission), combien a déjà été payé, et le reste dû.
 * Les paiements sont stockés dans le blob agence `creatorPayouts`.
 */

type Inv = RevInvoice & { collab_id?: string | null };
let _uid = 0;
const uid = () => `pay${Date.now().toString(36)}${(_uid += 1)}`;
// Date LOCALE (toISOString = UTC → la veille entre minuit et 2 h en France)
const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function Reversements() {
  const [invoices, setInvoices] = useState<Inv[] | null>(() => getCache<Inv[]>("revInvoices"));
  const [error, setError] = useState(false);
  const live = useLiveKey();
  const { data: app } = useAppState<AppState>();
  const creators = useCreators();
  const [localPayouts, setLocalPayouts] = useState<PayoutsMap | null>(null);

  const commissions = (app?.creatorCommission as Record<string, number>) ?? SANS_TAUX;
  const payoutsMap: PayoutsMap = localPayouts ?? ((app?.creatorPayouts as PayoutsMap) ?? SANS_REVERSEMENT);
  // Le blob live a changé (autre poste, realtime) : il redevient la source de vérité
  const livePayouts = app?.creatorPayouts;
  useEffect(() => {
    setLocalPayouts(null);
  }, [livePayouts]);

  useEffect(() => {
    let alive = true;
    // Collab de la facture (mode d'encaissement, page Compta) ; sans la colonne : sans elle.
    const load = async () => {
      // Détail par facture (marque, numéro, date de paiement) ; colonne manquante : sans lui.
      const full = await supabase.from("invoices").select("id,amount,status,creator,collab_id,party,ref,date,paid_at");
      if (!full.error) return full;
      const withLink = await supabase.from("invoices").select("id,amount,status,creator,collab_id");
      return withLink.error && collabIdMissing(withLink.error) ? supabase.from("invoices").select("id,amount,status,creator") : withLink;
    };
    void load()
      .then(({ data, error }) => {
        if (!alive) return;
        // Échec d'un rafraîchissement : on garde la liste déjà affichée (pas de vidage)
        if (error) {
          setError(true);
          return;
        }
        const next = (data as Inv[]) ?? [];
        setCache("revInvoices", next);
        setInvoices(next);
        setError(false); // un chargement réussi efface l'erreur précédente
      });
    return () => {
      alive = false;
    };
  }, [live]);

  // Calcul au centime, partagé avec Facturation et les gains du créateur (src/lib/reversements.ts).
  const rows: RevRow[] = useMemo(() => {
    if (!invoices) return [];
    const details = (app?.invoiceDetails as Record<string, ComptaDetail>) ?? {};
    return reversementRows({
      invoices,
      details,
      payouts: payoutsMap,
      rosterRates: commissionMap(creators),
      savedRates: commissions,
      defaultRate: DEFAULT_COMMISSION,
      // Marque qui paie le créateur, facture de commission : rien à reverser (page Compta).
      collabModes: (app?.collabCashMode as Record<string, string>) ?? {},
      contractHistory: app?.contractHistory,
      // Repère les anciens créateurs (sortis du roster) : leur argent reste dû et compté.
      activeNames: activeRosterNames(creators),
    });
  }, [invoices, commissions, payoutsMap, creators, app]);

  // Mêmes totaux que l'outil `reversements` d'Alfred (_shared/reversements.ts).
  const totals = reversementTotals(rows);

  // Relit FRAIS le blob et ne fusionne QUE les entrées modifiées (paiements = argent :
  // deux postes ne doivent jamais s'écraser). Renvoie le booléen d'écriture.
  const mutatePayouts = async (change: (fresh: PayoutsMap) => PayoutsMap): Promise<boolean> => {
    let ok = false;
    let next: PayoutsMap = {};
    try {
      invalidateAppState();
      const fresh = ((await getAppState())["creatorPayouts"] as PayoutsMap) ?? {};
      const part = change(fresh);
      next = { ...fresh, ...part };
      // N'envoie QUE les entrées de ce créateur (fusion côté base, sous verrou).
      ok = Object.keys(part).length > 0 && (await mergeAppStateKey("creatorPayouts", part));
    } catch {
      ok = false;
    }
    // État local appliqué SEULEMENT après écriture réussie (argent : pas d'affichage fantôme)
    if (ok) setLocalPayouts(next);
    else toast("Erreur, réessaie");
    return ok;
  };

  const [openFor, setOpenFor] = useState<string | null>(null);
  const [amt, setAmt] = useState("");
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState("");
  const [pendingDel, setPendingDel] = useState<null | { message: string; run: () => void }>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // garde synchrone contre le double clic (pas de paiement en double)
  // Détail ouvert par créateur, et notes de virement lues en entier (le reste est replié).
  const [ouverts, setOuverts] = useState<Set<string>>(() => new Set());
  const [notesOuvertes, setNotesOuvertes] = useState<Set<string>>(() => new Set());
  const bascule = (set: React.Dispatch<React.SetStateAction<Set<string>>>, id: string) =>
    set((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const openAdd = (creator: string, reste: number) => {
    setOpenFor(creator);
    setAmt(reste > 0 ? String(cents(reste)) : "");
    setDate(todayISO());
    setNote("");
  };
  const submitPayout = async (r: RevRow) => {
    if (busyRef.current) return;
    const n = cents(parseAmount(amt));
    if (!(n > 0)) {
      toast("Montant invalide");
      return;
    }
    const entry: Payout = { id: uid(), date: date || todayISO(), amount: n, note: note.trim() || undefined };
    busyRef.current = true;
    setBusy(true);
    try {
      const ok = await mutatePayouts((fresh) => ({ [r.writeKey]: [entry, ...(fresh[r.writeKey] ?? [])] }));
      // Échec : le formulaire reste ouvert (saisie conservée)
      if (ok) {
        setOpenFor(null);
        toast("Paiement enregistré ✓");
        // Le créateur est prévenu que sa part est versée (constat W15) : la marque des factures que
        // ce versement couvre, jamais le montant. Après l'écriture réussie ; jamais sur un retrait.
        // Aucune marque couverte : pas de texte en français, le serveur met son texte de secours
        // dans la langue du créateur, sous le titre « Versement envoyé ».
        const marques = marquesDuVersement(r.lines, r.reverse, n);
        const objet = objetMarques(marques);
        const collab = r.lines.find((l) => l.collabId && partyBrand(l.brand) === marques[0])?.collabId ?? undefined;
        notifyCreator("payout", r.creator, objet ? `Ta part pour ${objet} est versée` : "", collab, objet || undefined);
        // Factures que ce versement solde : leur collab atteint « Créateur payé » (jamais bloquant).
        void autoVersement({
          createur: r.creator,
          lignes: r.lines.map((l) => ({ id: l.id, collabId: l.collabId, paidOn: l.paidOn, du: l.du, party: l.brand })),
          dejaVerse: r.reverse,
          montant: n,
        }).then((msgs) => msgs.forEach((m) => toast(m)));
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  const removePayout = async (r: RevRow, id: string) => {
    // Retire le versement de la graphie du nom qui le contient (relue fraîche).
    const ok = await mutatePayouts((fresh) =>
      Object.fromEntries(
        r.keys.filter((k) => (fresh[k] ?? []).some((p) => p.id === id)).map((k) => [k, (fresh[k] ?? []).filter((p) => p.id !== id)]),
      ),
    );
    if (ok) toast("Paiement supprimé");
  };

  // Erreur affichée seulement s'il n'y a rien à montrer (sinon on garde les données en place)
  if (error && !invoices)
    return (
      <div className="rounded-[24px] bg-surface p-6 text-sm text-muted-foreground">
        Impossible de charger les reversements.
      </div>
    );
  if (!invoices)
    return (
      <LoadingRows label="Chargement" />
    );

  // En tête ce qui demande une action (reste dû, ou trop versé à vérifier) ; les créateurs
  // à jour sont repliés, une ligne chacun, le détail au clic.
  const aPayer = rows.filter((r) => owesMoney(r) || overpaid(r));
  const aJour = rows.filter((r) => !owesMoney(r) && !overpaid(r));
  const photoOf = (name: string) => creators.find((c) => c.name.trim().toLowerCase() === name.trim().toLowerCase())?.photo_url ?? null;

  const formulaire = (r: RevRow) => (
    <div className="mt-3 grid grid-cols-[2fr_3fr] items-end gap-x-2 gap-y-3 rounded-xl border border-border bg-panel p-3 sm:flex sm:flex-wrap sm:gap-2">
      <label className="flex min-w-0 flex-1 flex-col gap-1 sm:min-w-[110px]">
        <span className="text-[11px] font-medium text-muted-foreground"><TitreChamp>Montant (€)</TitreChamp></span>
        <input type="number" value={amt} onChange={(e) => setAmt(e.target.value)} className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary" />
      </label>
      <label className="flex min-w-0 flex-1 flex-col gap-1 sm:min-w-[130px]">
        <span className="text-[11px] font-medium text-muted-foreground"><TitreChamp>Date</TitreChamp></span>
        <DateInput value={date} onChange={setDate} className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary" />
      </label>
      <label className="flex min-w-0 flex-[2] flex-col gap-1 max-sm:col-span-2 sm:min-w-[150px]">
        <span className="text-[11px] font-medium text-muted-foreground"><TitreChamp>Note (optionnel)</TitreChamp></span>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Virement, espèces…" className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary" />
      </label>
      <button type="button" onClick={() => submitPayout(r)} disabled={busy} className="h-[38px] shrink-0 rounded-full bg-primary px-4 text-[12px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60">
        {busy ? "Enregistrement…" : "Enregistrer"}
      </button>
      <button type="button" onClick={() => setOpenFor(null)} className="h-[38px] shrink-0 rounded-lg border border-border px-3 text-[12px] font-semibold text-muted-foreground transition-colors hover:bg-rowhover">
        Annuler
      </button>
    </div>
  );

  // Le détail d'un créateur : le calcul en une ligne, les factures, puis les virements.
  const detail = (r: RevRow, factures: RevRow["lines"], titreFactures: string) => (
    <div className="mt-4 space-y-4 border-t border-border pt-4">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        <Chiffre label="Payé par les marques (HT)" value={formatEuro(r.ht)}>
          {/* Le calcul tombe juste : HT − commission = part créateur ; la TVA va à l'État. */}
          {r.encaisse - r.ht > 0.004 && (
            <HelpTip title="Et la TVA ?">
              Reçu {formatEuro(r.encaisse)} TTC, dont {formatEuro(r.encaisse - r.ht)} de TVA pour l'État, pas pour le créateur.
            </HelpTip>
          )}
        </Chiffre>
        <Chiffre label={`Commission TTP (${r.rate} %)`} value={formatEuro(r.commission)} />
        <Chiffre label="Part créateur" value={formatEuro(r.du)} />
        <Chiffre label="Déjà reversé" value={formatEuro(r.reverse)} />
      </dl>

      {factures.length > 0 && (
        <Bloc titre={titreFactures}>
          {factures.map((l) => (
            <LigneFacture key={l.id} l={l} />
          ))}
        </Bloc>
      )}

      {r.payouts.length > 0 && (
        <Bloc titre="Virements au créateur">
          {r.payouts.map((p) => {
            const { court, coupee } = noteCourte(p.note);
            const plein = notesOuvertes.has(p.id);
            return (
              <li key={p.id} className="px-3 py-2 text-[12.5px]">
                <div className="flex items-center gap-2">
                  <Check className="h-3.5 w-3.5 shrink-0 text-signaltext" />
                  <span className="shrink-0 font-semibold tabular-nums text-foreground">{formatEuro(p.amount)}</span>
                  <span className="shrink-0 text-faint">{fmtDayAny(p.date)}</span>
                  {court &&
                    (coupee ? (
                      <button type="button" onClick={() => bascule(setNotesOuvertes, p.id)} className="min-w-0 truncate text-left text-muted-foreground hover:text-foreground" title={plein ? "Masquer la note" : "Lire la note"}>
                        · {court}
                      </button>
                    ) : (
                      <span className="min-w-0 truncate text-muted-foreground">· {court}</span>
                    ))}
                  <button
                    type="button"
                    onClick={() => setPendingDel({ message: `Supprimer ce paiement de ${formatEuro(p.amount)} ?`, run: () => removePayout(r, p.id) })}
                    className="ml-auto grid h-7 w-7 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-dangertext"
                    title="Supprimer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                {plein && <p className="mt-1 pl-[22px] text-[12px] leading-relaxed text-muted-foreground">{p.note}</p>}
              </li>
            );
          })}
        </Bloc>
      )}
    </div>
  );

  const natif = estMiseEnPageIphone();
  const boutonVerser = (r: RevRow, plein: boolean) => (
    <button
      type="button"
      onClick={() => openAdd(r.creator, r.reste)}
      className={
        plein
          ? "h-9 rounded-full bg-primary px-4 text-[12.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 iphone:bg-primary/10 iphone:text-[15px] iphone:font-medium iphone:text-primary"
          : "h-9 rounded-full border border-border bg-surface px-4 text-[12.5px] font-semibold text-foreground transition-colors hover:bg-rowhover"
      }
    >
      Marquer versé
    </button>
  );

  const meta = (r: RevRow, enPlus?: string) =>
    [`Commission ${r.rate} %`, enPlus, r.lastPayout ? `dernier virement ${fmtDayAny(r.lastPayout)}` : null, r.horsRoster ? "sorti du roster" : null]
      .filter(Boolean)
      .slice(0, 3)
      .join(" · ");

  return (
    <div className="space-y-6">
      {rows.length > 0 && (() => {
        const nbAPayer = totals.createurs;
        const top = rows.find(owesMoney);
        return (
          <StatsBento phoneStrip
            primary={{
              eyebrow: "Reste à reverser",
              value: formatEuro(totals.reste),
              caption: `${nbAPayer} créateur${nbAPayer > 1 ? "s" : ""} à payer${totals.horsRoster ? `, dont ${totals.horsRoster} sorti${totals.horsRoster > 1 ? "s" : ""} du roster` : ""}.`,
            }}
            bars={{
              label: "Plus gros reste dû",
              value: formatEuro(top ? top.reste : 0),
              caption: top ? titleCase(top.creator) : "Personne",
            }}
            small={{ value: formatEuro(totals.du), label: "Dû au total", caption: "Part créateurs des factures payées" }}
            accent={{ value: formatEuro(totals.reverse), label: "Déjà reversé", icon: Wallet }}
            telephone={{
              label: "Reste à reverser",
              valeur: formatEuro(totals.reste),
              note: `${nbAPayer} créateur${nbAPayer > 1 ? "s" : ""} à payer${totals.horsRoster ? `, dont ${totals.horsRoster} sorti${totals.horsRoster > 1 ? "s" : ""} du roster` : ""}`,
              blocs: [{ label: "Dû au total", valeur: formatEuro(totals.du) }, { label: "Déjà reversé", valeur: formatEuro(totals.reverse) }],
            }}
          />
        );
      })()}

      {rows.length === 0 ? (
        <div className="rounded-[24px] bg-surface p-8 text-center text-sm text-muted-foreground">
          Rien à verser. Une facture payée arrive ici.
        </div>
      ) : (
        <>
          <section className="space-y-3">
            <TitreSection titre="À payer" nombre={aPayer.length} />
            {aPayer.length === 0 ? (
              <div className="rounded-[24px] bg-surface px-5 py-4 text-sm text-muted-foreground">Aucun</div>
            ) : (
              aPayer.map((r) => {
                const trop = overpaid(r);
                const restantes = r.lines.filter((l) => l.state !== "reverse");
                const ouvert = ouverts.has(r.creator);
                return (
                  <div key={r.creator} className="rounded-[24px] bg-surface p-5 iphone:p-4">
                    <div className="flex items-start gap-3">
                      <CreatorAvatar name={titleCase(r.creator)} photoUrl={photoOf(r.creator)} className="h-10 w-10 shrink-0 rounded-xl iphone:h-[42px] iphone:w-[42px] iphone:rounded-[13px]" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[15px] font-semibold text-foreground">{titleCase(r.creator)}</div>
                        <div className="truncate text-[12px] text-faint">{meta(r)}</div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="text-[20px] font-semibold tabular-nums tracking-tight text-foreground">{formatEuro(trop ? -r.reste : r.reste)}</div>
                        {/* App iPhone : le titre « À payer » le dit déjà. */}
                        {(trop || !natif) && <StatusPill tone={trop ? "closed" : "wait"} size="xs">{trop ? "Trop versé" : "À reverser"}</StatusPill>}
                      </div>
                    </div>

                    {/* Pourquoi on doit cet argent : les factures pas encore reversées. */}
                    {natif && restantes.length === 1 && restantes[0].state !== "partiel" ? (
                      <p className="mt-3 text-[13px] text-muted-foreground">
                        {restantes[0].brand || "Marque"}
                        {[restantes[0].ref, restantes[0].paidOn ? `payée le ${fmtDayAny(restantes[0].paidOn)}` : ""].filter(Boolean).map((x) => ` · ${x}`).join("")}
                      </p>
                    ) : restantes.length > 0 && (
                      <ul className="mt-4 divide-y divide-border overflow-hidden rounded-xl bg-panel iphone:mt-3 iphone:rounded-none iphone:border-t iphone:border-[var(--filet)] iphone:bg-transparent">
                        {restantes.map((l) => (
                          <LigneFacture key={l.id} l={l} resteSeul />
                        ))}
                      </ul>
                    )}
                    {trop && (
                      <p className="mt-3 text-[12.5px] text-muted-foreground">Tu as versé trop : une facture a changé après le virement.</p>
                    )}

                    {openFor === r.creator ? (
                      formulaire(r)
                    ) : (
                      <div className="mt-4 flex flex-wrap items-center gap-2 iphone:mt-3 iphone:flex-nowrap">
                        {!trop && boutonVerser(r, true)}
                        <BoutonDetail ouvert={ouvert} onClick={() => bascule(setOuverts, r.creator)} />
                      </div>
                    )}
                    {ouvert && detail(r, r.lines.filter((l) => l.state === "reverse"), "Factures déjà reversées")}
                  </div>
                );
              })
            )}
          </section>

          {aJour.length > 0 && (
            <section className="space-y-3">
              <TitreSection titre="À jour" nombre={aJour.length} />
              <ul className="divide-y divide-border overflow-hidden rounded-[24px] bg-surface">
                {aJour.map((r) => {
                  const ouvert = ouverts.has(r.creator);
                  return (
                    <li key={r.creator}>
                      <button
                        type="button"
                        onClick={() => bascule(setOuverts, r.creator)}
                        aria-expanded={ouvert}
                        className="flex w-full items-center gap-3 px-5 py-3 iphone:gap-3.5 iphone:px-4 text-left transition-colors hover:bg-rowhover"
                      >
                        <CreatorAvatar name={titleCase(r.creator)} photoUrl={photoOf(r.creator)} className="h-8 w-8 shrink-0 rounded-lg iphone:h-[42px] iphone:w-[42px] iphone:rounded-[13px]" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[14px] font-medium text-foreground">{titleCase(r.creator)}</div>
                          <div className="truncate text-[12px] text-faint">{meta(r, `${formatEuro(r.reverse)} versés`)}</div>
                        </div>
                        <StatusPill tone="ok" size="xs">À jour</StatusPill>
                        <ChevronDown className={cn("h-4 w-4 shrink-0 text-faint transition-transform", ouvert && "rotate-180")} />
                      </button>
                      {ouvert && (
                        <div className="px-5 pb-5">
                          {detail(r, r.lines, "Factures payées par les marques")}
                          {openFor === r.creator ? formulaire(r) : <div className="mt-3">{boutonVerser(r, false)}</div>}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      )}

      {pendingDel && (
        <ConfirmDialog
          title="Supprimer définitivement"
          message={pendingDel.message}
          confirmLabel="Supprimer définitivement"
          danger
          onCancel={() => setPendingDel(null)}
          onConfirm={() => {
            pendingDel.run();
            setPendingDel(null);
          }}
        />
      )}
    </div>
  );
}

function TitreSection({ titre, nombre }: { titre: string; nombre: number }) {
  return (
    <h2 className="flex items-baseline gap-2 px-1 text-[15px] font-semibold text-foreground">
      {titre}
      <span className="text-[13px] font-medium text-faint tabular-nums">{nombre}</span>
    </h2>
  );
}

function BoutonDetail({ ouvert, onClick }: { ouvert: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={ouvert}
      className="flex h-9 items-center gap-1 rounded-full px-3 text-[12.5px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground"
    >
      {ouvert ? "Masquer" : "Détail"}
      <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", ouvert && "rotate-180")} />
    </button>
  );
}

function Bloc({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 text-[12px] font-medium text-muted-foreground">{titre}</div>
      <ul className="divide-y divide-border overflow-hidden rounded-xl bg-panel iphone:rounded-none iphone:bg-transparent">{children}</ul>
    </div>
  );
}

function Chiffre({ label, value, children }: { label: string; value: string; children?: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1 text-[11.5px] text-muted-foreground">
        <span className="truncate">{label}</span>
        {children}
      </dt>
      <dd className="mt-0.5 text-[14px] font-semibold tabular-nums text-foreground">{value}</dd>
    </div>
  );
}

// Une facture payée par une marque : marque · n° · date, sa part créateur et où elle en est.
// `resteSeul` : dans la liste « à payer », toutes sont à reverser, seul un reste partiel s'affiche.
function LigneFacture({ l, resteSeul = false }: { l: RevRow["lines"][number]; resteSeul?: boolean }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[12.5px] iphone:px-0 iphone:py-2.5 iphone:text-[13px]">
      <span className="min-w-0 flex-1 font-medium text-foreground sm:truncate">
        {l.collabId ? (
          <button type="button" onClick={() => void openCollab(l.collabId as string)} className="hover:text-primary hover:underline" title="Voir la collab">
            {l.brand || "Marque"}
          </button>
        ) : (
          l.brand || "Marque"
        )}
        {l.ref && <span className="font-normal text-faint"> · {l.ref}</span>}
        {l.paidOn && <span className="font-normal text-faint"> · payée le {fmtDayAny(l.paidOn)}</span>}
      </span>
      <span className="shrink-0 tabular-nums text-foreground">{formatEuro(l.du)}</span>
      {!(resteSeul && l.state !== "partiel") && <span
        className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium", TONE_PILL[l.state === "reverse" ? "ok" : "wait"])}
      >
        {l.state === "reverse" ? "Reversé" : l.state === "partiel" ? `Reste ${formatEuro(cents(l.du - l.covered))}` : "À reverser"}
      </span>}
    </li>
  );
}
