import { glisser } from "@/lib/glisser";
import { RetourFiche } from "@/components/mobile/retour-fiche";
import { useEffect, useState } from "react";
import { useIsWide } from "@/lib/iosUi";
import { ChevronLeft } from "@/components/icons";
import { TtpProposition } from "@/components/icons/ttp-icons";
import { MasterList } from "@/components/brand-tile";
import { AddButton, InlineForm, TextAreaField, TextField } from "@/components/ui/form";
import { CreatorAvatar } from "@/components/ui/creator-avatar";
import { CreatorMultiPicker } from "@/components/ui/creator-multi-picker";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingRows } from "@/components/ui/loading";
import { PageHeaderRow } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/animated-tabs";
import { toast } from "@/components/ui/toast";
import { toastTrashed } from "@/lib/trashUndo";
import { CollabsChamps, IdeeChamps, LanguePicker, Media, PETIT, Rang } from "@/components/page-vente-champs";
import type { LanguePage } from "../../supabase/functions/_shared/pageVenteLangue.ts";
import { EditeurPage, ETATS, mailDuContact } from "@/components/page-vente-editeur";
import { TitreChamp } from "@/components/ui/titre-champ";
import { fmtDay } from "@/lib/dates";
import { useIntent } from "@/lib/openIntent";
import { creerPage, ecrireFicheVente, lireFicheVente, lirePages, relirePage, type Lecture, type Proposition } from "@/lib/pagesVenteDb";
import { matchQuery, useSearch } from "@/lib/search";
import { supabase } from "@/lib/supabase";
import { todayParis } from "@/lib/useExclusivites";
import { useCreators, type CreatorLite } from "@/lib/useCreators";
import { useLiveKey } from "@/lib/useLive";
import { useStickyState } from "@/lib/useStickyState";
import { cn, titleCase } from "@/lib/utils";
import { etatPage, lireFiche, lirePage, MAX, resumeSuivi, type EtatPage, type FicheVente } from "../../supabase/functions/_shared/pageVente.ts";

/**
 * Pages de vente (demande de Marc, 28 décembre 2026) : une page privée par marque, avec l'idée, les
 * créateurs et trois formules, au lieu d'un mail avec des prix. Règles : docs/pages-de-vente.md.
 * Onglet « Créateurs » : le dossier de vente de chacun, repris dans chaque nouvelle page.
 */
const ORDRE: EtatPage[] = ["en_ligne", "brouillon", "expiree", "coupee"];
type Deal = { id: string; brand: string; creator?: string | null; contact_id?: string | null };

