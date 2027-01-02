/**
 * Alfred dans l'app (demande de Marc, 17 novembre 2026) : son état (en ligne, dernier passage),
 * « Demander à Alfred », ses réglages (heures, sonnerie, commandes) et l'historique d'un dossier.
 * Le pont avec l'iMac est la fonction alfred-pont ; les tables sont agent.agents (vu_le, passage,
 * reglages), agent.demandes et agent.evenements (SQL 2026-11-18-alfred-relie-a-l-app.sql).
 *
 * Refonte (lot 6, 22 déc. 2026, toile Design « Agents ») : Alfred est un carré noir « A »
 * (AlfredMark : carré noir avec un robot) ; « Demander à Alfred » se lit comme une conversation.
 */
import { parlerAlfred } from "@/components/parler-alfred";
import { useAssistant } from "@/lib/useAssistant";
import { useCallback, useEffect, useMemo, useState, type ComponentType, type ReactNode } from "react";
import { ArrowUp, Bell, Binoculars, ChevronRight, Clapperboard, Eye, Keyboard, ListChecks, Moon, Sunrise } from "@/components/icons";
import { AlfredMark } from "@/components/ui/alfred-mark";
import { supabase } from "@/lib/supabase";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { alfredEnLigne, heuresTexte, lireReglages, type ReglagesAlfred } from "@/lib/alfredApp";
import { STEPS } from "@/lib/collabs";
import { collabDeepLink } from "@/lib/deepLink";
import { citeMarque, etatTache, motifMarque } from "@/lib/filDossier";
import { DOUBLONS_DU_FIL, ligneDuFil } from "@/lib/journalAlfred";
import { usePageActive } from "@/lib/useLive";
import { activityText } from "../../supabase/functions/_shared/activityText";
import { useIsPhone } from "@/lib/iosUi";
import { IosSwitch } from "@/components/mobile/ios-shell";
import { GroupeChiffres } from "@/components/ui/lignes-chiffres";
import { TitreChamp } from "@/components/ui/titre-champ";

type AlfredRow = { id: string; nom: string; vu_le: string | null; passage: string | null; passage_le: string | null; reglages: Record<string, unknown> | null };
type Demande = { id: string; texte: string; contexte: string | null; lien: string | null; auteur: string | null; statut: string; reponse: string | null; cree_le: string; repondu_le: string | null };

const heure = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "numeric", minute: "2-digit" }).replace(/^0(?=\d)/, "").replace(":", " h ").replace(/ h 00$/, " h") : "";
const jourHeure = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Fondateur (Marc, Gianni) : seuls eux voient Alfred dans l'app (les tables d'Alfred leur sont réservées). */
export function useEstFondateur(): boolean {
  const [oui, setOui] = useState(false);
  useEffect(() => {
    void supabase.rpc("is_founder").then(({ data }) => setOui(data === true));
  }, []);
  return oui;
}

/** La ligne d'Alfred (agent.agents), relue chaque minute. null : pas encore de pont (SQL pas lancé). */
export function useAlfred(): { alfred: AlfredRow | null; recharger: () => void } {
  const [alfred, setAlfred] = useState<AlfredRow | null>(null);
  const recharger = useCallback(() => {
    void supabase
      .schema("agent")
      .from("agents")
      .select("id, nom, vu_le, passage, passage_le, reglages")
      .or("slug.eq.talent-manager,nom.ilike.Alfred")
      .limit(1)
      .then(({ data, error }) => setAlfred(error ? null : (((data as AlfredRow[] | null) ?? [])[0] ?? null)));
  }, []);
  // Page gardée ouverte mais cachée (iPhone, onglet quitté) : pas de relecture, reprise au retour.
  const pageActive = usePageActive();
  useEffect(() => {
    if (!pageActive) return;
    recharger();
    const t = setInterval(recharger, 60_000);
    return () => clearInterval(t);
  }, [recharger, pageActive]);
  return { alfred, recharger };
}

