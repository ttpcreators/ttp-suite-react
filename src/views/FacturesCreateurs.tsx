import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, FileText, Mail, RotateCcw, XCircle } from "@/components/icons";
import { Fenetre } from "@/components/creator-demarrage";
import { FenetreRelance } from "@/components/collab-action";
import { InvoiceSheet } from "@/components/invoice-editor";
import { NewMailDialog, type MailPrefill } from "@/components/mail-tools";
import { ActionMenu, askConfirm, type ActionItem } from "@/components/ui/action-menu";
import { Picker, TextField } from "@/components/ui/form";
import { HelpTip } from "@/components/ui/help-tip";
import { Loader } from "@/components/ui/loader";
import { StatusPill } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/toast";
import { useAppState, type AppState } from "@/lib/appState";
import { cachetAmount, cachetCurrency } from "@/lib/collabLinks";
import { dealKind } from "@/lib/dealKind";
import { collabRateFor, commissionMap, contractRatesFrom, dealOriginOf } from "@/lib/commission";
import { cashModeFor, commissionInvoiceLabel, mandatesFrom, readSettings } from "@/lib/compta";
import { fmtDay, todayISO } from "@/lib/dates";
import { brandNames, firstEmail } from "@/lib/docMail";
import { brandContactEmail } from "@/lib/docMailDb";
import { euro2, frDate, type Details } from "@/lib/factureHtml";
import {
  annulees, apercuHTML, clientConnu, dejaFactureeParAgence, ETAT_LABEL, etatFacture, factureActive, factureCreateurHTML, finIban,
  mailFacture, manqueCreateur, manqueFacture, montants, siretDouteux, tauxTva, type Brouillon, type Etat, type FactureCreateur, type InfosFacturation,
} from "@/lib/factureCreateur";
import { avancerCollabPayee, avoirFacture, emettreFacture, lireFacturesCreateur, lireInfosFacturation, preparerCommission, suivreFacture } from "@/lib/factureCreateurDb";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { htmlToPdfAttachment } from "@/lib/htmlPdf";
import { totalsOf } from "@/lib/invoice";
import { putInvoicePrefill } from "@/lib/invoicePrefill";
import { useSetNavSub } from "@/lib/navSub";
import { useIntent } from "@/lib/openIntent";
import { parseAmount } from "@/lib/money";
import { printHtml } from "@/lib/printPdf";
import { notifyCreator } from "@/lib/push";
import { addDaysISO } from "@/lib/quotes";
import { matchQuery, useSearch } from "@/lib/search";
import type { StatusTone } from "@/lib/statusTone";
import { supabase } from "@/lib/supabase";
import { useCreators } from "@/lib/useCreators";
import { useLiveKey } from "@/lib/useLive";
import { cn, titleCase } from "@/lib/utils";

/*
 * Onglet « Créateurs » de Facturation (fondateurs) : quand la marque paie le créateur, sa facture à
 * la marque et la commission de l'agence, préparées d'un coup. Règles : src/lib/factureCreateur.ts.
 */

type Collab = { id: string; brand: string; creator: string | null; cachet: string | null; deliverables: string | null; title?: string | null; step: number; status: string };
type Fiche = { id: string; name: string; address: string | null; siren: string | null; email: string | null; email_pro: string | null };
type FactureAgenceRow = { id: string; ref: string | null; party: string | null; status: string | null; collab_id: string | null };
type Donnees = { factures: FactureCreateur[]; infos: InfosFacturation[]; collabs: Collab[]; fiches: Fiche[]; invoices: FactureAgenceRow[] };

const TON: Record<Etat, StatusTone> = { "a-envoyer": "wait", attendue: "progress", retard: "late", payee: "ok", annulee: "closed" };
const GROS = "h-12 w-full rounded-full bg-primary px-6 text-[15px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50";
const DISCRET = "min-h-11 w-full text-[14px] font-medium text-muted-foreground transition-colors hover:text-foreground";
const VERBE = "h-10 shrink-0 rounded-full px-4 text-[13.5px] font-semibold transition-opacity hover:opacity-90";
const prenomDe = (n: string | null) => titleCase(n ?? "").split(" ")[0] || "le créateur";
const meme = (a: string | null, b: string | null) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

