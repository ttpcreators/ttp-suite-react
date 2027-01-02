import { Lettres } from "@/components/ui/lettres";
import { teinteDuNom } from "@/lib/teintes";
import { glisser } from "@/lib/glisser";
import { telechargerFichier } from "@/lib/fichierNavigateur";
import { EMPTY } from "@/lib/dates";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Loader, Spin } from "@/components/ui/loader";
import { AtSign, Check, ChevronLeft, Contact, Copy, EyeOff, Inbox, Mail, MessagesSquare, Plus, RefreshCw, Search, Send, Tag, X } from "@/components/icons";
import { InstagramGlyph, InstagramIcon } from "@/components/ui/canal-icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Overlay, useIosPhone } from "@/components/mobile/ios-sheet";
import { SwipeRow } from "@/components/mobile/swipe-row";
import { ListeLongue } from "@/components/ui/liste-longue";
import { getCache, setCache } from "@/lib/viewCache";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { completerFils, PAGE_FILS } from "@/lib/filsDm";
import { fmtWhen } from "@/components/mail-reader";
import { mailCardListCls } from "@/components/mail-shell";
import { mergeAppStateKey, useAppState, useAppStateKey, type AppState } from "@/lib/appState";
import { supabase } from "@/lib/supabase";
import { cn, initials } from "@/lib/utils";
import { toast } from "@/components/ui/toast";
import { PageHeaderRow } from "@/components/ui/page-header";
import { ActionMenu, type ActionItem } from "@/components/ui/action-menu";
import { PhoneMenu } from "@/components/ui/phone-bar";
import { PhoneDropdown } from "@/components/ui/phone-dropdown";
import { HelpTip } from "@/components/ui/help-tip";
import { useLiveKey } from "@/lib/useLive";
import { dbInsert } from "@/lib/db";
import { fmtCompact } from "@/lib/timeSeries";
import { fmtAgo, igWhyText, noteQuota } from "@/lib/instagram";
import { useIntent } from "@/lib/openIntent";
import { useEdgeSwipeBack } from "@/lib/useEdgeSwipeBack";
import { couper } from "../../supabase/functions/_shared/texteSur.ts";
import { sansFormule } from "@/lib/fichierSur";
import { insererContactAvecOrigine } from "@/lib/contactOrigineDb";
import { LoadingRows } from "@/components/ui/loading";
import { EmptyState } from "@/components/ui/empty-state";
import { RepereEcran } from "@/components/ui/repere-ecran";

/** Valeur vide stable : un `{}` neuf à chaque rendu relancerait les useMemo. */
const SANS_LIBELLES: Record<string, string[]> = {};

/**
 * DM INSTAGRAM (agence) : les messages privés du compte Instagram de TTP, lus toutes
 * les 5 heures et à chaque DM reçu par la fonction ig-inbox (API officielle de Meta),
 * avec une notification push à l'agence pour chaque nouveau DM.
 *  • réponse depuis l'app (fonction ig-send) dans les 24 h qui suivent le dernier message
 *    de la personne (règle de Meta ; au-delà, réponse dans l'app Instagram) ;
 *  • dossiers : « Créateurs », « Marques », « Refus », « Sans réponse » et les titres créés
 *    par l'agence (réglages partagés : dmLabels = titres et ordre, dmThreadLabels =
 *    titres de chaque conversation) ;
 *  • recherche dans toutes les conversations (nom, @, texte des messages) ;
 *  • emails donnés en message → ajoutés tout seuls à la fiche contact (même @) ;
 *  • chaque échange → noté dans le suivi de prospection de la fiche (canal Instagram) ;
 *  • le Radar à marques (Sourcing) met de côté les marques déjà en conversation.
 */

type Thread = {
  id: string; username: string | null; name: string | null; picture: string | null; followers: number | null;
  updated_at: string | null; last_text: string | null; last_from_me: boolean | null; emails: string[] | null;
  contact_id: string | null; hidden: boolean;
};
/** Photo, vidéo, vocal ou partage d'un DM (lu par ig-inbox ; fichier dans le bucket privé « ig-media »). */
type Media = { kind: "image" | "video" | "audio" | "file" | "share" | "story" | "sticker"; path?: string; src?: string; link?: string; name?: string };
type Msg = { id: string; at: string; me: boolean; text: string; media?: Media[] | null };
/** Texte posé par ig-inbox sur un message sans texte (photo, vidéo, story…). */
const NO_TEXT = "(photo, vidéo ou story)";
type SyncState = { ok?: boolean; why?: string; detail?: string | null; threads?: number; left?: number; touches?: number; emails?: number; me?: string | null };
type Filter = "toutes" | "repondre" | "fiches" | "emails" | "sans" | "masquees" | `label:${string}`;
/** Dossiers proposés tant que l'agence n'a rien changé. */
const DEFAULT_LABELS = ["Créateurs", "Marques", "Refus", "Sans réponse"];
const toOrder = (names: string[]) => Object.fromEntries(names.map((n, i) => [n, i]));

const COLONNES = "id, username, name, picture, followers, updated_at, last_text, last_from_me, emails, contact_id, hidden";
/** Première lecture : ce qui tient dans les premiers écrans. Le reste suit. */
const PREMIERS = 40;
/** Son dernier message a moins de 24 h : Meta permet encore de lui répondre depuis l'app. */
const aRepondre = (t: Thread) => t.last_from_me === false && !!t.updated_at && Date.now() - Date.parse(t.updated_at) < 86_400_000;

const FILTERS: { v: Filter; label: string }[] = [
  { v: "toutes", label: "Toutes" },
  { v: "repondre", label: "À répondre" },
  { v: "fiches", label: "Avec fiche" },
  { v: "emails", label: "Mail trouvé" },
  { v: "sans", label: "Sans fiche" },
  { v: "masquees", label: "Masquées" },
];
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const esc = (q: string) => q.replace(/[%_\\]/g, "\\$&");
const dayLabel = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const hour = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
/** Pastille de filtre : discrète, pleine quand elle est choisie. */
const pill = (on: boolean) => cn("inline-flex h-8 shrink-0 items-center rounded-[14px] px-3 text-[12px] font-medium transition-colors max-md:h-11 max-md:text-[13px]", on ? "bg-primary text-primary-foreground" : "bg-field text-foreground/70 hover:text-foreground");
const display = (t: Thread) => t.name?.trim() || (t.username ? `@${t.username}` : "Compte Instagram");

/** « à l'instant », « il y a 12 min », « il y a 3 h », puis en jours. */
function since(iso?: string | null): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return "";
  const min = Math.round((Date.now() - t) / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  if (min < 24 * 60) return `il y a ${Math.round(min / 60)} h`;
  return fmtAgo(iso);
}

function inboxWhy(s: SyncState | null): string {
  if (!s || s.ok !== false) return "";
  // Réglage à faire côté Meta (Page Facebook non attribuée, autorisations manquantes) : détail dans Diagnostic.
  if (s.why === "page_introuvable" || s.why === "meta_autorisation")
    return "Instagram demande un réglage. Va dans Réglages › Diagnostic.";
  // « meta_-2 » / Timeout : ancienne réponse de la fonction pour le même blocage.
  if (s.why === "meta_validation" || s.why === "meta_-2" || /timeout/i.test(s.detail ?? ""))
    return "Instagram bloque encore la lecture. Touche « Réessayer ».";
  return igWhyText(s.why) || "Lecture des messages impossible pour l'instant.";
}

const vus = new Set<string>();
function Avatar({ t, size = 40 }: { t: Pick<Thread, "picture" | "name" | "username">; size?: number }) {
  const [ok, setOk] = useState(true);
  return (
    <div className={`initiales-vives t-${teinteDuNom(t.name || t.username || "?")} relative grid shrink-0 place-items-center overflow-hidden rounded-[32%] text-[12px]`} style={{ width: size, height: size }}>
      <Lettres>{initials(t.name || t.username || "?")}</Lettres>
      {t.picture && ok && (
        <img
          src={t.picture}
          alt=""
          loading="lazy"
          decoding="async"
          // Déjà vue : affichée d'un coup. Sinon elle apparaît en douceur, sans clignoter.
          onLoad={(e) => { vus.add(t.picture ?? ""); e.currentTarget.style.opacity = "1"; }}
          onError={() => setOk(false)}
          style={{ opacity: vus.has(t.picture) ? 1 : 0 }}
          className="absolute inset-0 h-full w-full object-cover transition-opacity duration-200"
        />
      )}
    </div>
  );
}

