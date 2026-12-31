import { LogoMarque } from "@/components/ui/logo-marque";
import { ActionMenu } from "@/components/ui/action-menu";
import { fmtDay } from "@/lib/dates";
import { useEffect, useMemo, useState } from "react";
import { Copy, Send, BellRing, Check } from "@/components/icons";
import { useAppState, parseAmount, formatEuro, type AppState } from "@/lib/appState";
import { titleCase } from "@/lib/utils";
import { overdueInvoices, parseDueDate, relanceEmail, type RelanceInvoice, type Reminders } from "@/lib/relance";
import { recordReminder, useRelanceInvoices } from "@/lib/useRelanceInvoices";
import { ecouterRelanceNotee, ouvrirRelanceFacture } from "@/lib/factureRelance";
import { toast } from "@/components/ui/toast";
import { LoadingRows } from "@/components/ui/loading";
import { StatusPill } from "@/components/ui/status-pill";
import { CarteTotal } from "@/components/ui/carte-total";
import { useIosPhone } from "@/components/mobile/ios-sheet";

/**
 * Relances de factures impayées : liste des factures « en retard » (+ « en attente »
 * dont l'échéance est passée), avec un email de relance pré-rédigé (ton qui monte
 * selon le nombre de relances) et le suivi de la dernière relance (blob `invoiceReminders`).
 * Règles et email partagés avec « Aujourd'hui » et la palette ⌘K : lib/relance.ts.
 * « Relancer » ouvre la fenêtre de relance commune (components/facture-relance.tsx) : envoi
 * depuis la boîte de l'agence, compté seulement une fois parti. « Marquer relancé » note une
 * relance faite ailleurs (téléphone, autre messagerie).
 */

type Inv = RelanceInvoice;

function frDate(d: Date): string {
  return fmtDay(d);
}