export function FacturesCreateurs() {
  const live = useLiveKey();
  const setNavSub = useSetNavSub();
  const { query } = useSearch();
  const creators = useCreators();
  const { data: app } = useAppState<AppState>();
  const [d, setD] = useState<Donnees | "absent" | "erreur" | null>(null);
  const [demande, setDemande] = useState<{ quoi: "new" | "open"; collabId: string } | null>(null);
  const [ouverte, setOuverte] = useState<Collab | null>(null);
  const [vue, setVue] = useState<FactureCreateur | null>(null);
  const [annuler, setAnnuler] = useState<FactureCreateur | null>(null);
  const [mail, setMail] = useState<{ f: FactureCreateur; prefill: MailPrefill } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const charger = useCallback(async () => {
    const [f, i, c, r, v] = await Promise.all([
      lireFacturesCreateur(),
      lireInfosFacturation(),
      fetchAllRows<Collab>((a, b) => supabase.from("collabs").select("id, brand, creator, cachet, deliverables, title, step, status").order("id").range(a, b)),
      supabase.from("creators").select("id, name, address, siren, email, email_pro"),
      fetchAllRows<FactureAgenceRow>((a, b) => supabase.from("invoices").select("id, ref, party, status, collab_id").order("created_at").order("id").range(a, b)),
    ]);
    if ("absent" in f || "absent" in i) return setD("absent");
    // Un raté de rafraîchissement garde ce qui est à l'écran.
    if ("erreur" in f || "erreur" in i || c.error || r.error || v.error) return setD((x) => x ?? "erreur");
    setD({ factures: f.data, infos: i.data, collabs: c.data, fiches: (r.data as Fiche[] | null) ?? [], invoices: v.data });
  }, []);
  useEffect(() => void charger(), [charger, live]);

  useIntent("facture-createur:new", (id) => id && setDemande({ quoi: "new", collabId: id }));
  useIntent("facture-createur:open", (id) => id && setDemande({ quoi: "open", collabId: id }));
  useEffect(() => {
    if (!demande || !d || typeof d === "string") return;
    setDemande(null);
    const f = factureActive(d.factures, demande.collabId);
    const c = d.collabs.find((x) => x.id === demande.collabId);
    if (f) setVue(f);
    else if (c) setOuverte(c);
    else toast("Collab introuvable");
  }, [demande, d]);

  const details = useMemo(() => (app?.invoiceDetails as Record<string, Details>) ?? {}, [app]);
  const jour = todayISO();

  const aFacturer = useMemo(() => {
    if (!d || typeof d === "string" || !app) return [];
    const modes = (app.collabCashMode as Record<string, string>) ?? {};
    const mandats = mandatesFrom(app.contractHistory);
    return d.collabs.filter((c) =>
      c.status === "active" && (c.step === 7 || c.step === 8) && c.creator && dealKind(c.cachet) !== "gifting" && cachetAmount(c.cachet) > 0
      && cashModeFor(c.id, c.creator, modes, mandats) === "createur" && !factureActive(d.factures, c.id) && !d.invoices.some((v) => v.collab_id === c.id && v.status !== "annulee"));
  }, [d, app, details]);

  if (d === null || !app) return <Loader />;
  if (d === "absent") return <Vide titre="Pas encore activé" texte="Cet onglet s'ouvre dès que la base est mise à jour." />;
  if (d === "erreur") return <Vide titre="Lecture impossible" texte="Vérifie ta connexion, puis recharge la page." />;

  const ko = annulees(d.factures);
  const etat = (f: FactureCreateur) => etatFacture(f, ko, jour);
  const liste = d.factures.filter((f) => matchQuery(query, f.ref, f.creator, f.contenu.marque));
  const prep = aFacturer.filter((c) => matchQuery(query, c.brand, c.creator));
  const attendues = d.factures.filter((f) => f.type === "facture" && ["attendue", "retard"].includes(etat(f)));
  const infosDe = (c: Pick<Collab, "creator">) => {
    const fiche = d.fiches.find((x) => meme(x.name, c.creator)) ?? null;
    return { fiche, infos: d.infos.find((x) => x.creator_id === fiche?.id) ?? null };
  };

  const majFacture = (f: FactureCreateur) => setD((x) => (x && typeof x !== "string" ? { ...x, factures: x.factures.some((y) => y.id === f.id) ? x.factures.map((y) => (y.id === f.id ? f : y)) : [f, ...x.factures] } : x));

  const envoyer = async (f: FactureCreateur) => {
    setBusy(f.id);
    const c = f.contenu;
    const ecrit = firstEmail(c.client.email);
    const [pdf, trouve] = await Promise.all([htmlToPdfAttachment(factureCreateurHTML(f)).catch(() => null), ecrit ? "" : brandContactEmail(brandNames(c.marque, c.client.nom)).catch(() => "")]);
    setBusy(null);
    const now = Date.now();
    setVue(null);
    setMail({ f, prefill: {
      key: `facture-createur:${f.id}`, to: ecrit || trouve, ...mailFacture(f, { montant: euro2(f.ttc), echeance: frDate(f.echeance) }), attachments: pdf ? [pdf] : [], box: "partnerships", rev: now,
      ...(trouve && !ecrit ? { toNote: "Adresse prise dans Contacts, pas sur le document : vérifie-la avant d'envoyer." } : {}),
    } });
    if (!pdf) toast("PDF non joint : passe par « Enregistrer en PDF », puis joins le fichier", { variant: "warning" });
  };
  const noter = async (f: FactureCreateur, quoi: "envoyee" | "payee" | "impayee") => {
    setBusy(f.id);
    const r = await suivreFacture(f.id, quoi);
    setBusy(null);
    if ("erreur" in r) return toast(r.erreur, { variant: "warning" });
    majFacture(r);
    if (quoi === "payee") {
      const avance = await avancerCollabPayee(f.collab_id);
      toast(`${f.ref} payée ✓ Ta commission peut partir${avance ? ", la collab a avancé" : ""}`);
    } else toast(quoi === "envoyee" ? `${f.ref} notée envoyée ✓` : `${f.ref} n'est plus payée`);
  };
  const payer = async (f: FactureCreateur) => {
    if (await askConfirm({ title: "Facture payée ?", message: `${prenomDe(f.creator)} a bien reçu ${euro2(f.ttc)} de ${f.contenu.marque} ?`, confirmLabel: "Oui, payée" })) void noter(f, "payee");
  };

  const menu = (f: FactureCreateur): ActionItem[] => {
    const e = etat(f);
    return [
      { key: "voir", label: "Voir", icon: FileText, onClick: () => setVue(f) },
      { key: "pdf", label: "Enregistrer en PDF", icon: Download, onClick: () => printHtml(factureCreateurHTML(f)) },
      ...(f.type === "avoir" || e === "attendue" || e === "retard" ? [{ key: "mail", label: f.type === "avoir" ? "Envoyer" : "Envoyer de nouveau", icon: Mail, onClick: () => void envoyer(f) }] : []),
      ...(f.type === "facture" && e === "a-envoyer" ? [{ key: "note", label: "Déjà envoyée", icon: Mail, onClick: () => void noter(f, "envoyee") }] : []),
      ...(f.type === "facture" && e === "payee" ? [{ key: "impayee", label: "Pas payée", icon: RotateCcw, onClick: () => void noter(f, "impayee") }] : []),
      ...(f.type === "facture" && !["payee", "annulee"].includes(e) ? [{ key: "avoir", label: "Créer l'avoir", icon: XCircle, danger: true, onClick: () => setAnnuler(f) }] : []),
    ];
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[22px] font-semibold leading-tight tracking-[-0.02em] text-foreground md:text-[26px]">
          {aFacturer.length ? `${aFacturer.length} facture${aFacturer.length > 1 ? "s" : ""} à préparer` : "Rien à préparer"}
          <span className="text-muted-foreground">{attendues.length ? `, ${attendues.length} attend${attendues.length > 1 ? "ent" : ""} un paiement.` : "."}</span>
        </p>
        <HelpTip title="Factures des créateurs">
          <p>Quand la marque paie le créateur, l'agence prépare sa facture, en son nom et avec son accord. Elle a ses propres numéros, jamais ceux de l'agence, et ne compte pas dans ton chiffre d'affaires.</p>
          <p>Ta commission est créée en même temps, en brouillon, dans l'onglet Factures. Envoie-la une fois le créateur payé.</p>
        </HelpTip>
      </div>

      {prep.length > 0 && (
        <Section titre="À préparer">
          {prep.map((c, i) => {
            const { fiche, infos } = infosDe(c);
            const manque = manqueCreateur(infos, fiche);
            return (
              <div key={c.id} className="flex min-h-16 items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold text-foreground">{c.brand} × {prenomDe(c.creator)}</span>
                  <span className={cn("mt-0.5 block text-[13px]", manque.length ? "text-wait" : "text-muted-foreground")}>{manque.length ? `Il manque ${manque.join(", ")}` : c.cachet}</span>
                </span>
                <button type="button" onClick={() => setOuverte(c)} aria-label={`Préparer : ${c.brand} × ${prenomDe(c.creator)}`} className={cn(VERBE, i === 0 ? "bg-primary text-primary-foreground" : "bg-field text-foreground")}>Préparer</button>
              </div>
            );
          })}
        </Section>
      )}

      <Section titre="Émises">
        {liste.length === 0 ? (
          <p className="px-4 py-8 text-center text-[14px] text-muted-foreground">{query.trim() ? `Aucun résultat pour « ${query} »` : "Aucune facture pour l'instant."}</p>
        ) : liste.map((f) => {
          const e = etat(f);
          const verbe = f.type === "avoir" ? null : e === "a-envoyer" ? { t: "Envoyer", go: () => void envoyer(f) } : e === "attendue" || e === "retard" ? { t: "Payée", go: () => void payer(f) } : null;
          return (
            <div key={f.id} className="flex min-h-16 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
              <button type="button" onClick={() => setVue(f)} className="min-w-0 flex-1 text-left">
                <span className="block truncate text-[15px] font-semibold text-foreground">{f.contenu.marque} × {prenomDe(f.creator)}</span>
                <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">{f.ref}{f.type === "facture" && e !== "payee" && e !== "annulee" ? ` · à payer avant le ${fmtDay(f.echeance)}` : ""}</span>
              </button>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <span className="text-[15px] font-semibold tabular-nums text-foreground">{euro2(f.ttc)}</span>
                <StatusPill tone={f.type === "avoir" ? "closed" : TON[e]} size="xs">{f.type === "avoir" ? "Avoir" : ETAT_LABEL[e]}</StatusPill>
              </span>
              {verbe && <button type="button" disabled={busy === f.id} onClick={verbe.go} aria-label={`${verbe.t} : ${f.ref}`} className={cn(VERBE, "bg-field text-foreground disabled:opacity-40")}>{verbe.t}</button>}
              <ActionMenu items={menu(f)} sheetTitle={f.ref} />
            </div>
          );
        })}
      </Section>

      {ouverte && (
        <Preparer
          key={ouverte.id}
          collab={ouverte}
          {...infosDe(ouverte)}
          client={clientConnu(ouverte.brand, d.factures, d.invoices, details)}
          dejaAgence={dejaFactureeParAgence(ouverte.id, d.invoices, details)}
          emetteur={{ nom: String((app.invoiceIssuer as { name?: string } | undefined)?.name ?? "TTP Creators"), siret: String((app.invoiceIssuer as { siret?: string } | undefined)?.siret ?? "") }}
          taux={collabRateFor(ouverte.creator, dealOriginOf(ouverte.id, app.collabDealOrigin), contractRatesFrom(app.contractHistory), commissionMap(creators), (app.creatorCommission as Record<string, number>) ?? {})}
          onClose={() => setOuverte(null)}
          onSeul={(ligne) => {
            setOuverte(null);
            if (putInvoicePrefill({ creator: "", brand: titleCase(ouverte.creator ?? "") || "Créateur", lines: [ligne], collabId: ouverte.id, kind: "commission", franchise: readSettings(app.comptaSettings).vatRegime !== "assujetti" })) setNavSub("factures");
          }}
          onEmise={(f) => {
            setOuverte(null);
            majFacture(f);
            setVue(f);
            void charger();
          }}
        />
      )}

      {vue && (
        <Fenetre titre={vue.ref} detail={`${vue.contenu.marque} × ${prenomDe(vue.creator)}, ${euro2(vue.ttc)}`} onClose={() => setVue(null)}>
          <InvoiceSheet html={factureCreateurHTML(vue)} title={vue.ref} className="h-[46dvh] rounded-2xl bg-field p-2" />
          <button type="button" disabled={busy === vue.id} onClick={() => void envoyer(vue)} className={cn("mt-4", GROS)}>Envoyer à la marque</button>
          <button type="button" onClick={() => printHtml(factureCreateurHTML(vue))} className={cn("mt-1", DISCRET)}>Enregistrer en PDF</button>
        </Fenetre>
      )}

      {annuler && <Avoir f={annuler} onClose={() => setAnnuler(null)} onFait={(a) => { setAnnuler(null); majFacture(a); toast(`Avoir ${a.ref} créé ✓`); }} />}

      <NewMailDialog
        open={!!mail}
        floating
        expandKey={mail?.prefill.rev}
        defaultBox="partnerships"
        prefill={mail?.prefill}
        onClose={() => setMail(null)}
        onReopen={mail ? () => setMail({ ...mail }) : undefined}
        onSent={mail && mail.f.type === "facture" && !mail.f.envoyee_at ? () => void noter(mail.f, "envoyee") : undefined}
      />
    </div>
  );
}

