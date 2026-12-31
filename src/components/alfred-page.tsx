/**
 * L'onglet « Alfred » de la page Agents (idées 8 et 11 du 13 décembre 2026) : ce qu'il a fait
 * aujourd'hui, ce qui attend une validation, ce qu'il a écarté et pourquoi, puis ses règles
 * (un interrupteur par passage automatique), « Demander à Alfred » et ses réglages.
 * Logique pure : src/lib/pageAlfred.ts et supabase/functions/_shared/alfredRegles.ts.
 *
 * Refonte (lot 6, 22 déc. 2026, toile Design « Agents ») : cartes blanches à titre 17 px, sans
 * icône ; en tête, l'état d'Alfred (carré noir « A ») et le bouton vers ses envois à valider.
 */
import { longueurTitre } from "@/components/ui/page-header";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { IosSwitch } from "@/components/mobile/ios-shell";
import { RetourFiche } from "@/components/mobile/retour-fiche";
import { ActionsFiche } from "@/components/ui/actions-fiche";
import { GROUPE_LIGNES, LigneReglage, TitreGroupe } from "@/components/ui/ligne-reglage";
import { GroupeChiffres, LigneChiffre } from "@/components/ui/lignes-chiffres";
import { LogoMarque } from "@/components/ui/logo-marque";
import { glisser } from "@/lib/glisser";
import { useIsPhone } from "@/lib/iosUi";
import { useEdgeSwipeBack } from "@/lib/useEdgeSwipeBack";
import { ArrowRight, Check, ChevronLeft, Clock, Lock, PenLine, Send, Settings2, XCircle } from "@/components/icons";
import { supabase } from "@/lib/supabase";
import { toast } from "@/components/ui/toast";
import { HelpTip } from "@/components/ui/help-tip";
import { cn } from "@/lib/utils";
import { fmtDay, fmtTime } from "@/lib/dates";
import { usePageActive } from "@/lib/useLive";
import { lireReglages } from "@/lib/alfredApp";
import { collabsCitees, connexionsAlfred, ecarteesAvecRaison, faitsDuJour, minuitParis, regrouperEcartees, type Ecartee, type Fait, type LigneLog } from "@/lib/pageAlfred";
import { AlfredStatut, DemanderAlfred, ReglagesAlfredCarte } from "@/components/alfred-app";
import { OUTILS_LUS } from "../../supabase/functions/_shared/faitSeul.ts";
import { REGLES_ALFRED, regleAllumee } from "../../supabase/functions/_shared/alfredRegles.ts";

type AlfredRow = { id: string; nom: string; vu_le: string | null; passage: string | null; passage_le: string | null; reglages: Record<string, unknown> | null };
type Proposition = { id: string; type: string; cible: string | null; contexte: string | null; statut: string; cree_le: string; agent_id?: string | null; grant_id?: string | null };
type Connexion = { id: string; agent: boolean; coupeeLe: string | null };

/** Le type d'une proposition, en un mot. */
const TYPE: Record<string, string> = {
  brouillon_mail: "Mail",
  whatsapp: "WhatsApp",
  linkedin: "LinkedIn",
  instagram: "Instagram",
  alerte: "Alerte",
  avancer_collab: "Étape de collab",
};
const typeDe = (t: string) => TYPE[t] ?? "Proposition";
/** Une proposition que l'agent a lui même déclarée périmée : hors de la file (comme la page Agents). */
const perimee = (p: Proposition) => /^\s*p[ée]rim[ée]/i.test(p.contexte ?? "");
const MAX = 8;

type Journee = { etat: "chargement" } | { etat: "ok"; faits: Fait[]; brouillons: number; propositions: number; ecartees: Ecartee[] } | { etat: "erreur" };

function Carte({ titre, n, aide, sous, children, className }: { titre: string; n?: number; aide?: ReactNode; sous?: string; children: ReactNode; className?: string }) {
  return (
    <section aria-label={titre} className={cn("flex min-w-0 flex-col gap-3 rounded-[20px] border border-border bg-surface p-4 shadow-card md:p-5", className)}>
      <div>
        <div className="flex items-center gap-2">
          <h2 className="truncate text-[17px] font-medium leading-tight text-foreground">{titre}</h2>
          {aide && <HelpTip title={titre}>{aide}</HelpTip>}
          {n !== undefined && <span className="ml-auto text-[13px] tabular-nums text-muted-foreground">{n}</span>}
        </div>
        {sous && <p className="mt-1 text-[13px] text-muted-foreground">{sous}</p>}
      </div>
      {children}
    </section>
  );
}

