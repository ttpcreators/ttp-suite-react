import { useStickyState } from "@/lib/useStickyState";
import { useIntent } from "@/lib/openIntent";
import { supabase } from "@/lib/supabase";
import { Picker } from "@/components/ui/form";
import { cn, titleCase } from "@/lib/utils";
import {
  Send, Mail, MessageCircle, BriefcaseBusiness, AtSign, TriangleAlert, Check, X,
  ChevronDown, Trash2, Plus, AlarmClock, UserRound, Settings2, ListChecks,
  type LucideIcon,
} from "@/components/icons";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "@/components/ui/toast";
import { AnimatedBadge } from "@/components/ui/be-ui-animated-badge";
import { StatusSelect, type StatusOption } from "@/components/ui/status-select";
import { useLiveKey } from "@/lib/useLive";
import { EMPTY, fmtDayAny, fmtDayTime } from "@/lib/dates";
import { Tabs } from "@/components/ui/animated-tabs";
import { AgentEditor, type AgentDraft, type AgentRow } from "@/components/AgentEditor";
import { AgentAvatar } from "@/components/agent-avatar";
import { useAlfred } from "@/components/alfred-app";
import { OngletAlfred } from "@/components/alfred-page";
import { assignFigurines, figurineSrc, type AgentFigurine } from "@/lib/agentAvatars";
import { mergeAppStateKey, useAppState as useAgentAppState } from "@/lib/appState";
import { AValiderFile } from "@/components/a-valider-file";
import { FiabiliteAlfred } from "@/components/fiabilite-alfred";
import { avanceCollabOf, gesteValider, statutApresValidation, texteModifie, typeAffiche, validablesEnLot } from "@/lib/aValider";
import { avancerCollabDepuisFile, noterModification } from "@/lib/aValiderDb";
import { lireConnexionsClaude } from "@/lib/connexionsClaudeDb";
import { teamNames } from "@/lib/team";
import { grouperRappels, rangerReportees, type Rappel } from "@/lib/agentRappels";
import { lireRappels } from "@/lib/agentRappelsDb";
import { couper } from "../../supabase/functions/_shared/texteSur.ts";
import { origineProposition, prenom, type ConnexionClaude } from "../../supabase/functions/_shared/connexionsClaude.ts";
import { envoisDe, resumeJours } from "../../supabase/functions/_shared/envoisAValider.ts";
import { askConfirm } from "@/components/ui/action-menu";
import { HelpTip } from "@/components/ui/help-tip";
import { AlfredMark } from "@/components/ui/alfred-mark";
import { PageHeaderRow } from "@/components/ui/page-header";
import { ChiffresCles } from "@/components/accueil-blocs";

/**
 * Section « Agents » (Espace Agence, fondateurs) : les agents de TTP, créés et réglés
 * dans l'app (agent.agents : nom, emoji, rôle, consignes, routines, en pause ou non).
 * « Joué par Claude » = Claude via le connecteur TTP Suite (il relit ses consignes avec
 * lire_agent) ; « Programme externe » = un agent hors de l'app (rôle ttp_agent). Onglets :
 * vue d'ensemble, à valider (file commune, avec l'agent qui propose), agents, prospection
 * (marques et cercle proposés par un agent, affiché seulement s'il y a des données),
 * mémoire (créateurs + leçons), journal. Les validations de Marc écrivent dans
 * les MÊMES tables : l'agent les relit à son passage suivant.
 *
 * Textes visibles : ponctuation française propre, pas de tirets (spec).
 *
 * Refonte (lot 6, 22 déc. 2026, toile Design « Agents ») : cartes blanches, onglets segmentés,
 * chiffres de la file en tête de « À valider », Alfred en carré noir « A » (AlfredMark).
 */

type Cockpit = { id: string; jour: string; contenu: string; cree_le: string };
/** L'heure, lue hors du rendu (règle de pureté de React). */
const maintenantMs = () => Date.now();

type Action = {
  id: string; type: string; cible: string | null; contexte: string | null;
  contenu: string | null; lien_spark: string | null; statut: string;
  cree_le: string; traite_le: string | null; agent_id?: string | null;
  /** Appel d'outil proposé par un agent (verrou du connecteur, SQL 2026-11-27-securite-alfred). */
  outil?: unknown;
  /** Compte et connexion qui ont déposé la proposition (SQL 2026-11-27-verrou-connexions). */
  cree_par?: string | null;
  grant_id?: string | null;
  /** Statut « reporte » : quand la remontrer à Marc (SQL 2026-12-06-alfred-retour-app). */
  reporte_jusqu?: string | null;
};
type Prospect = {
  id: string; marque: string; signal: string | null; signal_date: string | null;
  contact: string | null; contact_role: string | null; canal: string | null;
  creatrice: string | null; angle: string | null; premier_message: string | null;
  statut: string; prochaine_relance: string | null; notes: string | null;
  cree_le: string; maj_le: string;
};
type Cercle = {
  id: string; contact: string; entreprise: string | null; type: string | null;
  frequence: string | null; dernier_contact: string | null;
  prochain_pretexte: string | null; statut: string; cree_le: string;
};
type Memoire = {
  id: string; creatrice: string; categorie: string; info: string;
  date: string | null; source: string | null; cree_le: string;
};
// confirmee : false = leçon écrite par un agent ou un Claude (connecteur), pas encore confirmée
// ici ; elle n'est pas « à respecter » pour les agents (SQL 2026-11-28-verrou-agents). Absente
// avant ce SQL : comme une leçon confirmée.
type Lecon = { id: string; module: string | null; lecon: string; cree_le: string; agent_id?: string | null; confirmee?: boolean | null };
type Journal = { id: string; action: string; detail: string | null; cree_le: string; agent_id?: string | null };
type Tab = "alfred" | "apercu" | "valider" | "agents" | "prospection" | "memoire" | "journal";
const NEW_AGENT: AgentDraft = { nom: "", emoji: "🤖", role: "", moteur: "claude", consignes: "", routines: [], actif: true };

const ACTION_META: Record<string, { label: string; icon: LucideIcon }> = {
  brouillon_mail: { label: "Brouillon mail", icon: Mail },
  whatsapp: { label: "WhatsApp", icon: MessageCircle },
  linkedin: { label: "LinkedIn", icon: BriefcaseBusiness },
  instagram: { label: "Instagram", icon: AtSign },
  alerte: { label: "Alerte", icon: TriangleAlert },
  avancer_collab: { label: "Étape de collab", icon: ListChecks },
};

const PROSPECT_OPTS: StatusOption[] = [
  { value: "valide", label: "Validé", dot: "bg-info" },
  { value: "contacte", label: "Contacté", dot: "bg-progress" },
  { value: "relance_1", label: "Relance 1", dot: "bg-wait" },
  { value: "relance_2", label: "Relance 2", dot: "bg-wait" },
  { value: "relance_3", label: "Relance 3", dot: "bg-wait" },
  { value: "repondu", label: "Répondu", dot: "bg-ok" },
  { value: "converti", label: "Converti", dot: "bg-ok" },
  { value: "abandonne", label: "Abandonné", dot: "bg-closed" },
];
const PROSPECT_ACTIFS = ["valide", "contacte", "relance_1", "relance_2", "relance_3", "repondu"];

const CAT_LABELS: Record<string, string> = {
  anniversaire: "Anniversaire",
  projet: "Projet",
  voyage: "Voyage",
  examen: "Examen",
  objectif: "Objectif",
  preference_tournage: "Préférence de tournage",
  disponibilite: "Disponibilité",
  refus: "Refus",
  envie: "Envie",
};

/** Libellés lisibles des codes du journal (affichage seulement : les valeurs stockées ne changent pas). */
const JOURNAL_LABELS: Record<string, string> = {
  marc_envoye: "Message envoyé",
  marc_ecarte: "Action écartée",
  marc_prospect_valide: "Prospect validé",
  marc_prospect_ecarte: "Prospect écarté",
  marc_prospect_statut: "Statut du prospect changé",
  marc_cercle_valide: "Ajouté au cercle",
  marc_cercle_retire: "Retiré du cercle",
  marc_memoire_suppr: "Info supprimée",
  marc_lecon: "Nouvelle leçon",
  agent_session: "Consignes relues",
  proposition: "Proposition déposée",
  lecon: "Leçon retenue",
  marc_agent: "Agent modifié",
  marc_valide: "Validé dans l'app",
  marc_modifie: "Texte modifié",
  marc_etape: "Étape de collab avancée",
  marc_reporte: "Remis à plus tard",
  connexion_reglee: "Connexion réglée",
};
/** Code inconnu : « mon_code » → « Mon code ». */
function journalLabel(code: string): string {
  const known = JOURNAL_LABELS[code];
  if (known) return known;
  const t = code.replace(/_/g, " ").trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : code;
}