function Section({ titre, children }: { titre: string; children: React.ReactNode }) {
  return (
    <section aria-label={titre}>
      <h2 className="px-1 pb-2 text-[14px] font-semibold text-muted-foreground">{titre}</h2>
      <div className="divide-y divide-border overflow-hidden rounded-[22px] bg-panel">{children}</div>
    </section>
  );
}
function Vide({ titre, texte }: { titre: string; texte: string }) {
  return (
    <div className="px-4 py-14 text-center">
      <p className="text-[15px] font-semibold text-foreground">{titre}</p>
      <p className="mt-1 text-[14px] text-muted-foreground">{texte}</p>
    </div>
  );
}

/** La fenêtre : tout est prérempli, on relit, on émet. Les deux factures sont créées ensemble. */
function Preparer({ collab, fiche, infos, client, dejaAgence, emetteur, taux, onClose, onSeul, onEmise }: {
  collab: Collab; fiche: Fiche | null; infos: InfosFacturation | null; client: Brouillon["client"];
  dejaAgence: { ref?: string | null } | null; emetteur: { nom: string; siret: string }; taux: number;
  onClose: () => void;
  /** Le créateur fait sa facture lui-même : seule la commission est à préparer. */
  onSeul: (ligne: { label: string; unit: number }) => void;
  onEmise: (f: FactureCreateur) => void;
}) {
  const jour = todayISO();
  const prenom = prenomDe(collab.creator);
  const devise = cachetCurrency(collab.cachet);
  const [cl, setCl] = useState(client);
  const [label, setLabel] = useState(collab.deliverables?.trim() || collab.title?.trim() || `Collab ${collab.brand}`);
  // Cachet en devise : le montant en euros est à écrire, jamais deviné.
  const [montant, setMontant] = useState(devise === "EUR" && cachetAmount(collab.cachet) > 0 ? String(cachetAmount(collab.cachet)).replace(".", ",") : "");
  const [prestation, setPrestation] = useState("");
  const [delai, setDelai] = useState("30");
  const [apercu, setApercu] = useState(false);
  const [relancer, setRelancer] = useState(false);
  const [busy, setBusy] = useState(false);

  const b: Brouillon = { client: cl, lignes: [{ label, qty: 1, unit: parseAmount(montant) }], prestation, echeance: addDaysISO(jour, Number(delai)) };
  const t = montants(b.lignes, tauxTva(infos?.regime_tva));
  const commission = totalsOf([{ id: "c", label: "", qty: 1, unit: t.ht }], true, 0, taux).commission;
  const chezLui = manqueCreateur(infos, fiche);
  const ici = manqueFacture(b, jour);

  const seul = (
    <button type="button" disabled={!(t.ht > 0)} onClick={() => onSeul({ label: commissionInvoiceLabel(collab.brand, taux), unit: commission })} className={cn("mt-1 disabled:opacity-50", DISCRET)}>Juste ma commission</button>
  );

  if (relancer) return <FenetreRelance collab={collab} motif="facturation" onClose={onClose} />;
  if (dejaAgence) {
    return (
      <Fenetre titre="Déjà facturée" detail={`${collab.brand} a déjà une facture de l'agence${dejaAgence.ref ? ` (${dejaAgence.ref})` : ""} pour cette collab. Une deuxième facture ferait payer la marque deux fois.`} onClose={onClose}>
        <button type="button" onClick={onClose} className={GROS}>Fermer</button>
      </Fenetre>
    );
  }
  if (chezLui.length || !infos || !fiche) {
    return (
      <Fenetre titre={`Il manque des infos à ${prenom}`} detail={`Sa facture doit porter ses informations. ${prenom} les remplit dans son espace.`} onClose={onClose}>
        <ul className="divide-y divide-border rounded-2xl bg-field">
          {chezLui.map((m) => <li key={m} className="px-4 py-3 text-[15px] text-foreground">{m.charAt(0).toUpperCase() + m.slice(1)}</li>)}
        </ul>
        <button type="button" onClick={() => setRelancer(true)} className={cn("mt-4", GROS)}>Écrire à {prenom}</button>
        {seul}
      </Fenetre>
    );
  }

  const emettre = async () => {
    setBusy(true);
    const f = await emettreFacture({ creatorId: fiche.id, collabId: collab.id, marque: collab.brand, b, emetteur });
    if ("erreur" in f) {
      setBusy(false);
      return toast(f.erreur, { variant: "warning" });
    }
    notifyCreator("invoice", fiche.name, `Facture ${collab.brand} émise en ton nom`, undefined, collab.brand);
    const c = await preparerCommission({ f, taux, email: fiche.email_pro || fiche.email || "" });
    toast(c === "creee" ? `${f.ref} émise ✓ Ta commission est en brouillon` : c === "deja" ? `${f.ref} émise ✓ Ta commission existait déjà` : `${f.ref} émise, mais pas ta commission : crée-la depuis la collab`, c === "echec" ? { variant: "warning" } : undefined);
    onEmise(f);
  };

  if (apercu) {
    return (
      <Fenetre titre="Relis avant d'émettre" detail="Une fois émise, la facture a son numéro et ne change plus." onClose={onClose}>
        <InvoiceSheet html={apercuHTML(b, infos, fiche, { marque: collab.brand, emetteur, aujourdhui: jour })} title="Aperçu de la facture" className="h-[46dvh] rounded-2xl bg-field p-2" />
        <button type="button" disabled={busy} onClick={() => void emettre()} className={cn("mt-4", GROS)}>Émettre</button>
        <button type="button" disabled={busy} onClick={() => setApercu(false)} className={cn("mt-1", DISCRET)}>Corriger</button>
      </Fenetre>
    );
  }
  return (
    <Fenetre titre={`${collab.brand} × ${prenom}`} detail={`La facture de ${prenom} à la marque, et ta commission en brouillon.`} onClose={onClose}>
      <div className="-mx-1 flex max-h-[56dvh] flex-col gap-3 overflow-y-auto px-1 pb-1">
        <TextField label="Réalisée le" type="date" value={prestation} onChange={setPrestation} />
        <TextField label="Client" value={cl.nom} onChange={(v) => setCl({ ...cl, nom: v })} />
        <TextField label="Adresse" value={cl.adresse} onChange={(v) => setCl({ ...cl, adresse: v })} placeholder="Numéro, rue, code postal, ville" />
        <TextField label="SIRET" value={cl.siret} onChange={(v) => setCl({ ...cl, siret: v })} keyboard="numeric" placeholder="Vide si la marque est étrangère" />
        <TextField label="E-mail" value={cl.email} onChange={(v) => setCl({ ...cl, email: v })} keyboard="email" />
        <TextField label="Prestation" value={label} onChange={setLabel} />
        <TextField label={devise === "EUR" ? "Montant HT en euros" : `Montant HT en euros (cachet : ${collab.cachet})`} value={montant} onChange={setMontant} keyboard="decimal" />
        <label className="flex flex-col gap-1.5">
          <span className="text-[12px] font-medium text-muted-foreground">À payer sous</span>
          <Picker value={delai} onChange={setDelai} ariaLabel="À payer sous" options={[{ value: "0", label: "À réception" }, { value: "15", label: "15 jours" }, { value: "30", label: "30 jours" }, { value: "45", label: "45 jours" }, { value: "60", label: "60 jours" }]} />
        </label>
        <dl className="rounded-2xl bg-field px-4 py-3 text-[14px]">
          <Ligne l={`Facture de ${prenom}`} v={euro2(t.ttc)} />
          {t.tva > 0 && <Ligne l="Dont TVA (20 %)" v={euro2(t.tva)} />}
          <Ligne l="Compte" v={`… ${finIban(infos.iban)}`} />
          <Ligne l="RIB saisi le" v={fmtDay(infos.iban_at)} />
          <Ligne l={`Ta commission (${String(taux).replace(".", ",")} %)`} v={euro2(commission)} />
        </dl>
      </div>
      {ici.length > 0 ? <p className="mt-3 px-1 text-[13px] text-wait">Il manque : {ici.join(", ")}.</p>
        : siretDouteux(cl.siret) && <p className="mt-3 px-1 text-[13px] text-wait">SIRET absent ou incomplet : normal seulement pour une marque étrangère.</p>}
      <button type="button" disabled={ici.length > 0} onClick={() => setApercu(true)} className={cn("mt-3", GROS)}>Relire</button>
      {seul}
    </Fenetre>
  );
}
const Ligne = ({ l, v }: { l: string; v: string }) => (
  <div className="flex items-center justify-between gap-3 py-1"><dt className="text-muted-foreground">{l}</dt><dd className="font-semibold tabular-nums text-foreground">{v}</dd></div>
);

function Avoir({ f, onClose, onFait }: { f: FactureCreateur; onClose: () => void; onFait: (a: FactureCreateur) => void }) {
  const [motif, setMotif] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Fenetre titre={`Annuler ${f.ref}`} detail="Une facture émise ne s'efface pas : un avoir l'annule en entier. Ensuite, tu peux en refaire une. Pense à annuler ta commission si elle n'a plus lieu d'être." onClose={onClose}>
      <TextField label="Motif" value={motif} onChange={setMotif} placeholder="Erreur de montant, collab annulée…" />
      <button
        type="button"
        disabled={busy || !motif.trim()}
        onClick={() => {
          setBusy(true);
          void avoirFacture(f.id, motif).then((r) => {
            setBusy(false);
            if ("erreur" in r) toast(r.erreur, { variant: "warning" });
            else onFait(r);
          });
        }}
        className={cn("mt-4", GROS)}
      >
        Créer l'avoir
      </button>
    </Fenetre>
  );
}