type Ligne = { cle: string; gauche?: string; titre: string; meta: string; droite?: string };

function Lignes({ lignes, vide = "Aucun", max = MAX }: { lignes: Ligne[]; vide?: string; max?: number }) {
  const [tout, setTout] = useState(false);
  if (!lignes.length) return <p className="text-[13px] text-muted-foreground">{vide}</p>;
  const vues = tout ? lignes : lignes.slice(0, max);
  return (
    <>
      <ul className="flex flex-col divide-y divide-border">
        {vues.map((l) => (
          <li key={l.cle} className="flex gap-3 py-2.5">
            {l.gauche !== undefined && <span className="w-12 shrink-0 pt-px text-[13px] tabular-nums text-muted-foreground">{l.gauche}</span>}
            <div className="min-w-0 flex-1">
              <div className="truncate text-[14px] font-medium text-foreground" title={l.titre}>{l.titre}</div>
              {l.meta && <div className="mt-0.5 line-clamp-2 break-words text-[13px] text-muted-foreground" title={l.meta}>{l.meta}</div>}
            </div>
            {l.droite && <span className="shrink-0 pt-px text-[13px] tabular-nums text-muted-foreground">{l.droite}</span>}
          </li>
        ))}
      </ul>
      {lignes.length > max && (
        <button type="button" onClick={() => setTout((x) => !x)} className="-my-2 flex min-h-11 items-center self-start text-[13px] text-muted-foreground hover:text-foreground md:min-h-8">
          {tout ? "Réduire" : `Tout voir (${lignes.length})`}
        </button>
      )}
    </>
  );
}

/** Fait aujourd'hui, en attente, écarté : lus à l'ouverture, puis chaque minute quand la page est visible. */
function useJournee(alfredId: string, grants: string[]): Journee {
  const [j, setJ] = useState<Journee>({ etat: "chargement" });
  const cle = grants.join(",");
  const pageActive = usePageActive();
  useEffect(() => {
    if (!pageActive) return;
    let vivant = true;
    const charger = async () => {
      const ids = cle ? cle.split(",") : [];
      const minuit = minuitParis(new Date());
      const d7 = new Date(Date.now() - 7 * 86_400_000).toISOString();
      const vides = { data: [] as LigneLog[], error: null };
      const [faits, ecarts, actions] = await Promise.all([
        ids.length
          ? supabase.from("mcp_log").select("tool, summary, at").in("grant_id", ids).eq("ok", true).in("tool", OUTILS_LUS).gte("at", minuit).order("at", { ascending: false }).limit(400)
          : vides,
        ids.length
          ? supabase.from("mcp_log").select("tool, summary, at").in("grant_id", ids).eq("ok", true).eq("tool", "ecarter_proposition").gte("at", d7).limit(500)
          : vides,
        supabase.schema("agent").from("actions").select("id, type, cible, statut, cree_le, traite_le").eq("agent_id", alfredId).eq("statut", "ecarte").gte("traite_le", d7).order("traite_le", { ascending: false }).limit(100),
      ]);
      if (!vivant) return;
      if (faits.error || ecarts.error || actions.error) return setJ({ etat: "erreur" });
      const lignes = (faits.data as LigneLog[] | null) ?? [];
      // Le nom des collabs (« Marque × Créateur »), contacts et tâches cités, à la place de leur id.
      const citees = collabsCitees(lignes);
      const noms = new Map<string, string>();
      if (citees.length) {
        const [co, ct, to] = await Promise.all([
          supabase.from("collabs").select("id, brand, creator").in("id", citees),
          supabase.from("contacts").select("id, brand, person").in("id", citees),
          supabase.from("todos").select("id, text").in("id", citees),
        ]);
        for (const c of (co.data as { id: string; brand: string | null; creator: string | null }[] | null) ?? [])
          noms.set(String(c.id).toLowerCase(), [c.brand, c.creator].filter(Boolean).join(" × ") || "une collab");
        for (const c of (ct.data as { id: string; brand: string | null; person: string | null }[] | null) ?? [])
          noms.set(String(c.id).toLowerCase(), c.brand || c.person || "un contact");
        for (const t of (to.data as { id: string; text: string | null }[] | null) ?? []) if (t.text) noms.set(String(t.id).toLowerCase(), t.text);
      }
      if (!vivant) return;
      const f = faitsDuJour(lignes, noms);
      const ecartees = ecarteesAvecRaison(
        (actions.data as { id: string; type: string; cible: string | null; statut: string; cree_le: string; traite_le: string | null }[] | null) ?? [],
        (ecarts.data as LigneLog[] | null) ?? [],
        d7,
      );
      setJ({ etat: "ok", ...f, ecartees });
    };
    void charger().catch(() => vivant && setJ({ etat: "erreur" }));
    const t = setInterval(() => void charger().catch(() => {}), 60_000);
    return () => {
      vivant = false;
      clearInterval(t);
    };
  }, [alfredId, cle, pageActive]);
  return j;
}

