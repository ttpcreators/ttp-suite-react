import { EmptyState } from "@/components/ui/empty-state";
import { estMiseEnPageIphone } from "@/lib/appNative";
import { useIsPhone } from "@/lib/iosUi";
import { useIntent } from "@/lib/openIntent";
import { parseCommissionPct } from "@/lib/commission";
import { useEffect, useState } from "react";
import { typeHandle } from "@/lib/touches";
import { supabase } from "@/lib/supabase";
import { cn, titleCase } from "@/lib/utils";
import { parseAmount, formatEuro } from "@/lib/money";
import { getAppState, useAppState, type AppState } from "@/lib/appState";
import { SEUIL_FICHE, contratsSignes, ficheCompletude, type FicheLite } from "@/lib/ficheComplete";
import { TONE_TEXT } from "@/lib/statusTone";
import { invoiceHT, type InvoiceDetailLike } from "@/lib/invoice";
import { fmtCompact } from "@/lib/timeSeries";
import { useSearch, matchQuery, matchWords } from "@/lib/search";
import { ACoteDesOnglets } from "@/components/ui/folder-tabs";
import { PillSearch } from "@/components/ui/pill-search";
import { CreatorAvatar } from "@/components/ui/creator-avatar";
import { dbInsert, dbUpdate, nextOrder } from "@/lib/db";
import { dbTrash } from "@/lib/trash";
import { toast } from "@/components/ui/toast";
import { AddButton, InlineForm, TextField } from "@/components/ui/form";
import { Groupe } from "@/components/ui/feuille-contexte";
import { ActionMenu } from "@/components/ui/action-menu";
import { Trash2, Check, RefreshCw, ChevronUp, ChevronDown, Search } from "@/components/icons";
import { useLiveKey } from "@/lib/useLive";
import { getCache, setCache } from "@/lib/viewCache";
import { useIsFounder } from "@/lib/useFounder";
import { PageHeaderRow } from "@/components/ui/page-header";
import { useRosterAudience } from "@/lib/rosterAudience";
import { useActivityEvents } from "@/lib/useActivityEvents";
import { infosEvents } from "@/lib/activityEvents";
import { NewDot } from "@/components/ui/new-dot";
import { FilterPanel } from "@/components/ui/filter-panel";
import { useStickyState } from "@/lib/useStickyState";
import { etatIgRoster, type EtatIgRoster } from "@/lib/igIncitation";
import { IgRelancePastille } from "@/components/ig-relance";
import { FEATURES } from "@/lib/features";
import { RosterIphone } from "@/components/roster-iphone";
import { LoadingFigures, LoadingRows } from "@/components/ui/loading";

/** Filtre « Instagram » du Roster (créateurs qui n'ont pas connecté leur compte). */
const IG_FILTRES = ["tous", "a_connecter", "connecte"] as const;

type CreatorRow = {
  id: string;
  name: string;
  handle: string | null;
  niche: string | null;
  platform: string | null;
  followers: string | null;
  er: string | null;
  ca: string | null;
  status: string | null;
  photo_url: string | null;
  sort_order: number | null;
  stats_month: string | null;
  email?: string | null;
  email_pro?: string | null;
  phone?: string | null;
  commission?: string | null;
  mediakit?: unknown;
  /** Colonne `ig` (ig-sync, ig-callback) : seul `link` sert ici (connexion Instagram). */
  ig?: { link?: { expires?: string | null } | null; insightsWhy?: string | null } | null;
  lang?: string | null;
};

type Creator = {
  id: string;
  name: string;
  handle: string;
  niche: string;
  platform: string;
  followers: string;
  er: string;
  ca: string;
  status: string;
  photo: string;
  sort_order: number | null;
  statsMonth: string;
  /** Champs lus par la complétude de la fiche (src/lib/ficheComplete.ts). */
  fiche: FicheLite;
  /** Connexion Instagram (absente d'un roster en cache d'une version précédente). */
  igEtat?: EtatIgRoster;
  lang?: string;
};