/** Texte avec la recherche surlignée et les emails mis en avant. */
function Rich({ text, q }: { text: string; q: string }) {
  const parts: ReactNode[] = [];
  const needle = q.trim().toLowerCase();
  const re = new RegExp(`(${EMAIL.source})${needle ? `|(${needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})` : ""}`, "gi");
  let last = 0;
  for (const m of text.matchAll(re)) {
    const i = m.index ?? 0;
    if (i > last) parts.push(text.slice(last, i));
    parts.push(
      m[1] ? <span key={i} className="rounded bg-primary/15 px-0.5 font-medium text-primary">{m[0]}</span> : <mark key={i} className="rounded bg-amber/30 px-0.5 text-inherit">{m[0]}</mark>,
    );
    last = i + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

/** Première ouverture sur téléphone : la forme de la page, sans rien qui saute à l'arrivée des messages. */
function ListeEnAttente() {
  return (
    <div role="status" aria-label="Chargement des messages" className="flex flex-col">
      <div className="h-11 rounded-full bg-field" />
      <div className="mb-3 mt-3 flex gap-2">{[56, 112, 122].map((w) => <span key={w} className="h-9 rounded-full bg-surface" style={{ width: w }} />)}</div>
      <div className="overflow-hidden rounded-[24px] bg-surface">
        {[62, 44, 70, 52, 58, 40, 66].map((w, i) => (
          <div key={i} className="flex animate-pulse items-start gap-3 px-4 py-3 motion-reduce:animate-none">
            <span className="size-11 shrink-0 rounded-[32%] bg-field" />
            <span className="flex flex-1 flex-col gap-2.5 pt-1.5"><span className="h-3.5 rounded-full bg-field" style={{ width: `${w - 14}%` }} /><span className="h-3 rounded-full bg-field" style={{ width: `${w + 22}%` }} /></span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Messages() {
  const [threads, setThreads] = useState<Thread[] | null>(() => getCache<Thread[]>("dm:fils"));
  const [missing, setMissing] = useState(false);
  const [state, setState] = useState<{ data: SyncState; at: string } | null>(null);
  // Lecture en direct (un DM reçu → ig-webhook → lecture de cette conversation).
  const [direct, setDirect] = useState<{ data: SyncState; at: string } | null>(null);
  const [contacts, setContacts] = useState<Map<string, { brand: string; email: string | null }>>(new Map());
  const [sel, setSel] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Map<string, string> | null>(null); // conversation → message trouvé
  const [filter, setFilter] = useState<Filter>("toutes");
  const [syncing, setSyncing] = useState(false);
  const [emailsOpen, setEmailsOpen] = useState(false);
  const [reload, setReload] = useState(0);
  const [relu, setRelu] = useState(false); // la liste vient de la base, pas seulement ses premières lignes
  const suiteLue = useRef(-1); // « reload » pour lequel les conversations plus anciennes ont été lues
  const phone = useIosPhone();
  // Lignes affichées : la suite se dessine en descendant.
  const live = useLiveKey();
  // « Écrire à @marque » ailleurs dans l'app (comptes cités d'un créateur) : ouvre ce fil.
  useIntent("dm:open", (id) => {
    if (!id) return;
    setEmailsOpen(false);
    setFilter("toutes");
    setQ("");
    setSel(id);
  });

  // Dossiers (titres) : partagés par toute l'agence, avec un affichage immédiat.
  const { data: labelOrder } = useAppState<Record<string, number> | null>((s: AppState) => (s["dmLabels"] as Record<string, number> | undefined) ?? null);
  const { data: threadLabelsData } = useAppStateKey<Record<string, string[]>>("dmThreadLabels", (v) => (v as Record<string, string[]> | undefined) ?? {});
  const [labelsLocal, setLabelsLocal] = useState<string[] | null>(null);
  const [tlLocal, setTlLocal] = useState<Record<string, string[]> | null>(null);
  const labels = labelsLocal ?? (labelOrder ? Object.entries(labelOrder).sort((a, b) => a[1] - b[1]).map(([n]) => n) : DEFAULT_LABELS);
  const threadLabels = tlLocal ?? threadLabelsData ?? SANS_LIBELLES;
  const labelsOf = (id: string) => (threadLabels[id] ?? []).filter((l) => labels.includes(l));
  const setThreadLabels = async (id: string, list: string[]) => {
    const before = threadLabels;
    setTlLocal({ ...threadLabels, [id]: list });
    const ok = await mergeAppStateKey("dmThreadLabels", list.length ? { [id]: list } : {}, list.length ? [] : [id]);
    if (!ok) {
      setTlLocal(before);
      toast("Dossier non enregistré, réessaie");
    }
  };
  const addLabel = async (raw: string) => {
    const name = couper(raw.replace(/\s+/g, " ").trim(), 40); // sans casser d'emoji (_shared/texteSur.ts)
    if (!name) return false;
    if (labels.some((l) => l.toLowerCase() === name.toLowerCase())) {
      toast("Ce titre existe déjà");
      return false;
    }
    const next = [...labels, name];
    setLabelsLocal(next);
    const ok = await mergeAppStateKey("dmLabels", toOrder(next));
    if (!ok) {
      setLabelsLocal(null);
      toast("Titre non enregistré, réessaie");
    }
    return ok;
  };
  const removeLabel = async (name: string) => {
    const next = labels.filter((l) => l !== name);
    setLabelsLocal(next);
    const ok = await mergeAppStateKey("dmLabels", toOrder(next), [name]);
    if (!ok) {
      setLabelsLocal(null);
      return toast("Titre non supprimé, réessaie");
    }
    if (filter === `label:${name}`) setFilter("toutes");
    // Retiré aussi des conversations qui le portaient.
    const touched = Object.entries(threadLabels).filter(([, l]) => l.includes(name));
    for (const [id, l] of touched) await setThreadLabels(id, l.filter((x) => x !== name));
    toast(`Titre « ${name} » supprimé`);
  };

  useEffect(() => {
    let alive = true;
    void (async () => {
      const fils = (de: number, a: number) => supabase.from("ig_threads").select(COLONNES).order("updated_at", { ascending: false, nullsFirst: false }).order("id").range(de, a);
      const relier = async (l: Thread[]) => {
        const ids = [...new Set(l.map((x) => x.contact_id).filter((x): x is string => !!x))];
        const m = new Map<string, { brand: string; email: string | null }>();
        for (let i = 0; i < ids.length; i += 150) {
          const { data } = await supabase.from("contacts").select("id, brand, email").in("id", ids.slice(i, i + 150));
          for (const c of (data as { id: string; brand: string; email: string | null }[] | null) ?? []) m.set(c.id, { brand: c.brand, email: c.email });
        }
        if (alive) setContacts((avant) => new Map([...avant, ...m]));
      };
      // Première visite : les plus récentes d'abord, pour que la page s'affiche sans attendre les 1 000.
      if (!getCache("dm:fils")) {
        const vite = await fils(0, PREMIERS - 1);
        if (!alive) return;
        if (!vite.error && vite.data?.length) setThreads((cur) => cur ?? (vite.data as Thread[]));
      }
      const [t, s] = await Promise.all([
        fils(0, PAGE_FILS - 1),
        supabase.from("ig_sync_state").select("key, data, at").in("key", ["inbox", "inbox_direct"]),
      ]);
      if (!alive) return;
      if (t.error) {
        // Coupure de réseau avec une liste déjà à l'écran : on la garde.
        if (getCache("dm:fils")) return;
        setMissing(true);
        setThreads([]);
        return;
      }
      const list = (t.data as Thread[] | null) ?? [];
      setThreads((cur) => completerFils(list, cur));
      setRelu(true);
      const rows = (s.data as { key: string; data: SyncState; at: string }[] | null) ?? [];
      setState(rows.find((r) => r.key === "inbox") ?? null);
      setDirect(rows.find((r) => r.key === "inbox_direct") ?? null);
      await relier(list);
      // Puis les plus anciennes, une fois par visite : elles ne changent qu'en remontant parmi les récentes.
      if (!alive || list.length < PAGE_FILS || suiteLue.current === reload) return;
      const suite = await fetchAllRows<Thread>((de, a) => fils(PAGE_FILS + de, PAGE_FILS + a));
      if (!alive) return;
      const recents = new Set(list.map((x) => x.id));
      setThreads((cur) => {
        const lues = completerFils((cur ?? []).filter((x) => recents.has(x.id)), suite.data);
        return suite.error ? completerFils(lues, cur) : lues; // coupée en route : on garde ce qu'on avait
      });
      await relier(suite.data);
      if (alive && !suite.error) suiteLue.current = reload;
    })();
    return () => {
      alive = false;
    };
  }, [reload, live]);

  // Gardée pour la prochaine visite, conversations anciennes comprises.
  useEffect(() => {
    if (relu && threads) setCache("dm:fils", threads);
  }, [relu, threads]);

  // Recherche dans le texte des messages (côté base), en plus du nom et du @.
  useEffect(() => {
    const needle = q.trim();
    if (needle.length < 2) {
      setHits(null);
      return;
    }
    let alive = true;
    const t = window.setTimeout(() => {
      void supabase.from("ig_messages").select("thread_id, text, at").ilike("text", `%${esc(needle)}%`).order("at", { ascending: false }).limit(300).then(({ data }) => {
        if (!alive) return;
        const m = new Map<string, string>();
        for (const r of (data as { thread_id: string; text: string }[] | null) ?? []) if (!m.has(r.thread_id)) m.set(r.thread_id, r.text);
        setHits(m);
      });
    }, 250);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [q]);

  const sync = async () => {
    setSyncing(true);
    const { data, error } = await supabase.functions.invoke("ig-inbox", { body: {} });
    setSyncing(false);
    noteQuota(data);
    const r = (data ?? {}) as SyncState & { error?: string; saved?: number; linked?: number };
    if (error || r.error) {
      setState({ data: { ok: false, why: r.error ?? "reseau", detail: (r as { detail?: string }).detail ?? null }, at: new Date().toISOString() });
      return toast(r.error === "migration_manquante" ? "Pas encore activé (mise à jour en attente)." : "Lecture des messages impossible : voir le message en haut");
    }
    toast(`${r.threads ?? 0} conversation${(r.threads ?? 0) > 1 ? "s" : ""} à jour${r.touches ? ` · ${r.touches} échange${r.touches > 1 ? "s" : ""} noté${r.touches > 1 ? "s" : ""} en prospection` : ""}${r.emails ? ` · ${r.emails} mail${r.emails > 1 ? "s" : ""} ajouté${r.emails > 1 ? "s" : ""} aux fiches` : ""}${r.left ? ` · ${r.left} à lire au prochain passage` : ""}`);
    setReload((n) => n + 1);
  };

  const view = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (threads ?? []).filter((t) => {
      if (filter === "masquees" ? !t.hidden : t.hidden) return false;
      if (filter === "repondre" && !aRepondre(t)) return false;
      if (filter === "fiches" && !t.contact_id) return false;
      if (filter === "emails" && !t.emails?.length) return false;
      if (filter === "sans" && t.contact_id) return false;
      if (filter.startsWith("label:") && !(threadLabels[t.id] ?? []).includes(filter.slice(6))) return false;
      if (!needle) return true;
      return `${t.name ?? ""} ${t.username ?? ""}`.toLowerCase().includes(needle) || !!hits?.has(t.id);
    });
  }, [threads, filter, q, hits, threadLabels]);
  const labelCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of threads ?? []) if (!t.hidden) for (const l of threadLabels[t.id] ?? []) m.set(l, (m.get(l) ?? 0) + 1);
    return m;
  }, [threads, threadLabels]);
  const counts = useMemo(() => {
    const list = (threads ?? []).filter((t) => !t.hidden);
    return { all: list.length, repondre: list.filter(aRepondre).length, linked: list.filter((t) => t.contact_id).length, emails: list.filter((t) => t.emails?.length).length };
  }, [threads]);
  const current = (threads ?? []).find((t) => t.id === sel) ?? null;
  const problem = inboxWhy(state?.data ?? null);
  const pageRef = useRef<HTMLDivElement>(null);
  // Doigt depuis le bord gauche : retour à la liste, comme dans Messages.
  useEdgeSwipeBack(pageRef, current ? () => setSel(null) : null, phone);

  const masquer = async (t: Thread, hide: boolean) => {
    const poser = (h: boolean) => setThreads((cur) => cur?.map((x) => (x.id === t.id ? { ...x, hidden: h } : x)) ?? cur);
    poser(hide);
    const { error } = await supabase.from("ig_threads").update({ hidden: hide }).eq("id", t.id);
    if (error) {
      poser(!hide);
      return toast("Erreur, réessaie");
    }
    if (hide) toast("Conversation masquée", { action: { label: "Annuler", onClick: () => void masquer(t, false) } });
    setReload((n) => n + 1);
  };
  const changerFiltre = (v: string) => setFilter(v as Filter);

  if (threads === null) return phone ? <ListeEnAttente /> : <LoadingRows label="Chargement des messages" />;
  if (missing) {
    return (
      <EmptyState icon={MessagesSquare} title="Pas encore disponible" text="Va dans Réglages › Diagnostic." />
    );
  }

  return (
    <>
      <PageHeaderRow>
        <PhoneMenu items={current ? [] : [
          { key: "sync", label: syncing ? "Actualisation…" : "Actualiser", icon: RefreshCw, onClick: () => { if (!syncing) void sync(); } },
          ...(counts.emails > 0 ? [{ key: "emails", label: counts.emails > 1 ? `Copier les ${counts.emails} mails` : "Copier le mail", icon: Mail, onClick: () => setEmailsOpen(true) }] : []),
        ]} />
        <button type="button" onClick={() => void sync()} disabled={syncing} className="ios-phone-hide flex h-10 items-center gap-1.5 rounded-[14px] border border-input bg-surface px-3.5 text-[14px] font-medium text-foreground transition-colors hover:bg-rowhover disabled:opacity-50">
          <RefreshCw className={cn("h-3.5 w-3.5", syncing && "animate-spin")} /> Actualiser
        </button>
      </PageHeaderRow>

      {/* Liaison avec Instagram bloquée : la raison et « Réessayer ». Quand tout marche, une ligne discrète en tête de liste. */}
      {problem ? (
        <div role="status" className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-[20px] border border-danger/30 bg-danger/[0.07] px-4 py-3">
          <span aria-hidden className="h-2.5 w-2.5 shrink-0 self-start rounded-full bg-danger [margin-top:5px]" />
          <div className="min-w-[220px] flex-1">
            <p className="text-[13px] font-medium text-dangertext">Instagram : lecture des DM bloquée</p>
            {/* Réponse brute de Meta : gardée en infobulle, pas dans le texte. */}
            <p className="text-[12.5px] leading-relaxed text-muted-foreground" title={state?.data.detail ? `Meta : ${state.data.detail}` : undefined}>
              {problem}
              {direct?.data.ok && Date.parse(direct.at) > Date.parse(state?.at ?? "") && <> Les nouveaux DM arrivent quand même en direct (dernier {since(direct.at)}).</>}
            </p>
          </div>
          <button type="button" onClick={() => void sync()} disabled={syncing} className="flex h-9 shrink-0 items-center gap-1.5 rounded-[14px] border border-input bg-surface px-3.5 text-[13px] font-medium text-foreground transition-opacity hover:opacity-90 disabled:opacity-50 max-md:h-11">
            <RefreshCw className={cn("h-3.5 w-3.5", syncing && "animate-spin")} /> Réessayer
          </button>
        </div>
      ) : null}

      {emailsOpen && (
        <EmailsPanel
          threads={threads}
          contacts={contacts}
          onClose={() => setEmailsOpen(false)}
          onOpen={(id) => {
            glisser("avant", () => {
              setEmailsOpen(false);
              setFilter("toutes");
              setQ("");
              setSel(id);
            });
          }}
        />
      )}

      {/* Téléphone : comme Messages. La recherche, une rangée de choix, puis les conversations. */}
      {phone && !current && (
        <div className="flex flex-col">
          <label className="relative block">
            <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
            <input type="search" enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher" aria-label="Chercher un nom, un @, un mot, un mail" className="h-11 w-full appearance-none rounded-full bg-field pl-10 pr-10 [&::-webkit-search-cancel-button]:hidden text-[16px] outline-none placeholder:text-faint" />
            {q && <button type="button" onClick={() => setQ("")} className="absolute right-0 top-0 grid h-11 w-11 place-items-center text-faint" aria-label="Effacer"><X className="h-4 w-4" /></button>}
          </label>
          <div className="-mx-4 mt-3 flex items-center gap-2 overflow-x-auto px-4 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {[{ v: "toutes", label: "Tout", n: 0 }, { v: "repondre", label: "À répondre", n: counts.repondre }, { v: "emails", label: "Mail trouvé", n: counts.emails }].map((c) => (
              <button key={c.v} type="button" aria-pressed={filter === c.v} data-haptic="nav" onClick={() => changerFiltre(c.v)} className={cn("puce", filter === c.v && "puce-on")}>
                {c.label}
                {c.n > 0 && <span className="tabular-nums opacity-60">{c.n}</span>}
              </button>
            ))}
            <PhoneDropdown label="Dossiers" value={filter} onChange={changerFiltre} className="shrink-0"
              items={[
                ...labels.map((l) => ({ value: `label:${l}`, label: l, count: labelCounts.get(l) || undefined })),
                { value: "fiches", label: "Avec fiche contact", count: counts.linked || undefined, section: true },
                { value: "sans", label: "Sans fiche contact" },
                { value: "masquees", label: "Masquées" },
              ]} />
          </div>
          {view.length ? (
            <>
              <ul className={cn(mailCardListCls, "rounded-[20px] bg-surface max-md:overflow-hidden iphone:overflow-visible")} style={{ "--retrait": "80px" } as CSSProperties}>
                <ListeLongue id="messages" ligne={71} lignes={view} rendre={(t) => {
                  const hit = hits?.get(t.id);
                  const attend = aRepondre(t);
                  return (
                    <li key={t.id}>
                      <SwipeRow actions={[t.hidden
                        ? { key: "voir", label: "Réafficher", icon: Inbox, tone: "gray", onClick: () => void masquer(t, false) }
                        : { key: "masquer", label: "Masquer", icon: EyeOff, tone: "gray", onClick: () => void masquer(t, true) }]}>
                        <button type="button" onClick={() => glisser("avant", () => setSel(t.id))} className="flex w-full items-start gap-3 px-4 py-3 text-left">
                          <Avatar t={t} size={44} />
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="flex items-baseline gap-2">
                              <span className={cn("min-w-0 flex-1 truncate text-[16px] leading-[22px] text-foreground", attend && "font-medium")}>{display(t)}</span>
                              <span className="flex shrink-0 items-center gap-1.5 text-[13px] tabular-nums text-faint">
                                {t.updated_at ? fmtWhen(Date.parse(t.updated_at)) : ""}
                                {attend && <><span className="sr-only">À répondre</span><span aria-hidden className="size-2 rounded-full bg-primary" /></>}
                              </span>
                            </span>
                            <span className="line-clamp-2 text-pretty text-[15px] leading-5 text-muted-foreground">
                              {hit ? <Rich text={hit} q={q} /> : <>{t.last_from_me ? "Toi : " : ""}{t.last_text || "Photo ou vidéo"}</>}
                            </span>
                          </span>
                        </button>
                      </SwipeRow>
                    </li>
                  );
                }} />
              </ul>
              {state?.at && !problem && (
                <p className="py-5 text-center text-[13px] text-faint">
                  À jour {since(direct && Date.parse(direct.at) > Date.parse(state.at) ? direct.at : state.at)}
                </p>
              )}
            </>
          ) : threads.length ? (
            <EmptyState icon={Search} title={q ? "Rien trouvé" : "Aucune conversation ici"} text={q ? "Essaie un autre nom, un @ ou un mot du message." : undefined} action={filter !== "toutes" || q ? { label: "Tout voir", onClick: () => { setQ(""); changerFiltre("toutes"); } } : undefined} />
          ) : (
            <EmptyState icon={MessagesSquare} title="Aucun message pour l'instant" text="Les DM reçus sur le compte Instagram de TTP arrivent ici tout seuls." action={{ label: syncing ? "Lecture…" : "Actualiser", onClick: () => { if (!syncing) void sync(); } }} />
          )}
        </div>
      )}

      {/* Refonte : la liste des conversations et la conversation ouverte, deux cartes blanches côte à côte. */}
      {current && <RepereEcran nom="mail-ouvert" />}
      {(!phone || current) && <div ref={pageRef} className="grid min-h-[60vh] grid-cols-1 gap-4 md:grid-cols-[minmax(300px,380px)_minmax(0,1fr)]">
        {/* Liste */}
        <div className={cn("flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[20px] border border-border bg-surface shadow-card", current && "hidden md:flex")}>
          <div className="space-y-2 border-b border-border px-4 pb-3 pt-4">
            <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher" aria-label="Chercher un nom, un @, un mot, un mail" className="h-9 w-full rounded-[14px] border border-input bg-surface pl-8 pr-8 text-[13px] outline-none placeholder:text-faint focus:border-primary max-md:h-11" />
              {q && <button type="button" onClick={() => setQ("")} className="absolute right-1 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center text-faint hover:text-foreground" aria-label="Effacer"><X className="h-3.5 w-3.5" /></button>}
            </div>
            </div>
            {/* Filtres et dossiers sur UNE rangée qui défile (plus quatre lignes de pastilles). */}
            <div className="-mx-4 flex items-center gap-1 overflow-x-auto px-4 max-md:hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {FILTERS.filter((f) => f.v !== "masquees").map((f) => {
                const n = f.v === "toutes" ? counts.all : f.v === "repondre" ? counts.repondre : f.v === "fiches" ? counts.linked : f.v === "emails" ? counts.emails : 0;
                return (
                  <button key={f.v} type="button" onClick={() => setFilter(f.v)} className={pill(filter === f.v)}>
                    {f.label}{n ? <span className={cn("ml-1 tabular-nums", filter === f.v ? "opacity-70" : "text-faint")}>{n}</span> : null}
                  </button>
                );
              })}
              <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-border" />
              {labels.map((l) => {
                const on = filter === `label:${l}`;
                return (
                  <button key={l} type="button" onClick={() => setFilter(on ? "toutes" : `label:${l}`)} className={pill(on)}>
                    {l}{labelCounts.get(l) ? <span className={cn("ml-1 tabular-nums", on ? "opacity-70" : "text-faint")}>{labelCounts.get(l)}</span> : null}
                  </button>
                );
              })}
              <button type="button" onClick={() => setFilter("masquees")} className={pill(filter === "masquees")}>Masquées</button>
              <NewLabel onAdd={addLabel} />
            </div>
            {/* Où en est la lecture d'Instagram, en une ligne (le détail derrière le « ? »). */}
            <div className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
              {!problem && state?.data.ok && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-foreground/60" />}
              <span className="min-w-0 truncate">
                {state?.data.me ? `@${state.data.me} · ` : ""}{state?.at ? `à jour ${since(direct && Date.parse(direct.at) > Date.parse(state.at) ? direct.at : state.at)}` : EMPTY}
                {(state?.data.left ?? 0) > 0 && <> · {state?.data.left} encore à lire</>}
              </span>
              <HelpTip title="Comment ça marche ?" align="start">
                <p>Les messages arrivent en direct. Instagram ne donne que les 20 derniers de chaque conversation.</p>
                <p><span className="font-medium text-foreground">Répondre</span> : ici dans les 24 h après son message. Après, seulement sur Instagram.</p>
                <p><span className="font-medium text-foreground">Dossiers</span> : range avec « Classer », crée un dossier avec « + ».</p>
                <p><span className="font-medium text-foreground">Fiches contact</span> : le mail donné en message s'ajoute tout seul à la fiche.</p>
                <p><span className="font-medium text-foreground">Radar à marques</span> : les marques à qui tu parles déjà sont mises de côté.</p>
              </HelpTip>
              {counts.emails > 0 && (
                <button type="button" onClick={() => setEmailsOpen(true)} className="ml-auto shrink-0 font-medium text-foreground/80 transition-colors hover:text-foreground">
                  {counts.emails} mail{counts.emails > 1 ? "s" : ""} à copier
                </button>
              )}
            </div>
          </div>
          <div className="max-h-[70vh] min-h-0 flex-1 overflow-y-auto">
            {view.length ? view.map((t) => {
              const hit = hits?.get(t.id);
              return (
                <button key={t.id} type="button" onClick={() => glisser("avant", () => setSel(t.id))} aria-current={sel === t.id || undefined} className={cn("flex min-h-[64px] w-full items-center gap-3 border-b border-border px-4 py-3 text-left transition-colors hover:bg-rowhover max-md:min-h-[72px]", sel === t.id && "bg-muted hover:bg-muted")}>
                  <Avatar t={t} size={36} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[14px] leading-5 text-foreground max-md:text-[15px]">{display(t)}</span>
                      <span className="shrink-0 text-[12px] leading-5 tabular-nums text-faint">{t.updated_at ? since(t.updated_at) : ""}</span>
                    </div>
                    <p className="truncate text-[13px] leading-5 text-foreground/75 max-md:text-[14px]" title={[...labelsOf(t.id), t.contact_id ? "Fiche contact" : "", t.emails?.length ? "Mail trouvé" : ""].filter(Boolean).join(" · ") || undefined}>
                      {hit ? <Rich text={hit} q={q} /> : <>{t.last_from_me ? <span className="text-faint">Toi : </span> : ""}{t.last_text}</>}
                    </p>
                  </div>
                </button>
              );
            }) : (
              <EmptyState bare icon={Inbox} title={threads.length ? "Aucune conversation ne correspond" : "Aucun message"} />
            )}
          </div>
        </div>

        {/* Conversation */}
        <div className={cn("min-h-0 min-w-0 overflow-hidden rounded-[20px] border border-border bg-surface shadow-card", !current && "hidden md:block")}>
          {current ? (
            <Conversation
              t={current}
              q={q}
              contact={current.contact_id ? contacts.get(current.contact_id) ?? null : null}
              onBack={() => setSel(null)}
              onChange={() => setReload((n) => n + 1)}
              labels={labels}
              mine={labelsOf(current.id)}
              onLabels={(list) => void setThreadLabels(current.id, list)}
              onAddLabel={addLabel}
              onRemoveLabel={(l) => void removeLabel(l)}
            />
          ) : (
            <div className="grid h-full place-items-center">
              <EmptyState bare icon={MessagesSquare} title="Aucune conversation ouverte" text="Choisis une conversation dans la liste pour la lire et y répondre ici." />
            </div>
          )}
        </div>
      </div>}
    </>
  );
}