export function PagesVente() {
  const [onglet, setOnglet] = useStickyState<"pages" | "createurs">("pagesvente:onglet", ["pages", "createurs"], "pages");
  const [lu, setLu] = useState<Lecture | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const large = useIsWide();
  const [detail, setDetail] = useState(false); // téléphone : la fiche par-dessus la liste
  const [form, setForm] = useState<{ marque: string; createurs: string[]; langue?: LanguePage; deal?: Deal } | null>(null);
  const [mail, setMail] = useState<Record<string, string>>({});
  const live = useLiveKey();
  const { query } = useSearch();
  const creators = useCreators().filter((c) => !/inactif|archiv/i.test(c.status ?? ""));
  const jour = todayParis();

  useEffect(() => {
    let vivant = true;
    void lirePages().then((r) => { if (vivant) setLu((avant) => ("erreur" in r && avant && "pages" in avant ? avant : r)); });
    return () => { vivant = false; };
  }, [live]);
  const pages = lu && "pages" in lu ? lu.pages : [];
  const poser = (l: Proposition) => setLu((r) => (r && "pages" in r ? { ...r, pages: r.pages.some((x) => x.id === l.id) ? r.pages.map((x) => (x.id === l.id ? l : x)) : [l, ...r.pages] } : r));
  const ouvrir = (id: string) => glisser("avant", () => { setOnglet("pages"); setSel(id); setDetail(true); });

  // Un lien (« Ouvrir dans l'app » d'Alfred, notification) : cette page. Le bouton du Pipeline : la page de ce deal.
  useIntent("page-vente:open", (id) => {
    if (!id) return;
    ouvrir(id);
    void relirePage(id).then((l) => { if (l) poser(l); });
  });
  useIntent("page-vente:deal", (id) => {
    if (!id) return;
    void (async () => {
      const [{ data: d }, { data: p, error }] = await Promise.all([
        supabase.from("prospects").select("*").eq("id", id).maybeSingle(),
        supabase.from("propositions").select("*").eq("prospect_id", id).order("created_at", { ascending: false }).limit(1),
      ]);
      if (error || !d) return;
      const deja = (p as Proposition[] | null)?.[0];
      if (deja) { poser(deja); return ouvrir(deja.id); }
      setOnglet("pages");
      const deal = d as Deal;
      setForm({ marque: deal.brand, createurs: deal.creator ? [deal.creator] : [], deal });
    })();
  });

  const visibles = pages.filter((p) => matchQuery(query, p.marque, ...lirePage(p.brouillon).createurs.map((c) => c.nom)));
  const page = visibles.find((p) => p.id === sel) ?? visibles[0];
  const suiviDe = (id: string) => (lu && "pages" in lu ? lu.suivi.filter((s) => s.proposition_id === id) : []);
  const idPage = page?.id;
  useEffect(() => {
    if (!page || mail[page.id] !== undefined) return;
    void mailDuContact(page).then((m) => setMail((x) => ({ ...x, [page.id]: m })));
    // L'adresse ne change pas avec le contenu : relue seulement pour une autre page.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [idPage]);

  const creer = async () => {
    if (!form) return;
    const ids = form.createurs.flatMap((n) => { const c = creators.find((x) => x.name.toLowerCase() === n.toLowerCase()); return c ? [c.id] : []; });
    if (!form.marque.trim()) { toast("Écris le nom de la marque"); return; }
    if (!ids.length || ids.length > 3) { toast("Choisis un à trois créateurs"); return; }
    const l = await creerPage({ marque: form.marque.trim(), createurs: ids, jour, contact_id: form.deal?.contact_id, prospect_id: form.deal?.id, langue: form.langue });
    if (!l) { toast("Erreur, réessaie"); return; }
    poser(l);
    setForm(null);
    ouvrir(l.id);
    toast("Brouillon prêt ✓");
  };

  const entete = (
    <PageHeaderRow>
      <Tabs label="Pages ou créateurs" value={onglet} onValueChange={(v) => { setOnglet(v as "pages" | "createurs"); setDetail(false); }} items={[{ value: "pages", label: "Pages", count: pages.length || undefined }, { value: "createurs", label: "Créateurs" }]} />
      {onglet === "pages" && <AddButton navBar label="Nouvelle page" onClick={() => setForm({ marque: "", createurs: [] })} />}
    </PageHeaderRow>
  );
  if (!lu) return <div>{entete}<LoadingRows /></div>;
  if ("absente" in lu) return <EmptyState icon={TtpProposition} title="Pas encore ouverte" text="Cette page attend la mise à jour de la base (SQL du 28 décembre)." />;
  if ("erreur" in lu) return <div>{entete}<EmptyState icon={TtpProposition} title="Lecture impossible" text="Vérifie ta connexion : la page se relit toute seule." /></div>;

  const retour = (
    <RetourFiche label={onglet === "pages" ? "Pages" : "Créateurs"} onClick={() => setDetail(false)} ouvert={detail}><button type="button" onClick={() => setDetail(false)} className="mb-2 flex min-h-11 items-center gap-1 text-[16px] font-medium text-primary lg:hidden">
      <ChevronLeft className="h-4 w-4" /> {onglet === "pages" ? "Pages" : "Créateurs"}
    </button></RetourFiche>
  );
  return (
    <div>
      {entete}
      {onglet === "createurs" ? <Dossiers creators={creators} query={query} detail={detail} setDetail={setDetail} retour={retour} /> : (
        <>
          <InlineForm open={!!form} title="Nouvelle page de vente" submitLabel="Préparer" onClose={() => setForm(null)} onSubmit={creer}>
            <TextField label="Marque" value={form?.marque ?? ""} onChange={(marque) => setForm((f) => f && { ...f, marque })} />
            <LanguePicker value={form?.langue ?? "fr"} onChange={(langue) => setForm((f) => f && { ...f, langue })} />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:min-w-[220px]">
              <span className="text-[12px] font-medium text-muted-foreground"><TitreChamp>Un à trois créateurs</TitreChamp></span>
              <CreatorMultiPicker ariaLabel="Créateurs de la page" value={form?.createurs ?? []} onChange={(createurs) => setForm((f) => f && { ...f, createurs })} creators={creators} />
            </div>
          </InlineForm>
          {!page ? (
            <EmptyState icon={TtpProposition} title={query.trim() ? `Aucun résultat pour « ${query} »` : "Aucune page"} />
          ) : (
            <div className="grid items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
              <div className={cn("min-w-0", detail && "max-lg:hidden")}>
                <MasterList
                  groups={ORDRE.map((e) => ({ key: e, label: ETATS[e].label, items: visibles.filter((p) => etatPage(p, jour) === e) }))}
                  selectedId={page.id}
                  onPick={ouvrir}
                  row={(p) => {
                    const c = lirePage(p.brouillon), s = resumeSuivi(suiviDe(p.id));
                    return {
                      tile: <CreatorAvatar name={c.createurs[0]?.nom ?? p.marque} photoUrl={c.createurs[0]?.photo || null} alt="" className="h-9 w-9 shrink-0 rounded-[11px] text-[12px] iphone:h-[42px] iphone:w-[42px] iphone:rounded-[13px] iphone:text-[13px]" />,
                      title: p.marque,
                      sub: [s.ouvertures ? `Ouverte ${s.ouvertures} fois` : "", c.createurs.map((x) => x.nom).join(", "), etatPage(p, jour) === "en_ligne" ? `jusqu'au ${fmtDay(lirePage(p.publie).validite)}` : ""].filter(Boolean).join(" · "),
                    };
                  }}
                />
              </div>
              <div className={cn("min-w-0", !detail && "max-lg:hidden")}>
                {retour}
                {/* Écran étroit : pas avant d'avoir ouvert la fiche (cachée, elle remettait déjà un brouillon à jour).
                    Ouverte une fois, elle reste : un enregistrement raté s'y réessaie. */}
                {(large || detail || sel === page.id) && <EditeurPage key={page.id} ligne={page} suivi={suiviDe(page.id)} contactMail={mail[page.id] ?? ""} creators={creators} jour={jour} onChange={poser}
                  onSupprimee={(id) => {
                    setLu((r) => (r && "pages" in r ? { ...r, pages: r.pages.filter((x) => x.id !== id) } : r));
                    setSel(null);
                    setDetail(false);
                    toastTrashed("propositions", id, () => void relirePage(id).then((l) => { if (l) poser(l); }));
                  }} />}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Dossiers({ creators, query, detail, setDetail, retour }: { creators: CreatorLite[]; query: string; detail: boolean; setDetail: (v: boolean) => void; retour: React.ReactNode }) {
  const [sel, setSel] = useState<string | null>(null);
  const liste = creators.filter((c) => matchQuery(query, c.name, c.handle ?? ""));
  const c = liste.find((x) => x.id === sel) ?? liste[0];
  if (!c) return <EmptyState icon={TtpProposition} title="Aucun" />;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
      <div className={cn("min-w-0", detail && "max-lg:hidden")}>
        <MasterList groups={[{ key: "tous", label: "Créateurs", items: liste }]} selectedId={c.id} onPick={(id) => glisser("avant", () => { setSel(id); setDetail(true); })}
          row={(x) => ({ tile: <CreatorAvatar name={x.name} photoUrl={x.photo_url} alt="" className="h-9 w-9 shrink-0 rounded-[11px] text-[12px] iphone:h-[42px] iphone:w-[42px] iphone:rounded-[13px] iphone:text-[13px]" />, title: titleCase(x.name), sub: x.handle ?? "" })} />
      </div>
      <div className={cn("min-w-0", !detail && "max-lg:hidden")}>{retour}<Dossier key={c.id} c={c} /></div>
    </div>
  );
}

const FORMULES: [string, string][] = [["trois", "Trois mois"], ["deux", "Deux vidéos"], ["un", "Une vidéo"]];
function Dossier({ c }: { c: CreatorLite }) {
  const [f, setF] = useState<FicheVente | null>(null);
  const [version, setVersion] = useState(0);
  const [par, setPar] = useState("");
  const [sale, setSale] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const live = useLiveKey();
  useEffect(() => {
    if (sale) return; // une modification en cours n'est jamais remplacée
    let vivant = true;
    void lireFicheVente(c.id).then((r) => {
      if (!vivant || !r || "absente" in r) return;
      setF(r.contenu);
      setVersion(r.version);
      setPar(r.maj_le ? `Modifié le ${fmtDay(r.maj_le)}${r.maj_par ? ` par ${r.maj_par}` : ""}` : "Rien de rempli");
    });
    return () => { vivant = false; };
  }, [c.id, live, sale]);
  if (!f) return <LoadingRows />;
  const maj = (patch: Partial<FicheVente>) => { setF({ ...f, ...patch }); setSale(true); };
  const enregistrer = async () => {
    setOccupe(true);
    const v = await ecrireFicheVente(c.id, version, lireFiche(f));
    setOccupe(false);
    if (v === null) return toast("Non enregistré : le dossier a changé ailleurs. Copie ton texte, puis rouvre la page");
    setVersion(v);
    setSale(false);
    toast("Enregistré ✓");
  };
  return (
    <section className="flex flex-col gap-4 rounded-[24px] bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[22px] font-semibold leading-tight tracking-[-0.02em] text-foreground">{titleCase(c.name)}</h2>
          <p className="mt-1 text-[13px] text-muted-foreground">{sale ? "Changements pas enregistrés" : par}</p>
        </div>
        <button type="button" disabled={!sale || occupe} onClick={() => void enregistrer()} className={cn(PETIT, sale && "bg-primary text-primary-foreground hover:bg-primary hover:opacity-90")}>Enregistrer</button>
      </div>
      <TextField label="Ce qu'il apporte" value={f.role} onChange={(role) => maj({ role })} placeholder="Installer la confiance" />
      <TextAreaField label="Son univers" rows={2} value={f.accroche} onChange={(accroche) => maj({ accroche })} />
      <TextAreaField label="Ses atouts, un par ligne" rows={3} value={f.atouts.join("\n")} onChange={(t) => maj({ atouts: t.split("\n").slice(0, MAX.atouts) })} />
      <TextAreaField label="Ses limites, pour toi seulement" rows={2} value={f.limites} onChange={(limites) => maj({ limites })} />
      <TextField label="Compte et univers (vide : son media kit)" value={f.compte} onChange={(compte) => maj({ compte })} />
      <Rang>
        <Media label="Photo (vide : son media kit)" genre="image" url={f.photo} onChange={(photo) => maj({ photo })} />
        <Media label="Image d'ouverture" genre="image" url={f.ouverture.image} onChange={(image) => maj({ ouverture: { ...f.ouverture, image } })} />
        <Media label="Vidéo d'ouverture" genre="video" url={f.ouverture.video} onChange={(video) => maj({ ouverture: { ...f.ouverture, video } })} />
      </Rang>
      <label className="flex min-h-11 items-center gap-3 text-[14px] text-foreground">
        <input type="checkbox" checked={f.sansAbonnes} onChange={(e) => maj({ sansAbonnes: e.target.checked })} className="h-5 w-5 accent-primary" />
        Ne jamais citer son nombre d'abonnés
      </label>
      <Rang>{FORMULES.map(([k, nom]) => <TextField key={k} label={`${nom}, prix HT (vide : la grille)`} keyboard="numeric" value={f.prix[k] ? String(f.prix[k]) : ""} onChange={(v) => maj({ prix: { ...f.prix, [k]: Number(v.replace(/\D/g, "")) || 0 } })} />)}</Rang>
      <CollabsChamps v={f.collabs} onChange={(collabs) => maj({ collabs })} />
      <h3 className="mt-2 text-[16px] font-semibold text-foreground">Son idée de vidéo</h3>
      <IdeeChamps v={f.idee} onChange={(idee) => maj({ idee })} />
    </section>
  );
}
