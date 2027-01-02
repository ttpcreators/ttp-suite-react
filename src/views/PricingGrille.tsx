import { GROUPE_LIGNES } from "@/components/ui/ligne-reglage";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Copy, FileDown, FileText, Search, TriangleAlert, Image as ImageIcon } from "@/components/icons";
import { FeuilleFiche } from "@/components/fiche-createur-iphone";
import { IosSwitch } from "@/components/mobile/ios-shell";
import { useIosPhone } from "@/components/mobile/ios-sheet";
import { ActionsFiche } from "@/components/ui/actions-fiche";
import { CarteTotal } from "@/components/ui/carte-total";
import { StatusPill } from "@/components/ui/status-pill";
import { Tabs } from "@/components/ui/animated-tabs";
import { CreatorAvatar } from "@/components/ui/creator-avatar";
import { HelpTip } from "@/components/ui/help-tip";
import { ConfirmDialog } from "@/components/ui/action-menu";
import { toast } from "@/components/ui/toast";
import { formatEuro, useAppState } from "@/lib/appState";
import { fmtCompact } from "@/lib/timeSeries";
import { EMPTY } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { useStickyState } from "@/lib/useStickyState";
import { parseFollowers } from "@/lib/pricing";
import { COMPO_VIDE, LIBELLES, SANS_OPTIONS, composer, detailTranches, grillePrix, lignesFacture, lignesKit, prixPacks, texteDevis, texteGrille, type Composition, type FormatCompo, type Grille, type Options, type Taux } from "@/lib/prixGrille";
import { chargerRoster, chargerScouting, type ProfilPrix } from "@/lib/prixGrilleDb";
import { CheckRow, Stepper, T_INPUT } from "./PricingTarif";
import { Picker } from "@/components/ui/form";
import { readTarifGrid } from "@/lib/pricingTTP";
import { putInvoicePrefill } from "@/lib/invoicePrefill";
import { mergeRates, type RatesMerge } from "@/lib/mediakitRates";
import { readKit, writeKitRates } from "@/lib/mediakitRatesDb";
import { JustifPrix } from "@/components/justif-prix";
import { KitRatesDialog } from "@/components/kit-rates-dialog";
import { FicheTarifsDialog } from "@/components/fiche-tarifs-dialog";
import { NewMailDialog, type MailPrefill } from "@/components/mail-tools";
import { TitreChamp } from "@/components/ui/titre-champ";
import { cleMailFiche, mailFiche } from "@/lib/ficheTarifs";
import { readSettings } from "@/lib/compta";

/*
 * Onglet « Grille » de la page Tarifs : le prix Instagram de chaque créateur du roster et du
 * scouting, format par format, et les packs. Méthode : src/lib/prixGrille.ts.
 * Lecture seule : rien n'est écrit, aucun prix ne part vers une marque sans Marc.
 * « Fiche PDF » (créateurs du roster) : la fiche de prix à envoyer à une marque, sans le
 * plancher (components/fiche-tarifs-dialog.tsx, lib/ficheTarifs.ts).
 */

const BLOCK = "rounded-[24px] bg-surface p-5";
const SMALL = "text-[11px] text-muted-foreground";
const ORIGINE_LABEL: Record<ProfilPrix["origine"], string> = { roster: "Roster", scouting: "Scouting", sportifs: "Scouting sportif" };
/** Au-delà, on demande d'affiner la recherche (la liste reste fluide). */
const MAX_LIGNES = 200;

const fold = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const pct = (n: number) => `${String(Math.round(n * 100) / 100).replace(".", ",")} %`;

type Ligne = { p: ProfilPrix; g: Grille | null };