/**
 * « Emails trouvés » : toutes les adresses données en DM, avec la personne, la fiche
 * contact et la date. Copier une adresse, tout copier, exporter pour Excel, ou ouvrir
 * la conversation.
 */
function EmailsPanel({ threads, contacts, onClose, onOpen }: {
  threads: Thread[]; contacts: Map<string, { brand: string; email: string | null }>; onClose: () => void; onOpen: (threadId: string) => void;
}) {
  const [q, setQ] = useState("");
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const rows = useMemo(() => {
    const out: { email: string; t: Thread; fiche: string | null }[] = [];
    const seen = new Set<string>();
    for (const t of [...threads].sort((a, b) => (b.updated_at ?? "").localeCompare(a.updated_at ?? ""))) {
      for (const e of t.emails ?? []) {
        const k = e.toLowerCase();
        if (seen.has(k)) continue;
        seen.add(k);
        out.push({ email: k, t, fiche: t.contact_id ? contacts.get(t.contact_id)?.brand ?? null : null });
      }
    }
    return out;
  }, [threads, contacts]);
  const needle = q.trim().toLowerCase();
  const shown = needle ? rows.filter((r) => `${r.email} ${r.t.name ?? ""} ${r.t.username ?? ""} ${r.fiche ?? ""}`.toLowerCase().includes(needle)) : rows;
  const copy = async (text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(msg);
    } catch {
      toast("Copie impossible");
    }
  };
  const exportCsv = () => {
    // Jamais lue comme une formule par Excel (sansFormule), puis échappée.
    const cell = (v: string) => {
      const t = sansFormule(v);
      return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    };
    const lines = [["Mail", "Nom", "Instagram", "Fiche contact", "Dernier échange"], ...shown.map((r) => [
      r.email, r.t.name ?? "", r.t.username ? `@${r.t.username}` : "", r.fiche ?? "", r.t.updated_at ? new Date(r.t.updated_at).toLocaleDateString("fr-FR") : "",
    ])].map((l) => l.map(cell).join(";"));
    telechargerFichier(new File(["\ufeff" + lines.join("\r\n")], `emails-dm-instagram-${new Date().toISOString().slice(0, 10)}.csv`, { type: "text/csv;charset=utf-8" }));
  };
  return (
    <Overlay className="fixed inset-0 z-[110] flex items-center justify-center bg-black/40 p-4" onClose={onClose} label="Mails trouvés">
      <div className="flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-[20px] border border-border bg-surface shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-border px-5 py-3.5">
          <Mail className="h-4 w-4 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-medium text-foreground">Mails trouvés dans les DM</div>
            <div className="text-[12px] text-muted-foreground">{rows.length} adresse{rows.length > 1 ? "s" : ""} donnée{rows.length > 1 ? "s" : ""} en message</div>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="grid h-8 w-8 place-items-center rounded-full text-faint hover:bg-rowhover hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-5 py-2.5">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un mail, un nom, une marque…" className="w-full rounded-md border border-border bg-surface py-2 pl-8 pr-3 text-[13px] outline-none focus:border-primary max-md:text-[16px]" />
          </div>
          <button type="button" onClick={() => void copy(shown.map((r) => r.email).join(", "), `${shown.length} adresse${shown.length > 1 ? "s" : ""} copiée${shown.length > 1 ? "s" : ""}`)} disabled={!shown.length} className={BTN}><Copy className="h-3 w-3" /> Tout copier</button>
          <button type="button" onClick={exportCsv} disabled={!shown.length} className={BTN}>Exporter (Excel)</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {shown.length ? shown.map((r) => (
            <div key={r.email} className="flex items-center gap-3 border-b border-border/60 px-5 py-2.5">
              <Avatar t={r.t} size={34} />
              <div className="min-w-0 flex-1">
                <button type="button" onClick={() => void copy(r.email, "Adresse copiée")} title="Copier l'adresse" className="flex max-w-full items-center gap-1.5 text-left text-[14px] font-medium text-primary hover:underline">
                  <span className="truncate">{r.email}</span><Copy className="h-3 w-3 shrink-0" />
                </button>
                <div className="truncate text-[12px] text-muted-foreground">
                  {display(r.t)}{r.t.username && r.t.name ? ` · @${r.t.username}` : ""}{r.t.updated_at ? ` · ${fmtAgo(r.t.updated_at)}` : ""}
                </div>
              </div>
              {r.fiche ? (
                <span className="hidden shrink-0 items-center gap-1 rounded-full bg-signal/10 px-2 py-0.5 text-[11px] font-medium text-signaltext sm:inline-flex"><Check className="h-3 w-3" /> {r.fiche}</span>
              ) : (
                <span className="hidden shrink-0 text-[11px] text-faint sm:inline">Sans fiche</span>
              )}
              <button type="button" onClick={() => onOpen(r.t.id)} className={BTN}>Conversation</button>
            </div>
          )) : (
            <EmptyState bare icon={Inbox} title={rows.length ? "Aucun mail ne correspond" : "Aucun mail"} />
          )}
        </div>
      </div>
    </Overlay>
  );
}