/** Le voyant : « Alfred en ligne · dernier passage : point du soir à 17 h 02 », ou hors ligne. */
export function AlfredStatut({ alfred, children }: { alfred: AlfredRow | null; children?: ReactNode }) {
  const telephone = useIsPhone();
  if (!alfred) return null;
  const etat = alfredEnLigne(alfred.vu_le, new Date());
  return (
    <div data-cote="long" className={cn("flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[20px] px-4 py-4 md:px-5", telephone ? "tuile-verre" : "border border-border bg-surface shadow-card")}>
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span className="relative shrink-0">
          <AlfredMark className="h-10 w-10 rounded-[14px] text-[17px]" />
          <span
            aria-hidden
            className={cn("absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-surface", etat.enLigne ? "bg-mint" : etat.jamais ? "bg-muted-foreground/50" : "bg-destructive")}
          />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-medium text-foreground">
            {etat.jamais ? `${alfred.nom} : pas encore relié à l'app` : etat.enLigne ? `${alfred.nom} en ligne` : `${alfred.nom} hors ligne depuis ${heure(alfred.vu_le)}`}
          </div>
          {(alfred.passage && alfred.passage_le) || (!etat.enLigne && !etat.jamais) ? (
            <div className="mt-0.5 text-[13px] text-muted-foreground">
              {[
                alfred.passage && alfred.passage_le ? `Dernier passage : ${alfred.passage} à ${heure(alfred.passage_le)}` : "",
                !etat.enLigne && !etat.jamais ? "L'iMac est peut-être éteint, en veille ou sans internet." : "",
              ].filter(Boolean).join(" · ")}
            </div>
          ) : null}
        </div>
      </div>
      {children && <div className="max-md:w-full md:ml-auto">{children}</div>}
    </div>
  );
}