/** Les passages automatiques d'Alfred, un interrupteur chacun (idée 11). Enregistré tout de suite. */
function ReglesAlfredCarte({ alfred, onSaved }: { alfred: AlfredRow; onSaved: () => void }) {
  const heures = useMemo(() => lireReglages(alfred.reglages).heures, [alfred.reglages]);
  // Ce qu'on vient d'enregistrer reste affiché jusqu'au rechargement d'Alfred (onSaved), puis la base fait foi.
  const [local, setLocal] = useState<{ base: unknown; regles: Record<string, unknown> } | null>(null);
  const regles = local && local.base === alfred.reglages ? local.regles : ((alfred.reglages?.regles as Record<string, unknown> | undefined) ?? {});
  const [enCours, setEnCours] = useState<string | null>(null);
  const telephone = useIsPhone();

  const basculer = async (cle: string) => {
    if (enCours) return;
    const allumer = !regleAllumee(regles, cle);
    setEnCours(cle);
    // Relire avant d'écrire : Marc et Gianni ne s'écrasent pas, et les heures (même champ) restent.
    const { data, error: eLu } = await supabase.schema("agent").from("agents").select("reglages").eq("id", alfred.id).maybeSingle<{ reglages: Record<string, unknown> | null }>();
    if (eLu || !data) {
      setEnCours(null);
      return toast("Règle non enregistrée, réessaie");
    }
    const frais = data.reglages ?? {};
    const r = { ...((frais.regles as Record<string, unknown> | undefined) ?? {}) };
    if (allumer) delete r[cle];
    else r[cle] = false;
    const { error } = await supabase.schema("agent").from("agents").update({ reglages: { ...frais, regles: r } }).eq("id", alfred.id);
    setEnCours(null);
    if (error) return toast("Règle non enregistrée, réessaie");
    setLocal({ base: alfred.reglages, regles: r });
    const titre = REGLES_ALFRED.find((x) => x.cle === cle)?.titre ?? "Règle";
    toast(allumer ? `${titre} : rallumé ✓` : `${titre} : coupé ✓`);
    onSaved();
  };

  if (telephone)
    return (
      <>
        <GroupeChiffres>
          {REGLES_ALFRED.map((r) => {
            const allume = regleAllumee(regles, r.cle);
            return (
              <div key={r.cle} className="flex min-h-[60px] items-center gap-3 px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[16px] leading-snug text-foreground">{r.titre}</div>
                  <div className="truncate text-[13px] leading-snug text-muted-foreground">{allume ? r.quand(heures) : "Coupé"}</div>
                </div>
                <IosSwitch label={r.titre} checked={allume} onChange={() => void basculer(r.cle)} />
              </div>
            );
          })}
        </GroupeChiffres>
        <p className="px-4 text-[13px] leading-snug text-muted-foreground">Coupé, il ne le fait plus tout seul. Tu peux toujours le lui demander. Rien ne part sans ton « oui ».</p>
      </>
    );

  return (
    <Carte
      titre="Ses règles"
      aide="Un passage coupé ne se lance plus tout seul : Alfred le reçoit à son prochain pouls, dans la minute. Tu peux toujours le lui demander sur Telegram. Les heures se règlent dans « Réglages d'Alfred »."
    >
      <ul className="flex flex-col divide-y divide-border">
        {REGLES_ALFRED.map((r) => {
          const allume = regleAllumee(regles, r.cle);
          return (
            <li key={r.cle} className="flex items-center gap-3 py-1">
              <div className="min-w-0 flex-1">
                <div className={cn("truncate text-[14px] font-medium", allume ? "text-foreground" : "text-muted-foreground line-through")}>{r.titre}</div>
                <div className="truncate text-[13px] text-muted-foreground">{allume ? r.quand(heures) : "Coupé"}</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={allume}
                aria-label={r.titre}
                onClick={() => void basculer(r.cle)}
                disabled={enCours !== null}
                className="grid h-11 w-14 shrink-0 place-items-center disabled:opacity-50"
              >
                <span aria-hidden className={cn("relative h-[26px] w-[44px] rounded-full transition-colors", allume ? "bg-primary" : "bg-foreground/15")}>
                  <span className={cn("absolute top-[2px] h-[22px] w-[22px] rounded-full bg-white shadow-sm transition-[left]", allume ? "left-[20px]" : "left-[2px]")} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="flex items-start gap-1.5 text-[12px] text-muted-foreground">
        <Lock aria-hidden className="mt-[1px] h-3.5 w-3.5 shrink-0" /> Toujours actifs : rien ne part sans ton « oui », les réponses à tes messages et l'urgent.
      </p>
    </Carte>
  );
}

/** Téléphone : ce qui s'ouvre sur sa propre page. */
export type PartieAlfred = "demander" | "passages" | "reglages" | "ecarte";
const TITRES: Record<PartieAlfred, (nom: string) => string> = {
  demander: (nom) => `Demander à ${nom}`,
  passages: () => "Ce qu'il fait tout seul",
  reglages: () => "Heures et sonnerie",
  ecarte: () => "Écarté cette semaine",
};

export function OngletAlfred({
  alfred,
  propositions,
  connexions,
  onSaved,
  onVoirFile,
  onParler,
  partie,
  setPartie,
}: {
  /** Téléphone : la page ouverte (la page Agents cache alors son menu). */
  partie: PartieAlfred | null;
  setPartie: (p: PartieAlfred | null) => void;
  /** Téléphone : ouvre la discussion Telegram. */
  onParler?: () => void;
  alfred: AlfredRow;
  propositions: readonly Proposition[];
  connexions: readonly Connexion[];
  onSaved: () => void;
  /** Ouvre « À valider », réduite aux propositions d'Alfred. */
  onVoirFile: () => void;
}) {
  const telephone = useIsPhone();
  const ouvrir = (p: PartieAlfred) => glisser("avant", () => setPartie(p));
  const haut = useRef<HTMLDivElement>(null);
  useEdgeSwipeBack(haut, telephone && partie ? () => setPartie(null) : null, telephone);
  const grants = useMemo(() => connexionsAlfred(propositions, connexions, alfred.id), [propositions, connexions, alfred.id]);
  const journee = useJournee(alfred.id, grants);
  const siennes = propositions.filter((p) => p.agent_id === alfred.id);
  const attente = siennes.filter((p) => p.statut === "a_valider" && !perimee(p));
  const reportees = siennes.filter((p) => p.statut === "reporte").length;

  const faits = journee.etat === "ok" ? journee.faits : [];
  const ecartees = journee.etat === "ok" ? journee.ecartees : [];
  const groupes = regrouperEcartees(ecartees);
  const parAlfred = ecartees.filter((e) => e.parAlfred).length;
  const pluriel = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;
  const sousJournee = journee.etat === "ok"
    ? [faits.length ? pluriel(faits.length, "changement depuis minuit", "changements depuis minuit") : "Rien de changé depuis minuit", journee.brouillons ? pluriel(journee.brouillons, "brouillon préparé", "brouillons préparés") : "", journee.propositions ? pluriel(journee.propositions, "proposition faite", "propositions faites") : ""].filter(Boolean).join(" · ")
    : undefined;
  const sousEcarte = journee.etat === "ok" && ecartees.length
    ? parAlfred === 0
      ? "Retirées par toi ou Gianni"
      : parAlfred === ecartees.length
        ? "Retirées par Alfred lui même"
        : `${ecartees.length - parAlfred} par toi ou Gianni · ${parAlfred} par Alfred`
    : undefined;
  const statutJournee = journee.etat === "chargement" ? "Chargement…" : journee.etat === "erreur" ? "Journal illisible pour l'instant, réessaie plus tard." : null;

  if (telephone && partie)
    return (
      <div ref={haut} className="flex flex-col gap-3">
        <RetourFiche label="Agents" onClick={() => setPartie(null)}>
          <button type="button" onClick={() => glisser("arriere", () => setPartie(null))} className="flex items-center gap-1 text-[15px] font-medium text-primary"><ChevronLeft className="h-4 w-4" /> Agents</button>
        </RetourFiche>
        <h1 style={longueurTitre(TITRES[partie](alfred.nom))} className="page-title text-[28px] leading-tight tracking-title text-foreground">{TITRES[partie](alfred.nom)}</h1>
        {partie === "demander" && <DemanderAlfred champId="demander-alfred-texte" sansTitre />}
        {partie === "passages" && <ReglesAlfredCarte alfred={alfred} onSaved={onSaved} />}
        {partie === "reglages" && <ReglagesAlfredCarte alfred={alfred} onSaved={onSaved} sansTitre />}
        {partie === "ecarte" && (
          <>
            {sousEcarte && <p className="text-[15px] text-muted-foreground">{sousEcarte}</p>}
            <GroupeChiffres retrait="68px">
              {groupes.map((g) => <LigneChiffre key={g.cle} avant={<LogoMarque marque={g.cible || typeDe(g.type)} className="h-10 w-10 shrink-0 rounded-[12px]" />} titre={g.cible || typeDe(g.type)} detail={[typeDe(g.type), ...g.raisons].join(" · ")} valeur={<span className="text-[13px] text-muted-foreground">{fmtDay(g.dernier)}</span>} sous={g.n > 1 ? `${g.n} fois` : undefined} />)}
            </GroupeChiffres>
          </>
        )}
      </div>
    );
  if (telephone) {
    const regles = (alfred.reglages?.regles as Record<string, unknown> | undefined) ?? {};
    const actifs = REGLES_ALFRED.filter((r) => regleAllumee(regles, r.cle)).length;
    return (
      <div ref={haut} className="flex flex-col gap-3">
        <AlfredStatut alfred={alfred}>
          {attente.length === 0 && (
            <span className="flex items-center gap-1.5 text-[15px] text-foreground">
              <Check aria-hidden className="h-[18px] w-[18px] text-ok" /> Rien n'attend ton « oui »
            </span>
          )}
        </AlfredStatut>
        <ActionsFiche
          actions={[
            { mot: "Demander", nom: `Demander à ${alfred.nom}`, icone: PenLine, onClick: () => ouvrir("demander") },
            ...(onParler ? [{ mot: "Telegram", nom: "Ouvrir la discussion Telegram", icone: Send, onClick: onParler }] : []),
            { mot: "Passages", nom: "Ce qu'il fait tout seul", icone: Clock, onClick: () => ouvrir("passages") },
          ]}
        />
        {attente.length > 0 && (
          <>
            <GroupeChiffres titre="À valider" droite={<span className="text-[15px] tabular-nums text-muted-foreground">{attente.length}</span>} aide={<p>Ce qui attend ton « oui ». C'est la même liste que sur Telegram.</p>} retrait="68px">
              {attente.slice(0, 5).map((p) => {
                const titre = (p.cible ?? "").replace(/^\s*[ÀA]\s*:\s*/i, "").trim() || typeDe(p.type);
                return <LigneChiffre key={p.id} avant={<LogoMarque marque={titre} className="h-10 w-10 shrink-0 rounded-[12px]" />} titre={titre} detail={(p.contexte ?? "").trim() || typeDe(p.type)} valeur={<span className="text-[13px] text-muted-foreground">{typeDe(p.type)}</span>} onClick={onVoirFile} />;
              })}
            </GroupeChiffres>
            <button type="button" onClick={onVoirFile} className="flex h-[50px] w-full items-center justify-center rounded-full bg-primary px-6 text-[15px] text-primary-foreground transition-opacity active:opacity-80">
              Lire et valider
            </button>
          </>
        )}
        {faits.length > 0 && (
          <GroupeChiffres titre="Aujourd'hui" aide={<p>Ce que {alfred.nom} a changé seul dans l'app depuis minuit.</p>}>
            {faits.slice(0, MAX).map((f, i) => <LigneChiffre key={`${f.at}-${i}`} titre={f.libelle} detail={f.detail} valeur={<span className="text-[13px] text-muted-foreground">{fmtTime(f.at)}</span>} />)}
          </GroupeChiffres>
        )}
        {journee.etat === "erreur" && <p className="px-1 text-[15px] text-muted-foreground">Son journal ne s'ouvre pas. Réessaie plus tard.</p>}
        <section>
          <TitreGroupe>Régler</TitreGroupe>
          <div className={GROUPE_LIGNES}>
            <LigneReglage icon={Clock} titre="Ce qu'il fait tout seul" valeur={`${actifs} actif${actifs > 1 ? "s" : ""}`} onClick={() => ouvrir("passages")} />
            <LigneReglage icon={Settings2} titre="Heures et sonnerie" onClick={() => ouvrir("reglages")} />
            {ecartees.length > 0 && <LigneReglage icon={XCircle} titre="Écarté cette semaine" valeur={String(ecartees.length)} onClick={() => ouvrir("ecarte")} />}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Ce qui demande Marc d'abord : la ligne d'état dit tout de suite s'il y a un « oui » à donner. */}
      <AlfredStatut alfred={alfred}>
        {attente.length === 0 ? (
          <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
            <Check aria-hidden className="h-4 w-4 text-ok" /> Rien n'attend ton « oui »{reportees > 0 ? ` · ${pluriel(reportees, "remise", "remises")} à plus tard` : ""}
          </span>
        ) : (
          <button
            type="button"
            onClick={onVoirFile}
            className="flex h-11 items-center gap-1.5 rounded-[14px] bg-primary px-4 text-[14px] font-medium text-primary-foreground transition-opacity hover:opacity-90 md:h-10"
          >
            {pluriel(attente.length, "envoi attend ton « oui »", "envois attendent ton « oui »")} <ArrowRight aria-hidden className="h-4 w-4" />
          </button>
        )}
      </AlfredStatut>
      {attente.length > 0 && (
        <Carte
          titre="À valider"
          n={attente.length}
          aide="Ses propositions qui attendent un « oui » : la même file que l'onglet À valider et que le groupe Telegram. Ce que tu valides d'un côté disparaît de l'autre."
        >
          <Lignes
            max={3}
            lignes={attente.map((p) => ({ cle: p.id, titre: (p.cible ?? "").replace(/^\s*[ÀA]\s*:\s*/i, "").trim() || typeDe(p.type), meta: [typeDe(p.type), (p.contexte ?? "").trim()].filter(Boolean).join(" · "), droite: fmtDay(p.cree_le) }))}
          />
          <button
            type="button"
            onClick={onVoirFile}
            className="flex h-11 items-center self-start rounded-[14px] border border-input bg-surface px-4 text-[14px] text-foreground transition-colors hover:bg-rowhover md:h-10"
          >
            Lire et valider
          </button>
        </Carte>
      )}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Carte
          titre="Sa journée"
          sous={sousJournee}
          aide="Ce qu'Alfred a changé seul dans l'app depuis minuit : tâches, collabs, rendez-vous, contacts, envois que tu avais validés. Lu dans le journal du connecteur, pas dans ce qu'il raconte."
        >
          {statutJournee ? (
            <p className="text-[13px] text-muted-foreground">{statutJournee}</p>
          ) : (
            <Lignes vide="Alfred n'a encore rien changé aujourd'hui." lignes={faits.map((f, i) => ({ cle: `${f.at}-${i}`, gauche: fmtTime(f.at), titre: f.libelle, meta: f.detail }))} />
          )}
        </Carte>
        <Carte
          titre="Écarté cette semaine"
          n={journee.etat === "ok" ? ecartees.length : undefined}
          sous={sousEcarte}
          aide="Ses propositions retirées depuis 7 jours, regroupées par destinataire. Celles qu'Alfred a retirées lui même gardent sa raison ; les autres ont été écartées par Marc ou Gianni, dans l'app ou sur Telegram."
        >
          {statutJournee ? (
            <p className="text-[13px] text-muted-foreground">{statutJournee}</p>
          ) : (
            <Lignes
              max={6}
              vide="Rien d'écarté cette semaine."
              lignes={groupes.map((g) => ({ cle: g.cle, titre: g.cible || typeDe(g.type), meta: [typeDe(g.type), ...g.raisons, `le ${fmtDay(g.dernier)}`].join(" · "), droite: g.n > 1 ? `×${g.n}` : undefined }))}
            />
          )}
        </Carte>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ReglesAlfredCarte alfred={alfred} onSaved={onSaved} />
        <div className="flex flex-col gap-4">
          <DemanderAlfred champId="demander-alfred-texte" />
          <ReglagesAlfredCarte alfred={alfred} onSaved={onSaved} />
        </div>
      </div>
    </div>
  );
}
