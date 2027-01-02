import { FeuilleA4 } from "@/components/ui/feuille-a4";
import { RetourFiche } from "@/components/mobile/retour-fiche";
import { useEffect, useMemo, useState } from "react";
import { AppelsFiche } from "@/components/appels-liste";
import { ChevronLeft, FileDown, X } from "@/components/icons";
import { LigneAccueil, ListeAccueil, PhraseAccueil } from "@/components/creator-accueil";
import { LigneCollabAction } from "@/components/collab-action";
import { Overlay } from "@/components/mobile/ios-sheet";
import { FilDossier } from "@/components/fil-dossier";
import { toast } from "@/components/ui/toast";
import { useAppState, type AppState } from "@/lib/appState";
import { briefForCollab } from "@/lib/briefConcept";
import { sameBrand, type BrandGift } from "@/lib/brandRecord";
import { insecable } from "@/lib/typo";
import type { BrandData } from "@/lib/brandRecordDb";
import { contenusDeLaCollab, factureDeLaCollab, type FaitsCollab } from "@/lib/collabAction";
import { useFaitsCollabs } from "@/lib/collabActionDb";
import { openCollab } from "@/lib/collabLinksDb";
import { cashModeFor } from "@/lib/compta";
import { buildRows, rowName } from "@/lib/contractRegistry";
import { EMPTY, fmtDay, todayISO } from "@/lib/dates";
import { dealKind } from "@/lib/dealKind";
import { ouvrirRelanceFacture } from "@/lib/factureRelance";
import { ficheMarque, type Cible, type FicheCollab, type FicheContact, type FicheDevis, type LigneFiche } from "@/lib/ficheMarque";
import { useMailsMarque } from "@/lib/ficheMarqueDb";
import { useSetNavSub } from "@/lib/navSub";
import { requestIntent } from "@/lib/openIntent";
import { printHtml } from "@/lib/printPdf";
import type { ProspectLite } from "@/lib/prospectProposal";
import { relanceEmail, type Reminders } from "@/lib/relance";
import { useRestrictedViews } from "@/lib/restrictedViews";
import { useSearch } from "@/lib/search";
import { titleCase } from "@/lib/utils";
import { QuiEstCe } from "@/components/qui-est-ce";
import { LogoMarque } from "@/components/ui/logo-marque";
import { useIsPhone } from "@/lib/iosUi";
import { LoadingRows } from "@/components/ui/loading";

/*
 * La fiche marque (docs/PARCOURS.md, lot 5) : toute l'histoire d'une marque sur une page, ouverte
 * depuis Contacts et depuis une collab. Présentation ; règles : lib/ficheMarque.ts. Aucune
 * écriture ici : les boutons ouvrent le vrai document, ou un mail à relire.
 */

const aller = (vue: string) => window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: vue }));
const COURT = 4;
const COLONNE = "contents lg:flex lg:min-w-0 lg:flex-col lg:gap-6";

/** Une liste de la fiche : quatre lignes, puis « Tout voir ». Absente si vide. */
function Liste({ titre, lignes, ordre, onOuvrir }: { titre: string; lignes: LigneFiche[]; ordre: string; onOuvrir: (c: Cible) => void }) {
  const [tout, setTout] = useState(false);
  if (!lignes.length) return null;
  const coupe = !tout && lignes.length > COURT;
  return (
    <div className={ordre}>
      <ListeAccueil titre={titre} {...(coupe ? { onToutVoir: () => setTout(true) } : { note: String(lignes.length) })}>
        {(coupe ? lignes.slice(0, COURT) : lignes).map((l) => (
          <LigneAccueil key={l.id} titre={l.titre} detail={l.detail} late={l.late} montant={l.montant} note={l.note} onClick={() => onOuvrir(l.cible)} />
        ))}
      </ListeAccueil>
    </div>
  );
}

const LigneSimple = ({ titre, droite }: { titre: string; droite: string }) => (
  <div className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 md:px-5">
    <span className="min-w-0 truncate text-[15px] font-semibold text-foreground">{titre}</span>
    <span className="shrink-0 text-[14px] tabular-nums text-muted-foreground">{droite}</span>
  </div>
);