export function Relances() {
  const { invoices, error } = useRelanceInvoices();
  const { data: app } = useAppState<AppState>();
  const [localRem, setLocalRem] = useState<Reminders | null>(null);
  const reminders: Reminders = localRem ?? ((app?.invoiceReminders as Reminders) ?? {});
  // Le blob live a changé (autre poste, realtime) : il redevient la source de vérité
  const liveRem = app?.invoiceReminders;
  useEffect(() => {
    setLocalRem(null);
  }, [liveRem]);
  // Relance envoyée depuis la fenêtre de relance : comptée tout de suite ici.
  useEffect(() => ecouterRelanceNotee(setLocalRem), []);

  const overdue = useMemo(() => (invoices ? overdueInvoices(invoices) : []), [invoices]);

  const phone = useIosPhone();
  const totalDue = overdue.reduce((s, o) => s + parseAmount(o.iv.amount), 0);

  const markReminded = async (id: string) => {
    const next = await recordReminder(id);
    // Copie locale appliquée SEULEMENT après écriture réussie : pas de relance affichée si non enregistrée
    if (!next) {
      toast("Erreur, relance non enregistrée. Réessaie");
      return;
    }
    setLocalRem(next);
    toast("Relance enregistrée ✓");
  };

  const copyEmail = async (inv: Inv) => {
    const { subject, body } = relanceEmail(inv, reminders[inv.id]?.count ?? 0);
    try {
      await navigator.clipboard.writeText(`Objet : ${subject}\n\n${body}`);
      toast("Mail de relance copié ✓");
    } catch {
      toast("Copie impossible, réessaie");
    }
  };

  // Relance envoyée depuis la boîte de l'agence (destinataire : facture, sinon Contacts).
  const openRelance = (inv: Inv) => {
    const { subject, body } = relanceEmail(inv, reminders[inv.id]?.count ?? 0);
    ouvrirRelanceFacture({ invoice: inv, genre: "relance", subject, body });
  };

  // Erreur affichée seulement s'il n'y a rien à montrer (sinon on garde les données en place)
  if (error && !invoices)
    return (
      <div className="rounded-[24px] bg-surface p-6 text-sm text-muted-foreground">
        Impossible de charger les factures.
      </div>
    );
  if (!invoices)
    return (
      <LoadingRows label="Chargement" />
    );

  return (
    <div className="space-y-4">
      {phone ? (
        <CarteTotal
          label="En retard"
          valeur={formatEuro(totalDue)}
          blocs={overdue.length ? [
            { label: "Factures à relancer", valeur: String(overdue.length) },
            { label: "La plus ancienne", valeur: `${Math.max(0, ...overdue.map((o) => o.late ?? 0))} j` },
          ] : []}
        />
      ) : (
      <div className="tuiles grid grid-cols-2 gap-x-4 rounded-[24px] bg-surface p-5 sm:p-6">
        <div className="min-w-0 px-1 py-1">
          <div className="text-[13px] text-muted-foreground">Total en retard</div>
          <div className="mt-1.5 truncate text-[26px] font-extralight leading-none tracking-[-0.03em] tabular-nums text-dangertext sm:text-[36px]">{formatEuro(totalDue)}</div>
        </div>
        <div className="min-w-0 px-1 py-1">
          <div className="text-[13px] text-muted-foreground">Factures à relancer</div>
          <div className="mt-1.5 text-[26px] font-extralight leading-none tracking-[-0.03em] tabular-nums text-foreground sm:text-[36px]">{overdue.length}</div>
        </div>
      </div>
      )}

      {overdue.length === 0 ? (
        <div className="rounded-[24px] bg-surface p-8 text-center text-sm text-muted-foreground">
          Aucune facture en retard. Tout est encaissé ou dans les délais.
        </div>
      ) : (
        <div className="space-y-3">
          {overdue.map(({ iv, late }) => {
            const rem = reminders[iv.id];
            return (
              <div key={iv.id} className="rounded-[24px] bg-surface p-5 iphone:p-4">
                <div className="flex items-start justify-between gap-3">
                  {phone && <LogoMarque marque={iv.party || "?"} />}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-titre text-foreground">{iv.party || "—"}</div>
                    <div className="mt-0.5 truncate text-[13px] text-muted-foreground">{iv.ref}</div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end text-right">
                    <div className="whitespace-nowrap text-lg font-semibold tracking-tight text-foreground">{formatEuro(parseAmount(iv.amount))}</div>
                    {late != null && late > 0 && (
                      <StatusPill tone="late" size="xs" className="mt-0.5">En retard de {late} j</StatusPill>
                    )}
                  </div>
                </div>
                {/* Méta (créateur · échéance) hors de la ligne flex : pleine largeur, jamais comprimée par le montant */}
                <div className="mt-1.5 text-[11px] text-faint">
                  <span className="whitespace-nowrap">{iv.creator ? titleCase(iv.creator) : "Agence"}</span>
                  {iv.date ? (
                    <span className="whitespace-nowrap">
                      {" · échéance "}
                      {(() => {
                        const d = parseDueDate(iv.date);
                        return d ? frDate(d) : iv.date;
                      })()}
                    </span>
                  ) : null}
                  {phone && <span className="whitespace-nowrap">{rem ? ` · relancé le ${frDate(parseDueDate(rem.last) ?? new Date())}` : " · jamais relancé"}</span>}
                </div>

                {phone ? (
                  <div className="mt-3.5 flex items-center gap-2">
                    <button type="button" onClick={() => openRelance(iv)} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-primary text-[15px] font-medium text-primary-foreground">
                      <Send className="h-4 w-4" /> Relancer
                    </button>
                    <ActionMenu
                      buttonClassName="h-11 w-11 bg-field text-foreground"
                      items={[
                        { key: "copier", label: "Copier le mail", icon: Copy, onClick: () => void copyEmail(iv) },
                        { key: "fait", label: "Marquer relancé", icon: BellRing, onClick: () => void markReminded(iv.id) },
                      ]}
                    />
                  </div>
                ) : (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => copyEmail(iv)} className="flex items-center justify-center max-sm:flex-1 gap-1.5 rounded-full border border-border bg-surface px-3 py-2 text-[12px] font-semibold max-sm:h-11 text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground">
                    <Copy className="h-3.5 w-3.5" /> Copier le mail
                  </button>
                  <button type="button" onClick={() => markReminded(iv.id)} className="flex items-center justify-center max-sm:flex-1 gap-1.5 rounded-full border border-border bg-surface px-3 py-2 text-[12px] font-semibold max-sm:h-11 text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground">
                    <BellRing className="h-3.5 w-3.5" /> Marquer relancé
                  </button>
                  <button type="button" onClick={() => openRelance(iv)} className="flex items-center max-sm:order-first max-sm:w-full max-sm:justify-center gap-1.5 rounded-full bg-primary px-3 py-2 text-[12px] font-semibold max-sm:h-11 text-primary-foreground transition-opacity hover:opacity-90">
                    <Send className="h-3.5 w-3.5" /> Relancer
                  </button>
                  {rem ? (
                    <span className="flex items-center gap-1 text-[11px] text-faint max-sm:w-full">
                      <Check className="h-3.5 w-3.5 text-signaltext" /> Relancé le {frDate(parseDueDate(rem.last) ?? new Date())} · {rem.count}×
                    </span>
                  ) : (
                    <span className="text-[11px] text-faint max-sm:w-full">Jamais relancé</span>
                  )}
                </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
