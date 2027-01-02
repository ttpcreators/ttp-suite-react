import { glisser } from "@/lib/glisser";
import { EmptyState } from "@/components/ui/empty-state";
import { FeuilleA4 } from "@/components/ui/feuille-a4";
import { useIntent } from "@/lib/openIntent";
import { viserObjet } from "@/lib/viser";
import { RetourFiche } from "@/components/mobile/retour-fiche";
import { fmtDay } from "@/lib/dates";
import { supabase } from "@/lib/supabase";
import { cn, titleCase } from "@/lib/utils";
import { useSearch, matchQuery, matchWords } from "@/lib/search";
import { PillSearch } from "@/components/ui/pill-search";
import { useLiveKey } from "@/lib/useLive";
import { AnimatedBadge } from "@/components/ui/be-ui-animated-badge";
import { AddButton, Field, InlineForm, Picker, SelectField } from "@/components/ui/form";
import { FilterPanel } from "@/components/ui/filter-panel";
import { useIsPhone } from "@/lib/iosUi";
import { IconeLigne } from "@/components/ui/icone-ligne";
import { IconeDocument } from "@/components/ui/icone-document";
import { GROUPE_LIGNES, TitreGroupe } from "@/components/ui/ligne-reglage";
import { FilterBar, type FilterOpt } from "@/components/ui/filter-bar";
import { PeriodFilter, periodsFrom, inPeriod } from "@/components/ui/period-filter";
import { isoDay } from "@/lib/dateRange";
import { FileCard, fileFormatOf, type FormatFileProps } from "@/components/ui/file-card-collections";
import { ActionMenu } from "@/components/ui/action-menu";
import { dbInsert, nextOrder } from "@/lib/db";
import { dbTrash } from "@/lib/trash";
import { toastTrashed } from "@/lib/trashUndo";
import { toast } from "@/components/ui/toast";
import { useCreators } from "@/lib/useCreators";
import { CreatorAvatar } from "@/components/ui/creator-avatar";
import { demanderDocument, signable } from "@/lib/docASigner";
import { actionDrive, CarteDrive } from "@/components/voir-drive";
import { useDrive } from "@/lib/driveDb";
import { documentsEmis } from "@/lib/factureFigeeDb";
import { notifyCreator } from "@/lib/push";
import { markActivityRead, useActivityEvents } from "@/lib/useActivityEvents";
import { NewDot } from "@/components/ui/new-dot";
import { getCache, setCache } from "@/lib/viewCache";
import { lienDepose } from "@/lib/contenusRecusDb";
import { lienPartage } from "@/lib/lienPartage";
import { goToTab, openBlankTab, openExternal } from "@/lib/openLater";
import { estPdf, genreFichier, type GenreFichier } from "@/lib/fichierSur";
import { useEffect, useRef, useState } from "react";
import { PencilLine, LayoutGrid, ReceiptText, FileSignature, FileText, Download, Eye, Share2, X, Trash2, BarChart3, ChevronLeft, ChevronRight, Clapperboard, type LucideIcon, Search } from "@/components/icons";
import { PageHeaderRow } from "@/components/ui/page-header";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Overlay } from "@/components/mobile/ios-sheet";
import { CreatorPickerField } from "@/components/ui/creator-picker";
import { LoadingBar, LoadingRows } from "@/components/ui/loading";
import { TitreChamp } from "@/components/ui/titre-champ";

type Row = {
  id: string;
  name: string;
  type: string;
  size: string;
  creator: string;
  path: string;
  created_at: string;
  sort_order: number;
  /** Collab du dépôt d'un créateur fait depuis une mission (SQL 2026-11-27 ; absente avant). */
  collab_id?: string | null;
  /** Facture émise ou avoir (fondateurs) : gardé tel quel, ni signé ni supprimé. */
  emis?: true;
};

type TypeMeta = { label: string; icon: LucideIcon; className: string; tagClassName: string };