function mapCreator(r: CreatorRow): Creator {
  return {
    id: r.id,
    name: r.name,
    handle: r.handle ?? "",
    niche: r.niche ?? "",
    platform: r.platform ?? "",
    followers: r.followers ?? "—",
    er: r.er ?? "—",
    ca: r.ca ?? "—",
    status: (r.status ?? "actif").toLowerCase(),
    photo: r.photo_url ?? "",
    sort_order: r.sort_order,
    statsMonth: r.stats_month ?? "",
    fiche: { name: r.name, email: r.email, email_pro: r.email_pro, phone: r.phone, photo_url: r.photo_url, platform: r.platform, commission: r.commission, mediakit: r.mediakit },
    igEtat: etatIgRoster(r.ig),
    lang: r.lang ?? "fr",
  };
}

/** Créateur actif dont l'Instagram n'est pas (ou plus) connecté : à relancer. */
/** Toujours faux depuis le 30 décembre 2026 : un créateur ne connecte plus son Instagram (features.ts). */
const igARelancer = (c: Creator) => FEATURES.connect.instagram && c.status !== "inactif" && (c.igEtat === "a_connecter" || c.igEtat === "a_reconnecter");

/** Mois courant "YYYY-MM" (fuseau local agence) + libellé "juillet 2026" + « de mars »
 *  mais « d'octobre » (élision devant une voyelle). Calculé au RENDU, pas au chargement
 *  du module : l'app peut rester ouverte d'un mois à l'autre. */
function currentMonthInfo() {
  const now = new Date();
  const NOW_MONTH = new Intl.DateTimeFormat("fr-CA", { year: "numeric", month: "2-digit" }).format(now);
  const MONTH_LABEL = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" }).format(now);
  const MONTH_PREP = /^[aeiouyàâéèêîôû]/i.test(MONTH_LABEL) ? "d'" : "de ";
  return { NOW_MONTH, MONTH_LABEL, MONTH_PREP };
}

const STATUS_LABEL: Record<string, string> = {
  live: "LIVE",
  actif: "ACTIF",
  pause: "PAUSE",
  inactif: "INACTIF",
};
/** Point de couleur du statut (remplace le badge « Actif » : vert = actif). */
const statusDot = (status: string): string =>
  status === "inactif" ? "bg-neutral-400" : status === "pause" ? "bg-amber" : status === "live" ? "bg-danger" : "bg-signal";