export function FicheMarque({ brand, data, contacts, prospects, onRetour, onContact, onEcrire }: {
  brand: string;
  /** null : lecture en cours. */
  data: BrandData | null;
  /** Les personnes de la marque ; `verbe` absent : ni mail ni WhatsApp. */
  contacts: (FicheContact & { verbe?: string })[];
  prospects: ProspectLite[];
  onRetour: () => void;
  onContact: (id: string) => void;
  /** `relance` : mail de relance prérempli. */
  onEcrire: (id: string, relance: boolean) => void;
}) {
  const telephone = useIsPhone();
  const fondateur = !useRestrictedViews().includes("facturation");
  const { setQuery } = useSearch();
  const setNavSub = useSetNavSub();
  const faits = useFaitsCollabs(fondateur);
  const { data: st } = useAppState((s: AppState) => ({
    devis: s["quotes"],
    contrats: s["brandContractHistory"],
    cash: (s["collabCashMode"] as Record<string, string> | undefined) ?? {},
    relances: (s["invoiceReminders"] as Reminders | undefined) ?? {},
  }));
  const mails = useMailsMarque(contacts.map((c) => c.email));
  const [contrat, setContrat] = useState<{ titre: string; html: string } | null>(null);
  // La page s'ouvre en haut, même depuis le milieu de la liste des contacts.
  useEffect(() => {
    document.getElementById("fiche-marque")?.scrollIntoView({ block: "start" });
  }, [brand]);

  const contrats = useMemo(() => buildRows(st?.contrats, null), [st?.contrats]);
  const factures = fondateur ? data?.invoices ?? null : null;
  const faitsDe = (c: FicheCollab): FaitsCollab => ({
    brief: faits?.briefs ? briefForCollab(c, faits.briefs) : undefined,
    contenu: contenusDeLaCollab(faits?.depots ?? [], c).length > 0,
    facture: faits?.factures ? factureDeLaCollab(faits.factures.filter((x) => x.collab_id === c.id)) : undefined,
    fondateur,
    gifting: dealKind(c.cachet) === "gifting",
    payeeAuCreateur: cashModeFor(c.id, c.creator, st?.cash ?? {}, {}) === "createur",
  });
  const fiche = data && ficheMarque({
    brand,
    collabs: data.collabs,
    faits: faits && st ? faitsDe : null,
    factures,
    devis: fondateur && Array.isArray(st?.devis) ? (st.devis as FicheDevis[]) : null,
    contrats,
    mails: mails ?? null,
    contacts,
    today: todayISO(),
    now: new Date(),
  });
  // Une facture en retard passe avant tout : pas besoin d'attendre les mails pour la montrer.
  const pret = !!faits && !!st && (mails !== undefined || (fiche?.action?.relance && fiche.action.cible.genre === "facture"));

  const ouvrir = (c: Cible, relance = false) => {
    switch (c.genre) {
      case "collab":
        return void openCollab(c.id);
      case "contact":
        return relance ? onEcrire(c.id, true) : onContact(c.id);
      case "mail":
        requestIntent("mail:open", JSON.stringify({ thread: c.threadId, box: c.box }));
        return aller("mails");
      case "devis":
        setQuery(c.ref);
        aller("facturation");
        return setNavSub("devis");
      case "facture": {
        const iv = factures?.find((x) => x.id === c.id);
        if (!relance || !iv) {
          requestIntent("facture:open", c.id);
          return aller("facturation");
        }
        const invoice = { id: iv.id, ref: iv.ref ?? "", party: iv.party ?? "", amount: iv.amount ?? "", date: iv.date ?? null, status: iv.status ?? "", creator: iv.creator ?? null, ...(iv.amountLabel ? { amountLabel: iv.amountLabel } : {}) };
        return ouvrirRelanceFacture({ invoice, genre: "relance", ...relanceEmail(invoice, st?.relances[iv.id]?.count ?? 0) });
      }
      case "contrat": {
        const r = contrats.find((x) => x.id === c.id);
        const html = (st?.contrats as { id?: string; html?: string }[] | undefined)?.find((x) => x?.id === c.id)?.html;
        return r && html ? setContrat({ titre: rowName(r), html }) : toast("Contrat introuvable, actualise la page");
      }
    }
  };

  const cadeaux: BrandGift[] = (data?.gifting ?? []).filter((g) => sameBrand(g.brand, brand));
  const propositions = prospects.filter((p) => sameBrand(p.brand, brand));
  const action = fiche?.action;

  return (
    <div id="fiche-marque" className="flex scroll-mt-24 iphone:scroll-mt-32 flex-col gap-6 pb-4">
      <div>
        <RetourFiche label="Contacts" onClick={onRetour}><button type="button" onClick={onRetour} className="-ml-1 flex min-h-11 items-center gap-0.5 pr-3 text-[15px] font-medium text-primary">
          <ChevronLeft className="h-5 w-5" /> Contacts
        </button></RetourFiche>
        <div className="mt-1 flex items-center gap-3.5">
          {telephone && <LogoMarque marque={brand} email={contacts.find((c) => c.email)?.email} className="h-14 w-14 rounded-[16px] text-[19px]" />}
          <div className="min-w-0">
            <h2 className="text-[22px] font-semibold leading-tight tracking-[-0.02em] text-foreground [overflow-wrap:anywhere]">{brand}</h2>
            <p className="mt-0.5 min-h-5 text-[13px] text-muted-foreground max-md:text-[15px] max-md:leading-snug">{telephone ? fiche?.phrase.map((m) => m.texte).join("") : fiche?.resume}</p>
          </div>
        </div>
      </div>
      <QuiEstCe marque={brand} />
      {!fiche ? (
        <LoadingRows bare rows={3} label="Chargement de la fiche" />
      ) : (
        <>
          {!telephone && <PhraseAccueil>{fiche.phrase.map((m, i) => (m.fort ? <b key={i}>{insecable(m.texte)}</b> : <span key={i}>{insecable(m.texte)}</span>))}</PhraseAccueil>}
          {/* Téléphone : une seule colonne, dans l'ordre des `order-…` ; grand écran : deux colonnes. */}
          <div className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-7">
            <div className={COLONNE}>
              {(!pret || action) && (
                <section aria-label="À faire maintenant" aria-busy={!pret} className="order-1 lg:order-none rounded-[24px] bg-surface p-5">
                  <p className="text-[13px] font-semibold text-muted-foreground">À faire maintenant</p>
                  {pret && action ? (
                    <>
                      <h3 className="mt-1.5 text-[24px] font-semibold leading-tight tracking-[-0.02em] text-foreground [overflow-wrap:anywhere]">{action.titre}</h3>
                      <p className="mt-1.5 text-[14px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">{action.detail}</p>
                      <button type="button" onClick={() => ouvrir(action.cible, action.relance)} className="mt-4 h-12 w-full rounded-full bg-primary px-6 text-[15px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 md:w-auto md:min-w-[170px]">
                        {action.bouton}
                      </button>
                    </>
                  ) : (
                    <p className="mt-1.5 text-[14px] text-muted-foreground">Lecture des derniers échanges…</p>
                  )}
                </section>
              )}
              {contacts.length > 0 && (
                <div className="order-2 md:[&_button:first-child]:pl-5 lg:order-none">
                  <ListeAccueil titre="Contacts" note={String(contacts.length)}>
                    {contacts.map((c) => (
                      <LigneCollabAction key={c.id} marque={null} titre={c.nom} texte={c.role || c.email} late={false} on={false} verbe={c.verbe} fort={false} pret onOpen={() => onContact(c.id)} onAction={() => onEcrire(c.id, false)} />
                    ))}
                  </ListeAccueil>
                </div>
              )}
              <Liste titre="Contrats" ordre="order-5 lg:order-none" lignes={fiche.contrats} onOuvrir={ouvrir} />
              {propositions.length > 0 && (
                <div className="order-7 lg:order-none">
                  <ListeAccueil titre="Propositions" note={String(propositions.length)}>
                    {propositions.map((p) => (
                      <LigneSimple key={p.id} titre={[p.creator ? titleCase(p.creator) : "", p.deliverables ?? ""].filter(Boolean).join(" · ") || "Proposition"} droite={p.value || EMPTY} />
                    ))}
                  </ListeAccueil>
                </div>
              )}
            </div>
            <div className={COLONNE}>
              <Liste titre="Collabs" ordre="order-3 lg:order-none" lignes={fiche.collabs} onOuvrir={ouvrir} />
              <Liste titre="Devis et factures" ordre="order-4 lg:order-none" lignes={fiche.argent ?? []} onOuvrir={ouvrir} />
              <div className="order-5 min-w-0 empty:hidden lg:order-none"><AppelsFiche marque={{ nom: brand, contacts: contacts.map((c) => c.id) }} /></div>
              <Liste titre="Mails" ordre="order-6 lg:order-none" lignes={fiche.mails} onOuvrir={ouvrir} />
              {mails === null && <p className="order-6 px-1 text-[13px] lg:order-none text-muted-foreground">Mails illisibles pour l'instant.</p>}
              {cadeaux.length > 0 && (
                <div className="order-8 lg:order-none">
                  <ListeAccueil titre="Cadeaux" note={String(cadeaux.length)}>
                    {cadeaux.map((g) => (
                      <LigneSimple key={g.id} titre={[g.product, g.creator ? titleCase(g.creator) : ""].filter(Boolean).join(" · ") || "Cadeau"} droite={fmtDay(g.received_on) || EMPTY} />
                    ))}
                  </ListeAccueil>
                </div>
              )}
            </div>
          </div>
          <FilDossier marque={brand} />
        </>
      )}
      {contrat && (
        <Overlay className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4" label={contrat.titre} onClose={() => setContrat(null)}>
          <div className="flex max-h-[90dvh] w-full max-w-3xl flex-col gap-4 rounded-[24px] bg-surface p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-3">
              <h3 className="truncate text-[17px] font-semibold text-foreground">{contrat.titre}</h3>
              <button type="button" onClick={() => setContrat(null)} aria-label="Fermer" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground">
                <X className="h-5 w-5" />
              </button>
            </div>
            <FeuilleA4 title={contrat.titre} html={contrat.html} className="h-[65dvh] rounded-[20px] border border-border" />
            <button type="button" onClick={() => printHtml(contrat.html)} className="flex h-11 items-center justify-center gap-2 self-end rounded-full bg-field px-5 text-[14px] font-semibold text-foreground transition-colors hover:bg-rowhover">
              <FileDown className="h-4 w-4" /> Enregistrer en PDF
            </button>
          </div>
        </Overlay>
      )}
    </div>
  );
}