const DOC_TYPE_META: Record<string, TypeMeta> = {
  // Photos et vidéos envoyées par un créateur depuis une mission (« Envoyer mon contenu »).
  contenu: { label: "Contenu", icon: Clapperboard, className: "bg-progress-soft text-progress", tagClassName: "bg-progress-soft text-progress" },
  brief: { label: "Brief", icon: PencilLine, className: "bg-info-soft text-info", tagClassName: "bg-info-soft text-info" },
  mediakit: { label: "Media kit", icon: LayoutGrid, className: "bg-progress-soft text-progress", tagClassName: "bg-progress-soft text-progress" },
  facture: { label: "Facture", icon: ReceiptText, className: "bg-ok-soft text-ok", tagClassName: "bg-ok-soft text-ok" },
  stats: { label: "Stats", icon: BarChart3, className: "bg-closed-soft text-closed", tagClassName: "bg-closed-soft text-closed" },
  contract: { label: "Contrat", icon: FileSignature, className: "bg-closed-soft text-closed", tagClassName: "bg-closed-soft text-closed" },
  autre: { label: "Document", icon: FileText, className: "bg-closed-soft text-closed", tagClassName: "bg-closed-soft text-closed" },
};
const metaFor = (type: string): TypeMeta => DOC_TYPE_META[type] ?? DOC_TYPE_META.autre;

// Format d'icône représentatif d'un DOSSIER (type de doc).
const TYPE_FMT: Record<string, FormatFileProps> = {
  contenu: "img",
  stats: "img",
  facture: "pdf",
  mediakit: "pdf",
  brief: "doc",
  contract: "pdf",
  autre: "pdf",
};

/** La couleur de chaque type de document (liste du téléphone). */

const TYPE_OPTIONS = [
  { value: "brief", label: "Brief" },
  { value: "mediakit", label: "Media kit" },
  { value: "facture", label: "Facture" },
  { value: "contract", label: "Contrat" },
  { value: "autre", label: "Document" },
];

function humanSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / 1024 / 1024).toFixed(1)} Mo`;
}
function slug(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9.]+/g, "-").replace(/^-+|-+$/g, "");
}

type FileKind = GenreFichier;

/** Fichier HTML (ex : contrats générés) — repéré à l'extension du chemin de stockage. */
const isHtmlPath = (p: string) => /\.html?$/i.test(p);

/** Media kit ajouté PAR LIEN (Drive, Canva…) : le `path` est une URL http(s),
 *  pas un fichier du bucket → on l'ouvre/partage tel quel, rien à supprimer. */
const isExternalUrl = (p: string) => /^https?:\/\//i.test(p);

/** Tri de la liste (le tri par défaut « Plus récents » remplace l'ordre d'insertion). */
const SORT_OPTIONS: FilterOpt[] = [
  { value: "recent", label: "Plus récents" },
  { value: "ancien", label: "Plus anciens" },
  { value: "nom", label: "Nom A→Z" },
  { value: "type", label: "Type" },
];

/** Lien signé d'un fichier du bucket : ouvert dans le navigateur pour un PDF, une photo ou
 *  un contrat HTML (lu par /document/), téléchargé pour tout le reste (le genre vient du
 *  chemin de stockage, pas du nom affiché). */
async function signedDocUrl(row: Row, ttl: number): Promise<string | null> {
  const lien = await lienDepose(row.path);
  if (lien) return lien;
  const inline = genreFichier(row.path) !== "other";
  const { data, error } = await supabase.storage.from("documents").createSignedUrl(row.path, ttl, inline ? undefined : { download: row.name || true });
  return error || !data?.signedUrl ? null : data.signedUrl;
}

/** Le dossier où un document est rangé. */
const typeDossier = (t: string | null | undefined) => (t && t in DOC_TYPE_META && t !== "autre" ? t : "autre");

export function Documents() {
  const [fiches, setRows] = useState<Row[] | null>(() => getCache<Row[]>("documents"));
  const [emis, setEmis] = useState<Row[]>([]);
  const rows = fiches && [...fiches, ...emis];
  const [error, setError] = useState(false);
  const { query } = useSearch();
  const phone = useIsPhone();
  const [pageQ, setPageQ] = useState("");
  const live = useLiveKey();
  const drive = useDrive();
  const creators = useCreators();
  const photoOf = (name: string) => creators.find((c) => c.name.trim().toLowerCase() === name.trim().toLowerCase())?.photo_url ?? null;
  // Dépôts d'un créateur pas encore vus par l'agence (repère « document », SQL 2026-11-27) :
  // point « nouveau », effacé à l'ouverture ou à l'aperçu du fichier.
  const activity = useActivityEvents("agency");
  const isNew = (r: Row) => activity.keys.has(`document:${r.id}`);

  const [formOpen, setFormOpen] = useState(false);
  const [docType, setDocType] = useState("autre");
  const [docCreator, setDocCreator] = useState("");
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  // `src` : copie locale d'un PDF vérifié (adresse blob: typée PDF), affichée dans l'aperçu.
  const [previewDoc, setPreviewDoc] = useState<{ name: string; url: string; kind: FileKind; html?: string; src?: string } | null>(null);
  const previewSrc = previewDoc?.src;
  useEffect(() => {
    return () => {
      if (previewSrc) URL.revokeObjectURL(previewSrc);
    };
  }, [previewSrc]);
  const [sort, setSort] = useState("recent");
  const [period, setPeriod] = useState("");
  const [openType, setOpenType] = useState<string | null>(null); // dossier ouvert (null = grille)
  const [creatorFilter, setCreatorFilter] = useState(""); // "" = tous les créateurs
  // Notification d'un fichier déposé : son dossier s'ouvre, sur ce fichier.
  const [aVoir, setAVoir] = useState<string | null>(null);
  useIntent("document:voir", (id) => id && setAVoir(id));
  useEffect(() => {
    const d = aVoir ? (fiches ?? []).find((r) => r.id === aVoir) : undefined;
    if (!d) return;
    setAVoir(null);
    setPageQ("");
    setPeriod("");
    setCreatorFilter("");
    setOpenType(typeDossier(d.type));
    viserObjet(d.id);
  }, [aVoir, fiches]);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data, error } = await supabase
        .from("documents")
        .select("id, name, type, size, creator, path, created_at, sort_order")
        .order("sort_order");
      if (!active) return;
      if (error) {
        setError(true);
        setRows([]);
        return;
      }
      const list = (data as Row[]) ?? [];
      setCache("documents", list);
      setRows(list);
    })();
    void documentsEmis().then((l) => {
      if (active) setEmis(l.map((d) => ({ id: d.id, name: d.nom, type: "facture", size: "", creator: d.createur, path: d.chemin, created_at: `${d.jour}T12:00:00`, sort_order: 0, emis: true })));
    });
    return () => {
      active = false;
    };
  }, [live]);

  const submit = async () => {
    if (busy) return; // double clic → pas de double upload
    const file = fileRef.current?.files?.[0];
    if (!file) {
      toast("Choisis un fichier");
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      toast("Fichier trop lourd (max 25 Mo)");
      return;
    }
    setBusy(true);
    const path = `${Date.now()}-${slug(file.name) || "doc"}`;
    const up = await supabase.storage.from("documents").upload(path, file, { upsert: false, contentType: file.type || undefined });
    if (up.error) {
      setBusy(false);
      toast("Échec de l'upload, réessaie");
      return;
    }
    const row = {
      name: file.name,
      type: docType,
      size: humanSize(file.size),
      creator: docCreator || "",
      path,
      sort_order: nextOrder(fiches ?? []),
    };
    const created = await dbInsert("documents", row);
    setBusy(false);
    if (!created) {
      // Fiche non créée : on retire le fichier envoyé pour ne pas laisser d'orphelin.
      const { error: rmErr } = await supabase.storage.from("documents").remove([path]);
      if (rmErr) console.warn("[documents] nettoyage fichier orphelin", path, rmErr.message);
      toast("Échec de l'enregistrement, réessaie");
      return;
    }
    setRows([created as unknown as Row, ...(fiches ?? [])]);
    // Push au créateur concerné (s'il a activé les notifs sur son téléphone).
    if (docCreator) notifyCreator("document", docCreator, file.name, (created as { id: string }).id);
    toast("Document ajouté ✓");
    setFormOpen(false);
    setDocType("autre");
    setDocCreator("");
    setFileName("");
    if (fileRef.current) fileRef.current.value = "";
  };

  const openDoc = async (row: Row) => {
    if (!row.path) {
      toast("Fichier indisponible");
      return;
    }
    if (!row.emis) void markActivityRead("document", row.id);
    if (isExternalUrl(row.path)) {
      openExternal(row.path);
      return;
    }
    // On pré-ouvre l'onglet DANS le geste utilisateur (sinon le popup est bloqué
    // après l'await, surtout sur iPhone), sans lien vers l'app. Un contrat .html passe
    // par la page de lecture (goToTab).
    const w = openBlankTab();
    const url = await signedDocUrl(row, 3600);
    if (!url) {
      w?.close();
      toast("Lien indisponible");
      return;
    }
    goToTab(w, url);
  };

  const preview = async (row: Row) => {
    if (!row.path) {
      toast("Fichier indisponible");
      return;
    }
    if (!row.emis) void markActivityRead("document", row.id);
    if (isExternalUrl(row.path)) {
      // Lien externe (Drive, Canva…) : souvent non intégrable en iframe → carte « Ouvrir ».
      setPreviewDoc({ name: row.name, url: row.path, kind: "other" });
      return;
    }
    const kind = genreFichier(row.path);
    const signed = await signedDocUrl(row, 3600);
    if (!signed) {
      toast("Aperçu indisponible");
      return;
    }
    // HTML : on récupère le contenu et on l'affiche via `srcDoc` (rendu correct, quel
    // que soit le content-type servi par Supabase), dans un cadre sans script.
    if (isHtmlPath(row.path)) {
      try {
        const res = await fetch(signed);
        const html = await res.text();
        setPreviewDoc({ name: row.name, url: signed, kind: "html", html });
        return;
      } catch {
        /* repli : lien d'ouverture */
      }
    }
    // PDF : le fichier est relu et affiché seulement si c'est vraiment un PDF, depuis une
    // copie locale typée PDF ; sinon, pas d'aperçu (lien de téléchargement).
    if (kind === "pdf") {
      try {
        const res = await fetch(signed);
        const octets = res.ok ? new Uint8Array(await res.arrayBuffer()) : new Uint8Array();
        if (estPdf(octets)) {
          const src = URL.createObjectURL(new Blob([octets], { type: "application/pdf" }));
          setPreviewDoc({ name: row.name, url: signed, kind: "pdf", src });
          return;
        }
      } catch {
        /* repli : lien de téléchargement */
      }
      const { data } = await supabase.storage.from("documents").createSignedUrl(row.path, 3600, { download: row.name || true });
      setPreviewDoc({ name: row.name, url: data?.signedUrl ?? signed, kind: "other" });
      return;
    }
    setPreviewDoc({ name: row.name, url: signed, kind: kind === "html" ? "other" : kind });
  };

  // Le fichier signé est rangé à côté, au même type et chez le même créateur ; l'original reste.
  const signer = (row: Row) =>
    demanderDocument({
      quoi: "signer",
      doc: {
        nom: `${row.name}${/\.[a-z0-9]{3,4}$/i.test(row.name) ? "" : (/\.[a-z0-9]{3,4}$/i.exec(row.path)?.[0] ?? "")}`,
        type: row.type || "autre",
        createur: row.creator,
        lire: async () => {
          const { data, error } = await supabase.storage.from("documents").download(row.path);
          if (error || !data) throw error ?? new Error("vide");
          return data;
        },
      },
    });

  const share = async (row: Row) => {
    if (!row.path) {
      toast("Fichier indisponible");
      return;
    }
    // Contenu rendu par lien : on partage ce lien, pas la note interne qui le porte.
    const depose = await lienDepose(row.path);
    const external = !!depose || isExternalUrl(row.path);
    let url = depose ?? row.path;
    if (!external) {
      // Lien signé de 7 jours, à partager
      const lien = await lienPartage(row.path, row.name);
      if (!lien) {
        toast("Lien de partage indisponible");
        return;
      }
      url = lien;
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: row.name, url });
        return;
      } catch {
        /* annulé → on retombe sur le presse-papiers */
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast(external ? "Lien copié ✓" : "Lien copié (valable 7 j) ✓");
    } catch {
      window.prompt("Copie ce lien de partage :", url);
    }
  };

  // Toute suppression passe par la Corbeille (audit du 2 nov., n° 57) : le fichier stocké est
  // gardé, pour qu'une restauration retrouve le document entier.
  const del = async (row: Row) => {
    if (!(await dbTrash("documents", row.id, row.name))) {
      toast("Erreur, réessaie");
      return;
    }
    setRows((prev) => (prev ?? []).filter((r) => r.id !== row.id));
    toastTrashed("documents", row.id, () => setRows((prev) => [row, ...(prev ?? []).filter((r) => r.id !== row.id)]));
  };

  const formatDate = (value: string) => {
    return fmtDay(value) || value;
  };

  // Horodatage sûr : un created_at illisible ne doit pas casser le tri (→ 0, en fin de liste).
  const timeOf = (r: Row) => {
    const t = new Date(r.created_at).getTime();
    return Number.isNaN(t) ? 0 : t;
  };
  // `.filter()` renvoie un nouveau tableau → le `.sort()` ne mute jamais `rows`.
  // created_at est un horodatage UTC : on filtre sur le jour LOCAL (celui affiché), pas le jour UTC.
  const localDay = (r: Row) => {
    const d = new Date(r.created_at);
    return Number.isNaN(d.getTime()) ? r.created_at : isoDay(d);
  };
  const periods = periodsFrom((rows ?? []).map(localDay));
  const filtered = (rows ?? [])
    .filter((row) => matchQuery(query, row.name, row.type, row.creator) && matchWords(pageQ, row.name, row.type, row.creator) && inPeriod(localDay(row), period) && (!creatorFilter || (row.creator ?? "") === creatorFilter))
    .sort((a, b) => {
      if (sort === "ancien") return timeOf(a) - timeOf(b);
      if (sort === "nom") return (a.name || "").localeCompare(b.name || "", "fr", { sensitivity: "base" });
      if (sort === "type") return (a.type || "").localeCompare(b.type || "", "fr") || timeOf(b) - timeOf(a);
      return timeOf(b) - timeOf(a); // "recent" (défaut) : plus récents d'abord
    });

  // Créateurs ayant au moins un document (pour le sélecteur « par créateur »).
  const docCreators = [...new Set(((rows ?? []).map((r) => r.creator).filter(Boolean) as string[]))].sort((a, b) => a.localeCompare(b, "fr"));

  // Dossiers « portails » par type — pour ne pas se noyer dans la masse.
  const TYPE_ORDER = ["contenu", "stats", "facture", "contract", "mediakit", "brief", "autre"];
  const normType = typeDossier;
  const typeCount: Record<string, number> = {};
  const newCount: Record<string, number> = {};
  for (const r of filtered) {
    typeCount[normType(r.type)] = (typeCount[normType(r.type)] ?? 0) + 1;
    if (isNew(r)) newCount[normType(r.type)] = (newCount[normType(r.type)] ?? 0) + 1;
  }
  const folders = TYPE_ORDER.filter((t) => (typeCount[t] ?? 0) > 0);

  // Carte document réutilisable (liste plate en recherche + dans un dossier).
  const docCard = (row: Row) => {
    const meta = metaFor(row.type);
    const menu = (
      <ActionMenu
        items={[
          ...(row.path
            ? [
                { key: "preview", label: "Prévisualiser", icon: Eye, onClick: () => preview(row) },
                ...(!row.emis && signable(row.path) && !isExternalUrl(row.path) ? [{ key: "sign", label: "Signer", icon: FileSignature, onClick: () => signer(row) }] : []),
                { key: "share", label: "Partager le lien", icon: Share2, onClick: () => share(row) },
                { key: "download", label: "Télécharger", icon: Download, onClick: () => openDoc(row) },
                ...actionDrive(drive.lien(row.path)),
              ]
            : []),
          ...(row.emis ? [] : [{ key: "delete", label: "Supprimer", icon: Trash2, danger: true, onClick: () => void del(row) }]),
        ]}
      />
    );
    if (phone) {
      return (
        <li key={row.id} data-objet={row.id} className="flex min-h-[64px] items-center gap-3.5 py-2 pl-4 pr-2">
          <button type="button" onClick={() => openDoc(row)} className="flex min-w-0 flex-1 items-center gap-3.5 py-1 text-left">
            {row.creator
              ? <CreatorAvatar name={row.creator} photoUrl={photoOf(row.creator)} alt="" className="h-[42px] w-[42px] shrink-0 rounded-[12px] text-[14px]" />
              : <IconeDocument type={normType(row.type)} className="w-[42px]" />}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-titre text-foreground">
                {isNew(row) && <NewDot label="Envoyé par le créateur, pas encore vu" className="mr-1.5 align-middle" />}
                {row.name}
              </span>
              <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">{[!openType && meta.label, row.creator && titleCase(row.creator), formatDate(row.created_at)].filter(Boolean).join(" · ")}</span>
            </span>
          </button>
          {menu}
        </li>
      );
    }
    const details = [row.size, formatDate(row.created_at)].filter(Boolean).join(" · ");
    return (
      <li key={row.id} data-objet={row.id} className="flex items-center gap-4 rounded-[24px] bg-surface px-4 py-3 transition-colors hover:bg-rowhover">
        <div className="relative shrink-0 self-center pr-1">
          <FileCard formatFile={fileFormatOf(row.path && !/\.[a-z0-9]{2,5}$/i.test(row.name) ? row.path : row.name, row.type)} />
          {/* Photo du créateur en petit rond sur le coin du fichier : on repère d'un coup d'œil à qui il est. */}
          {row.creator && (
            <CreatorAvatar name={row.creator} photoUrl={photoOf(row.creator)} alt="" className="absolute -bottom-1 -left-1.5 z-10 h-7 w-7 rounded-full text-[9px] ring-2 ring-surface" />
          )}
        </div>
        <button type="button" onClick={() => openDoc(row)} className="min-w-0 flex-1 text-left" title="Ouvrir / télécharger">
          <div className="truncate text-[13px] font-titre text-foreground hover:underline max-md:line-clamp-2 max-md:whitespace-normal max-md:leading-snug">
            {isNew(row) && <NewDot label="Envoyé par le créateur, pas encore vu" className="mr-1.5 align-middle" />}
            {row.name}
          </div>
          <div className="mt-0.5 truncate text-[10px] text-faint">{details}</div>
        </button>
        {row.creator ? (
          <span className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-rowhover py-1 pl-1 pr-2.5 text-[10px] font-medium text-muted-foreground sm:inline-flex">
            <CreatorAvatar name={row.creator} photoUrl={photoOf(row.creator)} alt="" className="h-4 w-4 rounded-full text-[7px]" />
            {titleCase(row.creator)}
          </span>
        ) : null}
        {/* Dans un dossier, son titre dit déjà le type. */}
        {!openType && <span className={cn("shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-medium", meta.tagClassName)}>{meta.label}</span>}
        {menu}
      </li>
    );
  };

  return (
    <div>
      <PageHeaderRow>
        <div className="text-sm text-muted-foreground iphone:hidden">
          {rows === null ? <LoadingBar className="inline-block h-3 w-24 align-middle" /> : `${rows.length} document${rows.length > 1 ? "s" : ""}`}
        </div>
        <AddButton label="Document" onClick={() => setFormOpen(true)} />
      </PageHeaderRow>

      <InlineForm open={formOpen} title="Ajouter un document" onClose={() => setFormOpen(false)} onSubmit={submit} submitLabel={busy ? "Envoi…" : "Téléverser"}>
        <label className="flex min-w-[220px] flex-1 flex-col gap-1.5">
          <span className="text-[11px] font-medium text-muted-foreground"><TitreChamp>Fichier</TitreChamp></span>
          <input
            ref={fileRef}
            type="file"
            onChange={() => setFileName(fileRef.current?.files?.[0]?.name ?? "")}
            className="w-full rounded-md border border-border bg-surface px-3 py-2 text-xs text-foreground outline-none file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-[11px] file:font-semibold file:text-primary-foreground hover:file:opacity-90"
          />
          {fileName && <span className="truncate text-[10px] text-faint">{fileName}</span>}
        </label>
        <SelectField label="Type" value={docType} onChange={setDocType} options={TYPE_OPTIONS} />
        <CreatorPickerField label="Créateur" value={docCreator} onChange={setDocCreator} creators={creators} />
      </InlineForm>

      {/* Téléphone : la recherche, et tout le reste derrière « Filtres », en haut à côté du titre. */}
      {phone && (rows === null || rows.length > 1) && (
        <>
          <PillSearch className="mb-4" value={pageQ} onChange={setPageQ} placeholder="Rechercher" />
          <FilterPanel
            activeCount={(creatorFilter ? 1 : 0) + (period ? 1 : 0)}
            onClear={() => { setCreatorFilter(""); setPeriod(""); }}
            groups={[{ id: "tri", label: "Trier par", value: sort, onChange: setSort, options: SORT_OPTIONS }]}
            extra={
              <>
                {docCreators.length > 0 && (
                  <Field label="Créateur" forme="ligne">
                    <Picker ariaLabel="Filtrer par créateur" value={creatorFilter} onChange={setCreatorFilter} options={[{ value: "", label: "Tous" }, ...docCreators.map((c) => ({ value: c, label: titleCase(c), img: photoOf(c) }))]} />
                  </Field>
                )}
                {periods.length > 0 && <Field label="Période" forme="ligne"><PeriodFilter value={period} onChange={setPeriod} periods={periods} /></Field>}
              </>
            }
          />
        </>
      )}
      {!phone && rows !== null && rows.length > 1 && (
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
          <div className="flex min-w-0 items-center gap-2 sm:flex-[1_0_auto]">
            <PillSearch className="max-sm:min-w-0" size="md" value={pageQ} onChange={setPageQ} placeholder="Rechercher…" />
            <FilterBar className="shrink-0" value={sort} options={SORT_OPTIONS} onChange={setSort} placeholder="Trier" nowrap />
          </div>
          {/* Mobile : les deux filtres côte à côte, même largeur ; ≥ sm : à droite. */}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            {docCreators.length > 0 && (
              <Select value={creatorFilter} onValueChange={setCreatorFilter}>
                <SelectTrigger className="h-10 w-full min-w-0 rounded-xl bg-surface sm:w-auto sm:min-w-[200px]" placeholder="Tous les créateurs" />
                <SelectContent>
                  <SelectItem index={0} value="">Tous les créateurs</SelectItem>
                  {docCreators.map((c, i) => (
                    <SelectItem key={c} index={i + 1} value={c} img={photoOf(c)}>{titleCase(c)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {periods.length > 0 && <PeriodFilter value={period} onChange={setPeriod} periods={periods} className="w-full sm:w-auto" />}
          </div>
        </div>
      )}

      <div>
        {rows === null ? (
          <LoadingRows label="Chargement" />
        ) : error ? (
          <div className="rounded-[24px] bg-surface px-4 py-3">
            <AnimatedBadge status="danger" size="sm">Erreur de chargement</AnimatedBadge>
          </div>
        ) : rows.length === 0 ? (
          <EmptyState icon={FileText} title="Aucun document" text="Touche « + » pour ajouter le premier." />
        ) : query.trim() && filtered.length === 0 ? (
          <EmptyState icon={Search} title={`Aucun résultat pour « ${query} »`} />
        ) : !query.trim() && filtered.length === 0 ? (
          /* Période / Créateur ne laissent aucun document */
          <EmptyState icon={Search} title="Aucun document pour ces filtres" />
        ) : query.trim() ? (
          /* Recherche : liste plate transversale */
          <ul className={phone ? cn(GROUPE_LIGNES, "iphone:[--retrait:72px]") : "flex flex-col gap-2.5"}>{filtered.map(docCard)}</ul>
        ) : openType ? (
          /* Dossier ouvert */
          <div>
            <RetourFiche label="Tous les dossiers" onClick={() => setOpenType(null)}><button
              type="button"
              onClick={() => setOpenType(null)}
              className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Tous les dossiers
            </button></RetourFiche>
            {phone && <TitreGroupe>{metaFor(openType).label}</TitreGroupe>}
            <div className="mb-3 flex items-center gap-3 text-sm font-titre text-foreground max-md:hidden">
              <FileCard formatFile={TYPE_FMT[openType] ?? "doc"} />
              <span>{metaFor(openType).label} <span className="font-normal text-faint">· {typeCount[openType] ?? 0}</span></span>
            </div>
            <ul className={phone ? cn(GROUPE_LIGNES, "mt-2.5 iphone:[--retrait:72px]") : "flex flex-col gap-2.5"}>{filtered.filter((r) => normType(r.type) === openType).map(docCard)}</ul>
          </div>
        ) : phone ? (
          /* Téléphone : une seule liste, comme dans Fichiers. */
          <div className="flex flex-col gap-[14px]">
            <div className="lignes iphone:[--retrait:60px] overflow-hidden rounded-[20px] border border-border bg-surface shadow-card">
              {folders.map((t) => {
                const M = metaFor(t);
                const n = typeCount[t];
                return (
                  <button key={t} type="button" onClick={() => glisser("avant", () => setOpenType(t))} data-haptic="nav" className="flex min-h-[56px] w-full items-center gap-3.5 px-4 py-2 text-left">
                    <IconeLigne icon={M.icon} />
                    <span className="min-w-0 flex-1 truncate text-[15px] font-titre text-foreground">
                      {newCount[t] ? <NewDot label="Du nouveau d'un créateur" className="mr-1.5 align-middle" /> : null}
                      {M.label}
                    </span>
                    <span className="shrink-0 text-[13px] tabular-nums text-muted-foreground">{n}</span>
                    <ChevronRight aria-hidden className="h-[18px] w-[18px] shrink-0 text-faint" />
                  </button>
                );
              })}
            </div>
            <CarteDrive dossier={drive.dossier} />
          </div>
        ) : (
          /* Grille de dossiers par type (« portails ») */
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {folders.map((t) => {
              const M = metaFor(t);
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => glisser("avant", () => setOpenType(t))}
                  className="flex items-center gap-4 rounded-[24px] bg-surface p-4 text-left transition-colors hover:bg-rowhover"
                >
                  <div className="shrink-0 pr-1"><FileCard formatFile={TYPE_FMT[t] ?? "doc"} /></div>
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-titre text-foreground">
                      {newCount[t] ? <NewDot label="Du nouveau d'un créateur" className="mr-1.5 align-middle" /> : null}
                      {M.label}
                    </div>
                    <div className="text-[11px] text-faint">
                      {typeCount[t]} document{typeCount[t] > 1 ? "s" : ""}
                      {newCount[t] ? ` · ${newCount[t]} nouveau${newCount[t] > 1 ? "x" : ""}` : ""}
                    </div>
                  </div>
                </button>
              );
            })}
            <CarteDrive dossier={drive.dossier} />
          </div>
        )}
      </div>

      {previewDoc && (
        <Overlay className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClose={() => setPreviewDoc(null)}>
          <div
            className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
              <span className="truncate text-[13px] font-titre text-foreground">{previewDoc.name}</span>
              <div className="flex shrink-0 items-center gap-1">
                {previewDoc.kind === "html" ? (
                  <button
                    type="button"
                    onClick={() => goToTab(null, previewDoc.url)}
                    className="grid h-8 w-8 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground"
                    title="Ouvrir dans un onglet"
                  >
                    <Download className="h-4 w-4" />
                  </button>
                ) : (
                  <a
                    href={previewDoc.url}
                    target="_blank"
                    rel="noreferrer"
                    className="grid h-8 w-8 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground"
                    title="Ouvrir dans un onglet"
                  >
                    <Download className="h-4 w-4" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="grid h-8 w-8 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground"
                  title="Fermer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-panel p-3">
              {previewDoc.kind === "image" ? (
                <img src={previewDoc.url} alt={previewDoc.name} className="max-h-[74vh] w-auto rounded-lg object-contain" />
              ) : previewDoc.kind === "pdf" ? (
                <iframe title={previewDoc.name} src={previewDoc.src} className="h-[74vh] w-full rounded-lg bg-white" />
              ) : previewDoc.kind === "html" ? (
                <FeuilleA4 title={previewDoc.name} html={previewDoc.html ?? ""} sandbox="" className="h-[74vh] rounded-lg" />
              ) : (
                <div className="flex flex-col items-center gap-3 py-10 text-center">
                  <FileText className="h-10 w-10 text-faint" />
                  <p className="max-w-xs text-sm text-muted-foreground">
                    Aperçu non disponible pour ce type de fichier.
                  </p>
                  <a
                    href={previewDoc.url}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-full bg-primary px-4 py-2 text-[12px] font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                  >
                    Ouvrir le fichier
                  </a>
                </div>
              )}
            </div>
          </div>
        </Overlay>
      )}
    </div>
  );
}