/** `onShow` : ramène la page sur l'onglet Liste (clic sur « + Créateur » depuis un autre onglet). */
export function Roster({ onOpen, onShow, visible = true }: { visible?: boolean; onOpen?: (name: string) => void; onShow?: () => void }) {
  const [rows, setRows] = useState<Creator[] | null>(() => getCache<Creator[]>("roster"));
  const [error, setError] = useState(false);
  const { query } = useSearch();
  const [pageQ, setPageQ] = useState("");
  const [igFiltreGarde, setIgFiltre] = useStickyState("roster:instagram", IG_FILTRES, "tous");
  // Le filtre gardé sur l'appareil ne compte plus quand le filtre n'est plus à l'écran.
  const igFiltre = FEATURES.connect.instagram ? igFiltreGarde : "tous";
  const live = useLiveKey();
  const { NOW_MONTH, MONTH_LABEL, MONTH_PREP } = currentMonthInfo();
  // Point « nouveau » : le créateur a modifié ses infos (repère écrit par la base, vague 1),
  // effacé à l'ouverture de sa fiche.
  const activity = useActivityEvents("agency");

  const [formOpen, setFormOpen] = useState(false);
  const telephone = useIsPhone();
  useIntent("roster:new", () => {
    onShow?.();
    setFormOpen(true);
  });
  const [name, setName] = useState("");
  const [handle, setHandle] = useState("");
  const [niche, setNiche] = useState("");
  const [commission, setCommission] = useState("");
  const [email, setEmail] = useState("");

  useEffect(() => {
    supabase
      .from("creators")
      .select("*")
      .order("sort_order")
      .then(({ data, error }) => {
        // Rafraîchissement raté : on garde le roster déjà affiché (l'erreur ne
        // s'affiche que si rien n'est encore chargé).
        if (error) setError(true);
        else {
          setError(false);
          const list = ((data as CreatorRow[]) ?? []).map(mapCreator);
          setCache("roster", list);
          setRows(list);
        }
      });
  }, [live]);

  // CA par créateur = somme HORS TAXES de SES factures payées (auto, plus de saisie manuelle).
  // L'argent n'est montré qu'aux fondateurs (comme Facturation) : rien n'est lu pour un membre.
  const founder = useIsFounder() === true;
  const [caByCreator, setCaByCreator] = useState<Record<string, number>>(() => getCache<Record<string, number>>("rosterCA3") ?? {});
  useEffect(() => {
    if (!founder) return;
    let alive = true;
    Promise.all([
      supabase.from("invoices").select("id,amount,status,creator").eq("status", "payee"),
      getAppState().catch(() => null),
    ]).then(([{ data, error }, app]) => {
      // Erreur réseau : on garde le CA déjà affiché (et le cache) plutôt que « — » partout.
      if (error || !app || !alive) return;
      const details = (app.invoiceDetails as Record<string, InvoiceDetailLike> | undefined) ?? {};
      const m: Record<string, number> = {};
      for (const iv of (data as { id: string; amount: string | null; creator: string | null }[]) ?? []) {
        // Clé sans majuscules : « LÉNA TEST » et « Léna Test » sont le même créateur.
        const c = (iv.creator ?? "").trim().toLowerCase();
        if (!c) continue;
        m[c] = (m[c] ?? 0) + invoiceHT(parseAmount(iv.amount), details[iv.id]);
      }
      setCache("rosterCA3", m);
      setCaByCreator(m);
    });
    return () => {
      alive = false;
    };
  }, [live, founder]);

  // Abonnés CUMULÉS par créateur = somme du DERNIER relevé de chaque plateforme
  // (mesures d'engagement, blob `engagementHistory`). Clé = nom en minuscules.
  // Instagram : le chiffre du jour donné par Meta (ig-sync) remplace la mesure.
  const cumFollowers = useRosterAudience();
  // Contrats de représentation signés (complétude des fiches, discrète sous le nom).
  const { data: ctHist } = useAppState<{ brand: unknown; repr: unknown }>((s: AppState) => ({ brand: s["brandContractHistory"], repr: s["contractHistory"] }));
  const signes = ctHist ? contratsSignes(ctHist.brand, ctHist.repr) : null;

  if (error && !rows) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
        Impossible de charger le roster.
      </div>
    );
  }

  if (!rows) {
    return (
      <div className="flex flex-col gap-4"><LoadingFigures /><LoadingRows label="Chargement du roster" /></div>
    );
  }

  const submit = async () => {
    if (!name.trim()) {
      toast("Renseigne le nom du créateur");
      return;
    }
    // Commission obligatoire (audit du 2 nov., n° 58) : celle de son contrat de représentation.
    if (parseCommissionPct(commission) == null) {
      toast("Renseigne sa commission (%), celle de son contrat");
      return;
    }
    if (email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      toast("Mail invalide");
      return;
    }
    // Tout est relié par le NOM du créateur : deux fiches au même nom partageraient leurs
    // collabs, tâches et factures.
    const sameName = (a: string) => a.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
    if ((rows ?? []).some((r) => sameName(r.name) === sameName(name))) {
      toast("Un créateur porte déjà ce nom : ajoute une initiale ou un nom de famille");
      return;
    }
    const row = {
      name: name.trim(),
      handle: handle.trim() || null,
      niche: niche.trim() || null,
      commission: `${parseCommissionPct(commission)}`,
      email: email.trim().toLowerCase() || null,
      sort_order: nextOrder(rows),
    };
    const created = await dbInsert("creators", row);
    if (!created) {
      toast("Erreur, réessaie");
      return;
    }
    setRows([mapCreator(created as unknown as CreatorRow), ...rows]);
    toast("Créateur ajouté ✓");
    setFormOpen(false);
    setName("");
    setHandle("");
    setNiche("");
    setCommission("");
    setEmail("");
  };

  // Marque (ou annule) « données à jour ce mois » pour un créateur.
  const markUpToDate = async (c: Creator, done: boolean) => {
    const next = done ? NOW_MONTH : "";
    setRows(rows.map((r) => (r.id === c.id ? { ...r, statsMonth: next } : r)));
    // Requête directe (pas dbUpdate) : 0 ligne touchée = échec, pas un faux succès.
    const { data, error } = await supabase.from("creators").update({ stats_month: next || null }).eq("id", c.id).select("id");
    if (error || !data?.length) {
      setRows(rows); // rollback optimiste
      toast("Enregistrement impossible, réessaie");
      return;
    }
    toast(done ? `${titleCase(c.name)} · données à jour ✓` : "Marqué à mettre à jour");
  };

  // Réordonner (flèches ↑↓) — l'ordre `creators.sort_order` pilote le Roster,
  // le media kit AGENCE et le site vitrine (vue public_roster triée par sort_order).
  const move = async (id: string, dir: "up" | "down") => {
    const full = [...rows];
    const i = full.findIndex((r) => r.id === id);
    const j = dir === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= full.length) return;
    [full[i], full[j]] = [full[j], full[i]];
    // Réindexe 0..n-1 (ordre propre, sans collision) puis persiste ce qui a changé.
    const prev = new Map(rows.map((r) => [r.id, r.sort_order]));
    const reindexed = full.map((r, idx) => ({ ...r, sort_order: idx }));
    setRows(reindexed);
    setCache("roster", reindexed);
    const changed = reindexed.filter((r) => prev.get(r.id) !== r.sort_order);
    const oks = await Promise.all(changed.map((r) => dbUpdate("creators", r.id, { sort_order: r.sort_order })));
    if (oks.some((ok) => !ok)) {
      setRows(rows); // rollback optimiste
      setCache("roster", rows);
      toast("Ordre non enregistré, réessaie");
    }
  };

  const igOk = (c: Creator) =>
    igFiltre === "tous" || (igFiltre === "a_connecter" ? igARelancer(c) : c.igEtat === "connecte");
  const filtered = rows.filter((c) =>
    matchQuery(query, c.name, c.handle, c.niche, c.platform) && matchWords(pageQ, c.name, c.handle, c.niche, c.platform, c.status) && igOk(c),
  );
  const nbIgARelancer = rows.filter(igARelancer).length;
  const nbIgConnectes = rows.filter((c) => c.igEtat === "connecte").length;

  // Créateurs actifs pas encore à jour pour le mois courant (pour la bannière).
  const staleCount = rows.filter(
    (c) => c.status !== "inactif" && c.statsMonth !== NOW_MONTH,
  ).length;

  // Chiffres clés du roster (bandeau façon Aperçu).
  const numOf = (v: string | null | undefined): number => {
    const t = String(v ?? "").trim().replace(/\s/g, "").replace(",", ".").toUpperCase();
    const m = /^([0-9.]+)([KM]?)/.exec(t);
    if (!m) return 0;
    const n = parseFloat(m[1]) || 0;
    return m[2] === "K" ? n * 1e3 : m[2] === "M" ? n * 1e6 : n;
  };
  const actives = rows.filter((c) => c.status !== "inactif");
  const followersOf = (c: Creator) => cumFollowers[c.name.trim().toLowerCase()] || numOf(c.followers);
  const totalFollowers = actives.reduce((a, c) => a + followersOf(c), 0);
  const ers = actives.map((c) => numOf(c.er)).filter((n) => n > 0);
  const avgEr = ers.length ? ers.reduce((a, n) => a + n, 0) / ers.length : 0;
  // Total = somme des lignes affichées (créateurs du roster) : un ancien créateur hors roster
  // (factures encore là) n'y entre pas.
  const totalCa = rows.reduce((a, c) => a + (caByCreator[c.name.trim().toLowerCase()] ?? 0), 0);
  const caOf = (name: string) => caByCreator[name.trim().toLowerCase()] ?? 0;
  const iphone = estMiseEnPageIphone();
  const kpis = [
    { label: "Créateurs actifs", value: String(actives.length), foot: `sur ${rows.length} au roster` },
    { label: "Abonnés cumulés", value: totalFollowers ? fmtCompact(totalFollowers) : "—", foot: "tous réseaux, créateurs actifs" },
    { label: "Engagement moyen", value: avgEr ? `${avgEr.toFixed(2).replace(".", ",")} %` : "—", foot: `sur ${ers.length} mesure${ers.length > 1 ? "s" : ""}` },
    ...(founder ? [{ label: "CA encaissé HT", value: formatEuro(totalCa), foot: "factures payées" }] : []),
  ];

  // Dernière piste FIXE (72px) et non `auto` : sinon l'en-tête (col vide) et les
  // lignes (flèches + menu ≈ 64px) répartissent différemment l'espace fr → décalage.
  const cols =
    "grid-cols-[2.2fr_1fr_0.9fr_0.9fr_1.1fr_1.5fr_72px] gap-3";

  return (
    <>
      {/* App iPhone : les groupes disent déjà combien ils sont, la liste commence plus haut. */}
      {!iphone && <PageHeaderRow>
        <div className="text-sm text-muted-foreground">
          {rows.length} créateur{rows.length > 1 ? "s" : ""} représenté
          {rows.length > 1 ? "s" : ""}
        </div>
        {/* Téléphone : « Créateur » est dans le « + » de la barre du bas. */}
        {!telephone && (
          <AddButton
            label="Créateur"
            onClick={() => {
              onShow?.();
              setFormOpen(true);
            }}
          />
        )}
      </PageHeaderRow>}

      {/* Chiffres clés : une carte blanche, grands chiffres fins (style B). App iPhone : la liste d'abord,
          les chiffres dessous, en lignes. */}
      {rows.length > 0 && !iphone && (
        <div className="tuiles mb-4 grid grid-cols-2 gap-x-4 gap-y-5 rounded-[24px] bg-surface p-5 sm:p-6 lg:grid-cols-4">
          {kpis.map((k) => (
            <div key={k.label} className="flex min-w-0 flex-col px-1 py-1">
              <span className="text-[12px] text-muted-foreground sm:text-[13px]">{k.label}</span>
              <span className="mt-1.5 truncate text-[26px] font-extralight leading-none tracking-[-0.03em] tabular-nums text-foreground sm:text-[36px]">{k.value}</span>
              <span className="mt-3 line-clamp-2 text-[12px] leading-snug text-muted-foreground">{k.foot}</span>
            </div>
          ))}
        </div>
      )}

      {staleCount > 0 && (
        <div className="mb-4 flex items-center gap-2.5 rounded-[22px] bg-surface px-5 py-3.5 text-[13px] text-muted-foreground max-md:hidden">
          <RefreshCw className="h-4 w-4 shrink-0" />
          <span>
            <span className="font-semibold text-foreground">{staleCount} créateur{staleCount > 1 ? "s" : ""}</span>{" "}
            {staleCount > 1 ? "n'ont pas encore leurs chiffres" : "n'a pas encore ses chiffres"}{" "}
            {MONTH_PREP}<span className="font-semibold">{MONTH_LABEL}</span>.
            {" "}Clique ↻ sur {staleCount > 1 ? "leur" : "sa"} ligne une fois saisis.
          </span>
        </div>
      )}

      <InlineForm
        open={formOpen}
        title="Nouveau créateur"
        onClose={() => setFormOpen(false)}
        onSubmit={submit}
      >
        <Groupe>
          <TextField label="Nom" value={name} onChange={setName} placeholder="Prénom Nom" />
          <TextField
            label="Pseudo"
            value={handle}
            onChange={(v) => setHandle(typeHandle(v))}
            placeholder="@pseudo"
            keyboard="handle"
          />
        </Groupe>
        <Groupe>
          <TextField label="Niche" value={niche} onChange={setNiche} placeholder="Sport, beauté" />
          <TextField label="Commission (%)" value={commission} onChange={setCommission} placeholder="20" keyboard="decimal" />
        </Groupe>
        {/* Son adresse perso : Alfred crée son accès à l'espace créateur avec elle (26 déc. 2026). */}
        <Groupe note="Elle sert à créer son espace.">
          <TextField label="Mail perso" value={email} onChange={setEmail} placeholder="prenom@exemple.com" keyboard="email" />
        </Groupe>
      </InlineForm>

      {rows.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 empty:hidden">
          <ACoteDesOnglets actif={visible}><PillSearch className="iphone:max-w-none" value={pageQ} onChange={setPageQ} placeholder="Rechercher" /></ACoteDesOnglets>
          {FEATURES.connect.instagram && (
            <FilterPanel
              groups={[
                {
                  id: "instagram",
                  label: "Instagram",
                  value: igFiltre,
                  onChange: (v) => setIgFiltre(v as (typeof IG_FILTRES)[number]),
                  options: [
                    { value: "tous", label: "Tous" },
                    { value: "a_connecter", label: "À connecter", count: nbIgARelancer },
                    { value: "connecte", label: "Connecté", count: nbIgConnectes },
                  ],
                },
              ]}
              activeCount={igFiltre === "tous" ? 0 : 1}
              onClear={() => setIgFiltre("tous")}
            />
          )}
          {(pageQ.trim() || igFiltre !== "tous") && (
            <span className="ml-auto whitespace-nowrap text-[13px] tabular-nums text-muted-foreground">
              {filtered.length} créateur{filtered.length > 1 ? "s" : ""}<span className="text-faint"> / {rows.length}</span>
            </span>
          )}
        </div>
      )}

      {(query.trim() || pageQ.trim() || igFiltre !== "tous") && filtered.length === 0 ? (
        <EmptyState icon={Search} title={pageQ.trim() || query.trim() ? `Aucun résultat pour « ${pageQ.trim() || query} »` : "Aucun créateur"} />
      ) : iphone ? (
        <RosterIphone
          liste={filtered.map((c) => ({ id: c.id, name: c.name, photo: c.photo, status: c.status, nouveau: infosEvents(activity.events, c.name, c.id).length > 0 }))}
          onOpen={onOpen}
        />
      ) : (
        <div className="flex flex-col gap-2">
          {/* En-tête de tableau (desktop) */}
          <div
            className={cn(
              "hidden items-center px-5 pb-1 pt-1 text-[12px] text-muted-foreground md:grid",
              cols,
            )}
          >
            <span>Créateur</span>
            <span>Niche</span>
            <span className="text-right">Abonnés</span>
            <span className="text-right">Engagement</span>
            <span className="text-right">{founder ? "CA HT" : ""}</span>
            <span className="text-right">Statut</span>
            <span />
          </div>

          {/* Ordinateur : un créateur = une carte. Téléphone (déc. 2026) : une seule carte blanche
              (la carte commune : coins de 20 px et bord fin, en clair comme en sombre), lignes
              séparées par un filet, sans pastilles ni boutons qui écrasent le nom. */}
          <div className="lignes flex flex-col iphone:[--retrait:69px] max-md:divide-y max-md:divide-border max-md:overflow-hidden max-md:rounded-[20px] max-md:border max-md:border-border max-md:bg-surface max-md:shadow-card md:gap-2">
          {filtered.map((c) => {
            const label = STATUS_LABEL[c.status] ?? "ACTIF";
            const dot = statusDot(c.status);
            return (
              <div
                key={c.id}
                onClick={() => onOpen?.(c.name)}
                className={cn(
                  "cursor-pointer px-4 py-3 transition-[background-color,box-shadow] hover:bg-rowhover md:rounded-2xl md:bg-surface md:px-5 md:shadow-[0_1px_2px_rgba(15,23,42,0.05)] md:ring-1 md:ring-border/70 md:hover:shadow-[0_6px_18px_-10px_rgba(15,23,42,0.22)] md:dark:bg-white/[0.04]",
                  "flex items-center gap-3 md:grid",
                  cols,
                )}
              >
                {/* Créateur : avatar carré + nom titleCase + @handle */}
                <div className="flex min-w-0 flex-1 items-center gap-3 md:flex-none">
                  <CreatorAvatar
                    name={c.name}
                    photoUrl={c.photo}
                    className="h-10 w-10 shrink-0 rounded-xl"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-1.5">
                      {infosEvents(activity.events, c.name, c.id).length > 0 && <NewDot label="Infos modifiées par le créateur" className="shrink-0" />}
                      <span className="truncate text-[15px] font-semibold text-foreground md:text-[13px]">{titleCase(c.name)}</span>
                      {/* Téléphone : le statut en petit point à côté du nom */}
                      <span className={cn("h-2 w-2 shrink-0 rounded-full md:hidden", dot)} title={titleCase(label.toLowerCase())} />
                    </div>
                    <div className="truncate text-[13px] text-muted-foreground md:text-xs md:text-faint">
                      {c.handle}
                      {c.niche && <span className="md:hidden"> · {c.niche}</span>}
                      {(() => {
                        // Fiche incomplète : « Fiche 57 % » (orange sous le seuil), détail dans la fiche. App iPhone : la place manque, dans la fiche seulement.
                        if (!c.fiche) return null; // roster en cache d'une version précédente
                        const f = ficheCompletude(c.fiche, signes);
                        if (f.pct >= 100) return null;
                        return (
                          <span className={cn("tabular-nums iphone:hidden", f.pct < SEUIL_FICHE && TONE_TEXT.wait)} title={`Manque : ${f.manque.map((m) => m.label.toLowerCase()).join(", ")}`}>
                            {c.handle || c.niche ? " · " : ""}Fiche {f.pct} %
                          </span>
                        );
                      })()}
                    </div>
                    {/* Téléphone : ce qui reste à faire, en texte orange (les boutons restent dans la fiche et le menu ⋯). */}
                    {c.status !== "inactif" && (igARelancer(c) || c.statsMonth !== NOW_MONTH) && (
                      <div className={cn("truncate text-[12px] font-medium md:hidden", TONE_TEXT.wait)}>
                        {/* Une seule chose, la plus importante : la ligne reste lisible en entier. */}
                        {igARelancer(c) ? (c.igEtat === "a_reconnecter" ? "Instagram à reconnecter" : "Instagram à connecter") : `Chiffres de ${MONTH_LABEL} à saisir`}
                      </div>
                    )}
                  </div>
                </div>

                {/* Niche : texte sur desktop (sur mobile, affichée sous le nom) */}
                <span className="hidden truncate text-[13px] text-muted-foreground md:inline">
                  {c.niche}
                </span>

                {/* Abonnés (cumul tous réseaux depuis les mesures ; repli = valeur fiche) / ER / CA — masqués sur mobile */}
                <span className="hidden text-right text-[13px] font-medium tabular-nums text-foreground md:inline">
                  {followersOf(c) > 0 ? fmtCompact(followersOf(c)) : c.followers}
                </span>
                <span className="hidden text-right text-[13px] font-medium tabular-nums text-foreground md:inline">
                  {c.er}
                </span>
                <span className="hidden text-right text-[13px] font-medium tabular-nums text-foreground md:inline">
                  {founder ? (caOf(c.name) ? formatEuro(caOf(c.name)) : "—") : ""}
                </span>

                {/* Téléphone : les abonnés à droite, en chiffre fin */}
                <span className="shrink-0 text-[17px] font-light tabular-nums text-foreground md:hidden">
                  {followersOf(c) > 0 ? fmtCompact(followersOf(c)) : c.followers}
                </span>

                {/* Ordinateur : relance Instagram, « à jour » et statut */}
                <div className="hidden shrink-0 items-center gap-2 md:contents">
                  <div className="flex items-center justify-end gap-2 md:col-start-6">
                    {/* Instagram pas connecté : pastille, et « Copier la relance » pour un fondateur,
                        seulement quand le bouton est ouvert côté créateur (FEATURES.connect.instagram,
                        App Review Meta) : sinon le lien mène à un échec, la pastille reste une info. */}
                    {igARelancer(c) && (
                      <IgRelancePastille nom={c.name} lang={c.lang} etat={c.igEtat === "a_reconnecter" ? "a_reconnecter" : "a_connecter"} founder={founder && FEATURES.connect.instagram} />
                    )}
                    {c.status !== "inactif" &&
                      (c.statsMonth === NOW_MONTH ? (
                        <button
                          type="button"
                          title={`Données à jour · ${MONTH_LABEL} (clique pour annuler)`}
                          onClick={(e) => { e.stopPropagation(); markUpToDate(c, false); }}
                          className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-signal/15 text-signaltext transition-colors hover:bg-signal/25"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          title={`Marquer les données à jour · ${MONTH_LABEL}`}
                          onClick={(e) => { e.stopPropagation(); markUpToDate(c, true); }}
                          aria-label="Marquer à jour"
                          className="grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                      ))}
                    <span className="flex items-center gap-1.5" title={titleCase(label.toLowerCase())}>
                      <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", dot)} />
                      <span className="hidden text-xs font-medium text-muted-foreground md:inline">{titleCase(label.toLowerCase())}</span>
                    </span>
                  </div>
                </div>

                {/* Réordonner (↑↓) + action supprimer. Flèches seulement sur la liste complète :
                    filtrée (recherche, filtre Instagram), move() échangerait avec un créateur masqué
                    (sort_order du media kit et du site changé sans que rien ne bouge à l'écran). */}
                <div className="flex shrink-0 items-center justify-end gap-1 md:col-start-7">
                  {!query.trim() && !pageQ.trim() && igFiltre === "tous" && (() => {
                    const idx = rows.findIndex((r) => r.id === c.id);
                    return (
                      <div className="hidden flex-col sm:flex" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          disabled={idx <= 0}
                          onClick={() => move(c.id, "up")}
                          title="Monter"
                          aria-label="Monter"
                          className="grid h-4 w-6 place-items-center rounded text-faint transition-colors hover:text-foreground disabled:pointer-events-none disabled:opacity-25"
                        >
                          <ChevronUp className="h-3.5 w-3.5" strokeWidth={2.25} />
                        </button>
                        <button
                          type="button"
                          disabled={idx >= rows.length - 1}
                          onClick={() => move(c.id, "down")}
                          title="Descendre"
                          aria-label="Descendre"
                          className="grid h-4 w-6 place-items-center rounded text-faint transition-colors hover:text-foreground disabled:pointer-events-none disabled:opacity-25"
                        >
                          <ChevronDown className="h-3.5 w-3.5" strokeWidth={2.25} />
                        </button>
                      </div>
                    );
                  })()}
                  <ActionMenu
                    items={[
                      ...(c.status !== "inactif"
                        ? [{
                            key: "stats",
                            label: c.statsMonth === NOW_MONTH ? "Annuler « à jour »" : "Marquer à jour",
                            icon: c.statsMonth === NOW_MONTH ? Check : RefreshCw,
                            onClick: () => markUpToDate(c, c.statsMonth !== NOW_MONTH),
                          }]
                        : []),
                      {
                        key: "delete",
                        label: "Supprimer",
                        icon: Trash2,
                        danger: true,
                        onClick: async () => {
                          if (await dbTrash("creators", c.id, titleCase(c.name), c.handle || undefined)) {
                            setRows(rows.filter((r) => r.id !== c.id));
                            toast("Déplacé dans la corbeille");
                          }
                        },
                        confirm: { title: "Supprimer le créateur", message: `Supprimer « ${titleCase(c.name)} » ? Tu pourras annuler depuis la corbeille.` },
                      },
                    ]}
                  />
                </div>
              </div>
            );
          })}
          </div>
        </div>
      )}
      {iphone && rows.length > 0 && (
        <section aria-label="En chiffres" className="lignes mt-3 rounded-[20px] bg-surface">
          <div data-titre className="px-4 pb-2.5 pt-3.5">
            <h2 className="text-[17px] font-medium leading-tight text-foreground">En chiffres</h2>
          </div>
          {kpis.map((k) => (
            <div key={k.label} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2.5">
              <span className="text-[17px] text-foreground">{k.label}</span>
              <span className="shrink-0 text-[17px] tabular-nums text-muted-foreground">{k.value}</span>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
