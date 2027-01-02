import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Copy, Eye, Globe, Link2, Mail, Monitor, Plus, Scissors, Smartphone, Trash2, X } from "@/components/icons";
import { ActionMenu, askConfirm } from "@/components/ui/action-menu";
import { CreatorPickerField } from "@/components/ui/creator-picker";
import { TextAreaField, TextField } from "@/components/ui/form";
import { HelpTip } from "@/components/ui/help-tip";
import { toast } from "@/components/ui/toast";
import { DetailRows } from "@/components/brand-tile";
import { NewMailDialog } from "@/components/mail-tools";
import { Apercu, Bloc, ChiffresChamps, DeuxTitres, IdeeChamps, CollabsChamps, IdeesChamps, LanguePicker, Liste, Media, PETIT, Rang } from "@/components/page-vente-champs";
import { fmtDay, fmtDayTime } from "@/lib/dates";
import { DEAL_MINIMUM_HT } from "@/lib/devisPlus";
import { createurPourPage, ecrireFicheVente, ecrirePage, lireFicheVente, prixFormules, publier, relirePage, type Proposition, type SuiviLigne } from "@/lib/pagesVenteDb";
import { TONE_PILL, TONE_SOFT, type StatusTone } from "@/lib/statusTone";
import { supabase } from "@/lib/supabase";
import { dbTrash } from "@/lib/trash";
import type { CreatorLite } from "@/lib/useCreators";
import { cn } from "@/lib/utils";
import {
  MAX, aRepublier, avertissements, blocCreateur, changerLanguePage, depuisUnites, etatPage, ficheDepuisPage, lienPage, lirePage, pagePublique, problemes, rafraichir, resumeSuivi,
  type CreateurPage, type EtatPage, type PageVente,
} from "../../supabase/functions/_shared/pageVente.ts";

export const ETATS: Record<EtatPage, { label: string; tone: StatusTone }> = {
  brouillon: { label: "Brouillon", tone: "info" },
  en_ligne: { label: "En ligne", tone: "ok" },
  expiree: { label: "Expirée", tone: "wait" },
  coupee: { label: "Coupée", tone: "closed" },
};
const UNITES = [["reel", "Reel"], ["carrousel", "Carrousel"], ["post", "Photo"], ["lots", "3 stories"], ["ugc", "Vidéo UGC (0 : il n'en fait pas)"]] as const;
const nouvelId = (l: string) => `${l}${Date.now().toString(36)}`;

/** L'aperçu en grand, en téléphone ou en ordinateur. */
function GrandApercu({ page, onClose }: { page: PageVente; onClose: () => void }) {
  const [tel, setTel] = useState(false);
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [onClose]);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Aperçu de la page" className="fixed inset-0 z-[90] flex flex-col bg-background pt-[env(safe-area-inset-top)]">
      <div className="flex h-14 shrink-0 items-center gap-2 px-4">
        <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-foreground">Ce que {page.marque || "la marque"} verra</span>
        <button type="button" onClick={() => setTel(!tel)} className={cn(PETIT, "max-sm:hidden")}>{tel ? <Monitor className="h-4 w-4" /> : <Smartphone className="h-4 w-4" />}{tel ? "Ordinateur" : "Téléphone"}</button>
        <button type="button" onClick={onClose} autoFocus aria-label="Fermer l'aperçu" className="grid h-11 w-11 place-items-center rounded-full bg-field text-foreground hover:bg-rowhover"><X className="h-4 w-4" /></button>
      </div>
      <div className="flex min-h-0 flex-1 justify-center bg-panel">
        <Apercu page={pagePublique(lirePage(page))} className={cn("h-full", tel ? "w-[390px]" : "w-full")} />
      </div>
    </div>,
    document.body,
  );
}

type Etat = "ok" | "attente" | "erreur";