export function PricingGrille() {
  const [origine, setOrigine] = useStickyState("tarifs:grille-origine", ["roster", "scouting"] as const, "roster");
  const [roster, setRoster] = useState<ProfilPrix[] | null | undefined>(undefined);
  const [scouting, setScouting] = useState<ProfilPrix[] | null | undefined>(undefined);
  const [recherche, setRecherche] = useState("");
  const [choisi, setChoisi] = useState<string | null>(null);
  // Vues d'un reel lues sur une capture (non enregistrées) : profil → saisie.
  const [vuesSaisies, setVuesSaisies] = useState<Record<string, string>>({});
  const [aCopier, setACopier] = useState<{ nom: string; texte: string } | null>(null);
  // « Mettre au kit » : lignes calculées → grille du media kit (créateur du roster).
  const [kitPlan, setKitPlan] = useState<{ id: string; nom: string; computed: ReturnType<typeof lignesKit>; merge: RatesMerge } | null>(null);
  const [kitBusy, setKitBusy] = useState(false);
  // « Fiche PDF » : le profil dont la fenêtre est ouverte, puis le mail préparé avec le PDF joint.
  const [fiche, setFiche] = useState<string | null>(null);
  const [mail, setMail] = useState<(MailPrefill & { n: number }) | null>(null);
  // Franchise de TVA de l'agence (Compta) : la fiche rappelle que la TVA ne s'applique pas.
  const { data: franchise } = useAppState((st) => readSettings(st.comptaSettings).vatRegime !== "assujetti");
  // Options des devis : pourcentages du barème de l'agence (les mêmes que l'onglet Influence).
  const { data: rates } = useAppState((st) => (st.pricingRates as Record<string, unknown> | undefined) ?? {});
  const taux: Taux = useMemo(() => readTarifGrid(rates?.ttp), [rates]);
  const [maintenant] = useState(() => Date.now());

  useEffect(() => {
    let alive = true;
    void chargerRoster(maintenant).then((r) => alive && setRoster(r)).catch(() => alive && setRoster(null));
    return () => { alive = false; };
  }, [maintenant]);
  useEffect(() => {
    if (origine !== "scouting" || scouting !== undefined) return;
    let alive = true;
    void chargerScouting().then((r) => alive && setScouting(r)).catch(() => alive && setScouting(null));
    return () => { alive = false; };
  }, [origine, scouting]);

  const source = origine === "roster" ? roster : scouting;
  const lignes: Ligne[] = useMemo(() => {
    if (!source) return [];
    const q = fold(recherche);
    const out = source
      .filter((p) => !q || fold(p.nom).includes(q) || fold(p.handle).includes(q))
      .map((p) => {
        const v = vuesSaisies[p.cle];
        const vues = v?.trim() ? parseFollowers(v) : p.vues;
        return { p, g: grillePrix({ abonnes: p.abonnes, posts: p.posts, erMoyen: p.erMoyen, vues, deals: p.deals, maintenant }) };
      });
    // Scouting : les plus gros comptes d'abord ; roster : ordre de la page Créateurs.
    if (origine === "scouting") out.sort((a, b) => (b.p.abonnes ?? -1) - (a.p.abonnes ?? -1));
    return out;
  }, [source, recherche, vuesSaisies, origine, maintenant]);

  const sel = lignes.find((l) => l.p.cle === choisi) ?? null;
  const ficheDe = fiche ? lignes.find((l) => l.p.cle === fiche) ?? null : null;
  const visibles = lignes.slice(0, MAX_LIGNES);
  const telephone = useIosPhone();

  const prepareKit = async (l: Ligne) => {
    if (!l.g || l.p.origine !== "roster" || kitBusy) return;
    const computed = lignesKit(l.g);
    setKitBusy(true);
    const kit = await readKit(l.p.id);
    setKitBusy(false);
    if (!kit) return toast("Media kit illisible, réessaie");
    const merge = mergeRates(Array.isArray(kit.rates) ? kit.rates : [], computed);
    if (!merge.added.length && !merge.replaced.length) return toast(`Le media kit de ${l.p.nom} a déjà ces prix`);
    setKitPlan({ id: l.p.id, nom: l.p.nom, computed, merge });
  };
  const applyKit = async () => {
    if (!kitPlan || kitBusy) return;
    setKitBusy(true);
    const done = await writeKitRates(kitPlan.id, kitPlan.computed);
    setKitBusy(false);
    if (!done) return toast("Erreur, réessaie");
    toast(`Prix du media kit de ${kitPlan.nom} à jour ✓`);
    setKitPlan(null);
  };
  const createQuote = (l: Ligne, lines: { label: string; unit: number }[]) => {
    // Le créateur n'est repris que s'il est du roster (Facturation relie la facture à sa fiche).
    const ok = putInvoicePrefill({ creator: l.p.origine === "roster" ? l.p.nom : "", brand: "", lines, doc: "devis" });
    if (!ok) return toast("Impossible de préparer le devis");
    window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: "facturation" }));
  };

  const detail = (l: Ligne) => (
    <Detail
      key={l.p.cle}
      l={l}
      taux={taux}
      vues={vuesSaisies[l.p.cle] ?? ""}
      onVues={(v) => setVuesSaisies((m) => ({ ...m, [l.p.cle]: v }))}
      onCopier={(texte) => setACopier({ nom: l.p.nom, texte })}
      onDevis={(lines) => createQuote(l, lines)}
      onKit={l.p.origine === "roster" ? () => void prepareKit(l) : undefined}
      onFiche={l.p.origine === "roster" && l.g ? () => setFiche(l.p.cle) : undefined}
      kitBusy={kitBusy}
    />
  );

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <section className={cn(BLOCK, "min-w-0 lg:col-span-7", telephone && "bg-transparent p-0")}>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Tabs
            size="sm"
            label="Profils"
            items={[{ value: "roster", label: "Roster" }, { value: "scouting", label: "Scouting" }]}
            value={origine}
            onValueChange={(v) => { setOrigine(v as "roster" | "scouting"); setChoisi(null); }}
          />
          <label className="relative min-w-[12rem] flex-1 iphone:min-w-0">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground iphone:left-4 iphone:h-4 iphone:w-4" />
            <input value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder={telephone ? "Nom" : "Nom ou @"} aria-label="Chercher un profil" className={cn(T_INPUT, "pl-8 iphone:rounded-full iphone:border-0 iphone:pl-10")} />
          </label>
          {!telephone && <HelpTip title="Grille Instagram">
            <p>Prix d'un reel = abonnés × barème par tranches (40, 22, 16, 12 puis 10 € pour 1 000 abonnés), minimum 100 €.</p>
            <p>±15 % si l'engagement est dans le quart le plus faible ou le plus fort des comptes de même taille, ±15 % selon les vues d'un reel quand on les connaît. Jamais sous la médiane des reels déjà signés.</p>
            <p>Post 60 %, carrousel 75 %, 3 stories 35 % du reel ; UGC entre 150 et 400 € ; plancher 75 %. Prix HT, à valider par Marc.</p>
          </HelpTip>}
        </div>

        {source === undefined ? (
          <div className="py-8 text-center text-[13px] text-muted-foreground">Chargement…</div>
        ) : source === null ? (
          <div className="py-8 text-center text-[13px] text-muted-foreground">Lecture impossible, réessaie dans un instant.</div>
        ) : !lignes.length ? (
          <div className="py-8 text-center text-[13px] text-muted-foreground">Aucun</div>
        ) : (
          <>
            <div className="hidden grid-cols-[minmax(0,1fr)_repeat(4,4.75rem)] gap-2 px-2 pb-2 text-[11px] font-medium text-muted-foreground md:grid">
              <span>Profil</span>
              <span className="text-right">Reel</span>
              <span className="text-right">Carrousel</span>
              <span className="text-right">3 stories</span>
              <span className="text-right">Plancher</span>
            </div>
            <ul className={telephone ? GROUPE_LIGNES : "flex flex-col"}>
              {visibles.map((l) => {
                const on = l.p.cle === choisi;
                return (
                  <li key={l.p.cle}>
                    <button
                      type="button"
                      onClick={() => setChoisi(on ? null : l.p.cle)}
                      aria-expanded={on}
                      className={cn("grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl px-2 py-2 iphone:rounded-none iphone:px-4 iphone:py-3 text-left transition-colors md:grid-cols-[minmax(0,1fr)_repeat(4,4.75rem)]", on ? "bg-primary/10" : "hover:bg-rowhover")}
                    >
                      <span className="flex min-w-0 items-center gap-2.5 iphone:gap-3.5">
                        <CreatorAvatar name={l.p.nom} photoUrl={l.p.photo} className="h-8 w-8 shrink-0 rounded-[10px] iphone:h-[42px] iphone:w-[42px] iphone:rounded-[13px] iphone:text-[13px]" />
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-medium text-foreground">{l.p.nom}</span>
                          <span className="block truncate text-[11px] text-muted-foreground">
                            {[l.p.abonnes ? `${fmtCompact(l.p.abonnes)} abonnés` : "Abonnés inconnus", l.g?.aVerifier.length ? "à vérifier" : ""].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                      </span>
                      {l.g ? (
                        <>
                          <span className="text-right text-[13px] font-semibold tabular-nums text-foreground">{formatEuro(l.g.prix.reel)}</span>
                          <span className="hidden text-right text-[13px] tabular-nums text-foreground md:block">{formatEuro(l.g.prix.carrousel)}</span>
                          <span className="hidden text-right text-[13px] tabular-nums text-foreground md:block">{formatEuro(l.g.prix.stories)}</span>
                          <span className="hidden text-right text-[13px] tabular-nums text-muted-foreground md:block">{formatEuro(l.g.prix.plancher)}</span>
                        </>
                      ) : (
                        <span className="text-right text-[12px] text-muted-foreground md:col-span-4">{EMPTY}</span>
                      )}
                    </button>
                    {on && !telephone && <div className="mb-2 mt-1 lg:hidden">{detail(l)}</div>}
                  </li>
                );
              })}
            </ul>
            {lignes.length > MAX_LIGNES && <div className={cn(SMALL, "mt-3 text-center")}>{lignes.length - MAX_LIGNES} profils de plus : affine la recherche.</div>}
          </>
        )}
      </section>

      <section className={cn(BLOCK, "hidden min-w-0 lg:sticky lg:top-4 lg:col-span-5 lg:block lg:max-h-[calc(100vh-2rem)] lg:self-start lg:overflow-y-auto")}>
        {sel ? detail(sel) : <div className="py-8 text-center text-[13px] text-muted-foreground">Choisis un profil pour voir ses prix et ses packs.</div>}
      </section>

      {/* Téléphone : ses prix s'ouvrent dans leur feuille, au lieu de s'étirer au milieu de la liste. */}
      {telephone && sel && <FeuilleFiche titre={sel.p.nom} onClose={() => setChoisi(null)}>{detail(sel)}</FeuilleFiche>}

      {kitPlan && (
        <KitRatesDialog
          title={`Media kit de ${kitPlan.nom}`}
          merge={kitPlan.merge}
          confirmLabel="Mettre au kit"
          busy={kitBusy}
          onConfirm={() => void applyKit()}
          onClose={() => setKitPlan(null)}
        />
      )}
      {ficheDe?.g && (
        <FicheTarifsDialog
          key={ficheDe.p.cle}
          profil={{ nom: ficheDe.p.nom, handle: ficheDe.p.compteIg ?? ficheDe.p.handle, photo: ficheDe.p.photo, abonnes: ficheDe.p.abonnes }}
          g={ficheDe.g}
          // Régime pas encore lu : la fiche dit seulement « hors taxes », jamais une mention à tort.
          franchise={franchise === true}
          onMail={(pdf, f) => {
            const now = Date.now();
            setFiche(null);
            setMail({ key: cleMailFiche(ficheDe.p.cle, f.marque), to: "", ...mailFiche(f), attachments: [pdf], rev: now, n: now });
          }}
          onClose={() => setFiche(null)}
        />
      )}
      {/* « Envoyer par mail » : rédacteur de mails de l'app, fiche PDF jointe. */}
      <NewMailDialog
        open={!!mail}
        floating
        expandKey={mail?.n}
        defaultBox="partnerships"
        prefill={mail}
        onClose={() => setMail(null)}
        // Le `mail` de ce rendu : l'envoi garde les fonctions du moment où il part. Une fiche
        // refaite depuis (plus récente) reste devant.
        onReopen={mail ? () => setMail((cur) => (cur && cur.key === mail.key && (cur.rev ?? 0) > (mail.rev ?? 0) ? { ...cur, n: Date.now() } : { ...mail, n: Date.now() })) : undefined}
      />
      {aCopier && (
        <ConfirmDialog
          title="Prix validé par Marc ?"
          message={`Aucun prix n'est transmis à une marque sans la validation de Marc. Copier pour ${aCopier.nom} ?`}
          confirmLabel="Copier"
          onCancel={() => setACopier(null)}
          onConfirm={() => {
            const t = aCopier.texte;
            setACopier(null);
            navigator.clipboard?.writeText(t).then(() => toast("Copié ✓")).catch(() => toast("Copie impossible"));
          }}
        />
      )}
    </div>
  );
}