/** « Demander à Alfred » : la demande part à l'iMac dans la minute ; la réponse arrive sur Telegram et ici. */
export function DemanderAlfred({ contexte, lien, titre = "Demander à Alfred", exemple, champId, sansTitre = false }: { /** La page porte déjà le titre. */ sansTitre?: boolean; contexte?: string; lien?: string; titre?: string; /** Une ligne, 30 caractères au plus : le champ est étroit sur iPhone. */ exemple?: string; /** id de la case, pour y mettre le curseur depuis la page. */ champId?: string }) {
  const [texte, setTexte] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [liste, setListe] = useState<Demande[] | null>(null);
  const charger = useCallback(() => {
    let q = supabase.schema("agent").from("demandes").select("*").order("cree_le", { ascending: false }).limit(lien ? 5 : 8);
    if (lien) q = q.eq("lien", lien);
    void q.then(({ data, error }) => setListe(error ? null : ((data as Demande[] | null) ?? [])));
  }, [lien]);
  // Page gardée ouverte mais cachée (iPhone, onglet quitté) : pas de relecture, reprise au retour.
  const pageActive = usePageActive();
  useEffect(() => {
    if (!pageActive) return;
    charger();
    const t = setInterval(charger, 20_000);
    return () => clearInterval(t);
  }, [charger, pageActive]);
  if (liste === null) return null; // table pas encore créée : rien à montrer

  const envoyer = async () => {
    const t = texte.trim();
    if (!t || envoi) return;
    setEnvoi(true);
    const { error } = await supabase.schema("agent").from("demandes").insert({ texte: t, contexte: contexte ?? null, lien: lien ?? null });
    setEnvoi(false);
    if (error) return toast("Demande non envoyée, réessaie");
    setTexte("");
    toast("Envoyé à Alfred ✓ Il répond sur Telegram et ici.");
    charger();
  };

  return (
    <section aria-label={titre} className="flex flex-col gap-3 rounded-[20px] border border-border bg-surface p-4 shadow-card md:p-5">
      <div className="flex items-center gap-3">
        <AlfredMark className="h-8 w-8 rounded-[12px] text-[14px]" />
        <div className="min-w-0 flex-1">
          {!sansTitre && <h2 className="text-[17px] font-medium leading-tight text-foreground">{titre}</h2>}
          <p className="mt-0.5 text-[13px] text-muted-foreground">Une IA (Claude, d'Anthropic). Rien ne part chez une marque sans ton « oui ».</p>
        </div>
      </div>
      {liste.length > 0 && (
        <div className="flex flex-col gap-4">
          {/* Lue comme une conversation : la plus ancienne en haut, la dernière juste au-dessus de la case. */}
          {[...liste].reverse().map((d) => (
            <div key={d.id} className="flex flex-col gap-2">
              <div className="flex items-center justify-end gap-2 text-[12px] text-muted-foreground">
                <span>{d.auteur ?? "Toi"}</span>
                <span>{jourHeure(d.cree_le)}</span>
              </div>
              <p className="max-w-[85%] self-end whitespace-pre-wrap break-words rounded-[16px_16px_4px_16px] bg-primary px-4 py-2.5 text-[15px] leading-[1.4] text-primary-foreground">{d.texte}</p>
              {d.reponse ? (
                <p className="max-w-[92%] self-start whitespace-pre-wrap break-words rounded-[16px_16px_16px_4px] border border-border bg-background px-4 py-3 text-[15px] leading-[1.45] text-foreground">{d.reponse}</p>
              ) : (
                <span className="self-start text-[13px] text-muted-foreground">{d.statut === "recue" ? "Alfred s'en occupe" : "Envoyé à Alfred"}</span>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="flex items-end gap-2 rounded-[24px] border border-input bg-surface py-1.5 pl-4 pr-1.5 focus-within:border-foreground">
        <textarea
          id={champId}
          aria-label={titre}
          value={texte}
          onChange={(e) => setTexte(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void envoyer();
          }}
          rows={1}
          maxLength={2000}
          placeholder={exemple ?? "Ex : prépare la facture"}
          className="max-h-40 min-h-11 w-full min-w-0 flex-1 resize-none bg-transparent py-2.5 text-[15px] leading-[1.4] text-foreground outline-none [field-sizing:content] placeholder:text-muted-foreground"
        />
        <button
          type="button"
          onClick={() => void envoyer()}
          disabled={!texte.trim() || envoi}
          aria-label="Envoyer à Alfred"
          title="Envoyer à Alfred (Cmd + Entrée)"
          className="grid size-11 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-85 disabled:opacity-30 md:size-10"
        >
          <ArrowUp aria-hidden className="h-[18px] w-[18px]" />
        </button>
      </div>
      <p className="px-1 text-[12px] text-muted-foreground">Alfred répond ici et sur Telegram.</p>
    </section>
  );
}

/** Les réglages d'Alfred : heures des passages, sonnerie, commandes « / ». Lus par l'iMac au pouls suivant. */
export function ReglagesAlfredCarte({ alfred, onSaved, sansTitre = false }: { /** La page porte déjà le titre. */ sansTitre?: boolean; alfred: AlfredRow | null; onSaved: () => void }) {
  const depart = useMemo(() => lireReglages(alfred?.reglages), [alfred?.reglages]);
  const [r, setR] = useState<ReglagesAlfred>(depart);
  const [veille, setVeille] = useState(depart.heures.veille.join(", "));
  const [commandes, setCommandes] = useState(depart.commandes.texte);
  const [enreg, setEnreg] = useState(false);
  useEffect(() => {
    setR(depart);
    setVeille(depart.heures.veille.join(", "));
    setCommandes(depart.commandes.texte);
  }, [depart]);
  if (!alfred) return null;

  const champ = (cle: keyof ReglagesAlfred["heures"], label: string, icone: ComponentType<{ className?: string }>) =>
    cle === "veille" ? null : (
      <label className="flex items-center justify-between gap-3 text-[13px] text-muted-foreground">
        <TitreChamp icone={icone}>{label}</TitreChamp>
        <input
          type="number"
          min={0}
          max={23}
          value={r.heures[cle] as number}
          onChange={(e) => setR({ ...r, heures: { ...r.heures, [cle]: Number(e.target.value) } })}
          className="h-11 w-16 rounded-[14px] border border-input bg-field px-2 text-right text-[14px] tabular-nums text-foreground outline-none focus:border-foreground md:h-9"
        />
      </label>
    );

  const enregistrer = async () => {
    setEnreg(true);
    const heures = { ...r.heures, veille: veille.split(/[,;\s]+/).map(Number).filter((x) => Number.isInteger(x) && x >= 0 && x <= 23) };
    // Relire avant d'écrire : les règles (« Ses règles », idée 11 du 13/12) vivent dans le même champ,
    // une règle changée depuis l'ouverture de la page ne doit pas être effacée.
    const { data: frais, error: eLu } = await supabase.schema("agent").from("agents").select("reglages").eq("id", alfred.id).maybeSingle<{ reglages: Record<string, unknown> | null }>();
    if (eLu || !frais) {
      setEnreg(false);
      return toast("Réglages non enregistrés, réessaie");
    }
    const neuf = {
      ...(frais.reglages ?? {}),
      heures,
      sonner: r.sonner,
      ...(commandes.trim() !== depart.commandes.texte.trim() ? { commandes: { texte: commandes.trim(), maj_le: new Date().toISOString() } } : {}),
    };
    const { error } = await supabase.schema("agent").from("agents").update({ reglages: neuf }).eq("id", alfred.id);
    setEnreg(false);
    if (error) return toast("Réglages non enregistrés, réessaie");
    toast("Réglages enregistrés ✓ Alfred les prend dans la minute.");
    onSaved();
  };

  if (sansTitre) {
    const case_ = "h-9 w-[104px] shrink-0 rounded-[10px] bg-field px-2 text-center text-[16px] tabular-nums text-foreground outline-none";
    const heure_ = (cle: "matin" | "soir" | "vigie" | "contenu" | "bilan_soir", titre: string, detail?: string) => (
      <label className="flex min-h-[52px] items-center gap-3 px-4 py-2">
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] leading-snug text-foreground">{titre}</span>
          {detail && <span className="block text-[13px] leading-snug text-muted-foreground">{detail}</span>}
        </span>
        <input type="number" inputMode="numeric" min={0} max={23} value={r.heures[cle]} onChange={(e) => setR({ ...r, heures: { ...r.heures, [cle]: Number(e.target.value) } })} className={case_} />
        <span aria-hidden className="text-[15px] text-muted-foreground">h</span>
      </label>
    );
    return (
      <>
        <GroupeChiffres titre="Heures">
          {heure_("vigie", "Vigie des réseaux")}
          {heure_("matin", "Point du matin")}
          {heure_("contenu", "Point contenu", "Mardi et vendredi")}
          {heure_("soir", "Point du soir")}
          {heure_("bilan_soir", "Bilan du soir")}
          <label className="flex min-h-[52px] items-center gap-3 px-4 py-2">
            <span className="min-w-0 flex-1 text-[16px] text-foreground">Veilles</span>
            <input value={veille} onChange={(e) => setVeille(e.target.value)} className={case_} />
            <span aria-hidden className="text-[15px] text-muted-foreground">h</span>
          </label>
        </GroupeChiffres>
        <GroupeChiffres titre="Ton téléphone sonne pour" aide={<p>Les réponses à tes messages et l'urgent sonnent toujours.</p>}>
          <div className="flex min-h-[52px] items-center gap-3 px-4 py-2">
            <span className="min-w-0 flex-1 text-[16px] text-foreground">Les points du matin et du soir</span>
            <IosSwitch label="Les points du matin et du soir" checked={r.sonner.points} onChange={(v) => setR({ ...r, sonner: { ...r.sonner, points: v } })} />
          </div>
          <div className="flex min-h-[52px] items-center gap-3 px-4 py-2">
            <span className="min-w-0 flex-1 text-[16px] text-foreground">La liste à valider</span>
            <IosSwitch label="La liste à valider" checked={r.sonner.valider} onChange={(v) => setR({ ...r, sonner: { ...r.sonner, valider: v } })} />
          </div>
        </GroupeChiffres>
        <GroupeChiffres titre="Tes raccourcis" aide={<p>Un par ligne : /commande = ce qu'Alfred fait. Ils apparaissent ensuite dans Telegram.</p>}>
          <textarea value={commandes} onChange={(e) => setCommandes(e.target.value)} rows={5} placeholder="/facture = prépare la facture" className="block w-full px-4 py-3 text-[16px] leading-snug text-foreground outline-none" />
        </GroupeChiffres>
        <button type="button" onClick={() => void enregistrer()} disabled={enreg} className="mt-2 flex h-[50px] w-full items-center justify-center rounded-full bg-primary px-6 text-[15px] text-primary-foreground transition-opacity active:opacity-80 disabled:opacity-40">
          Enregistrer
        </button>
      </>
    );
  }

  return (
    <section aria-label="Réglages d'Alfred" className="flex flex-col gap-3 rounded-[20px] border border-border bg-surface p-4 shadow-card md:p-5">
      <h2 className="text-[17px] font-medium leading-tight text-foreground">Réglages d'Alfred</h2>
      <div className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
        {champ("matin", "Point du matin (heure)", Sunrise)}
        {champ("soir", "Point du soir et liste à valider", ListChecks)}
        {champ("vigie", "Vigie des réseaux", Binoculars)}
        {champ("contenu", "Point contenu (mardi, vendredi)", Clapperboard)}
        {champ("bilan_soir", "Bilan du soir", Moon)}
        <label className="flex items-center justify-between gap-3 text-[13px] text-muted-foreground">
          <TitreChamp icone={Eye}>Veilles (heures)</TitreChamp>
          <input
            value={veille}
            onChange={(e) => setVeille(e.target.value)}
            className="h-11 w-28 rounded-[14px] border border-input bg-field px-2 text-right text-[14px] tabular-nums text-foreground outline-none focus:border-foreground md:h-9"
          />
        </label>
      </div>
      <p className="text-[12px] text-muted-foreground">{heuresTexte(r.heures)}</p>
      <div className="flex flex-col gap-1 text-[14px] text-foreground md:gap-1.5">
        <span className="text-[13px] font-medium text-muted-foreground"><TitreChamp icone={Bell}>Ton téléphone sonne pour :</TitreChamp></span>
        <label className="flex min-h-11 items-center gap-2 md:min-h-0">
          <input type="checkbox" checked disabled /> Les réponses à tes messages et l'urgent (toujours)
        </label>
        <label className="flex min-h-11 items-center gap-2 md:min-h-0">
          <input type="checkbox" checked={r.sonner.points} onChange={(e) => setR({ ...r, sonner: { ...r.sonner, points: e.target.checked } })} /> Le début des points du matin et du soir
        </label>
        <label className="flex min-h-11 items-center gap-2 md:min-h-0">
          <input type="checkbox" checked={r.sonner.valider} onChange={(e) => setR({ ...r, sonner: { ...r.sonner, valider: e.target.checked } })} /> La liste à valider
        </label>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium text-muted-foreground"><TitreChamp icone={Keyboard}>Tes commandes « / » (une par ligne : /commande = ce qu'Alfred fait)</TitreChamp></span>
        <textarea
          value={commandes}
          onChange={(e) => setCommandes(e.target.value)}
          rows={6}
          placeholder="Alfred les envoie ici à sa prochaine minute de pouls."
          className="w-full rounded-[14px] border border-input bg-field px-3 py-2 font-mono text-[13px] text-foreground outline-none focus:border-foreground"
        />
      </div>
      <button
        type="button"
        onClick={() => void enregistrer()}
        disabled={enreg}
        className="ml-auto flex h-11 items-center gap-1.5 rounded-[14px] bg-primary px-4 text-[14px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40 md:h-10"
      >
        Enregistrer
      </button>
    </section>
  );
}

type Ligne = { quand: string; quoi: string; qui?: string | null };

/** L'historique d'un dossier (une collab) : étapes et actions de l'équipe, ce qu'Alfred a fait, tâches, factures, échanges, demandes. */
/** L'assistant de ce compte n'est pas relié à l'app : la demande s'écrit chez lui, sur Telegram. */
function EcrireAssistant({ nom, message }: { nom: string; message: string }) {
  return (
    <button
      type="button"
      onClick={() => parlerAlfred(message)}
      className="flex w-full items-center gap-3 rounded-[20px] border border-border bg-surface p-4 text-left shadow-card transition-opacity active:opacity-70 md:p-5"
    >
      <AlfredMark className="h-8 w-8 rounded-[12px]" />
      <span className="min-w-0 flex-1 text-[17px] font-medium leading-tight text-foreground">Demander à {nom}</span>
      <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-faint" />
    </button>
  );
}

/** Sur la fiche d'une collab : l'historique du dossier et « Demander à Alfred » (fondateurs seulement). */
export function AlfredSurCollab({ collab }: { collab: { id: string; brand: string; creator: string | null; created_at?: string | null } }) {
  const fondateur = useEstFondateur();
  const lui = useAssistant();
  if (!fondateur) return null;
  const contexte = `Collab ${collab.brand}${collab.creator ? ` × ${collab.creator}` : ""}`;
  return (
    <>
      {lui.alfred === false ? <EcrireAssistant nom={lui.nom} message={`${contexte} : `} /> : <DemanderAlfred titre="Demander à Alfred sur ce dossier" contexte={contexte} lien={collabDeepLink(collab.id)} />}
      <DossierCollab collab={collab} />
    </>
  );
}

/**
 * « Demander à Alfred » sur une fiche créateur ou une fiche marque (idée 10 du 13 décembre 2026),
 * fondateurs seulement (agent.demandes leur est réservée) : la demande part avec la fiche en
 * contexte et son lien, qui regroupe ici les demandes faites sur cette fiche.
 */
export function AlfredSurFiche({ contexte, lien, exemple }: { contexte: string; lien: string; exemple: string }) {
  const fondateur = useEstFondateur();
  const lui = useAssistant();
  if (!fondateur) return null;
  if (lui.alfred === false) return <EcrireAssistant nom={lui.nom} message={`${contexte} : `} />;
  return <DemanderAlfred contexte={contexte} lien={lien} exemple={exemple} />;
}

const TACHE = "text, descr, due, created_at, done, done_at, done_by";
type TacheLue = { text: string; descr: string | null; due: string | null; created_at: string; done: boolean; done_at: string | null; done_by: string | null };

export function DossierCollab({ collab }: { collab: { id: string; brand: string; creator: string | null; created_at?: string | null } }) {
  const [lignes, setLignes] = useState<Ligne[] | null>(null);
  useEffect(() => {
    let vivant = true;
    const marque = collab.brand.replace(/[%_,()]/g, " ").trim();
    const like = `%${marque}%`;
    const motif = motifMarque(collab.brand) ?? like;
    const cite = JSON.stringify(motif);
    void Promise.all([
      supabase.from("agency_activity").select("created_at, actor_name, verb, entity, label, detail").neq("entity", "todos").ilike("label", like).order("created_at", { ascending: false }).limit(40),
      supabase.schema("agent").from("journal").select("cree_le, action, detail").or(`action.ilike.${cite},detail.ilike.${cite}`).not("action", "in", `(${DOUBLONS_DU_FIL.map((x) => JSON.stringify(x)).join(",")})`).order("cree_le", { ascending: false }).limit(60),
      // Leur état vient d'ici : le journal de l'équipe dirait « terminée » d'un suivi. Celles de la collab, puis celles qui citent la marque.
      supabase.from("todos").select(TACHE).eq("collab_id", collab.id).order("created_at", { ascending: false }).limit(60),
      supabase.from("todos").select(TACHE).ilike("text", motif).or(`collab_id.is.null,collab_id.neq.${collab.id}`).order("created_at", { ascending: false }).limit(60),
      supabase.from("invoices").select("ref, status, created_at, paid_at").eq("collab_id", collab.id).limit(10),
      supabase.from("contacts").select("brand, touches").ilike("brand", like).limit(3),
      supabase.schema("agent").from("demandes").select("cree_le, texte, auteur, reponse, repondu_le").eq("lien", collabDeepLink(collab.id)).limit(20),
    ]).then(([act, jr, td, tm, inv, ct, dm]) => {
      if (!vivant) return;
      const out: Ligne[] = [];
      for (const a of (act.data as { created_at: string; actor_name: string | null; verb: string; entity: string; label: string | null; detail: string | null }[] | null) ?? []) {
        const qui = a.actor_name?.trim() || "L'équipe";
        const etape = a.entity === "collabs" && a.verb === "step" ? STEPS.find((x) => x.n === Number(a.detail))?.label : undefined;
        const t = activityText({ ...a, label: a.label ?? "" });
        out.push({ quand: a.created_at, quoi: etape ? `${qui} a fait avancer la collab : ${etape}` : `${qui} ${t.action}${t.what ? ` : ${t.what}` : ""}` });
      }
      for (const j of (jr.data as { cree_le: string; action: string; detail: string | null }[] | null) ?? []) {
        const l = ligneDuFil(j, (t) => citeMarque(t, collab.brand));
        if (l) out.push({ quand: j.cree_le, quoi: l.detail ? `${l.titre} : ${l.detail.slice(0, 280)}` : l.titre, qui: "Alfred" });
      }
      for (const t of [...((td.data as TacheLue[] | null) ?? []), ...((tm.data as TacheLue[] | null) ?? []).filter((x) => citeMarque(x.text, collab.brand))]) {
        const etat = etatTache(t);
        const creee = etat.startsWith("Tâche créée");
        out.push({ quand: t.created_at, quoi: `${creee ? etat : "Tâche créée"} : ${t.text}` });
        if (!creee) out.push({ quand: t.done_at ?? t.created_at, quoi: `${etat} : ${t.text}`, qui: etat === "Tâche faite" ? t.done_by : null });
      }
      for (const f of (inv.data as { ref: string; status: string; created_at: string; paid_at: string | null }[] | null) ?? []) {
        out.push({ quand: f.created_at, quoi: f.ref ? `Facture ${f.ref} créée` : "Brouillon de facture créé" });
        if (f.paid_at) out.push({ quand: f.paid_at, quoi: `Facture ${f.ref ?? ""} payée` });
      }
      for (const c of (ct.data as { brand: string; touches: unknown }[] | null) ?? [])
        for (const x of Array.isArray(c.touches) ? (c.touches as Record<string, unknown>[]) : [])
          if (x && typeof x === "object" && x.date)
            out.push({ quand: `${String(x.date)}T12:00:00Z`, quoi: `${x.kind === "reponse" ? "Réponse de" : x.kind === "relance" ? "Relance à" : "Contact avec"} ${c.brand}${x.canal ? ` (${String(x.canal)})` : ""}${x.note ? ` : ${String(x.note).slice(0, 200)}` : ""}` });
      for (const d of (dm.data as { cree_le: string; texte: string; auteur: string | null; reponse: string | null; repondu_le: string | null }[] | null) ?? []) {
        out.push({ quand: d.cree_le, quoi: `Demande à Alfred : ${d.texte}`, qui: d.auteur });
        if (d.reponse && d.repondu_le) out.push({ quand: d.repondu_le, quoi: `Réponse d'Alfred : ${d.reponse.slice(0, 280)}`, qui: "Alfred" });
      }
      if (collab.created_at) out.push({ quand: collab.created_at, quoi: "Collab créée" });
      out.sort((a, b) => Date.parse(b.quand) - Date.parse(a.quand));
      setLignes(out.filter((l) => !Number.isNaN(Date.parse(l.quand))).slice(0, 60));
    });
    return () => {
      vivant = false;
    };
  }, [collab.id, collab.brand, collab.created_at]);

  return (
    <section aria-label="Historique du dossier" className="flex flex-col gap-3 rounded-[20px] border border-border bg-surface p-4 shadow-card md:p-5">
      <h2 className="text-[17px] font-medium leading-tight text-foreground">Historique du dossier</h2>
      {lignes === null ? (
        <p className="text-[13px] text-muted-foreground">Chargement…</p>
      ) : lignes.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">Rien encore dans l'historique de ce dossier.</p>
      ) : (
        <ol className="flex flex-col divide-y divide-border">
          {lignes.map((l, i) => (
            <li key={i} className="flex gap-3 py-2 text-[13px]">
              <span className="w-32 shrink-0 tabular-nums text-muted-foreground">
                {jourHeure(l.quand)}
              </span>
              <span className="min-w-0 flex-1 text-foreground">
                {l.quoi}
                {l.qui && <span className="text-muted-foreground"> · {l.qui}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
      <p className="text-[12px] text-muted-foreground">Les mails eux-mêmes restent dans Mails ; ici, ce qui en a été fait (envoyé, noté par Alfred).</p>
    </section>
  );
}