/** « + » : crée un titre de dossier (champ en ligne). */
function NewLabel({ onAdd }: { onAdd: (name: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState("");
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} title="Créer un titre" aria-label="Créer un titre" className="grid h-8 w-8 shrink-0 place-items-center rounded-[14px] border border-dashed border-input text-muted-foreground hover:text-foreground max-md:h-11 max-md:w-11">
        <Plus className="h-3 w-3" />
      </button>
    );
  }
  const done = async () => {
    if (v.trim() && !(await onAdd(v))) return;
    setV("");
    setOpen(false);
  };
  return (
    <input
      autoFocus
      value={v}
      onChange={(e) => setV(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") void done();
        if (e.key === "Escape") {
          setV("");
          setOpen(false);
        }
      }}
      onBlur={() => void done()}
      placeholder="Nouveau titre"
      maxLength={40}
      className="h-8 w-32 shrink-0 rounded-[14px] border border-primary bg-surface px-2.5 text-[12px] outline-none max-md:h-11"
    />
  );
}

/** « Classer » : coche les dossiers de la conversation, crée ou supprime un titre. */
function LabelPicker({ labels, mine, onChange, onAdd, onRemove }: {
  labels: string[]; mine: string[]; onChange: (l: string[]) => void; onAdd: (name: string) => Promise<boolean>; onRemove: (l: string) => void;
}) {
  const [ask, setAsk] = useState<string | null>(null);
  const [v, setV] = useState("");
  const add = async () => {
    const name = v.replace(/\s+/g, " ").trim();
    if (!name) return;
    if (await onAdd(name)) {
      onChange([...mine, name]);
      setV("");
    }
  };
  return (
    <Popover onOpenChange={() => setAsk(null)}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={mine.length ? `Classer : ${mine.join(", ")}` : "Classer"} className={cn(BTN, "max-md:w-11 max-md:justify-center max-md:border-0 max-md:px-0", mine.length > 0 && "max-md:text-primary")}><Tag className="h-3 w-3 max-md:h-[18px] max-md:w-[18px]" /> <span className="max-md:hidden">{mine.length ? mine.join(", ") : "Classer"}</span></button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-1.5">
        {labels.map((l) => {
          const on = mine.includes(l);
          return (
            <div key={l} className="group/l flex items-center rounded-lg hover:bg-rowhover">
              <button type="button" onClick={() => onChange(on ? mine.filter((x) => x !== l) : [...mine, l])} className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left text-[13px] text-foreground max-md:min-h-12 max-md:gap-3 max-md:text-[16px]">
                <span className={cn("grid h-4 w-4 shrink-0 place-items-center rounded border max-md:h-5 max-md:w-5 max-md:rounded-md", on ? "border-primary bg-primary text-primary-foreground" : "border-border")}>{on && <Check className="h-3 w-3" />}</span>
                <span className="truncate">{l}</span>
              </button>
              {ask === l ? (
                <button type="button" onClick={() => { setAsk(null); onRemove(l); }} className="mr-1 shrink-0 rounded px-1.5 py-0.5 text-[12px] font-medium text-dangertext hover:underline max-md:min-h-11 max-md:text-[15px]">Supprimer ?</button>
              ) : (
                <button type="button" onClick={() => setAsk(l)} aria-label={`Supprimer le titre ${l}`} title="Supprimer ce titre" className="mr-1 grid h-6 w-6 shrink-0 place-items-center rounded text-faint max-md:h-11 max-md:w-11 opacity-0 hover:text-foreground group-hover/l:opacity-100 focus-visible:opacity-100 max-sm:opacity-100">
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}
        <div className="mt-1 flex items-center gap-1 border-t border-border px-1 pt-1.5">
          <input value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void add(); }} maxLength={40} placeholder="Nouveau titre…" className="h-8 min-w-0 flex-1 rounded-md bg-transparent px-1.5 text-[13px] outline-none placeholder:text-faint max-md:h-11" />
          <button type="button" onClick={() => void add()} disabled={!v.trim()} className="h-7 shrink-0 rounded-md px-2 text-[12px] font-medium text-primary disabled:opacity-40 max-md:h-11 max-md:text-[16px]">Créer</button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Message d'erreur d'envoi (fonction ig-send). */
const SEND_ERRORS: Record<string, string> = {
  hors_fenetre: "Après 24 h, réponds depuis l'app Instagram.",
  indisponible: "Ce compte n'accepte pas ton message.",
  texte_invalide: "Message vide ou trop long (1 000 caractères max).",
  destinataire_inconnu: "Touche « Actualiser », puis réessaie.",
  meta_autorisation: "Instagram refuse l'envoi. Va dans Réglages › Diagnostic.",
  meta_jeton: "Connexion à Meta expirée (voir Réglages › Diagnostic).",
  meta_limite: "Trop d'envois d'un coup : réessaie dans un moment.",
};

/** Conversations déjà ouvertes depuis le lancement (mémoire seulement). */
const lues = new Map<string, Msg[]>();

function Conversation({ t, q, contact, onBack, onChange, labels, mine, onLabels, onAddLabel, onRemoveLabel }: {
  t: Thread; q: string; contact: { brand: string; email: string | null } | null; onBack: () => void; onChange: () => void;
  labels: string[]; mine: string[]; onLabels: (l: string[]) => void; onAddLabel: (name: string) => Promise<boolean>; onRemoveLabel: (l: string) => void;
}) {
  const [msgs, setMsgs] = useState<Msg[] | null>(() => lues.get(t.id) ?? null);
  const [busy, setBusy] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const phone = useIosPhone();
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  // Clavier qui s'ouvre : la liste raccourcit, on garde le dernier message en vue s'il l'était.
  const listRef = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  useEffect(() => {
    const el = listRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      if (!atEnd.current) return;
      // Safari garde l'ancien défilement quand la liste regrandit (vide sous le dernier
      // message) : repartir de 0 le force à recalculer.
      requestAnimationFrame(() => {
        el.scrollTop = 0;
        el.scrollTop = el.scrollHeight;
      });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let alive = true;
    // Déjà ouverte : ses messages s'affichent tout de suite, puis se mettent à jour.
    setMsgs(lues.get(t.id) ?? null);
    // « * » : marche avant et après l'ajout de la colonne `media` (photos, vidéos).
    void supabase.from("ig_messages").select("*").eq("thread_id", t.id).order("at").then(({ data }) => {
      if (!alive || (!data && lues.has(t.id))) return;
      const list = (data as Msg[] | null) ?? [];
      lues.set(t.id, list);
      setMsgs(list);
    });
    return () => {
      alive = false;
    };
  }, [t.id, t.updated_at]);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [msgs]);
  useEffect(() => setDraft(""), [t.id]);
  // Fichiers des photos / vidéos : liens signés d'une heure (bucket privé).
  const [signed, setSigned] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    const paths = [...new Set((msgs ?? []).flatMap((m) => (m.media ?? []).map((x) => x.path).filter((p): p is string => !!p)))];
    if (!paths.length) return;
    let alive = true;
    void supabase.storage.from("ig-media").createSignedUrls(paths, 3600).then(({ data }) => {
      if (!alive || !data) return;
      setSigned(new Map(data.filter((d) => d.signedUrl && d.path).map((d) => [d.path as string, d.signedUrl as string])));
    });
    return () => {
      alive = false;
    };
  }, [msgs]);

  // Règle de Meta : réponse depuis l'app dans les 24 h qui suivent son dernier message.
  const lastIn = useMemo(() => [...(msgs ?? [])].reverse().find((m) => !m.me)?.at ?? null, [msgs]);
  const [now] = useState(() => Date.now());
  const replyOpen = !!lastIn && now - Date.parse(lastIn) < 24 * 3600e3;
  const send = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    const { data, error } = await supabase.functions.invoke("ig-send", { body: { threadId: t.id, text } });
    let r = (data ?? null) as { ok?: boolean; id?: string; at?: string; error?: string } | null;
    if (error && !r) {
      const ctx = (error as { context?: { json?: () => Promise<unknown> } }).context;
      r = ctx?.json ? ((await ctx.json().catch(() => null)) as typeof r) : null;
    }
    setSending(false);
    if (!r?.ok || !r.id) {
      if (!r?.error && error) return toast("Envoi pas encore disponible (fonction à déployer) ou réseau coupé");
      return toast(SEND_ERRORS[r?.error ?? ""] ?? "Envoi impossible, réessaie");
    }
    setMsgs((cur) => [...(cur ?? []), { id: r!.id!, at: r!.at ?? new Date().toISOString(), me: true, text }]);
    setDraft("");
    toast("DM envoyé ✓");
    onChange();
  };

  const createContact = async () => {
    setBusy("contact");
    try {
      // Une fiche existe déjà avec ce @ ? On la relie au lieu d'en créer une deuxième.
      const handle = t.username ? `@${t.username}` : null;
      let id: string | null = null;
      if (handle) {
        const { data: same } = await supabase.from("contacts").select("id").ilike("instagram", esc(handle)).limit(1);
        id = ((same as { id: string }[] | null) ?? [])[0]?.id ?? null;
      }
      if (!id) {
        const created = await insererContactAvecOrigine({
          brand: t.name?.trim() || handle || "Instagram", instagram: handle, email: t.emails?.[0] ?? null, tone: "cyan",
        }, "instagram", "conversation en DM");
        if (!created) return toast("Erreur, réessaie");
        id = created.id;
      }
      const { error } = await supabase.from("ig_threads").update({ contact_id: id }).eq("id", t.id);
      if (error) return toast("Fiche prête, mais pas reliée à la conversation : réessaie");
      toast("Fiche contact reliée ✓ : les échanges y sont notés");
      onChange();
      // Le journal de prospection se remplit au passage suivant : on le lance tout de suite.
      void supabase.functions.invoke("ig-inbox", { body: {} }).then(() => onChange());
    } finally {
      setBusy(null);
    }
  };
  const toPipeline = async () => {
    setBusy("pipeline");
    const name = t.name?.trim() || `@${t.username}`;
    const { data: same } = await supabase.from("prospects").select("id").or(`contact.eq."@${t.username ?? ""}",brand.ilike."${name.replace(/["\\,()%]/g, " ")}"`).limit(1);
    if ((same as unknown[] | null)?.length) {
      setBusy(null);
      return toast("Déjà au Pipeline");
    }
    const { data: top } = await supabase.from("prospects").select("sort_order").order("sort_order", { ascending: false }).limit(1);
    const order = (((top as { sort_order: number | null }[] | null) ?? [])[0]?.sort_order ?? 0) + 1;
    const ok = await dbInsert("prospects", { brand: name, contact: t.username ? `@${t.username}` : null, value: "—", stage: "Contact", tone: "neutral", sort_order: order });
    setBusy(null);
    toast(ok ? "Ajoutée au Pipeline ✓ (étape Contact)" : "Erreur, réessaie");
  };
  // Valeur VOULUE envoyée telle quelle (jamais « l'inverse de ce qu'on croit ») : un double
  // clic ne peut plus masquer une conversation qu'on voulait garder.
  const setHidden = async (hide: boolean) => {
    setBusy("hide");
    const { error } = await supabase.from("ig_threads").update({ hidden: hide }).eq("id", t.id);
    setBusy(null);
    if (error) return toast("Erreur, réessaie");
    toast(hide ? "Conversation masquée : elle reste dans le filtre « Masquées »" : "Conversation réaffichée ✓");
    onChange();
  };
  const copy = async (s: string) => {
    try {
      await navigator.clipboard.writeText(s);
      toast("Copié");
    } catch {
      toast("Copie impossible");
    }
  };

  // Messages groupés par jour.
  const days = useMemo(() => {
    const out: { day: string; list: Msg[] }[] = [];
    for (const m of msgs ?? []) {
      const d = m.at.slice(0, 10);
      const last = out[out.length - 1];
      if (last && last.day === d) last.list.push(m);
      else out.push({ day: d, list: [m] });
    }
    return out;
  }, [msgs]);

  // Téléphone : ces actions tiennent dans « ⋯ », la conversation garde la place.
  const phoneActions: ActionItem[] = [
    ...(t.username ? [{ key: "ig", label: "Répondre sur Instagram", icon: InstagramGlyph, onClick: () => void window.open(`https://ig.me/m/${encodeURIComponent(t.username ?? "")}`, "_blank", "noopener") }] : []),
    contact
      ? { key: "fiche", label: `Fiche : ${contact.brand}`, icon: Contact, onClick: () => void window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: "contacts" })) }
      : { key: "fiche", label: "Créer la fiche contact", icon: Contact, onClick: () => void (busy || createContact()) },
    { key: "pipeline", label: "Ajouter au Pipeline", icon: AtSign, onClick: () => void (busy || toPipeline()) },
    ...(t.hidden ? [] : [{ key: "hide", label: "Masquer", icon: EyeOff, onClick: () => void (busy || setHidden(true)) }]),
  ];

  return (
    // Téléphone : la conversation s'arrête au-dessus de la barre d'onglets, le champ de réponse
    // reste visible (titre et onglets masqués par `RepereEcran`, comme un mail ouvert).
    <div className="ios-chat flex h-full max-h-[78vh] flex-col max-md:h-[calc(100dvh-126px-env(safe-area-inset-top)-max(0.75rem,env(safe-area-inset-bottom)))] max-md:max-h-none max-md:min-h-[320px]">
      <div className="flex items-center gap-3 border-b border-border px-4 py-3.5 max-md:gap-2 max-md:py-2 max-md:pl-1 max-md:pr-2 md:flex-wrap md:px-6">
        <button type="button" onClick={onBack} className="grid h-11 w-11 place-items-center rounded-[14px] text-muted-foreground hover:bg-rowhover max-md:w-9 max-md:text-foreground md:hidden" aria-label="Retour"><ChevronLeft className="h-6 w-6" /></button>
        <Avatar t={t} size={phone ? 36 : 42} />
        {/* Nom lisible : les boutons passent à la ligne plutôt que d'écraser le nom. */}
        <div className="min-w-0 flex-1 md:min-w-[180px]">
          <div className="truncate text-[20px] leading-tight tracking-mid text-foreground max-md:text-[16px] max-md:font-medium max-md:tracking-normal">{display(t)}</div>
          <div className="truncate text-[13px] text-muted-foreground">
            {phone && t.followers != null ? `${fmtCompact(t.followers)} abonnés` : [t.username ? `@${t.username}` : "", t.followers != null ? `${fmtCompact(t.followers)} abonnés` : ""].filter(Boolean).join(" · ")}
          </div>
        </div>
        <div className="flex shrink-0 gap-1.5 max-md:gap-0 md:shrink md:flex-wrap">
          <LabelPicker labels={labels} mine={mine} onChange={onLabels} onAdd={onAddLabel} onRemove={onRemoveLabel} />
          <div className="md:hidden"><ActionMenu items={phoneActions} buttonClassName="h-11 w-11 text-foreground" /></div>
          <div className="hidden md:contents">
          {t.username && (
            <a href={`https://ig.me/m/${encodeURIComponent(t.username)}`} target="_blank" rel="noreferrer" className={BTN}><InstagramIcon className="h-4 w-4" /> Répondre sur Instagram</a>
          )}
          {contact ? (
            <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: "contacts" }))} className={BTN}><Check className="h-3 w-3" /> Fiche : {contact.brand}</button>
          ) : (
            <button type="button" onClick={() => void createContact()} disabled={!!busy} className={BTN}>{busy === "contact" ? <Spin size={12} /> : <Contact className="h-3 w-3" />} Créer la fiche contact</button>
          )}
          <button type="button" onClick={() => void toPipeline()} disabled={!!busy} className={BTN}>{busy === "pipeline" ? <Spin size={12} /> : <AtSign className="h-3 w-3" />} Pipeline</button>
          {!t.hidden && (
            <button type="button" onClick={() => void setHidden(true)} disabled={!!busy} className={cn(BTN, "text-muted-foreground")} title="Masquer (spam, conversation sans intérêt)">
              {busy === "hide" ? <Spin size={12} /> : <EyeOff className="h-3 w-3" />} Masquer
            </button>
          )}
          </div>
        </div>
      </div>
      {t.hidden && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/60 px-4 py-2 text-[12px] text-muted-foreground">
          <EyeOff className="h-3.5 w-3.5 shrink-0" />
          <span>Conversation masquée : elle n'apparaît plus dans « Toutes ».</span>
          <button type="button" onClick={() => void setHidden(false)} disabled={!!busy} className="font-medium text-foreground underline-offset-2 hover:underline disabled:opacity-50">
            Réafficher
          </button>
        </div>
      )}
      {!!t.emails?.length && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-primary/[0.04] px-4 py-2 text-[12px]">
          <Mail className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="text-muted-foreground">Mail{t.emails.length > 1 ? "s" : ""} donné{t.emails.length > 1 ? "s" : ""} :</span>
          {t.emails.map((e) => (
            <button key={e} type="button" onClick={() => void copy(e)} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">{e}<Copy className="h-3 w-3" /></button>
          ))}
          {contact && (contact.email?.toLowerCase() === t.emails[0].toLowerCase() ? <span className="text-signaltext">· sur la fiche ✓</span> : contact.email ? <span className="text-faint">· la fiche a déjà {contact.email}</span> : null)}
        </div>
      )}
      <div ref={listRef} onScroll={(e) => { const el = e.currentTarget; atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48; }}
        className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4 md:px-6 md:py-5">
        {msgs === null ? (
          <div className="grid place-items-center py-10"><Loader variant="dots" size={18} className="text-faint" /></div>
        ) : (
          <>
            {msgs.length >= 20 && <p className="text-center text-[12px] text-faint">Les messages plus anciens sont dans l'app Instagram.</p>}
            {days.map((g) => (
              <div key={g.day} className="space-y-1.5">
                <div className="text-center text-[12px] text-faint first-letter:uppercase">{dayLabel(g.list[0].at)}</div>
                {g.list.map((m, i) => {
                  const suite = g.list[i + 1];
                  // Comme dans Messages : l'heure une seule fois, sous le dernier d'une série rapprochée.
                  const fin = !suite || suite.me !== m.me || Date.parse(suite.at) - Date.parse(m.at) > 600_000;
                  return (
                    <div key={m.id} className={cn("flex flex-col", m.me ? "items-end" : "items-start", fin && "pb-1.5")}>
                      <div className={cn("max-w-[78%] whitespace-pre-wrap break-words rounded-[20px] px-3.5 py-2 text-[14px] leading-snug", m.me ? "bg-primary text-primary-foreground" : "bg-panel text-foreground", fin && (m.me ? "rounded-br-[6px]" : "rounded-bl-[6px]"))}>
                        {m.media?.length ? (
                          <MediaList media={m.media} signed={signed} me={m.me} />
                        ) : m.text === NO_TEXT ? (
                          <span>
                            {m.media ? "Contenu non disponible (supprimé ou expiré)" : "Photo, vidéo ou story : chargement au prochain passage"}
                            {t.username && <> · <a href={`https://ig.me/m/${encodeURIComponent(t.username)}`} target="_blank" rel="noreferrer" className="underline underline-offset-2">voir dans Instagram</a></>}
                          </span>
                        ) : null}
                        {m.text !== NO_TEXT && (m.me ? m.text : <Rich text={m.text} q={q} />)}
                      </div>
                      {fin && <span className="px-1.5 pt-1 text-[12px] tabular-nums text-faint">{hour(m.at)}</span>}
                    </div>
                  );
                })}
              </div>
            ))}
            <div ref={endRef} />
          </>
        )}
      </div>
      {/* Répondre depuis l'app (dans les 24 h qui suivent son dernier message, règle de Meta). */}
      {msgs !== null && (
        replyOpen ? (
          <div className="flex items-end gap-2 border-t border-border bg-surface px-4 py-3 md:px-6 md:py-4">
            <textarea
              value={draft}
              onChange={(e) => setDraft(couper(e.target.value, 1000))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send();
              }}
              rows={1}
              aria-label="Répondre en DM"
              placeholder={`Répondre à ${display(t)}…`}
              className="max-h-40 min-h-11 min-w-0 flex-1 resize-none rounded-[16px] border border-input bg-surface px-3.5 py-2.5 text-[15px] leading-snug text-foreground outline-none [field-sizing:content] placeholder:text-faint focus:border-primary max-md:text-[16px]"
            />
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => void send()} disabled={!draft.trim() || sending} aria-label="Envoyer le DM" className="grid h-11 w-11 shrink-0 place-items-center rounded-[16px] bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-35">
              {sending ? <Spin size={14} /> : <Send className="h-4 w-4" />}
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border bg-muted/60 px-4 py-3 text-[13px] text-muted-foreground md:px-6">
            <span className="min-w-0 flex-1">
              {lastIn ? "Après 24 h, réponds depuis l'app Instagram." : "Tu peux écrire ici quand la personne t'a écrit en premier."}
            </span>
            {t.username && <a href={`https://ig.me/m/${encodeURIComponent(t.username)}`} target="_blank" rel="noreferrer" className="shrink-0 font-medium text-foreground underline-offset-2 hover:underline">Répondre sur Instagram</a>}
          </div>
        )
      )}
    </div>
  );
}
/** Photos, vidéos, vocaux et partages d'un message. */
function MediaList({ media, signed, me }: { media: Media[]; signed: Map<string, string>; me: boolean }) {
  const link = cn("underline underline-offset-2", me ? "text-primary-foreground" : "text-primary");
  return (
    <div className="flex flex-col gap-1.5">
      {media.map((x, i) => {
        const url = x.path ? signed.get(x.path) : x.src;
        if ((x.kind === "image" || x.kind === "sticker") && url) {
          return (
            <a key={i} href={url} target="_blank" rel="noreferrer" className="block">
              <img src={url} alt="" loading="lazy" className={cn("max-h-72 w-auto max-w-full rounded-xl object-contain", x.kind === "sticker" && "max-h-24")} />
            </a>
          );
        }
        if (x.kind === "video" && url) return <video key={i} src={url} controls preload="metadata" playsInline className="max-h-80 w-full max-w-sm rounded-xl bg-black" />;
        if (x.kind === "audio" && url) return <audio key={i} src={url} controls preload="metadata" className="w-64 max-w-full" />;
        if (x.kind === "share" && x.link) {
          return <a key={i} href={x.link} target="_blank" rel="noreferrer" className={link}>{x.name ? `Publication partagée : ${x.name}` : "Publication partagée"} ↗</a>;
        }
        if (x.kind === "story" && x.link) return <a key={i} href={x.link} target="_blank" rel="noreferrer" className={link}>{x.name ?? "Story"} ↗</a>;
        if (x.kind === "file" && url) return <a key={i} href={url} target="_blank" rel="noreferrer" className={link}>{x.name ?? "Fichier"} ↗</a>;
        return <span key={i} className="opacity-80">{x.kind === "video" ? "Vidéo" : x.kind === "audio" ? "Message vocal" : "Photo"} (chargement…)</span>;
      })}
    </div>
  );
}

const BTN = "inline-flex h-9 items-center gap-1.5 rounded-[9px] border border-input bg-surface px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-rowhover disabled:opacity-50 max-md:h-11";