/** Boutons du bas du panneau : côte à côte s'ils tiennent, sinon à la ligne, toujours pleine largeur. */
const BOUTON_BAS =
  "flex h-10 flex-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-surface px-4 text-[13px] font-medium text-foreground ring-1 ring-border transition-colors hover:bg-rowhover disabled:opacity-50 max-md:h-11";

const FORMATS_COMPO: { f: FormatCompo; label: string }[] = [
  { f: "reel", label: "Reels" },
  { f: "post", label: "Posts" },
  { f: "carrousel", label: "Carrousels" },
  { f: "stories", label: "Stories" },
  { f: "ugc", label: "Contenus UGC" },
];

/** D'où vient le prix, en trois phrases : l'engagement, les vues, les reels déjà signés. */
function phrasesCalcul(g: Grille): string[] {
  return [
    g.engagement.er === null
      ? `Engagement : non mesuré (${g.engagement.raison}), pas d'ajustement`
      : `Engagement ${g.engagement.source === "lisse" ? `lissé ${pct(g.engagement.er)} sur ${g.engagement.posts} posts` : `moyen ${pct(g.engagement.er)}`} : ${g.engagement.position === "fort" ? "quart le plus fort de sa taille, +15 %" : g.engagement.position === "faible" ? "quart le plus faible de sa taille, −15 %" : "dans la moyenne de sa taille, pas d'ajustement"}`,
    g.vues.ratio === null
      ? "Vues : inconnues, pas d'ajustement"
      : `Vues : ${String(g.vues.ratio).replace(".", ",")} fois l'attendu (28 % des abonnés)${g.vues.coef > 1 ? ", +15 %" : g.vues.coef < 1 ? ", −15 %" : ", pas d'ajustement"}`,
    g.dealMediane === null
      ? "Reels signés : aucun sur 12 mois"
      : `Reels signés sur 12 mois : médiane ${formatEuro(g.dealMediane)}${g.releveParDeals ? ", le prix est relevé à ce niveau" : ""}`,
  ];
}