const CERCLE_TYPES: Record<string, string> = {
  marque_cliente: "Marque cliente",
  agence_partenaire: "Agence partenaire",
  prospect_chaud: "Prospect chaud",
};

function fmtDT(iso: string): string {
  return fmtDayTime(iso);
}
// Date LOCALE (toISOString = UTC → la veille entre minuit et 2 h en France).
const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Carte de section de la refonte : titre 17 px, compteur à droite, repliable. */
function Section({ title, count, children, collapsible = false, defaultOpen = true, aside }: {
  title: string; count?: number; children: ReactNode;
  collapsible?: boolean; defaultOpen?: boolean; aside?: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const head = (
    <div className="flex min-h-6 items-center gap-2">
      <h2 className="text-[17px] font-medium leading-tight text-foreground">{title}</h2>
      {aside}
      {count !== undefined && (
        <span className={cn("text-[13px] tabular-nums text-muted-foreground", !collapsible && "ml-auto")}>{count}</span>
      )}
      {collapsible && (
        <ChevronDown aria-hidden className={cn("ml-auto h-4 w-4 text-muted-foreground transition-transform", open && "rotate-180")} />
      )}
    </div>
  );
  return (
    <section aria-label={title} className="rounded-[20px] border border-border bg-surface p-4 shadow-card md:p-5">
      {collapsible ? (
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="-my-2.5 w-full py-2.5 text-left">{head}</button>
      ) : head}
      {(!collapsible || open) && <div className="mt-3">{children}</div>}
    </section>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="rounded-[14px] bg-background px-4 py-6 text-center text-[13px] text-muted-foreground">{text}</div>;
}

/** Bouton de suppression en deux temps (clic 1 : armer, clic 2 : supprimer). */
function DeleteButton({ armed, onArm, onConfirm, title }: {
  armed: boolean; onArm: () => void; onConfirm: () => void; title: string;
}) {
  return armed ? (
    <button type="button" onClick={onConfirm}
      className="flex h-11 shrink-0 items-center rounded-[14px] bg-field px-3 text-[12px] font-medium text-late transition-colors hover:bg-rowhover md:h-8">
      Supprimer ?
    </button>
  ) : (
    <button type="button" onClick={onArm} title={title} aria-label={title}
      className="grid size-11 shrink-0 place-items-center rounded-[14px] text-muted-foreground transition-colors hover:bg-rowhover hover:text-late md:size-8">
      <Trash2 className="h-3.5 w-3.5" />
    </button>
  );
}

/** Range les onglets dans l'ordre enregistré ; les inconnus (nouveaux onglets) gardent leur place à la fin. */
function sortByOrder<T extends { value: string }>(items: T[], order: string[]): T[] {
  const pos = (v: string) => {
    const k = order.indexOf(v);
    return k < 0 ? order.length + items.findIndex((x) => x.value === v) : k;
  };
  return [...items].sort((a, b) => pos(a.value) - pos(b.value));
}

export function AgentView() {
  // Alfred relié à l'app (demande de Marc, 17 novembre 2026) : voyant, demandes, réglages.
  const { alfred, recharger: rechargerAlfred } = useAlfred();
  const live = useLiveKey();
  const [notExposed, setNotExposed] = useState(false);
  const [error, setError] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const [cockpits, setCockpits] = useState<Cockpit[]>([]);
  const [actions, setActions] = useState<Action[]>([]);
  // Qui a déposé chaque proposition (Alfred, le Claude de Gianni, celui de Marc) : connexions de
  // l'agence (fonction réservée aux fondateurs) et prénoms des comptes. Vides avant le SQL du 27/11.
  // Une connexion absente de cette liste (pas encore lue, ou créée depuis) : on ne sait pas si
  // elle est « agent autonome », la validation de ses mails attend (voir valider).
  const [connexions, setConnexions] = useState<Map<string, ConnexionClaude>>(() => new Map());
  const [noms, setNoms] = useState<Map<string, string>>(() => new Map());
  const [monId, setMonId] = useState<string | null>(null);
  const [prospects, setProspects] = useState<Prospect[]>([]);
  const [cercle, setCercle] = useState<Cercle[]>([]);
  const [memoire, setMemoire] = useState<Memoire[]>([]);
  const [lecons, setLecons] = useState<Lecon[]>([]);
  const [journal, setJournal] = useState<Journal[]>([]);
  // Rappels et délégations d'Alfred (agent.rappels) : null tant que la table n'existe pas (SQL
  // 2026-12-06 pas lancé) ou si la lecture échoue, la section ne s'affiche pas.
  const [rappelsAlfred, setRappelsAlfred] = useState<Rappel[] | null>(null);

  const [memCreatrice, setMemCreatrice] = useState<string>("");
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [leconOpen, setLeconOpen] = useState(false);
  const [leconBusy, setLeconBusy] = useState(false);
  const [leconModule, setLeconModule] = useState("");
  const [leconTexte, setLeconTexte] = useState("");
  const [leconAgent, setLeconAgent] = useState<string>("");

  // Agents configurables (agent.agents) : absents tant que le SQL n'est pas lancé.
  const [agents, setAgents] = useState<AgentRow[]>([]);
  const [agentsMissing, setAgentsMissing] = useState(false);
  // « Alfred » (idée 8 du 13/12) : sa journée, ses règles et ses réglages, en premier.
  const [tabPicked, setTab] = useStickyState<Tab>("agents:onglet", ["alfred", "apercu", "valider", "agents", "prospection", "memoire", "journal"], "alfred");
  // Ordre des onglets choisi autrefois au glisser (onglets « morphing », avant la refonte) : gardé
  // sur l'appareil et toujours respecté par les onglets segmentés.
  const [tabOrder] = useState<string[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem("ttp:agents-tab-order") ?? "[]");
      return Array.isArray(v) ? v.map(String) : [];
    } catch {
      return [];
    }
  });
  const [agentFilter, setAgentFilter] = useState<string>("tous");
  // Carte « Tes envois à valider » (idée 18 du 13/12) : la file réduite à mes envois, et le lot en cours.
  const [mesSeuls, setMesSeuls] = useState(false);
  // Lien « Confirmer l'envoi » d'Alfred : l'onglet À valider, toute la file, sur cette proposition.
  const [cible, setCible] = useState<string | null>(null);
  useIntent("proposition:open", (id) => {
    if (!id) return;
    setTab("valider");
    setMesSeuls(false);
    setAgentFilter("tous");
    setCible(id);
  });
  const [lotMes, setLotMes] = useState(false);
  const [editing, setEditing] = useState<AgentDraft | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const db = supabase.schema("agent");
      const [ck, ac, pr, ce, me, le, jo] = await Promise.all([
        db.from("cockpits").select("*").order("jour", { ascending: false }).limit(14),
        db.from("actions").select("*").order("cree_le", { ascending: false }).limit(200),
        db.from("prospects").select("*").order("maj_le", { ascending: false }).limit(200),
        db.from("cercle").select("*").order("cree_le", { ascending: false }).limit(200),
        db.from("memoire_createurs").select("*").order("cree_le", { ascending: false }).limit(500),
        db.from("lecons").select("*").order("cree_le", { ascending: false }).limit(200),
        db.from("journal").select("*").order("cree_le", { ascending: false }).limit(120),
      ]);
      const ag = await db.from("agents").select("*").order("sort_order");
      if (!active) return;
      setAgentsMissing(!!ag.error);
      if (!ag.error) setAgents((ag.data as AgentRow[]) ?? []);
      const firstErr = [ck, ac, pr, ce, me, le, jo].find((r) => r.error)?.error;
      if (firstErr) {
        if (firstErr.code === "PGRST106") setNotExposed(true);
        else setError(true);
        setLoaded(true);
        return;
      }
      setCockpits((ck.data as Cockpit[]) ?? []);
      setActions((ac.data as Action[]) ?? []);
      setProspects((pr.data as Prospect[]) ?? []);
      setCercle((ce.data as Cercle[]) ?? []);
      setMemoire((me.data as Memoire[]) ?? []);
      setLecons((le.data as Lecon[]) ?? []);
      setJournal((jo.data as Journal[]) ?? []);
      setNotExposed(false);
      setError(false);
      setLoaded(true);
    })();
    return () => { active = false; };
  }, [live]);

  // Connexions et prénoms, pour dire qui a déposé chaque proposition. À part : une lecture ratée
  // (SQL pas lancé) laisse la page telle qu'avant, sans origine.
  useEffect(() => {
    let active = true;
    void Promise.all([lireConnexionsClaude(), teamNames(), supabase.auth.getSession()]).then(([cx, nm, s]) => {
      if (!active) return;
      if (cx.etat === "ok") setConnexions(new Map(cx.liste.map((c) => [c.id, c])));
      setNoms(nm);
      setMonId(s.data.session?.user.id ?? null);
    }, () => {});
    return () => { active = false; };
  }, [live]);
  const origineDe = (a: Pick<Action, "cree_par" | "grant_id">) => origineProposition(a, connexions, noms);

  // Rappels et délégations d'Alfred, à part : une table absente laisse la page telle qu'avant.
  useEffect(() => {
    let active = true;
    void lireRappels().then((r) => { if (active) setRappelsAlfred(r.etat === "ok" ? r.liste : null); }, () => {});
    return () => { active = false; };
  }, [live]);

  // ── mutations (schéma agent) + trace dans le journal pour l'agent ──
  const upd = async (table: string, id: string, patch: Record<string, unknown>): Promise<boolean> => {
    // .select("id") : 0 ligne touchée (RLS / ligne absente) = échec, pas un faux succès.
    const { data, error } = await supabase.schema("agent").from(table).update(patch).eq("id", id).select("id");
    if (error || !data?.length) { toast("Erreur, réessaie"); return false; }
    return true;
  };
  const del = async (table: string, id: string): Promise<boolean> => {
    const { data, error } = await supabase.schema("agent").from(table).delete().eq("id", id).select("id");
    if (error || !data?.length) { toast("Erreur, réessaie"); return false; }
    return true;
  };
  const log = (action: string, detail: string) => {
    // .then() obligatoire : le builder Supabase est paresseux, la requête ne
    // part qu'à la souscription (un simple `void` ne l'enverrait jamais).
    supabase.schema("agent").from("journal").insert({ action, detail }).then(() => {}, () => {});
  };

  const cockpitJour = cockpits.find((c) => c.jour === todayISO()) ?? null;
  const dernierCockpit = cockpitJour ?? cockpits[0] ?? null;

  // Proposition que l'agent a lui même déclarée périmée (« PÉRIMÉ au 29/10, à écarter … ») :
  // hors de la file et du compteur, écartable d'un clic.
  const isStale = (a: Action) => /^\s*p[ée]rim[ée]/i.test(a.contexte ?? "");
  const queue = actions.filter((a) => a.statut === "a_valider" && !isStale(a));
  const staleQueue = actions.filter((a) => a.statut === "a_valider" && isStale(a));
  // Ceux qui attendent MA validation (connexion « agent autonome » dont je suis le valideur,
  // _shared/envoisAValider.ts) : pour Gianni, ce que son Claude a préparé.
  const mesEnvois = envoisDe(queue, connexions, monId);
  const traiteesSemaine = actions.filter(
    (a) => a.statut !== "a_valider" && a.statut !== "reporte" && a.traite_le && Date.now() - new Date(a.traite_le).getTime() < 7 * 86400e3,
  ).length;
  // Remises à plus tard par Marc (statut « reporte », posé par Alfred) : à part, pas « à valider ».
  const reportees = rangerReportees(actions);

  const proposes = prospects.filter((p) => p.statut === "propose");
  const suivis = prospects.filter((p) => PROSPECT_ACTIFS.includes(p.statut));

  const cercleProposes = cercle.filter((c) => c.statut === "propose");
  const cercleValides = cercle.filter((c) => c.statut === "valide");

  const creatricesMem = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of memoire) m.set(e.creatrice, (m.get(e.creatrice) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [memoire]);
  // Sélection périmée (créatrice disparue de la mémoire) → retombe sur la première.
  const memSel = creatricesMem.some(([n]) => n === memCreatrice) ? memCreatrice : (creatricesMem[0]?.[0] ?? "");
  const memEntries = memoire.filter((e) => e.creatrice === memSel);

  // ── actions de Marc ──
  const copier = async (a: Action) => {
    try {
      await navigator.clipboard.writeText(a.contenu ?? "");
      setCopied(a.id);
      setTimeout(() => setCopied((c) => (c === a.id ? null : c)), 1600);
      toast("Message copié ✓");
    } catch {
      toast("Copie impossible, sélectionne le texte à la main");
    }
  };
  const traiter = async (a: Action, statut: "envoye" | "ecarte" | "valide", opts: { message?: string | null; trace?: [string, string] } = {}): Promise<boolean> => {
    const patch = { statut, traite_le: new Date().toISOString() };
    setActions((xs) => xs.map((x) => (x.id === a.id ? { ...x, ...patch } : x)));
    if (!(await upd("actions", a.id, patch))) {
      setActions((xs) => xs.map((x) => (x.id === a.id ? a : x)));
      return false;
    }
    const [code, detail] = opts.trace ?? [statut === "envoye" ? "marc_envoye" : statut === "valide" ? "marc_valide" : "marc_ecarte", `${ACTION_META[typeAffiche(a)]?.label ?? a.type} · ${a.cible ?? ""}`];
    log(code, detail);
    const msg = opts.message !== undefined ? opts.message : statut === "envoye" ? "Marqué envoyé ✓" : statut === "valide" ? "Validé ✓ Alfred l'envoie dans la minute." : "Écarté ✓";
    if (msg) toast(msg);
    return true;
  };
  // « Valider » dans la file : même statut et même circuit qu'avant (aValider.ts) ; un texte
  // modifié par Marc remplace le contenu, et l'avant / après part au journal pour l'agent.
  const valider = async (a: Action, opts: { texte?: string; silencieux?: boolean } = {}): Promise<boolean> => {
    // Déposée par une connexion du connecteur : le statut d'un mail (« valide » si la connexion
    // est « agent autonome », sinon « envoye ») et le valideur dépendent de la liste des
    // connexions. Pas encore lue (page tout juste ouverte, touche V), lecture ratée, ou connexion
    // pas encore dans la liste (créée depuis la dernière lecture) : on ne devine pas. Sinon un
    // mail d'agent passerait « envoye », quitterait la file avec « Validé ✓ » et ne partirait
    // jamais (le serveur exige « valide »). La liste est relue avec le reste de la page.
    if (a.grant_id && (a.type === "brouillon_mail" || a.outil != null) && !connexions.has(a.grant_id)) {
      toast("Connexions pas encore lues, réessaie");
      return false;
    }
    // Déposée par une connexion « agent autonome » : un mail passe en « valide » (l'agent
    // l'envoie), comme un mail d'Alfred ; le serveur n'accepte rien d'autre de cette connexion.
    const origine = origineDe(a);
    const geste = gesteValider({ ...a, connexion_agent: origine?.agent === true }, alfred?.id ?? null);
    // Valideur choisi pour cette connexion (Paramètres › Connexions Claude) : seule sa validation
    // compte pour le serveur, inutile de valider à sa place.
    if (origine?.valideur && monId && origine.valideur !== monId && statutApresValidation(geste) === "valide") {
      toast(`Validation réservée à ${prenom(noms.get(origine.valideur))} pour cette connexion`);
      return false;
    }
    const parAlfred = !!alfred?.id && a.agent_id === alfred.id;
    const texte = opts.texte !== undefined && texteModifie(a.contenu, opts.texte) ? opts.texte.trim() : null;
    // Copie dans le geste lui même (avant tout await : Safari l'exige).
    if (geste === "copier_envoye" && !opts.silencieux) {
      navigator.clipboard?.writeText(texte ?? a.contenu ?? "").then(() => {}, () => {});
    }
    let cur = a;
    if (texte !== null) {
      setActions((xs) => xs.map((x) => (x.id === a.id ? { ...x, contenu: texte } : x)));
      if (!(await upd("actions", a.id, { contenu: texte }))) {
        setActions((xs) => xs.map((x) => (x.id === a.id ? a : x)));
        return false;
      }
      void noterModification(a, a.contenu ?? "", texte);
      cur = { ...a, contenu: texte };
    }
    const quiet = opts.silencieux ? { message: null } : {};
    if (geste === "avancer_collab") {
      const av = avanceCollabOf(a);
      if (!av) return false;
      const r = await avancerCollabDepuisFile(av.collabId, av.etape);
      if (!r.ok) { toast(r.message); return false; }
      return traiter(cur, "envoye", { ...(opts.silencieux ? { message: null } : { message: r.message }), trace: ["marc_etape", `${a.cible ?? ""} · étape ${av.etape}`] });
    }
    const statut = statutApresValidation(geste);
    if (statut === "valide") {
      const message = geste === "alfred_fait"
        ? (parAlfred ? "Validé ✓ Alfred le fait." : "Validé ✓ L'agent le fait.")
        : (parAlfred ? "Validé ✓ Alfred l'envoie dans la minute." : "Validé ✓ L'agent l'envoie à son prochain passage.");
      return traiter(cur, "valide", opts.silencieux ? quiet : { message });
    }
    return traiter(cur, "envoye", opts.silencieux ? quiet : { message: geste === "copier_envoye" ? "Validé ✓ Message copié" : "Validé ✓" });
  };
  // « Tout valider » de la carte « Tes envois à valider » (idée 18 du 13/12) : mes envois, un par un
  // dans l'ordre de la file, chacun par son circuit habituel (le serveur garde son verrou). Les
  // messages à copier (WhatsApp, DM, LinkedIn) restent à faire un par un.
  const mesEnLot = validablesEnLot(mesEnvois.map((a) => ({ ...a, connexion_agent: origineDe(a)?.agent === true })), alfred?.id ?? null);
  const toutValider = async () => {
    const lot = mesEnLot;
    const n = lot.length;
    if (lotMes || !n) return;
    const ok0 = await askConfirm({
      title: n > 1 ? `Valider les ${n} envois ?` : "Valider cet envoi ?",
      message: "Ton agent les envoie à son prochain passage, tels qu'ils sont dans la liste.",
      confirmLabel: "Tout valider",
    });
    if (!ok0) return;
    setLotMes(true);
    let ok = 0;
    for (const a of lot) if (await valider(a as Action, { silencieux: true })) ok++;
    setLotMes(false);
    toast(ok === n ? `${ok} envoi${ok > 1 ? "s" : ""} validé${ok > 1 ? "s" : ""} ✓` : `${ok} validé${ok > 1 ? "s" : ""} sur ${n}, réessaie pour les autres`);
  };
  const deciderProspect = async (p: Prospect, statut: "valide" | "ecarte") => {
    setProspects((xs) => xs.map((x) => (x.id === p.id ? { ...x, statut } : x)));
    if (!(await upd("prospects", p.id, { statut }))) {
      setProspects((xs) => xs.map((x) => (x.id === p.id ? p : x)));
      return;
    }
    log(statut === "valide" ? "marc_prospect_valide" : "marc_prospect_ecarte", p.marque);
    toast(statut === "valide" ? "Prospection validée ✓" : "Écartée ✓");
  };
  const changerStatutProspect = async (p: Prospect, statut: string) => {
    setProspects((xs) => xs.map((x) => (x.id === p.id ? { ...x, statut } : x)));
    if (!(await upd("prospects", p.id, { statut }))) {
      setProspects((xs) => xs.map((x) => (x.id === p.id ? p : x)));
      return;
    }
    log("marc_prospect_statut", `${p.marque} : ${statut}`);
  };
  const deciderCercle = async (c: Cercle, garder: boolean) => {
    if (garder) {
      setCercle((xs) => xs.map((x) => (x.id === c.id ? { ...x, statut: "valide" } : x)));
      if (!(await upd("cercle", c.id, { statut: "valide" }))) {
        setCercle((xs) => xs.map((x) => (x.id === c.id ? c : x)));
        return;
      }
      log("marc_cercle_valide", c.contact);
      toast("Ajouté au cercle ✓");
    } else {
      setCercle((xs) => xs.filter((x) => x.id !== c.id));
      if (!(await del("cercle", c.id))) {
        setCercle((xs) => [c, ...xs]);
        return;
      }
      log("marc_cercle_retire", c.contact);
      toast("Retiré ✓");
    }
  };
  const supprimerMemoire = async (e: Memoire) => {
    setConfirmDel(null);
    setMemoire((xs) => xs.filter((x) => x.id !== e.id));
    if (!(await del("memoire_createurs", e.id))) {
      setMemoire((xs) => [e, ...xs]);
      return;
    }
    log("marc_memoire_suppr", `${e.creatrice} · ${CAT_LABELS[e.categorie] ?? e.categorie}`);
    toast("Info supprimée ✓");
  };
  const ajouterLecon = async () => {
    if (leconBusy) return; // garde anti double envoi (Entrée + clic)
    if (!leconTexte.trim()) return toast("Écris la leçon d'abord");
    const row = { module: leconModule.trim() || null, lecon: leconTexte.trim(), ...(leconAgent && !agentsMissing ? { agent_id: leconAgent } : {}) };
    setLeconBusy(true);
    const { data, error } = await supabase.schema("agent").from("lecons").insert(row).select();
    setLeconBusy(false);
    if (error || !data?.[0]) return toast("Erreur, réessaie");
    setLecons((xs) => [data[0] as Lecon, ...xs]);
    log("marc_lecon", couper(row.lecon, 80)); // sans casser d'emoji (_shared/texteSur.ts)
    setLeconModule(""); setLeconTexte(""); setLeconOpen(false);
    toast("Leçon enregistrée ✓");
  };
  const confirmerLecon = async (l: Lecon) => {
    setLecons((xs) => xs.map((x) => (x.id === l.id ? { ...x, confirmee: true } : x)));
    if (!(await upd("lecons", l.id, { confirmee: true }))) setLecons((xs) => xs.map((x) => (x.id === l.id ? l : x)));
    else log("marc_lecon", couper(`confirmée : ${l.lecon}`, 80));
  };
  const supprimerLecon = async (l: Lecon) => {
    setConfirmDel(null);
    setLecons((xs) => xs.filter((x) => x.id !== l.id));
    if (!(await del("lecons", l.id))) setLecons((xs) => [l, ...xs]);
  };

  // ── agents ──
  const agentOf = (id: string | null | undefined) => (id ? agents.find((a) => a.id === id) ?? null : null);
  // Photos de profil : figurines (lib/agentAvatars), choix enregistrés dans le blob `agentAvatars`.
  const { data: chosenFigs } = useAgentAppState<Record<string, string>>((st) => (st["agentAvatars"] as Record<string, string>) ?? {});
  const figs = useMemo(() => assignFigurines(agents, chosenFigs), [agents, chosenFigs]);
  const figOf = (id: string | null | undefined): AgentFigurine => (id && figs[id]) || "circuit";
  /** Photo d'un agent : Alfred est un carré noir « A » (refonte), les autres gardent leur figurine. */
  const avatarDe = (id: string | null | undefined, className: string, name?: string, lettre = "text-[12px]") =>
    id && alfred?.id === id
      ? <AlfredMark className={cn(className, lettre)} />
      : <AgentAvatar figurine={figOf(id)} name={name} className={className} />;
  const pickFigurine = async (id: string, f: AgentFigurine) => {
    if (!(await mergeAppStateKey("agentAvatars", { [id]: f }))) toast("Photo non enregistrée, réessaie");
  };
  const slugify = (n: string) => n.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "agent";
  const saveAgent = async (a: AgentDraft): Promise<boolean> => {
    const row = { nom: a.nom, emoji: a.emoji, role: a.role?.trim() || null, moteur: a.moteur, consignes: a.consignes, routines: a.routines, actif: a.actif };
    const db = supabase.schema("agent").from("agents");
    if (a.id) {
      const { data, error } = await db.update(row).eq("id", a.id).select("*");
      if (error || !data?.length) { toast("Erreur, réessaie"); return false; }
      setAgents((xs) => xs.map((x) => (x.id === a.id ? (data[0] as AgentRow) : x)));
      setEditing(data[0] as AgentRow);
    } else {
      const slug = `${slugify(a.nom)}-${Date.now().toString(36).slice(-4)}`;
      const { data, error } = await db.insert({ ...row, slug, sort_order: (agents.at(-1)?.sort_order ?? 0) + 1 }).select("*");
      if (error || !data?.length) { toast("Erreur, réessaie"); return false; }
      setAgents((xs) => [...xs, data[0] as AgentRow]);
      setEditing(data[0] as AgentRow);
    }
    supabase.schema("agent").from("journal").insert({ action: "marc_agent", detail: a.nom, agent_id: a.id ?? null }).then(() => {}, () => {});
    return true;
  };
  const deleteAgent = async (id: string) => {
    if (!(await del("agents", id))) return;
    setAgents((xs) => xs.filter((x) => x.id !== id));
    setEditing(null);
    toast("Agent supprimé ✓");
  };
  const lastActivity = (a: AgentRow) => {
    const own = journal.find((j) => j.agent_id === a.id && !j.action.startsWith("marc_"))?.cree_le;
    return own ?? null;
  };
  const queueOf = (a: AgentRow) => queue.filter((x) => x.agent_id === a.id).length;

  // ── rendus ──
  if (!loaded) {
    return (
      <div className="rounded-[20px] border border-border bg-surface px-4 py-3 shadow-card">
        <AnimatedBadge status="loading" size="sm">Chargement…</AnimatedBadge>
      </div>
    );
  }
  if (notExposed) {
    return (
      <div className="rounded-[20px] border border-border bg-surface px-5 py-10 text-center text-[14px] text-muted-foreground shadow-card">
        <div className="text-[17px] font-medium text-foreground">L'agent n'est pas encore branché à l'app.</div>
        <div className="mt-2">Préviens Marc pour l'activer.</div>
      </div>
    );
  }
  if (error) {
    return <div className="rounded-[20px] border border-border bg-surface px-4 py-3 text-[14px] text-muted-foreground shadow-card">Erreur de chargement.</div>;
  }

  const relanceDepassee = (d: string | null) => !!d && d < todayISO();

  // Les chiffres de la file (toile « Agents ») : tous lus dans agent.actions, rien d'estimé.
  const depuis7j = (a: Action) => !!a.traite_le && maintenantMs() - new Date(a.traite_le).getTime() < 7 * 86400e3;
  const plusAncienne = queue.reduce<string | null>((m, a) => (!m || a.cree_le < m ? a.cree_le : m), null);
  const chiffresFile = [
    { label: "À valider", valeur: queue.length, note: plusAncienne ? `la plus ancienne : ${fmtDayTime(plusAncienne)}` : "rien n'attend", ton: queue.length ? ("retard" as const) : undefined },
    { label: "Validées sur 7 jours", valeur: actions.filter((a) => (a.statut === "envoye" || a.statut === "valide") && depuis7j(a)).length, note: "après ton accord" },
    { label: "Écartées sur 7 jours", valeur: actions.filter((a) => a.statut === "ecarte" && depuis7j(a)).length },
    { label: "Remises à plus tard", valeur: reportees.length },
  ];

  const shownQueue = mesSeuls && mesEnvois.length ? mesEnvois : agentFilter === "tous" ? queue : queue.filter((a) => (a.agent_id ?? "") === agentFilter);

  const overview = (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {agents.map((a) => {
        const last = lastActivity(a);
        const recent = !!last && Date.now() - new Date(last).getTime() < 26 * 3600e3;
        const n = queueOf(a);
        return (
          <button key={a.id} type="button" onClick={() => { setEditing(a); setTab("agents"); }}
            className="flex flex-col gap-3 rounded-[20px] border border-border bg-surface p-4 text-left shadow-card transition-colors hover:bg-rowhover md:p-5">
            <div className="flex items-center gap-3">
              {avatarDe(a.id, "h-11 w-11 rounded-[14px]", a.nom, "text-[18px]")}
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-medium text-foreground">{a.nom}</div>
                <div className="text-[13px] text-muted-foreground">{a.moteur === "claude" ? "Joué par Claude" : "Programme externe"}</div>
              </div>
              <span className={cn("rounded-[6px] px-2 py-0.5 text-[12px]", a.actif && recent ? "bg-mint-soft text-ok" : "bg-field text-muted-foreground")}>
                {!a.actif ? "En pause" : recent ? "Actif" : "En veille"}
              </span>
            </div>
            {a.role && <p className="line-clamp-2 text-[13px] leading-[1.45] text-muted-foreground">{a.role}</p>}
            <div className="mt-auto flex items-center gap-3 text-[12px] text-muted-foreground">
              <span>{last ? `Dernière activité : ${fmtDT(last)}` : `Dernière activité : ${EMPTY}`}</span>
              {n > 0 && <span className="ml-auto rounded-[6px] bg-field px-2 py-0.5 text-late">{n} à valider</span>}
            </div>
          </button>
        );
      })}
      <button type="button" onClick={() => { setEditing({ ...NEW_AGENT }); setTab("agents"); }}
        className="flex min-h-[130px] flex-col items-center justify-center gap-2 rounded-[20px] border border-dashed border-input text-[14px] text-muted-foreground transition-colors hover:bg-surface hover:text-foreground">
        <Plus className="h-5 w-5" /> Créer un agent
      </button>
    </div>
  );

  const agentsTab = agentsMissing ? (
    <div className="rounded-[20px] border border-border bg-surface px-5 py-10 text-center text-[14px] text-muted-foreground shadow-card">
      La configuration des agents n'est pas encore activée : une mise à jour est en attente.
    </div>
  ) : editing ? (
    <AgentEditor
      agent={editing}
      figurine={editing.id ? figOf(editing.id) : assignFigurines([...agents, { id: "__new__" }], chosenFigs).__new__}
      onPickFigurine={editing.id ? (f) => void pickFigurine(editing.id!, f) : undefined}
      onSave={saveAgent}
      onDelete={editing.id ? () => deleteAgent(editing.id!) : undefined}
      onClose={() => setEditing(null)}
    />
  ) : (
    <div className="flex flex-col gap-2">
      {agents.map((a) => (
        <button key={a.id} type="button" onClick={() => setEditing(a)}
          className="flex min-h-14 items-center gap-3 rounded-[20px] border border-border bg-surface px-4 py-3 text-left shadow-card transition-colors hover:bg-rowhover">
          {avatarDe(a.id, "h-10 w-10 rounded-[14px]", a.nom, "text-[16px]")}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14px] font-medium text-foreground">{a.nom}{!a.actif && <span className="ml-2 text-[12px] font-normal text-muted-foreground">en pause</span>}</span>
            <span className="block truncate text-[13px] text-muted-foreground">{a.role || "Sans rôle"}</span>
          </span>
          <span className="shrink-0 text-[12px] text-muted-foreground">{a.routines?.length ?? 0} routine{(a.routines?.length ?? 0) > 1 ? "s" : ""}</span>
          <Settings2 className="h-4 w-4 shrink-0 text-faint" />
        </button>
      ))}
      <button type="button" onClick={() => setEditing({ ...NEW_AGENT })}
        className="flex h-11 items-center justify-center gap-1.5 rounded-[14px] border border-dashed border-input text-[14px] text-muted-foreground hover:bg-surface hover:text-foreground md:h-10">
        <Plus className="h-4 w-4" /> Créer un agent
      </button>
    </div>
  );

  // Onglets de la page : « morphing » sur ordinateur (réordonnables au glisser, ordre
  // gardé sur l'appareil), onglets simples sur téléphone. Le contenu n'est monté qu'une fois.
  const hasProspection = proposes.length + suivis.length + cercleProposes.length + cercleValides.length > 0;
  // Onglet gardé sur l'appareil mais plus affiché (prospection vide, Alfred pas relié) : retour à
  // la vue d'ensemble.
  const tab: Tab = (tabPicked === "prospection" && !hasProspection) || (tabPicked === "alfred" && !alfred) ? "apercu" : tabPicked;
  const enAttenteAlfred = alfred ? queue.filter((a) => a.agent_id === alfred.id).length : 0;
  const tabItems: { value: Tab; label: string; count?: number }[] = [
    ...(alfred ? [{ value: "alfred" as const, label: "Alfred", count: enAttenteAlfred || undefined }] : []),
    { value: "apercu", label: "Aperçu" },
    { value: "valider", label: "À valider", count: queue.length || undefined },
    { value: "agents", label: "Agents" },
    // Marques et cercle déjà proposés par un agent : l'onglet n'apparaît que s'il en reste.
    ...(hasProspection ? [{ value: "prospection" as const, label: "Prospection", count: proposes.length + cercleProposes.length || undefined }] : []),
    { value: "memoire", label: "Mémoire" },
    { value: "journal", label: "Journal" },
  ];
  const panel = (
    <>

      {tab === "alfred" && alfred && (
        <OngletAlfred
          alfred={alfred}
          propositions={actions}
          connexions={[...connexions.values()]}
          onSaved={rechargerAlfred}
          onVoirFile={() => {
            setMesSeuls(false);
            // Le filtre par agent ne s'affiche qu'avec deux agents ou plus : sinon, la file entière.
            if (agents.length > 1) setAgentFilter(alfred.id);
            setTab("valider");
          }}
        />
      )}

      {tab === "apercu" && (
        <>
          {agentsMissing ? (
            <div className="rounded-2xl border border-dashed border-border px-5 py-6 text-center text-[13px] text-muted-foreground">
              La configuration des agents n'est pas encore activée : une mise à jour est en attente.
            </div>
          ) : overview}
      {/* Rappels et délégations d'Alfred (agent.rappels) : Gianni voit ce qui est délégué */}
      {rappelsAlfred && (() => {
        const g = grouperRappels(rappelsAlfred);
        return (
          <Section title="Rappels et délégations" count={rappelsAlfred.length} collapsible defaultOpen={g.delegations.length > 0}>
            {rappelsAlfred.length === 0 ? (
              <Empty text="Aucun" />
            ) : (
              <div className="flex flex-col gap-1.5">
                {g.delegations.map((r) => (
                  <div key={r.id} className="flex items-start gap-2.5 rounded-[14px] bg-background px-3 py-2.5">
                    <span className="mt-0.5 shrink-0 rounded-[6px] bg-field px-2 py-0.5 text-[12px] font-medium text-muted-foreground">Délégation</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[14px] leading-[1.45] text-foreground">{r.texte}</div>
                      <div className="mt-0.5 text-[12px] text-faint">{[r.quand, r.envoi_autorise ? "Envoi autorisé" : "Sans envoi"].filter(Boolean).join(" · ")}</div>
                    </div>
                  </div>
                ))}
                {g.rappels.map((r) => (
                  <div key={r.id} className="flex items-start gap-2.5 rounded-[14px] bg-background px-3 py-2.5">
                    <span className="mt-0.5 shrink-0 rounded-[6px] bg-field px-2 py-0.5 text-[12px] font-medium text-muted-foreground">Rappel</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[14px] leading-[1.45] text-foreground">{r.texte}</div>
                      <div className="mt-0.5 text-[12px] text-faint">{r.echeance ? fmtDayTime(r.echeance) : (r.quand || EMPTY)}</div>
                    </div>
                  </div>
                ))}
                {g.majLe && <div className="px-1 pt-1 text-[12px] text-faint">Envoyé par Alfred le {fmtDayTime(g.majLe)}</div>}
              </div>
            )}
          </Section>
        );
      })()}
      {/* La fiabilité d'Alfred : refus du serveur, erreurs qui reviennent, permis à points */}
      <Section title="Fiabilité d'Alfred" collapsible defaultOpen={false}>
        <FiabiliteAlfred />
      </Section>
      {/* 1) Le cockpit du jour */}
      <Section title="Cockpit du jour">
        {dernierCockpit ? (
          <div>
            {!cockpitJour && (
              <div className="mb-2 text-[12px] text-amber">Pas encore de cockpit aujourd'hui, voici le dernier ({fmtDayAny(dernierCockpit.jour)}).</div>
            )}
            <div className="whitespace-pre-wrap rounded-[16px] bg-background px-4 py-3 text-[14px] leading-relaxed text-foreground">{dernierCockpit.contenu}</div>
          </div>
        ) : (
          <Empty text="L'agent n'a pas encore déposé de cockpit. Il apparaîtra ici à son premier passage." />
        )}
      </Section>

        </>
      )}

      {tab === "valider" && (
        <>
          <ChiffresCles items={chiffresFile} />
          {agents.length > 1 && (
            <Tabs
              size="sm"
              wrap
              label="Agent"
              value={agentFilter}
              onValueChange={setAgentFilter}
              items={[{ value: "tous", label: "Tous", count: queue.length || undefined }, ...agents.map((a) => ({ value: a.id, label: a.nom, icon: avatarDe(a.id, "h-4 w-4 rounded-[4px]", undefined, "text-[12px]"), count: queueOf(a) || undefined }))]}
            />
          )}
      {staleQueue.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-[20px] border border-border bg-surface px-4 py-3 text-[14px] text-muted-foreground shadow-card">
          <span className="min-w-0 flex-1">
            {staleQueue.length} proposition{staleQueue.length > 1 ? "s" : ""} périmée{staleQueue.length > 1 ? "s" : ""}, remplacée{staleQueue.length > 1 ? "s" : ""} par l'agent
          </span>
          <button type="button" onClick={() => void Promise.all(staleQueue.map((a) => traiter(a, "ecarte")))}
            className="flex h-11 items-center gap-1.5 rounded-[14px] border border-input bg-surface px-4 text-[14px] text-foreground transition-colors hover:bg-rowhover md:h-10">
            Tout écarter
          </button>
        </div>
      )}
      {/* 1 ter) Tes envois à valider (idée 18 du 13/12) : ce qui attend MA validation, groupé */}
      {mesEnvois.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-3 rounded-[20px] border border-border bg-surface px-4 py-4 shadow-card md:px-5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[17px] font-medium leading-tight text-foreground">
              Tes envois à valider
              <HelpTip title="Tes envois à valider">
                Ce que ton agent a préparé et qui attend ta validation : rien ne part sans elle. Ton téléphone te prévient une fois par jour, vers 8 h. « Tout valider » les valide d'un coup ; pour en changer un, « Voir » puis « Modifier ». Les messages à copier (WhatsApp, DM, LinkedIn) se font un par un.
              </HelpTip>
            </div>
            <p className="mt-1 text-[13px] text-muted-foreground">
              {mesEnvois.length} envoi{mesEnvois.length > 1 ? "s" : ""} : {resumeJours(mesEnvois, maintenantMs())}
            </p>
          </div>
          <button
            type="button"
            onClick={() => { setMesSeuls((v) => !v); setAgentFilter("tous"); }}
            className="flex h-11 items-center rounded-[14px] border border-input bg-surface px-4 text-[14px] text-foreground transition-colors hover:bg-rowhover md:h-10"
          >
            {mesSeuls ? "Tout voir" : "Voir"}
          </button>
          {mesEnLot.length > 0 && (
            <button
              type="button"
              onClick={() => void toutValider()}
              disabled={lotMes}
              className="flex h-11 items-center gap-1.5 rounded-[14px] bg-primary px-4 text-[14px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50 md:h-10"
            >
              <Check className="h-4 w-4" aria-hidden /> Tout valider
            </button>
          )}
        </div>
      )}
      {/* 2) La file d'attente */}
      <section aria-label="File d'attente" className="flex flex-col gap-3">
        <div className="flex items-baseline gap-2 px-1">
          <h2 className="text-[17px] font-medium leading-tight text-foreground">File d'attente</h2>
          <span className="text-[13px] tabular-nums text-muted-foreground">{shownQueue.length}</span>
        </div>
        {shownQueue.length === 0 ? (
          <div className="rounded-[20px] border border-border bg-surface px-4 py-8 text-center text-[14px] text-muted-foreground shadow-card">{traiteesSemaine > 0 ? `Rien à valider. ${traiteesSemaine} action${traiteesSemaine > 1 ? "s" : ""} traitée${traiteesSemaine > 1 ? "s" : ""} ces 7 derniers jours.` : "Rien à valider pour le moment."}</div>
        ) : (
          <AValiderFile
            cible={cible}
            items={shownQueue.map((a) => ({ ...a, connexion_agent: origineDe(a)?.agent === true }))}
            alfredId={alfred?.id ?? null}
            origine={(a) => {
              const o = origineDe(a as Action);
              if (!o) return null;
              return o.valideur ? `${o.texte} · validation : ${prenom(noms.get(o.valideur))}` : o.texte;
            }}
            meta={(a) => {
              const t = typeAffiche(a);
              const m = ACTION_META[t] ?? { label: a.type, icon: Send };
              return { label: m.label, icon: m.icon, alerte: t === "alerte" };
            }}
            agentBadge={(a) => {
              const ag = agentOf(a.agent_id);
              return ag ? (
                <span className="flex min-w-0 items-center gap-1.5 text-[12px] text-muted-foreground">
                  {avatarDe(ag.id, "h-4 w-4 rounded-[4px]", undefined, "text-[12px]")} <span className="truncate">{ag.nom}</span>
                </span>
              ) : null;
            }}
            copied={copied}
            onCopier={(a) => void copier(a as Action)}
            onValider={(a, opts) => valider(a as Action, opts)}
            onEcarter={(a) => traiter(a as Action, "ecarte")}
            onSelectionFaite={(ok, total) => toast(ok === total ? `${ok} validée${ok > 1 ? "s" : ""} ✓` : `${ok} validée${ok > 1 ? "s" : ""} sur ${total}, réessaie pour les autres`)}
          />
        )}
      </section>
      {/* 2 bis) Remis à plus tard par Marc : se valide ou s'écarte encore, hors de la file */}
      {reportees.length > 0 && (
        <Section title="Remis à plus tard" count={reportees.length} collapsible defaultOpen={false}>
          <div className="flex flex-col gap-1.5">
            {reportees.map((a) => {
              const m = ACTION_META[typeAffiche(a)] ?? { label: a.type, icon: Send };
              return (
                <div key={a.id} className="flex flex-wrap items-center gap-2 rounded-[14px] bg-background px-3 py-2.5">
                  <span className="shrink-0 rounded-[6px] bg-surface px-2 py-0.5 text-[12px] text-muted-foreground">{m.label}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-medium text-foreground">{a.cible || EMPTY}</div>
                    <div className="truncate text-[12px] text-muted-foreground">
                      {[a.reporte_jusqu ? `Jusqu'au ${fmtDayTime(a.reporte_jusqu)}` : null, agentOf(a.agent_id)?.nom, a.contexte].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  <button type="button" onClick={() => void valider(a)}
                    className="flex h-11 items-center gap-1.5 rounded-[14px] bg-primary px-4 text-[14px] font-medium text-primary-foreground transition-opacity hover:opacity-90 md:h-9">
                    <Check className="h-4 w-4" aria-hidden /> Valider
                  </button>
                  <button type="button" onClick={() => void traiter(a, "ecarte")}
                    className="flex h-11 items-center gap-1.5 rounded-[14px] border border-input bg-surface px-3 text-[14px] text-foreground transition-colors hover:bg-rowhover md:h-9">
                    <X className="h-4 w-4" aria-hidden /> Écarter
                  </button>
                </div>
              );
            })}
          </div>
        </Section>
      )}

        </>
      )}

      {tab === "agents" && agentsTab}

      {tab === "prospection" && (
        <>
      <p className="px-1 text-[12px] leading-relaxed text-muted-foreground">
        Marques et relations proposées par un agent, et leur suivi.
      </p>

      {/* 3) La prospection */}
      <Section title="Marques proposées par l'agent" count={proposes.length}>
        {proposes.length === 0 ? (
          <Empty text="Aucune nouvelle proposition. L'agent en déposera après son analyse." />
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {proposes.map((p) => (
              <div key={p.id} className="flex flex-col rounded-[16px] border border-border bg-surface p-4">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-medium text-foreground">{p.marque}</span>
                  {p.canal && <span className="rounded-[6px] bg-field px-2 py-0.5 text-[12px] font-medium text-muted-foreground">{p.canal}</span>}
                  {p.signal_date && <span className="ml-auto text-[12px] text-faint">{fmtDayAny(p.signal_date)}</span>}
                </div>
                {p.signal && <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">{p.signal}</p>}
                <div className="mt-2 flex flex-col gap-1 text-[12px] text-muted-foreground">
                  {p.contact && (
                    <span className="flex items-center gap-1.5"><UserRound className="h-3 w-3 text-faint" /> {p.contact}{p.contact_role ? `, ${p.contact_role}` : ""}</span>
                  )}
                  {p.creatrice && (
                    <span>Créateur : <span className="font-medium text-foreground">{p.creatrice}</span></span>
                  )}
                  {p.angle && <span>Angle : {p.angle}</span>}
                </div>
                {p.premier_message && (
                  <div className="mt-2 whitespace-pre-wrap rounded-[14px] bg-background px-3 py-2.5 text-[14px] leading-[1.45] text-foreground">{p.premier_message}</div>
                )}
                <div className="mt-3 flex items-center gap-2">
                  <button type="button" onClick={() => deciderProspect(p, "ecarte")}
                    className="flex h-11 md:h-9 flex-1 items-center justify-center gap-1.5 rounded-[14px] border border-input bg-surface text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground">
                    <X className="h-3.5 w-3.5" /> Écarter
                  </button>
                  <button type="button" onClick={() => deciderProspect(p, "valide")}
                    className="flex h-11 md:h-9 flex-1 items-center justify-center gap-1.5 rounded-[14px] bg-primary text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90">
                    <Check className="h-3.5 w-3.5" /> Valider
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Suivi des prospects en cours */}
        <div className="mt-4">
          <div className="mb-2 text-[12px] font-medium text-faint">Prospects en cours</div>
          {suivis.length === 0 ? (
            <Empty text="Aucun prospect en cours de suivi." />
          ) : (
            <div className="flex flex-col gap-1.5">
              {suivis.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[14px] bg-background px-3 py-2.5">
                  <span className="text-[12px] font-medium text-foreground">{p.marque}</span>
                  {p.creatrice && <span className="text-[12px] font-medium text-muted-foreground">{p.creatrice}</span>}
                  {p.prochaine_relance && (
                    <span className={cn("flex items-center gap-1 text-[12px]", relanceDepassee(p.prochaine_relance) ? "font-medium text-amber" : "text-faint")}>
                      <AlarmClock className="h-3 w-3" /> Relance {fmtDayAny(p.prochaine_relance)}
                    </span>
                  )}
                  <div className="ml-auto">
                    <StatusSelect value={p.statut} options={PROSPECT_OPTS} onChange={(v) => changerStatutProspect(p, v)} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Section>

      {/* 4) Le cercle */}
      <Section title="Cercle" count={cercleValides.length + cercleProposes.length}>
        {cercleProposes.length + cercleValides.length === 0 ? (
          <Empty text="Aucune relation suivie pour le moment. L'agent proposera des contacts à entretenir." />
        ) : (
          <div className="flex flex-col gap-1.5">
            {cercleProposes.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[14px] border border-border bg-background px-3 py-2.5">
                <span className="rounded-[14px] bg-primary/15 px-2 py-0.5 text-[12px] font-medium text-primary">Proposé</span>
                <span className="text-[12px] font-medium text-foreground">{c.contact}</span>
                {c.entreprise && <span className="text-[12px] text-muted-foreground">{c.entreprise}</span>}
                {c.type && <span className="rounded-[6px] bg-field px-2 py-0.5 text-[12px] font-medium text-muted-foreground">{CERCLE_TYPES[c.type] ?? c.type}</span>}
                {c.prochain_pretexte && <span className="text-[12px] text-muted-foreground">Prétexte : {c.prochain_pretexte}</span>}
                <div className="ml-auto flex items-center gap-1.5">
                  <button type="button" onClick={() => deciderCercle(c, false)}
                    className="flex min-h-11 items-center rounded-[14px] border border-input bg-surface px-3 md:min-h-8 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover">Retirer</button>
                  <button type="button" onClick={() => deciderCercle(c, true)}
                    className="flex min-h-11 items-center rounded-[14px] bg-primary px-3 md:min-h-8 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90">Valider</button>
                </div>
              </div>
            ))}
            {cercleValides.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[14px] bg-background px-3 py-2.5">
                <span className="text-[12px] font-medium text-foreground">{c.contact}</span>
                {c.entreprise && <span className="text-[12px] text-muted-foreground">{c.entreprise}</span>}
                {c.type && <span className="rounded-[6px] bg-field px-2 py-0.5 text-[12px] font-medium text-muted-foreground">{CERCLE_TYPES[c.type] ?? c.type}</span>}
                {c.frequence && <span className="text-[12px] text-faint">Fréquence : {c.frequence}</span>}
                {c.dernier_contact && <span className="text-[12px] text-faint">Dernier contact : {fmtDayAny(c.dernier_contact)}</span>}
                {c.prochain_pretexte && <span className="text-[12px] text-muted-foreground">Prétexte : {c.prochain_pretexte}</span>}
              </div>
            ))}
          </div>
        )}
      </Section>

        </>
      )}

      {tab === "memoire" && (
        <>
      {/* 5) La mémoire créatrices */}
      <Section title="Mémoire créateurs" count={memoire.length}>
        {memoire.length === 0 ? (
          <Empty text="Rien en mémoire pour le moment. L'agent y notera ce que les créateurs partagent (jamais de santé ni de vie privée)." />
        ) : (
          <div>
            <Tabs
              className="mb-3"
              size="sm"
              label="Créateur"
              items={creatricesMem.map(([name, count]) => ({ value: name, label: titleCase(name), count }))}
              value={memSel}
              onValueChange={setMemCreatrice}
            />
            <div className="flex flex-col gap-1.5">
              {memEntries.map((e) => (
                <div key={e.id} className="flex items-start gap-2.5 rounded-[14px] bg-background px-3 py-2.5">
                  <span className="mt-0.5 shrink-0 rounded-[6px] bg-field px-2 py-0.5 text-[12px] font-medium text-muted-foreground">
                    {CAT_LABELS[e.categorie] ?? e.categorie}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] leading-[1.45] text-foreground">{e.info}</div>
                    <div className="mt-0.5 text-[12px] text-faint">
                      {e.date ? fmtDayAny(e.date) : fmtDayAny(e.cree_le)}{e.source ? ` · ${e.source}` : ""}
                    </div>
                  </div>
                  <DeleteButton
                    armed={confirmDel === e.id}
                    onArm={() => setConfirmDel(e.id)}
                    onConfirm={() => supprimerMemoire(e)}
                    title="Supprimer cette info"
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </Section>

      {/* 6) Les leçons apprises */}
      <Section title="Leçons apprises" count={lecons.length}>
        <div className="mb-3">
          {leconOpen ? (
            <div className="flex flex-col gap-2 rounded-[16px] border border-border bg-surface p-4 sm:flex-row sm:items-end">
              <label className="flex flex-col gap-1 sm:w-40">
                <span className="text-[12px] font-medium text-faint">Sujet</span>
                <input value={leconModule} onChange={(e) => setLeconModule(e.target.value)} placeholder="ex Prospection"
                  className="h-11 md:h-10 rounded-[14px] border border-input bg-field px-3 text-[12px] text-foreground outline-none focus:border-primary" />
              </label>
              {!agentsMissing && agents.length > 0 && (
                <label className="flex flex-col gap-1 sm:w-44">
                  <span className="text-[12px] font-medium text-faint">Pour</span>
                  <Picker size="sm" ariaLabel="Agent concerné" className="w-full" value={leconAgent} onChange={setLeconAgent}
                    options={[{ value: "", label: "Tous les agents" }, ...agents.map((a) => ({ value: a.id, label: a.nom, img: figurineSrc(figOf(a.id)) }))]} />
                </label>
              )}
              <label className="flex flex-1 flex-col gap-1">
                <span className="text-[12px] font-medium text-faint">La leçon</span>
                <input value={leconTexte} onChange={(e) => setLeconTexte(e.target.value)} placeholder="Ce que l'agent doit retenir…"
                  onKeyDown={(e) => { if (e.key === "Enter") ajouterLecon(); }}
                  className="h-11 md:h-10 rounded-[14px] border border-input bg-field px-3 text-[12px] text-foreground outline-none focus:border-primary" />
              </label>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setLeconOpen(false)}
                  className="h-11 md:h-10 rounded-[14px] border border-input bg-surface px-3 text-[12px] font-medium text-muted-foreground hover:bg-rowhover">Annuler</button>
                <button type="button" onClick={ajouterLecon} disabled={leconBusy}
                  className="h-11 md:h-10 rounded-[14px] bg-primary px-4 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50">Ajouter</button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setLeconOpen(true)}
              className="flex min-h-11 items-center gap-1.5 rounded-[14px] border border-dashed border-input px-3 md:min-h-9 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground">
              <Plus className="h-3.5 w-3.5" /> Corriger un agent (nouvelle leçon)
            </button>
          )}
        </div>
        {lecons.length === 0 ? (
          <Empty text="Aucune leçon pour le moment. Chaque correction que tu enregistres ici guide l'agent." />
        ) : (
          <div className="flex flex-col gap-1.5">
            {lecons.map((l) => (
              <div key={l.id} className="flex items-start gap-2.5 rounded-[14px] bg-background px-3 py-2.5">
                {l.module && <span className="mt-0.5 shrink-0 rounded-[6px] bg-field px-2 py-0.5 text-[12px] font-medium text-muted-foreground">{titleCase(l.module)}</span>}
                {agentOf(l.agent_id) && <span title={agentOf(l.agent_id)!.nom}>{avatarDe(l.agent_id, "mt-0.5 h-5 w-5 rounded-[5px]", undefined, "text-[11px]")}</span>}
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] leading-[1.45] text-foreground">{l.lecon}</div>
                  <div className="mt-0.5 text-[12px] text-faint">{fmtDT(l.cree_le)}{l.confirmee === false ? " · proposée par un agent, pas encore suivie" : ""}</div>
                </div>
                {l.confirmee === false && (
                  <button type="button" onClick={() => confirmerLecon(l)}
                    className="shrink-0 flex min-h-11 items-center rounded-[14px] bg-primary px-3 md:min-h-8 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90">
                    Confirmer
                  </button>
                )}
                <DeleteButton
                  armed={confirmDel === l.id}
                  onArm={() => setConfirmDel(l.id)}
                  onConfirm={() => supprimerLecon(l)}
                  title="Supprimer cette leçon"
                />
              </div>
            ))}
          </div>
        )}
      </Section>

        </>
      )}

      {tab === "journal" && (
        <>
      {/* 7) L'historique de l'agent (replié par défaut) */}
      <Section title="Journal des agents" count={journal.length}>
        {journal.length === 0 ? (
          <Empty text="Le journal est vide. Chaque action de l'agent y laissera une trace." />
        ) : (
          <div className="flex flex-col gap-0.5">
            {journal.map((j) => (
              <div key={j.id} className="flex items-baseline gap-2.5 rounded-[12px] px-2 py-2 text-[13px] hover:bg-rowhover">
                <span className="shrink-0 tabular-nums text-faint">{fmtDT(j.cree_le)}</span>
                {agentOf(j.agent_id) && <span className="shrink-0 self-center" title={agentOf(j.agent_id)!.nom}>{avatarDe(j.agent_id, "h-4 w-4 rounded-[4px]", undefined, "text-[10px]")}</span>}
                <span className="shrink-0 font-medium text-foreground">{journalLabel(j.action)}</span>
                {j.detail && <span className="min-w-0 truncate text-muted-foreground">{j.detail}</span>}
              </div>
            ))}
          </div>
        )}
      </Section>
        </>
      )}
    </>
  );
  // « Demander à Alfred » dans l'en-tête (toile « Agents ») : l'onglet Alfred, curseur dans sa case.
  const demander = () => {
    setTab("alfred");
    const viser = (essai: number) => requestAnimationFrame(() => {
      const el = document.getElementById("demander-alfred-texte");
      if (el) {
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        el.focus({ preventScroll: true });
      } else if (essai < 10) viser(essai + 1);
    });
    viser(0);
  };
  return (
    <div className="flex flex-col gap-4">
      {alfred && (
        <PageHeaderRow>
          <button type="button" onClick={demander}
            className="flex h-11 items-center gap-2 rounded-[14px] bg-primary px-4 text-[14px] font-medium text-primary-foreground transition-opacity hover:opacity-90 md:h-10">
            Demander à Alfred
          </button>
        </PageHeaderRow>
      )}
      <Tabs label="Sous-pages Agents" value={tab} onValueChange={(v) => setTab(v as Tab)} items={sortByOrder(tabItems, tabOrder)} />
      {panel}
    </div>
  );
}