/** L'éditeur d'une page : tout s'enregistre seul dans le brouillon ; la marque ne voit que ce qui est mis en ligne. */
export function EditeurPage({ ligne, suivi, contactMail, creators, jour, onChange, onSupprimee }: {
  ligne: Proposition; suivi: SuiviLigne[]; contactMail: string; creators: CreatorLite[]; jour: string;
  onChange: (l: Proposition) => void; onSupprimee: (id: string) => void;
}) {
  const [base, setBase] = useState(ligne);
  const [p, setP] = useState<PageVente>(() => lirePage(ligne.brouillon));
  const [etat, setEtat] = useState<Etat>("ok");
  const [grand, setGrand] = useState(false);
  const [mail, setMail] = useState<{ key: string; to: string; subject: string; body: string } | null>(null);
  const [planchers, setPlanchers] = useState<Record<string, Record<string, number>>>({});
  const [occupe, setOccupe] = useState(false);

  // L'enregistrement automatique : un seul à la fois, toujours sur la dernière version connue.
  const file = useRef<{ base: Proposition; p: PageVente; sale: boolean; enCours: Promise<boolean> | null }>({ base: ligne, p: lirePage(ligne.brouillon), sale: false, enCours: null });
  const remonter = useRef(onChange);
  remonter.current = onChange;
  const adopter = useCallback((l: Proposition, contenu = true) => {
    file.current.base = l;
    setBase(l);
    if (contenu) { file.current.p = lirePage(l.brouillon); setP(file.current.p); }
    remonter.current(l);
  }, []);
  const sauver = useCallback(async (): Promise<boolean> => {
    const f = file.current;
    if (f.enCours) await f.enCours;
    if (!f.sale) return true;
    f.sale = false;
    const envoye = f.p;
    f.enCours = (async () => {
      const r = await ecrirePage(f.base, { marque: lirePage(envoye).marque || f.base.marque, brouillon: lirePage(envoye) });
      if ("ligne" in r) { adopter(r.ligne, false); setEtat(f.sale ? "attente" : "ok"); return true; }
      if ("conflit" in r) {
        const l = await relirePage(f.base.id);
        if (l) { adopter(l); setEtat("ok"); toast(`Page modifiée par ${l.maj_par || "quelqu'un d'autre"} : refais ton dernier changement`); }
        return false;
      }
      f.sale = true;
      setEtat("erreur");
      return false;
    })();
    const ok = await f.enCours;
    f.enCours = null;
    return ok;
  }, [adopter]);
  const minuterie = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const changer = (n: PageVente) => {
    file.current.p = n;
    file.current.sale = true;
    setP(n);
    setEtat("attente");
    clearTimeout(minuterie.current);
    minuterie.current = setTimeout(() => void sauver(), 900);
  };
  const maj = (patch: Partial<PageVente>) => changer({ ...file.current.p, ...patch });
  // Quitter la page ou fermer l'onglet n'efface pas la dernière frappe.
  useEffect(() => {
    const partir = () => { if (document.visibilityState === "hidden") void sauver(); };
    document.addEventListener("visibilitychange", partir);
    return () => { document.removeEventListener("visibilitychange", partir); clearTimeout(minuterie.current); void sauver(); };
  }, [sauver]);
  // Alfred ou un collègue vient d'écrire, et rien n'est en attente ici : sa version s'affiche.
  useEffect(() => {
    if (ligne.version > file.current.base.version && !file.current.sale && !file.current.enCours) {
      file.current.base = ligne;
      file.current.p = lirePage(ligne.brouillon);
      setBase(ligne);
      setP(file.current.p);
    }
  }, [ligne]);

  // Les planchers de la grille : un avertissement pour l'équipe, jamais dans la page.
  const ids = p.createurs.map((c) => c.id).filter(Boolean).join(",");
  useEffect(() => {
    let vivant = true;
    for (const id of ids.split(",").filter(Boolean)) void prixFormules(id).then((r) => { if (vivant) setPlanchers((m) => ({ ...m, [id]: r.planchers })); });
    return () => { vivant = false; };
  }, [ids]);

  const propre = useMemo(() => lirePage(p), [p]);
  const e = etatPage(base, jour);
  const bloque = problemes(propre, jour);
  const signale = avertissements(propre, { minimum: DEAL_MINIMUM_HT, planchers });
  const changee = aRepublier({ publie: base.publie, brouillon: propre });
  const lien = lienPage(base.jeton, base.marque, lirePage(base.publie ?? p).langue);
  const s = resumeSuivi(suivi);

  const agir = async (f: () => Promise<void>) => {
    if (occupe) return;
    setOccupe(true);
    try {
      clearTimeout(minuterie.current);
      if (await sauver()) await f();
    } finally {
      setOccupe(false);
    }
  };
  const ecrire = async (patch: Partial<Proposition>, fait: string) => {
    const r = await ecrirePage(file.current.base, patch);
    if ("ligne" in r) { adopter(r.ligne); toast(fait); } else toast("Non enregistré, réessaie");
  };
  const mettreEnLigne = () => agir(async () => {
    const contenu = lirePage(file.current.p);
    const non = problemes(contenu, jour);
    if (non.length) return toast(non[0]);
    if (!(await askConfirm({ title: base.publie ? "Mettre à jour la page" : "Mettre la page en ligne", message: `Visible avec le lien jusqu'au ${fmtDay(contenu.validite)}. Rien n'est envoyé : c'est toi qui donnes le lien.`, confirmLabel: base.publie ? "Mettre à jour" : "Mettre en ligne" }))) return;
    const r = await publier(file.current.base, contenu);
    if ("ligne" in r) { adopter(r.ligne); toast("Page en ligne ✓"); } else toast("Non enregistré, réessaie");
  });
  const copier = async () => {
    try { await navigator.clipboard.writeText(lien); toast("Lien copié ✓"); } catch { toast("Copie impossible, sélectionne le lien"); }
  };
  const garder = async (i: number) => {
    const c = file.current.p.createurs[i];
    if (!c.id) return toast("Ce créateur n'est pas relié au Roster");
    const f = await lireFicheVente(c.id);
    if (!f || "absente" in f) return toast("Dossier illisible, réessaie");
    const v = await ecrireFicheVente(c.id, f.version, ficheDepuisPage(lirePage(file.current.p), i, f.contenu));
    toast(v ? `Gardé pour les prochaines pages de ${c.nom} ✓` : "Non enregistré, réessaie");
  };
  const ajouterCreateur = async (nom: string) => {
    const c = creators.find((x) => x.name === nom);
    if (!c || file.current.p.createurs.some((x) => x.id === c.id)) return;
    const lu = await createurPourPage(c.id);
    if (!lu) return toast("Créateur illisible, réessaie");
    maj({ createurs: [...file.current.p.createurs, blocCreateur(lu.ligne, lu.fiche, lu, { jour, releves: lu.releves, langue: file.current.p.langue })] });
  };
  // Les chiffres du jour, pour tous ses créateurs : ceux qui ne sont plus à leur avantage ou plus prouvés s'en vont.
  const relireChiffres = async (seul = false) => {
    if (occupe) return;
    setOccupe(true);
    const lus = await Promise.all(file.current.p.createurs.filter((c) => c.id).map((c) => createurPourPage(c.id)));
    setOccupe(false);
    if (lus.some((x) => !x)) return seul ? undefined : toast("Chiffres illisibles, réessaie");
    // Un chiffre ajouté à la main : s'il s'en va, on le dit. Un jour ordinaire, rien.
    const ajoutes = () => file.current.p.createurs.flatMap((c) => c.chiffres.filter((x) => x.nom && !/^(relevé|read on)/.test(x.source)).map((x) => `${c.id} ${x.nom}`));
    const avant = ajoutes();
    changer(rafraichir(lirePage(file.current.p), lus.flatMap((x) => (x ? [x] : [])), jour));
    if (!seul) toast("Chiffres du jour ✓");
    else if (avant.some((x) => !ajoutes().includes(x))) toast("Un chiffre a été retiré : relis les chiffres");
  };

  // Un brouillon rouvert plus tard : ses chiffres se remettent au jour tout seuls, sans rien demander.
  const auJour = useRef(false);
  useEffect(() => {
    const vieux = file.current.p.createurs.some((c) => c.id && (!c.unites || c.unites.ugc === null || !c.chiffres.length || c.chiffres.some((x) => x.source.startsWith("relevé") && x.date < jour)));
    if (auJour.current || !vieux || e === "en_ligne") return;
    auJour.current = true;
    void relireChiffres(true);
  });

  const actif = e === "en_ligne";
  const principal = "flex min-h-11 items-center gap-1.5 rounded-full bg-primary px-5 text-[14px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50";
  return (
    <div className="grid items-start gap-4 2xl:grid-cols-[minmax(0,1fr)_390px]">
      <div className="flex min-w-0 flex-col gap-3">
        <section className="flex flex-col gap-4 rounded-[24px] bg-surface p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-[22px] font-semibold leading-tight tracking-[-0.02em] text-foreground [overflow-wrap:anywhere]">{p.marque || "Sans nom"}</h2>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
                <span className={cn("rounded-full px-2.5 py-1 text-[12px] font-semibold", TONE_PILL[ETATS[e].tone])}>{ETATS[e].label}</span>
                {actif && changee && <span className={cn("rounded-full px-2.5 py-1 text-[12px] font-semibold", TONE_PILL.wait)}>Changements pas en ligne</span>}
                <span role="status">{etat === "ok" ? "Enregistré" : etat === "attente" ? "Enregistrement…" : "Pas enregistré"}</span>
                {etat === "erreur" && <button type="button" onClick={() => void sauver()} className="min-h-8 font-semibold text-primary">Réessayer</button>}
              </div>
            </div>
            <ActionMenu items={[
              ...(base.publie ? [base.coupe_le
                ? { key: "rouvrir", label: "Rouvrir le lien", icon: Globe, onClick: () => void agir(() => ecrire({ coupe_le: null }, "Lien rouvert ✓")) }
                : { key: "couper", label: "Couper le lien", icon: Scissors, onClick: () => void agir(() => ecrire({ coupe_le: new Date().toISOString() }, "Lien coupé ✓")), confirm: { title: "Couper le lien", message: `${p.marque} ne pourra plus ouvrir la page. Tu pourras la rouvrir.`, confirmLabel: "Couper" } }] : []),
              { key: "lien", label: "Changer le lien", icon: Link2, onClick: () => void agir(() => ecrire({ jeton: "" }, "Nouveau lien prêt ✓")), confirm: { title: "Changer le lien", message: "L'ancien lien ne marchera plus. À faire s'il est parti chez la mauvaise personne.", confirmLabel: "Changer" } },
              { key: "suppr", label: "Supprimer", icon: Trash2, danger: true, onClick: async () => { clearTimeout(minuterie.current); file.current.sale = false; if (await dbTrash("propositions", base.id, base.marque, "Page de vente")) onSupprimee(base.id); else toast("Erreur, réessaie"); }, confirm: { title: "Supprimer la page", message: `La page de ${p.marque} ira dans la Corbeille. Son lien s'arrête, et les réponses de la marque sont effacées pour de bon.` } },
            ]} />
          </div>
          <div className="flex flex-wrap gap-2">
            {(!actif || changee) && <button type="button" disabled={occupe} onClick={() => void mettreEnLigne()} className={principal}><Globe className="h-4 w-4" /> {base.publie && actif ? "Mettre à jour" : "Mettre en ligne"}</button>}
            {actif && <button type="button" onClick={() => void copier()} className={changee ? PETIT : principal}><Copy className="h-4 w-4" /> Copier le lien</button>}
            {actif && contactMail && <button type="button" onClick={() => setMail({ key: `page:${base.id}`, to: contactMail, ...mailPage(p, lien) })} className={PETIT}><Mail className="h-4 w-4" /> Écrire</button>}
            <button type="button" onClick={() => setGrand(true)} className={PETIT}><Eye className="h-4 w-4" /> Aperçu</button>
          </div>
          {bloque.length > 0 && <ul className={cn("flex flex-col gap-1 rounded-[20px] px-4 py-3 text-[13px] font-medium", TONE_SOFT.wait)}>{bloque.map((x) => <li key={x}>À compléter : {x}</li>)}</ul>}
          {signale.length > 0 && (
            <div className="flex items-start gap-1.5 rounded-[20px] bg-panel px-4 py-3 text-[13px] text-muted-foreground">
              <ul className="flex min-w-0 flex-1 flex-col gap-1">{signale.map((x) => <li key={x}>{x}</li>)}</ul>
              <HelpTip title="Pour toi seulement"><p>Pour toi seulement. La marque ne voit jamais ces remarques.</p></HelpTip>
            </div>
          )}
          {base.publie !== null && (
            <DetailRows rows={[
              ["Ouvertures", <span key="o" className="inline-flex items-center gap-1.5">{s.ouvertures ? `${s.ouvertures} fois, la dernière le ${fmtDayTime(s.derniere)}` : "Aucune comptée"}<HelpTip title="Ouvertures"><p>Comptées seulement si le lien est parti dans un mail de l'app. Elle a pu venir sans que tu le voies.</p></HelpTip></span>],
            ]} />
          )}
        </section>

        <Bloc titre="La première image" resume={`${p.ouverture.fin} ${p.ouverture.gras}`} ouvert>
          <Rang>
            <TextField label="Marque" value={p.marque} onChange={(marque) => maj({ marque })} />
            <TextField label="Valable jusqu'au" type="date" value={p.validite} onChange={(validite) => maj({ validite })} />
            <LanguePicker value={p.langue} onChange={(l) => changer(changerLanguePage(lirePage(file.current.p), l))} />
          </Rang>
          <DeuxTitres label="Grand titre" v={p.ouverture} onChange={(t) => maj({ ouverture: { ...p.ouverture, ...t } })} />
          <TextAreaField label="La phrase dessous" rows={2} value={p.ouverture.phrase} onChange={(phrase) => maj({ ouverture: { ...p.ouverture, phrase } })} />
          <TextField label="Légende" value={p.ouverture.legende} onChange={(legende) => maj({ ouverture: { ...p.ouverture, legende } })} />
          <Rang>
            <Media label="Image" genre="image" url={p.ouverture.image} onChange={(image) => maj({ ouverture: { ...p.ouverture, image } })} />
            <Media label="Vidéo (facultatif)" genre="video" url={p.ouverture.video} onChange={(video) => maj({ ouverture: { ...p.ouverture, video } })} />
          </Rang>
        </Bloc>

        <Bloc titre="Ce qu'on a compris d'elle" resume={p.compris || "À écrire"}>
          <TextAreaField label="Des faits vus chez la marque, puis ce qui lui manque" rows={4} value={p.compris} onChange={(compris) => maj({ compris })} />
        </Bloc>

        <Bloc titre="La vidéo plan par plan" resume={p.idee.temps.length ? p.idee.temps.map((t) => t.titre).join(", ") : "Facultatif"}>
          <IdeeChamps v={p.idee} onChange={(idee) => maj({ idee })} />
        </Bloc>

        <Bloc titre="Les créateurs" resume={p.createurs.map((c) => c.nom).join(", ") || "Aucun"}>
          <DeuxTitres label="Titre" v={p.titres.createurs} onChange={(createurs) => maj({ titres: { ...p.titres, createurs } })} />
          <Liste items={p.createurs} max={0} onChange={(createurs) => maj({ createurs })} neuf={() => p.createurs[0]} ajouter="" nom={(c, i) => c.nom || `Créateur ${i + 1}`}>
            {(c, set, i) => <CreateurChamps c={c} set={set} formules={p.formules} plusieurs={p.createurs.length > 1} onGarder={() => void garder(i)} />}
          </Liste>
          {p.createurs.length < MAX.createurs && (
            <CreatorPickerField label="Ajouter un créateur" value="" onChange={(n) => void ajouterCreateur(n)} creators={creators.filter((c) => !p.createurs.some((x) => x.id === c.id))} />
          )}
          <button type="button" disabled={occupe || !p.createurs.length} onClick={() => void relireChiffres()} className={cn(PETIT, "self-start")}>Relire les chiffres</button>
          <TextField label="La phrase sous les chiffres" value={p.source} onChange={(source) => maj({ source })} />
        </Bloc>

        {p.createurs.length > 1 && (
          <Bloc titre="Pourquoi ensemble" resume={p.ensemble.points.map((x) => x.titre).join(", ") || "À écrire"}>
            <Liste items={p.ensemble.points} max={MAX.points} onChange={(points) => maj({ ensemble: { ...p.ensemble, points } })} ajouter="Une raison" nom={(x, i) => x.titre || `Raison ${i + 1}`} neuf={() => ({ titre: "", texte: "" })}>
              {(x, set) => <><TextField label="En deux mots" value={x.titre} onChange={(titre) => set({ ...x, titre })} /><TextAreaField label="En une phrase" rows={2} value={x.texte} onChange={(texte) => set({ ...x, texte })} /></>}
            </Liste>
            <span className="text-[14px] font-semibold text-foreground">Dans quel ordre</span>
            <Liste items={p.ensemble.ordre} max={MAX.points} onChange={(ordre) => maj({ ensemble: { ...p.ensemble, ordre } })} ajouter="Une étape" nom={(x, i) => x.titre || `Étape ${i + 1}`} neuf={() => ({ titre: "", texte: "" })}>
              {(x, set) => <><TextField label="Quand" value={x.titre} onChange={(titre) => set({ ...x, titre })} placeholder="Semaine 1" /><TextAreaField label="Qui publie, et pourquoi à ce moment" rows={2} value={x.texte} onChange={(texte) => set({ ...x, texte })} /></>}
            </Liste>
            <TextAreaField label="Notre conseil" rows={2} value={p.ensemble.conseil} onChange={(conseil) => maj({ ensemble: { ...p.ensemble, conseil } })} />
          </Bloc>
        )}

        <Bloc titre="Les formules" resume={p.formules.map((f) => f.nom).join(", ") || "Aucune"}>
          <TextField label="Geste commercial, en % de remise en plus" keyboard="numeric" value={p.geste ? String(p.geste) : ""} onChange={(v) => maj({ geste: Math.min(40, Number(v.replace(/\D/g, "")) || 0) })} />
          <DeuxTitres label="Titre" v={p.titres.formules} onChange={(formules) => maj({ titres: { ...p.titres, formules } })} />
          <Liste items={p.formules} max={MAX.formules} onChange={(formules) => maj({ formules })} ajouter="Une formule" nom={(f, i) => f.nom || `Formule ${i + 1}`}
            neuf={() => ({ id: nouvelId("f"), nom: "", phrase: "", contenu: "", mois: [], parMois: "", comparer: null })}>
            {(f, set) => (
              <>
                <TextField label="Nom" value={f.nom} onChange={(nom) => set({ ...f, nom })} />
                <TextAreaField label="Pourquoi la choisir" rows={2} value={f.phrase} onChange={(phrase) => set({ ...f, phrase })} />
                <TextField label="Ce qu'elle contient" value={f.contenu} onChange={(contenu) => set({ ...f, contenu })} placeholder="3 Reels et 9 stories." />
                <Rang>
                  <TextField label="Mois, séparés par des virgules" value={f.mois.join(", ")} onChange={(t) => set({ ...f, mois: t.split(",").map((m) => m.replace(/^\s/, "")) })} />
                  <TextField label="Par mois" value={f.parMois} onChange={(parMois) => set({ ...f, parMois })} placeholder="1 Reel, 3 stories" />
                </Rang>
                <Rang>{p.createurs.map((c, i) => (
                  <TextField key={c.id || i} label={`Prix HT avec ${c.nom}`} keyboard="numeric" value={c.prix[f.id] ? String(c.prix[f.id]) : ""} onChange={(v) => maj({ createurs: p.createurs.map((x, k) => (k === i ? { ...x, prix: { ...x.prix, [f.id]: Number(v.replace(/\D/g, "")) || 0 } } : x)) })} />
                ))}</Rang>
              </>
            )}
          </Liste>
        </Bloc>

        <Bloc titre="Les options" resume={p.options.map((o) => o.nom).join(", ") || "Aucune"}>
          <Liste items={p.options} max={MAX.options} onChange={(options) => maj({ options })} ajouter="Une option" nom={(o, i) => o.nom || `Option ${i + 1}`} neuf={() => ({ id: nouvelId("o"), nom: "", detail: "", pct: 0, pas: 1, max: 3, offerts: 0, incluse: [] })}>
            {(o, set) => (
              <>
                <Rang>
                  <TextField label="Nom" value={o.nom} onChange={(nom) => set({ ...o, nom })} />
                  <TextField label="En % du prix, par palier" keyboard="numeric" value={o.pct ? String(o.pct) : ""} onChange={(v) => set({ ...o, pct: Number(v.replace(/\D/g, "")) || 0 })} className="sm:max-w-[170px]" />
                </Rang>
                <TextField label="Détail" value={o.detail} onChange={(detail) => set({ ...o, detail })} />
                <Rang>
                  <TextField label="Mois par palier" keyboard="numeric" value={o.pas ? String(o.pas) : ""} onChange={(v) => set({ ...o, pas: Number(v.replace(/\D/g, "")) || 0 })} />
                  <TextField label="Nombre de paliers" keyboard="numeric" value={o.max ? String(o.max) : ""} onChange={(v) => set({ ...o, max: Number(v.replace(/\D/g, "")) || 0 })} />
                  <TextField label="Paliers offerts" keyboard="numeric" value={String(o.offerts)} onChange={(v) => set({ ...o, offerts: Number(v.replace(/\D/g, "")) || 0 })} />
                </Rang>
                <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">Déjà comprise dans
                  {p.formules.filter((f) => f.nom).map((f) => { const on = o.incluse.includes(f.id); return <button key={f.id} type="button" aria-pressed={on} onClick={() => set({ ...o, incluse: on ? o.incluse.filter((x) => x !== f.id) : [...o.incluse, f.id] })} className={cn("min-h-11 rounded-full px-3 text-[13px] font-semibold sm:min-h-8", on ? "bg-primary text-primary-foreground" : "bg-field text-foreground hover:bg-rowhover")}>{f.nom}</button>; })}
                </div>
              </>
            )}
          </Liste>
        </Bloc>

        <Bloc titre="Les questions" resume={p.questions.length ? `${p.questions.length} réponses prêtes` : "Aucune"}>
          <DeuxTitres label="Titre" v={p.titres.questions} onChange={(questions) => maj({ titres: { ...p.titres, questions } })} />
          <Liste items={p.questions} max={MAX.questions} onChange={(questions) => maj({ questions })} ajouter="Une question" nom={(x, i) => x.titre || `Question ${i + 1}`} neuf={() => ({ titre: "", texte: "" })}>
            {(x, set) => <><TextField label="Question" value={x.titre} onChange={(titre) => set({ ...x, titre })} /><TextAreaField label="Réponse" rows={3} value={x.texte} onChange={(texte) => set({ ...x, texte })} /></>}
          </Liste>
        </Bloc>

        <Bloc titre="La suite et les conditions" resume={p.conditions.filter(Boolean).join(" ")}>
          <DeuxTitres label="Titre" v={p.titres.suite} onChange={(suite) => maj({ titres: { ...p.titres, suite } })} />
          <Liste items={p.suite} max={MAX.suite} onChange={(suite) => maj({ suite })} ajouter="Une étape" nom={(x, i) => x.titre || `Étape ${i + 1}`} neuf={() => ({ titre: "", texte: "" })}>
            {(x, set) => <><TextField label="Étape" value={x.titre} onChange={(titre) => set({ ...x, titre })} /><TextAreaField label="Détail" rows={2} value={x.texte} onChange={(texte) => set({ ...x, texte })} /></>}
          </Liste>
          <TextAreaField label="Conditions, une par ligne" rows={6} value={p.conditions.join("\n")} onChange={(t) => maj({ conditions: t.split("\n").slice(0, MAX.conditions) })} />
          <TextAreaField label="Note pour l'équipe (jamais dans la page)" rows={2} value={p.note} onChange={(note) => maj({ note })} />
        </Bloc>
      </div>

      <div className="sticky top-0 hidden overflow-hidden rounded-[24px] bg-surface 2xl:block">
        <Apercu page={pagePublique(propre)} className="h-[calc(100dvh-8rem)] w-full" />
      </div>
      {grand && <GrandApercu page={propre} onClose={() => setGrand(false)} />}
      <NewMailDialog open={!!mail} floating defaultBox="partnerships" prefill={mail} onClose={() => setMail(null)} />
    </div>
  );
}

function CreateurChamps({ c, set, formules, plusieurs, onGarder }: { plusieurs: boolean; c: CreateurPage; set: (c: CreateurPage) => void; formules: PageVente["formules"]; onGarder: () => void }) {
  return (
    <>
      <Rang>
        <TextField label="Nom affiché" value={c.nom} onChange={(nom) => set({ ...c, nom })} />
        <TextField label="Compte et univers" value={c.compte} onChange={(compte) => set({ ...c, compte })} />
      </Rang>
      <TextField label="Ce qu'il apporte" value={c.role} onChange={(role) => set({ ...c, role })} placeholder="Installer la confiance" />
      <TextAreaField label="Son univers" rows={2} value={c.accroche} onChange={(accroche) => set({ ...c, accroche })} />
      <TextAreaField label="Ses atouts, un par ligne" rows={3} value={c.atouts.join("\n")} onChange={(t) => set({ ...c, atouts: t.split("\n").slice(0, MAX.atouts) })} />
      {plusieurs && <TextField label="Le bon choix si…" value={c.choisir} onChange={(choisir) => set({ ...c, choisir })} placeholder="vous voulez faire rire avant de vendre" />}
      <TextAreaField label="Ses limites, pour toi seulement" rows={2} value={c.limites} onChange={(limites) => set({ ...c, limites })} />
      <IdeesChamps v={c.idees} onChange={(idees) => set({ ...c, idees })} />
      <Media label="Photo" genre="image" url={c.photo} onChange={(photo) => set({ ...c, photo })} />
      <CollabsChamps v={c.collabs} onChange={(collabs) => set({ ...c, collabs })} />
      <ChiffresChamps v={c.chiffres} onChange={(chiffres) => set({ ...c, chiffres })} />
      <div className="flex items-center gap-1.5 text-[14px] font-semibold text-foreground">Ses prix à l'unité, HT <HelpTip title="Un prix change, tout suit"><p>Change un prix ici : ses formules et la campagne sur mesure se recalculent, avec les remises de toujours.</p></HelpTip></div>
      <Rang>{UNITES.map(([k, l]) => <TextField key={k} label={l} keyboard="numeric" value={c.unites?.[k] || (k === "ugc" && c.unites?.ugc === 0) ? String(c.unites?.[k]) : ""} onChange={(v) => { const x = { ...c, unites: { ...(c.unites ?? { reel: 0, carrousel: 0, post: 0, lots: 0, ugc: 0 }), [k]: Number(v.replace(/\D/g, "")) || 0 } }; set(k === "ugc" ? x : depuisUnites(x)); }} />)}</Rang>
      <Rang>{formules.map((f) => <TextField key={f.id} label={`${f.nom || "Formule"}, prix HT`} keyboard="numeric" value={c.prix[f.id] ? String(c.prix[f.id]) : ""} onChange={(v) => set({ ...c, prix: { ...c.prix, [f.id]: Number(v.replace(/\D/g, "")) || 0 } })} />)}</Rang>
      <div className="flex items-center gap-1.5">
        <button type="button" onClick={onGarder} className={PETIT}><Plus className="h-4 w-4" /> Garder</button>
        <HelpTip title="Garder pour ses prochaines pages"><p>Garde ces textes et ces images pour la prochaine page avec ce créateur.</p></HelpTip>
      </div>
    </>
  );
}

/** Le mail qui donne le lien, dans la langue de la page. */
const mailPage = (p: PageVente, lien: string) => {
  const n = p.createurs.length;
  return p.langue === "en"
    ? { subject: `An idea for ${p.marque}`, body: `Hello,\n\nI made a page just for you: the idea, the creator${n > 1 ? "s" : ""} and the prices.\n\n${lien}\n\nJust reply here, one sentence is enough.` }
    : { subject: `Une idée pour ${p.marque}`, body: `Bonjour,\n\nJ'ai préparé une page rien que pour vous : l'idée, ${n > 1 ? "les créateurs" : "le créateur"} et les prix.\n\n${lien}\n\nRépondez moi simplement ici, une phrase suffit.` };
};

/** Le contact de la marque, pour « Écrire ». */
export async function mailDuContact(p: Proposition): Promise<string> {
  let id = p.contact_id;
  if (!id && p.prospect_id) id = ((await supabase.from("prospects").select("contact_id").eq("id", p.prospect_id).maybeSingle()).data as { contact_id?: string | null } | null)?.contact_id ?? null;
  if (!id) return "";
  return ((await supabase.from("contacts").select("email").eq("id", id).maybeSingle()).data as { email?: string | null } | null)?.email ?? "";
}