function Detail({ l, taux, vues, onVues, onCopier, onDevis, onKit, onFiche, kitBusy }: {
  l: Ligne;
  taux: Taux;
  vues: string;
  onVues: (v: string) => void;
  onCopier: (texte: string) => void;
  onDevis: (lines: { label: string; unit: number }[]) => void;
  onKit?: () => void;
  /** Créateur du roster avec un prix : sa fiche tarifs en PDF, pour une marque. */
  onFiche?: () => void;
  kitBusy: boolean;
}) {
  const { p, g } = l;
  const packs = g ? prixPacks(g) : [];
  // Devis sur mesure : contenus (+1 / −1) et options du barème.
  const [compo, setCompo] = useState<Composition>(COMPO_VIDE);
  const [opts, setOpts] = useState<Options>(SANS_OPTIONS);
  const setO = (patch: Partial<Options>) => setOpts((o) => ({ ...o, ...patch }));
  const devis = g ? composer(g, compo, opts, taux) : null;
  // Les pourcentages de CE devis : ceux du barème, à changer au cas par cas.
  const large = opts.exclusivite === "large";
  const pourcentages = (classe: string) => ([
    ["Publicité, % par mois", "paidPct", opts.propre?.paidPct ?? taux.paidPct],
    ["Publicité, mois offerts", "paidFree", opts.propre?.paidFree ?? taux.paidFree ?? 0],
    ["Droits organiques, % par 3 mois", "rightsPct", opts.propre?.rightsPct ?? taux.rightsPct],
    ["Exclusivité, % par mois", large ? "exclWidePct" : "exclRestrictedPct", large ? opts.propre?.exclWidePct ?? taux.exclWidePct : opts.propre?.exclRestrictedPct ?? taux.exclRestrictedPct],
    ["Urgence, %", "rushPct", opts.propre?.rushPct ?? taux.rushPct],
    ["Lien ou code promo, %", "linkPct", opts.propre?.linkPct ?? taux.linkPct],
    ["Remise, %", "remisePct", devis?.remisePct ?? 0],
  ] as const).map(([label, cle, v]) => (
    <label key={label} className={classe}>
      <span className="min-w-0 text-foreground">{label}</span>
      <input key={`${cle}:${v}`} defaultValue={String(v).replace(".", ",")} inputMode="decimal" aria-label={label}
        className="h-9 w-16 shrink-0 rounded-md border border-border bg-surface px-1.5 text-center tabular-nums outline-none focus:border-primary max-md:h-11 max-md:text-[16px]"
        onBlur={(e) => {
          const x = parseFloat(e.target.value.replace(",", "."));
          if (!Number.isFinite(x) || x < 0 || x > 100) { e.target.value = String(v).replace(".", ","); return; }
          if (x === v) return;
          setO(cle === "remisePct" ? { remisePct: x } : { propre: { ...opts.propre, [cle]: x } });
        }} />
    </label>
  ));
  const propres = opts.remisePct !== undefined || Object.keys(opts.propre ?? {}).length > 0;
  const barema = () => setOpts(({ propre: _p, remisePct: _r, ...o }) => o);
  const vide = !devis || devis.lignes.length === 0;
  const telephone = useIosPhone();
  const zoneDevis = useRef<HTMLDivElement>(null);
  const [calcul, setCalcul] = useState(false);
  const manque = `Pas d'abonnés Instagram connus : aucun prix calculé.${p.origine === "roster" ? " Son Instagram n'est pas relu par l'app." : " Relis son profil depuis la page Scouting."}`;

  // Téléphone : le prix du reel en grand, les actions, puis une carte blanche par sujet (Marc, 30/12/2026 :
  // « rends plus beau »). Chaque ligne a son titre à gauche et sa commande à droite.
  if (telephone) {
    if (!g) return <p className="rounded-[24px] bg-surface px-4 py-3.5 text-[15px] text-muted-foreground">{manque}</p>;
    const carte = "divide-y divide-border overflow-hidden rounded-[24px] bg-surface px-4";
    const ligne = (titre: string, detail: string | null, droite: ReactNode) => (
      <div key={titre} className="flex min-h-14 items-center justify-between gap-3 py-2">
        <span className="min-w-0">
          <span className="block text-[15px] leading-snug text-foreground">{titre}</span>
          {detail && <span className="block text-[13px] leading-snug tabular-nums text-muted-foreground">{detail}</span>}
        </span>
        {droite}
      </div>
    );
    const titre = "flex items-center gap-1 px-1 pb-2.5 pt-3 text-[17px] font-medium tracking-[-0.02em] text-foreground";
    return (
      <>
        <CarteTotal
          label="Un reel"
          valeur={formatEuro(g.prix.reel)}
          note={`Plancher ${formatEuro(g.prix.plancher)} · UGC ${formatEuro(g.prix.ugc)}`}
          droite={p.photo ? <CreatorAvatar name={p.nom} photoUrl={p.photo} className="h-12 w-12" /> : undefined}
          blocs={[
            { label: "Post", valeur: formatEuro(g.prix.post) },
            { label: "Carrousel", valeur: formatEuro(g.prix.carrousel) },
            { label: "3 stories", valeur: formatEuro(g.prix.stories) },
          ]}
        />
        <ActionsFiche
          actions={[
            { mot: "Copier", icone: Copy, onClick: () => onCopier(texteGrille(p.nom, g, packs, formatEuro)) },
            ...(onKit ? [{ mot: "Au kit", nom: "Mettre au kit", icone: ImageIcon, onClick: () => { if (!kitBusy) onKit(); } }] : []),
            ...(onFiche ? [{ mot: "Fiche PDF", icone: FileDown, onClick: onFiche }] : []),
          ]}
        />
        {g.aVerifier.map((x) => (
          <p key={x} className="flex items-start gap-2 px-1 text-[13px] leading-snug text-muted-foreground"><TriangleAlert className="mt-px h-4 w-4 shrink-0 text-pill-wait" /> {x}</p>
        ))}

        <div>
          <h3 className={titre}>Packs</h3>
          <ul className={carte}>
            {packs.map((k) => (
              <li key={k.id}>
                <button
                  type="button"
                  aria-label={`${k.nom} : partir de ce pack`}
                  onClick={() => { setCompo({ ...COMPO_VIDE, ...k.contenu }); zoneDevis.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }}
                  className="flex min-h-16 w-full items-center justify-between gap-3 py-2.5 text-left active:opacity-60"
                >
                  <span className="min-w-0">
                    <span className="block text-[15px] leading-snug text-foreground">{k.nom}</span>
                    <span className="line-clamp-2 text-[13px] leading-snug text-muted-foreground">{k.resume}</span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-[17px] font-medium leading-none tabular-nums text-foreground">{formatEuro(k.prix)}</span>
                    <span className="flex items-center gap-1.5 text-[12px] tabular-nums text-muted-foreground"><s>{formatEuro(k.unitaire)}</s><StatusPill tone="ok" size="xs">−{k.remise} %</StatusPill></span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <JustifPrix g={g} packs={packs} devis={vide ? null : devis} compo={compo} titre={titre} />

        <div ref={zoneDevis} role="group" aria-label="Devis sur mesure" className="scroll-mt-16">
          <h3 className={titre}>
            Devis sur mesure
            <HelpTip title="Devis sur mesure">
              <p>Ajoute les contenus avec + et −, ou touche un pack.</p>
              <p>Remise : 2 contenus −15 %, 3 à 5 −20 %, 6 et plus −25 %. 3 stories comptent pour 1. Pas de remise sur l'UGC.</p>
            </HelpTip>
            {!vide && <button type="button" onClick={() => { setCompo(COMPO_VIDE); setOpts(SANS_OPTIONS); }} className="ml-auto text-[15px] font-normal text-primary active:opacity-60">Effacer</button>}
          </h3>
          <div className={carte}>
            {FORMATS_COMPO.map(({ f, label }) => ligne(label, f === "stories" ? `${formatEuro(g.prix.stories)} les 3` : formatEuro(g.prix[f]), (
              <Stepper serre label={LIBELLES[f]} value={compo[f]} max={f === "stories" ? 60 : 20} onChange={(n) => setCompo((c) => ({ ...c, [f]: n }))} />
            )))}
          </div>
          <div className={cn(carte, "mt-3")}>
            {ligne("Droits organiques", null, <Stepper serre label="Droits organiques" value={opts.droitsTranches} max={8} unit={(n) => (n ? `${n * 3} mois` : "Aucun")} onChange={(n) => setO({ droitsTranches: n })} />)}
            {ligne("Paid media", null, <Stepper serre label="Paid media" value={opts.paidMois} max={12} unit={(n) => (n ? `${n} mois` : "Aucun")} onChange={(n) => setO({ paidMois: n })} />)}
            {ligne("Exclusivité", null, (
              <Picker
                valeur
                ariaLabel="Exclusivité"
                className="[&_button]:text-[15px]!"
                value={opts.exclusivite}
                onChange={(v) => setO({ exclusivite: v as Options["exclusivite"], exclusiviteMois: v === "aucune" ? 0 : Math.max(1, opts.exclusiviteMois) })}
                options={[{ value: "aucune", label: "Aucune" }, { value: "restreinte", label: "Restreinte" }, { value: "large", label: "Large" }]}
              />
            ))}
            {opts.exclusivite !== "aucune" && ligne("Durée", null, <Stepper serre label="Durée de l'exclusivité" value={opts.exclusiviteMois} min={1} max={12} unit={(n) => `${n} mois`} onChange={(n) => setO({ exclusiviteMois: n })} />)}
            {ligne("Urgence", `Publication sous ${taux.rushDays} jours`, <IosSwitch label="Urgence" checked={opts.urgence} onChange={(v) => setO({ urgence: v })} />)}
            {ligne("Lien ou code promo", taux.linkPct > 0 ? null : "Inclus dans le prix", <IosSwitch label="Lien en bio ou code promo" checked={opts.lienCode} onChange={(v) => setO({ lienCode: v })} />)}
          </div>
          <details className={cn(carte, "mt-3")}>
            <summary className="flex min-h-14 cursor-pointer items-center justify-between text-[15px] text-foreground">Pourcentages de ce devis{propres && <span className="text-[13px] text-primary">Modifiés</span>}</summary>
            <div className="pb-3">{pourcentages("flex min-h-12 items-center justify-between gap-3 text-[15px]")}
              {propres && <button type="button" onClick={barema} className="mt-2 min-h-11 text-[15px] text-primary">Revenir au barème</button>}</div>
          </details>
          {devis && !vide && (
            <div className="mt-3 rounded-[24px] bg-surface p-4">
              <ul className="flex flex-col gap-1.5 text-[13px] leading-snug">
                {lignesFacture(devis).map((x) => (
                  <li key={x.label} className="flex justify-between gap-3">
                    <span className="min-w-0 text-muted-foreground">{x.label}</span>
                    <span className="shrink-0 tabular-nums text-foreground">{formatEuro(x.unit)}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex items-end justify-between gap-3 border-t border-border pt-3">
                <span>
                  <span className="block text-[15px] text-foreground">Total HT</span>
                  <span className="block text-[13px] tabular-nums text-muted-foreground">Plancher {formatEuro(devis.plancher)}</span>
                </span>
                <span className="text-[28px] font-medium leading-none tracking-[-0.03em] tabular-nums text-foreground">{formatEuro(devis.total)}</span>
              </div>
              <div className="mt-4 flex gap-2">
                <button type="button" aria-label="Copier le devis" onClick={() => onCopier(texteDevis(p.nom, devis, formatEuro))} className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-field text-foreground active:opacity-60"><Copy className="h-5 w-5" /></button>
                <button type="button" onClick={() => onDevis(lignesFacture(devis))} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-primary text-[16px] font-medium text-primary-foreground active:opacity-80"><FileText className="h-[18px] w-[18px]" /> Créer le devis</button>
              </div>
            </div>
          )}
        </div>

        <div className={cn(carte, "mt-3")}>
          <label className="flex min-h-14 items-center justify-between gap-3 py-2">
            <span className="flex min-w-0 items-center gap-1 text-[15px] text-foreground">
              Vues d'un reel
              <HelpTip title="Vues d'un reel"><p>Recopie ses statistiques Instagram, surtout si ses likes sont cachés. Rien n'est enregistré.</p></HelpTip>
            </span>
            <input inputMode="numeric" aria-label="Vues médianes d'un reel" value={vues} onChange={(e) => onVues(e.target.value)} placeholder={p.vues ? String(p.vues) : "Ex : 8 000"} className="h-10 w-28 rounded-full bg-field px-3.5 text-right text-[16px] tabular-nums text-foreground outline-none placeholder:text-faint" />
          </label>
          <div>
            <button type="button" onClick={() => setCalcul((v) => !v)} aria-expanded={calcul} className="flex min-h-14 w-full items-center justify-between gap-3 text-left text-[15px] text-foreground">
              Détail du calcul <ChevronDown className={cn("h-5 w-5 text-faint transition-transform", calcul && "rotate-180")} />
            </button>
            {calcul && (
              <ul className="flex flex-col gap-1.5 pb-4 text-[13px] leading-snug text-muted-foreground">
                {detailTranches(g.abonnes).map((t) => (
                  <li key={t.de} className="flex justify-between gap-3">
                    <span>{`${t.de.toLocaleString("fr-FR")} à ${t.a.toLocaleString("fr-FR")} abonnés × ${t.eur} €`}</span>
                    <span className="tabular-nums text-foreground">{formatEuro(Math.round(t.montant))}</span>
                  </li>
                ))}
                <li className="flex justify-between gap-3 text-foreground"><span>Prix de base d'un reel</span><span className="tabular-nums">{formatEuro(Math.round(g.base))}</span></li>
                {phrasesCalcul(g).map((x) => <li key={x}>{x}</li>)}
              </ul>
            )}
          </div>
        </div>
        <p className="px-4 pb-2 text-center text-[13px] leading-snug text-muted-foreground">Prix HT, à faire valider par Marc avant tout envoi.</p>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <CreatorAvatar name={p.nom} photoUrl={p.photo} className="h-10 w-10 shrink-0" />
        <div className="min-w-0">
          <div className="truncate text-[15px] font-semibold text-foreground">{p.nom}</div>
          <div className="truncate text-[12px] text-muted-foreground">
            {[ORIGINE_LABEL[p.origine], p.abonnes ? `${fmtCompact(p.abonnes)} abonnés Instagram` : ""].filter(Boolean).join(" · ")}
          </div>
        </div>
      </div>

      {!g ? (
        <div className="rounded-xl bg-panel p-3 text-[13px] text-muted-foreground">
          Pas d'abonnés Instagram connus : aucun prix calculé.{p.origine === "roster" ? " Son Instagram n'est pas relu par l'app." : " Relis son profil depuis la page Scouting."}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {([
              ["Reel", g.prix.reel],
              ["Post", g.prix.post],
              ["Carrousel", g.prix.carrousel],
              ["3 stories", g.prix.stories],
              ["UGC", g.prix.ugc],
              ["Plancher reel", g.prix.plancher],
            ] as const).map(([label, v]) => (
              <div key={label} className="rounded-xl bg-panel px-3 py-2">
                <div className={SMALL}>{label}</div>
                <div className="text-[15px] font-semibold tabular-nums text-foreground">{formatEuro(v)}</div>
              </div>
            ))}
          </div>

          <div>
            <div className="mb-2 text-[13px] font-semibold text-foreground">Packs</div>
            <ul className="flex flex-col gap-1.5">
              {packs.map((k) => (
                <li key={k.id}>
                  <button
                    type="button"
                    onClick={() => setCompo({ ...COMPO_VIDE, ...k.contenu })}
                    title="Partir de ce pack dans le devis sur mesure"
                    className="flex w-full items-center justify-between gap-3 rounded-xl bg-panel px-3 py-2 text-left transition-colors hover:bg-rowhover"
                  >
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-medium text-foreground">{k.nom}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">{k.resume}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-[13px] font-semibold tabular-nums text-foreground">{formatEuro(k.prix)}</span>
                    <span className="block text-[11px] tabular-nums text-muted-foreground"><s>{formatEuro(k.unitaire)}</s> · −{k.remise} %</span>
                  </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <JustifPrix g={g} packs={packs} devis={vide ? null : devis} compo={compo} titre="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-foreground" />

          <div>
            <div className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
              Devis sur mesure
              <HelpTip title="Devis sur mesure">
                <p>Ajoute les contenus avec + et −, ou touche un pack.</p>
                <p>Remise : 2 contenus −15 %, 3 à 5 −20 %, 6 et plus −25 %. 3 stories comptent pour 1. Pas de remise sur l'UGC.</p>
              </HelpTip>
            </div>
            <div className="flex flex-col gap-1.5">
              {FORMATS_COMPO.map(({ f, label }) => (
                <div key={f} className="flex items-center justify-between gap-3">
                  <span className="min-w-0 text-[13px] text-foreground">
                    {label}
                    <span className="ml-1.5 text-[11px] text-muted-foreground">{f === "stories" ? `${formatEuro(g.prix.stories)} les 3` : formatEuro(g.prix[f])}</span>
                  </span>
                  <Stepper label={LIBELLES[f]} value={compo[f]} max={f === "stories" ? 60 : 20} onChange={(n) => setCompo((c) => ({ ...c, [f]: n }))} />
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-col gap-1.5 rounded-xl bg-panel p-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[13px] text-foreground">Droits organiques</span>
                <Stepper label="Droits organiques" value={opts.droitsTranches} max={8} unit={(n) => (n ? `${n * 3} mois` : "Aucun")} onChange={(n) => setO({ droitsTranches: n })} />
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[13px] text-foreground">Paid media</span>
                <Stepper label="Paid media" value={opts.paidMois} max={12} unit={(n) => (n ? `${n} mois` : "Aucun")} onChange={(n) => setO({ paidMois: n })} />
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="w-32 shrink-0">
                  <Picker
                    ariaLabel="Exclusivité"
                    value={opts.exclusivite}
                    onChange={(v) => setO({ exclusivite: v as Options["exclusivite"], exclusiviteMois: v === "aucune" ? 0 : Math.max(1, opts.exclusiviteMois) })}
                    options={[{ value: "aucune", label: "Sans exclusivité" }, { value: "restreinte", label: "Exclu. restreinte" }, { value: "large", label: "Exclu. large" }]}
                  />
                </span>
                {opts.exclusivite !== "aucune" && <Stepper label="Exclusivité" value={opts.exclusiviteMois} min={1} max={12} unit={(n) => `${n} mois`} onChange={(n) => setO({ exclusiviteMois: n })} />}
              </div>
              <CheckRow checked={opts.urgence} onChange={(v) => setO({ urgence: v })}>Urgence, publication sous {taux.rushDays} jours</CheckRow>
              <CheckRow checked={opts.lienCode} onChange={(v) => setO({ lienCode: v })}>Lien en bio ou code promo{taux.linkPct > 0 ? "" : ", inclus"}</CheckRow>
            </div>
            <details className="mt-3 rounded-xl bg-panel p-3 text-[13px]">
              <summary className="cursor-pointer text-foreground">Pourcentages de ce devis{propres && <span className="ml-2 text-primary">Modifiés</span>}</summary>
              <div className="mt-2 flex flex-col gap-1">{pourcentages("flex items-center justify-between gap-3")}
                {propres && <button type="button" onClick={barema} className="mt-1 self-start text-primary max-md:min-h-11">Revenir au barème</button>}</div>
            </details>
            {devis && !vide && (
              <div className="mt-3 rounded-xl bg-panel p-3">
                <ul className="flex flex-col gap-1 text-[12px]">
                  {lignesFacture(devis).map((x) => (
                    <li key={x.label} className="flex justify-between gap-3">
                      <span className="min-w-0 text-muted-foreground">{x.label}</span>
                      <span className="shrink-0 tabular-nums text-foreground">{formatEuro(x.unit)}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-2 flex items-baseline justify-between gap-3 border-t border-border pt-2">
                  <span className="text-[13px] font-semibold text-foreground">Total HT</span>
                  <span className="text-[17px] font-semibold tabular-nums text-foreground">{formatEuro(devis.total)}</span>
                </div>
                <div className="flex justify-between gap-3 text-[11px] text-muted-foreground">
                  <span>Plancher de négociation</span>
                  <span className="tabular-nums">{formatEuro(devis.plancher)}</span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => onCopier(texteDevis(p.nom, devis, formatEuro))} className="flex h-10 items-center justify-center gap-1.5 rounded-full bg-surface text-[13px] font-medium text-foreground transition-colors hover:bg-rowhover max-md:h-11">
                    <Copy className="h-4 w-4" /> Copier
                  </button>
                  <button type="button" onClick={() => onDevis(lignesFacture(devis))} className="flex h-10 items-center justify-center gap-1.5 rounded-full bg-primary text-[13px] font-semibold text-primary-foreground max-md:h-11">
                    <FileText className="h-4 w-4" /> Créer le devis
                  </button>
                </div>
              </div>
            )}
            {!vide && (
              <button type="button" onClick={() => { setCompo(COMPO_VIDE); setOpts(SANS_OPTIONS); }} className="mt-2 text-[12px] text-muted-foreground underline-offset-2 hover:underline">
                Tout effacer
              </button>
            )}
          </div>

          <div>
            <div className="mb-2 text-[13px] font-semibold text-foreground">Calcul</div>
            <ul className="flex flex-col gap-1 text-[12px] text-muted-foreground">
              {detailTranches(g.abonnes).map((t) => (
                <li key={t.de} className="flex justify-between gap-3">
                  <span>{`${t.de.toLocaleString("fr-FR")} à ${t.a.toLocaleString("fr-FR")} abonnés × ${t.eur} €`}</span>
                  <span className="tabular-nums text-foreground">{formatEuro(Math.round(t.montant))}</span>
                </li>
              ))}
              <li className="flex justify-between gap-3 font-medium text-foreground">
                <span>Prix de base d'un reel</span>
                <span className="tabular-nums">{formatEuro(Math.round(g.base))}</span>
              </li>
              {phrasesCalcul(g).map((x) => <li key={x}>{x}</li>)}
            </ul>
            <label className="mt-3 flex flex-col gap-1">
              <span className={cn(SMALL, "flex items-center gap-1")}>
                <TitreChamp>Vues médianes d'un reel</TitreChamp>
                <HelpTip title="Vues d'un reel">
                  <p>Recopie ses statistiques Instagram, surtout si ses likes sont cachés. Rien n'est enregistré.</p>
                </HelpTip>
              </span>
              <input inputMode="numeric" value={vues} onChange={(e) => onVues(e.target.value)} placeholder={p.vues ? String(p.vues) : "Ex : 8 000"} className={T_INPUT} />
            </label>
          </div>

          {g.aVerifier.length > 0 && (
            <ul className="flex flex-col gap-1 rounded-xl bg-[var(--st-wait-bg)] p-3 text-[12px] text-[var(--st-wait)]">
              {g.aVerifier.map((x) => <li key={x}>{x}</li>)}
            </ul>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onCopier(texteGrille(p.nom, g, packs, formatEuro))}
              className={BOUTON_BAS}
            >
              <Copy className="h-4 w-4" /> Copier
            </button>
            {onKit && (
              <button
                type="button"
                disabled={kitBusy}
                onClick={onKit}
                className={BOUTON_BAS}
              >
                <ImageIcon className="h-4 w-4" /> Mettre au kit
              </button>
            )}
            {onFiche && (
              <button type="button" onClick={onFiche} title="Sa fiche de prix en PDF, à envoyer à une marque (sans le plancher)" className={BOUTON_BAS}>
                <FileDown className="h-4 w-4" /> Fiche PDF
              </button>
            )}
          </div>
          <div className="text-center text-[11px] text-faint">Prix HT indicatifs. Aucun prix transmis à une marque sans validation de Marc.</div>
        </>
      )}
    </div>
  );
}
