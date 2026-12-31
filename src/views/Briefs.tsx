import { viserObjet } from "@/lib/viser";
import { SwipeRow } from "@/components/mobile/swipe-row";
import { useStickyState } from "@/lib/useStickyState";
import { supabase } from "@/lib/supabase";
import { useSearch, matchQuery } from "@/lib/search";
import { markActivityRead, useActivityEvents } from "@/lib/useActivityEvents";
import { NewDot } from "@/components/ui/new-dot";
import { cn, titleCase } from "@/lib/utils";
import { TONE_PILL } from "@/lib/statusTone";
import { TtpPerson } from "@/components/icons/ttp-icons";
import { EnvoyerDocument, type ChoixEnvoi } from "@/components/envoyer-document";
import { mailBrief } from "@/lib/envois";
import { brandContactEmail } from "@/lib/docMailDb";
import { Building2, Send, CalendarClock, Pencil, X, Columns3, List as ListIcon, Trash2, FileDown, Paperclip, FileText, ChevronRight, Search } from "@/components/icons";
import { FilterPanel, type FilterGroup } from "@/components/ui/filter-panel";
import { Tabs } from "@/components/ui/animated-tabs";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { dbInsert, dbUpdate, nextOrder } from "@/lib/db";
import { dbTrash } from "@/lib/trash";
import { printHtml } from "@/lib/printPdf";
import { briefCreateurPdf, briefMarquePdf, PHOTO_BRIEF } from "@/lib/briefCreateurPdf";
import { photoDocument } from "@/lib/photoDocument";
import { langOf, loadLang, translate } from "@/lib/i18n";
import { toast } from "@/components/ui/toast";
import { toastTrashed } from "@/lib/trashUndo";
import { AddButton, InlineForm, TextField, AutoGrowTextField, SelectField, Picker, Field } from "@/components/ui/form";
import { RetourFiche } from "@/components/mobile/retour-fiche";
import { ActionsFiche } from "@/components/ui/actions-fiche";
import { LogoMarque } from "@/components/ui/logo-marque";
import { TexteRepliable } from "@/components/ui/texte-repliable";
import { glisser } from "@/lib/glisser";
import { useEdgeSwipeBack } from "@/lib/useEdgeSwipeBack";
import { useIosPhone } from "@/components/mobile/ios-sheet";
import { estMiseEnPageIphone } from "@/lib/appNative";
import { Groupe } from "@/components/ui/feuille-contexte";
import { ActionMenu } from "@/components/ui/action-menu";
import { PLEINE, StatusSelect, type StatusOption } from "@/components/ui/status-select";
import { useCreators } from "@/lib/useCreators";
import { BriefResumeLignes, BriefResumeView, ResumeClaudeButton, useBriefResumeClaude } from "@/components/brief-resume";
import { hasResume, listToText, parseResume, RESUME_BLOCKS, textToList, type BriefResume, type ResumeKey } from "@/lib/briefResume";
import { useLiveKey } from "@/lib/useLive";
import { toISODate, todayISO, fmtDayAny } from "@/lib/dates";
import { HelpTip } from "@/components/ui/help-tip";
import { getCache, setCache } from "@/lib/viewCache";
import { openLater } from "@/lib/openLater";
import { notifyCreator, notifyCreatorsChange } from "@/lib/push";
import { PageHeaderRow } from "@/components/ui/page-header";
import { CreatorPickerField } from "@/components/ui/creator-picker";
import { useBlockedCreators } from "@/lib/useExclusivites";
import { CollabField, ObjectCollabLink, linkNewToCollab, useCollabsLite } from "@/components/collab-links";
import { TitreChamp } from "@/components/ui/titre-champ";
import { guessCollabId } from "@/lib/collabLinks";
import { briefDealKind } from "@/lib/dealKind";
import { DealBadge } from "@/components/ui/deal-badge";
import { useIntent } from "@/lib/openIntent";
import { colKey, filled, sortByAction } from "@/lib/briefStatus";
import { LoadingBar, LoadingRows } from "@/components/ui/loading";
import { EmptyState } from "@/components/ui/empty-state";

type Row = {
  id: string;
  brand: string;
  creator: string;
  deliverables: string;
  due: string;
  status: string;
  budget: string;
  objectif: string;
  /** Script / consignes en texte libre (écrit par l'agence ou la créatrice) —
   *  c'est le corps du document PDF envoyé à la marque. Colonne `consignes` en base. */
  consignes: string;
  sort_order: number;
  /** PDF joint (facultatif) : uploadé dans le bucket documents, aussi inséré comme
   *  ligne `documents` (type brief) → visible dans Docs + le portail créateur. */
  pdf?: { name: string; path: string; docId?: string } | null;
  /** Résumé pour le créateur (4 listes), écrit par Claude ou par l'agence. */
  resume?: BriefResume | null;
};
const BRIEF_COLS = "id, brand, creator, deliverables, due, status, budget, objectif, consignes, sort_order, pdf";
const RESUME_EMPTY: Record<ResumeKey, string> = { faire: "", eviter: "", livrables: "", mentions: "" };
const STATUS_OPTS: StatusOption[] = [
  { value: "attente", label: "En attente", dot: "bg-wait" },
  { value: "valider", label: "À valider", dot: "bg-info" },
  { value: "cours", label: "En cours", dot: "bg-progress" },
  { value: "terminé", label: "Terminé", dot: "bg-ok" },
];

const ficheDe = async (creator: string) =>
  ((await supabase.from("creators").select("lang,photo_url").eq("name", creator).maybeSingle()).data as { lang?: unknown; photo_url?: string | null } | null) ?? null;

/** Le brief remis à la marque : même document que celui du créateur, dit pour elle (`briefMarquePdf`). */
async function htmlMarque(row: Row): Promise<string> {
  const fiche = row.creator ? await ficheDe(row.creator) : null;
  return briefMarquePdf(row, titleCase(row.creator ?? ""), { photo: await photoDocument(fiche?.photo_url, ...PHOTO_BRIEF) });
}
const pdfMarque = async (row: Row) => printHtml(await htmlMarque(row));

/** Le brief tel que le créateur le reçoit, dans sa langue. */
async function htmlCreateur(row: Row): Promise<string> {
  const fiche = await ficheDe(row.creator);
  const lang = langOf(fiche?.lang);
  const [photo] = await Promise.all([photoDocument(fiche?.photo_url, ...PHOTO_BRIEF), loadLang(lang)]);
  return briefCreateurPdf(row, titleCase(row.creator), (fr, vars) => translate(lang, fr, vars), lang, { photo });
}
const pdfCreateur = async (row: Row) => printHtml(await htmlCreateur(row));

const enFichier = async (html: Promise<string>) => (await import("@/lib/htmlPdf")).htmlToPdfAttachment(await html);
/** « Envoyer » un brief : au créateur dans sa langue, ou à la marque. Le lien dit s'il est bien reçu (page « Envois »). */
function choixEnvoi(row: Row): ChoixEnvoi[] {
  const createur = titleCase(filled(row.creator)), marque = filled(row.brand);
  const doc = { type: "brief" as const, titre: `Brief ${marque}${createur ? ` × ${createur}` : ""}`, marque: marque || null, createur: createur || null, objet_id: row.id };
  return [
    ...(createur ? [{
      key: "createur", label: "Au créateur", icon: TtpPerson, doc: { ...doc, vers: "createur" as const, nom_attendu: createur.split(" ")[0] },
      pdf: () => enFichier(htmlCreateur(row)),
      mail: async () => {
        const { data } = await supabase.from("creators").select("email,email_pro,lang").eq("name", row.creator).maybeSingle();
        const c = data as { email?: string | null; email_pro?: string | null; lang?: unknown } | null;
        const langue = langOf(c?.lang);
        return { to: (c?.email || c?.email_pro || "").trim(), langue, ...mailBrief("createur", marque, createur, langue === "en"), box: "talent" as const };
      },
    }] : []),
    {
      key: "marque", label: "À la marque", icon: Building2, doc: { ...doc, vers: "marque" as const },
      pdf: () => enFichier(htmlMarque(row)),
      mail: async () => {
        const to = await brandContactEmail([marque]);
        return { to, ...mailBrief("marque", marque, createur), box: "partnerships" as const, ...(to ? { toNote: "Adresse prise dans Contacts : vérifie-la avant d'envoyer." } : {}) };
      },
    },
  ];
}

export function Briefs() {
  const iosPhone = useIosPhone();
  const haut = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState<Row[] | null>(() => getCache<Row[]>("briefs"));
  // Repères « nouveau » : briefs modifiés par un créateur (activity_events).
  const activity = useActivityEvents("agency");
  const [error, setError] = useState(false);
  const { query } = useSearch();
  const creators = useCreators();
  const live = useLiveKey();

  const [view, setView] = useStickyState("briefs:vue", ["board", "list"] as const, "list");
  const [statusFilter, setStatusFilter] = useStickyState<string>("briefs:statut", ["__all__", ...STATUS_OPTS.map((o) => o.value)], "__all__");
  // Section « Terminés » de la liste : repliée par défaut, choix gardé sur l'appareil.
  const [doneOpen, setDoneOpen] = useStickyState<"0" | "1">("briefs:termines", ["0", "1"], "0");
  const [creatorFilter, setCreatorFilter] = useState<string>("");
  // Liste : le brief ouvert sous sa ligne.
  const [openId, setOpenId] = useState<string | null>(null);
  useEdgeSwipeBack(haut, iosPhone && openId ? () => setOpenId(null) : null, iosPhone);
  const [formOpen, setFormOpen] = useState(false);
  const [aEnvoyer, setAEnvoyer] = useState<Row | null>(null);
  const [brand, setBrand] = useState("");
  const [creator, setCreator] = useState("");
  const [deliverables, setDeliverables] = useState("");
  const [due, setDue] = useState("");
  const [budget, setBudget] = useState("");
  const [objectif, setObjectif] = useState("");
  const [script, setScript] = useState("");
  const [status, setStatus] = useState("attente");

  const [editId, setEditId] = useState<string | null>(null);
  const [editBrand, setEditBrand] = useState("");
  // Créateurs en exclusivité avec un concurrent de la marque saisie : signalés, jamais en tête.
  const blockedNew = useBlockedCreators(brand);
  const blockedEdit = useBlockedCreators(editBrand);
  const [editDeliverables, setEditDeliverables] = useState("");
  const [editDue, setEditDue] = useState("");
  const [editObjectif, setEditObjectif] = useState("");
  const [editScript, setEditScript] = useState("");
  const [editBudget, setEditBudget] = useState("");
  const [editCreator, setEditCreator] = useState("");
  const [editResume, setEditResume] = useState<Record<ResumeKey, string>>(RESUME_EMPTY);

  useEffect(() => {
    let active = true;
    (async () => {
      // Colonne `resume` absente (SQL pas encore lancé) : on recharge sans elle.
      const load = (cols: string) => supabase.from("briefs").select(cols).order("sort_order");
      let { data, error } = await load(`${BRIEF_COLS}, resume`);
      if (error && /resume/i.test(error.message)) ({ data, error } = await load(BRIEF_COLS));
      if (!active) return;
      if (error) {
        // Rafraîchissement raté : on garde les briefs déjà affichés (l'erreur ne
        // s'affiche que s'il n'y a rien à montrer).
        setError(true);
        setRows((prev) => prev ?? []);
        return;
      }
      const list = ((data as unknown as Row[]) ?? []).map((r) => ({ ...r, resume: parseResume(r.resume) }));
      setError(false);
      setCache("briefs", list);
      setRows(list);
    })();
    return () => {
      active = false;
    };
  }, [live]);

  const [collabId, setCollabId] = useState(""); // formulaire : collab à relier (après le SQL collab_id)
  // Collab choisie à la main (ou venue de « Créer le brief ») : on ne la devine plus.
  const collabTouched = useRef(false);
  const collabsLite = useCollabsLite();
  // Marque + créateur saisis : la collab est choisie toute seule quand UNE SEULE correspond.
  useEffect(() => {
    if (!formOpen || collabTouched.current) return;
    setCollabId(brand.trim() && creator ? guessCollabId("briefs", { brand: brand.trim(), creator }, collabsLite) ?? "" : "");
  }, [formOpen, brand, creator, collabsLite]);
  // Gifting ou rémunéré : budget du brief, sinon cachet de LA collab qui lui correspond.
  const briefKind = (row: Row) => {
    const cid = guessCollabId("briefs", row as unknown as Record<string, unknown>, collabsLite);
    return briefDealKind(row.budget, cid ? collabsLite.find((c) => c.id === cid)?.cachet : null);
  };
  const pickCollab = (v: string) => {
    collabTouched.current = true;
    setCollabId(v);
    const c = v ? collabsLite.find((x) => x.id === v) : undefined;
    if (c && !brand.trim()) setBrand(c.brand);
  };
  // « Créer le brief » depuis la fiche d'une collab : formulaire prérempli et relié.
  useIntent("brief:new", (data) => {
    let d: { collabId?: string; brand?: string; creator?: string } = {};
    try {
      d = data ? JSON.parse(data) : {};
    } catch {
      d = {};
    }
    collabTouched.current = !!d.collabId;
    setBrand(d.brand ?? "");
    setCreator(d.creator ?? "");
    setCollabId(d.collabId ?? "");
    setFormOpen(true);
  });
  const submit = async () => {
    if (!brand.trim()) {
      toast("Renseigne la marque");
      return;
    }
    const row = {
      brand: brand.trim(),
      creator: creator || "",
      who: creator || "",
      deliverables,
      due: due || "—",
      status,
      tone: "cyan",
      consignes: script.trim(),
      budget: budget || "—",
      objectif: objectif.trim() || "—",
      sort_order: nextOrder(rows ?? []),
    };
    const created = await dbInsert("briefs", row);
    if (!created) {
      toast("Erreur, réessaie");
      return;
    }
    setRows([created as unknown as Row, ...(rows ?? [])]);
    void linkNewToCollab("briefs", (created as { id: string }).id, collabId);
    setCollabId("");
    collabTouched.current = false;
    if (creator) notifyCreator("brief", creator, brand.trim(), (created as { id: string }).id); // push au créateur (s'il a activé les notifs)
    toast("Brief ajouté ✓");
    setFormOpen(false);
    setBrand("");
    setCreator("");
    setDeliverables("");
    setDue("");
    setBudget("");
    setObjectif("");
    setScript("");
    setStatus("attente");
  };

  // Le brief tel qu'il était à l'ouverture du formulaire : sert à n'écrire que ce que
  // l'agence a vraiment changé (résumé de Claude ou script du créateur arrivés entre-temps).
  const editBase = useRef<Row | null>(null);
  const startEdit = (row: Row) => {
    editBase.current = row;
    setEditId(row.id);
    setEditBrand(row.brand);
    setEditDeliverables(row.deliverables === "—" ? "" : row.deliverables);
    setEditDue(toISODate(row.due));
    setEditObjectif(row.objectif === "—" ? "" : row.objectif);
    setEditScript(row.consignes ?? "");
    setEditBudget(row.budget === "—" ? "" : row.budget ?? "");
    setEditCreator(row.creator ?? "");
    setEditResume({ faire: listToText(row.resume?.faire), eviter: listToText(row.resume?.eviter), livrables: listToText(row.resume?.livrables), mentions: listToText(row.resume?.mentions) });
  };
  const saveEdit = async (id: string) => {
    if (!editBrand.trim()) {
      toast("Renseigne la marque");
      return;
    }
    // Préserve une échéance legacy illisible (texte libre) si le champ date est resté vide.
    const oldDue = (rows ?? []).find((r) => r.id === id)?.due ?? "";
    const dueVal = editDue.trim()
      ? editDue.trim()
      : oldDue && oldDue !== "—" && !toISODate(oldDue)
        ? oldDue
        : "—";
    const base = editBase.current?.id === id ? editBase.current : null;
    const before = (base ?? (rows ?? []).find((r) => r.id === id))?.resume ?? null;
    const scriptTouched = !base || editScript.trim() !== (base.consignes ?? "").trim();
    const lists = { faire: textToList(editResume.faire), eviter: textToList(editResume.eviter), livrables: textToList(editResume.livrables), mentions: textToList(editResume.mentions) };
    const same = RESUME_BLOCKS.every((b) => lists[b.key].join("\n") === (before?.[b.key] ?? []).join("\n"));
    const nextResume: BriefResume | null = RESUME_BLOCKS.some((b) => lists[b.key].length) ? { ...lists, maj_le: new Date().toISOString(), par: "agence" } : null;
    const patch = {
      // Le résumé n'est écrit que s'il a changé (la colonne peut ne pas exister encore).
      ...(same ? {} : { resume: nextResume }),
      brand: editBrand.trim(),
      deliverables: editDeliverables.trim() || "—",
      due: dueVal,
      objectif: editObjectif.trim() || "—",
      // Script non retouché : on n'y écrit pas (le créateur a pu le modifier pendant ce temps).
      ...(scriptTouched ? { consignes: editScript.trim() } : {}),
      budget: editBudget.trim() || "—",
      creator: editCreator || "",
      who: editCreator || "",
    };
    if (!(await dbUpdate("briefs", id, patch))) {
      toast("Erreur, réessaie");
      return;
    }
    const old = (rows ?? []).find((r) => r.id === id);
    setRows((rows ?? []).map((r) => (r.id === id ? { ...r, ...patch } : r)));
    // Brief passé à un autre créateur : son PDF joint le suit (sinon l'ancien créateur le
    // gardait dans ses Documents et le nouveau ne le voyait pas).
    if (old?.pdf?.docId && (old.creator ?? "") !== patch.creator) {
      const docName = `Brief · ${patch.brand}${patch.creator ? ` · ${titleCase(patch.creator)}` : ""}`;
      if (!(await dbUpdate("documents", old.pdf.docId, { creator: patch.creator || null, name: docName }))) toast("Le PDF joint n'a pas suivi le changement de créateur, rejoins-le");
    }
    toast("Brief mis à jour ✓");
    setEditId(null);
    // Ce que le créateur lit a changé (consignes, livrables, échéance, résumé) : il est prévenu.
    const seen = !same || (old && scriptTouched && (old.consignes ?? "") !== patch.consignes) || old?.deliverables !== patch.deliverables || old?.due !== patch.due;
    if (seen && patch.creator) notifyCreatorsChange("brief", [patch.creator], "update", patch.brand, id);
  };
  // « Compléter le brief » depuis une collab : ce brief s'ouvre en modification, filtres levés.
  const [aOuvrir, setAOuvrir] = useState<string | null>(null);
  useIntent("brief:open", (id) => {
    if (!id) return;
    setStatusFilter("__all__");
    setCreatorFilter("");
    setView("list");
    setAOuvrir(id);
  });
  useEffect(() => {
    const row = aOuvrir ? (rows ?? []).find((r) => r.id === aOuvrir) : undefined;
    if (!row) return;
    setAOuvrir(null);
    startEdit(row);
    setTimeout(() => document.getElementById(`brief-${row.id}`)?.scrollIntoView({ block: "start", behavior: "smooth" }), 60);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aOuvrir, rows]);
  // Notification sur un brief (« Brief lu », « Concept proposé ») : il s'ouvre dans la liste.
  const [aVoir, setAVoir] = useState<string | null>(null);
  useIntent("brief:voir", (id) => id && setAVoir(id));
  useEffect(() => {
    const b = aVoir ? (rows ?? []).find((r) => r.id === aVoir) : undefined;
    if (!b) return;
    setAVoir(null);
    setStatusFilter("__all__");
    setCreatorFilter("");
    setView("list");
    setEditId(null);
    if (colKey(b.status) === "terminé") setDoneOpen("1");
    setOpenId(b.id);
    if (activity.keys.has(`brief:${b.id}`)) void markActivityRead("brief", b.id);
    viserObjet(b.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aVoir, rows]);
  const changeStatus = async (id: string, next: string) => {
    // MAJ optimiste → la carte se déplace immédiatement dans la bonne colonne.
    const prevStatus = (rows ?? []).find((r) => r.id === id)?.status;
    setRows((prev) => (prev ?? []).map((r) => (r.id === id ? { ...r, status: next } : r)));
    if (!(await dbUpdate("briefs", id, { status: next }))) {
      // Échec (RLS/réseau) : on remet l'ancien statut au lieu de laisser l'UI mentir.
      setRows((prev) => (prev ?? []).map((r) => (r.id === id ? { ...r, status: prevStatus ?? r.status } : r)));
      toast("Erreur, réessaie");
    }
  };
  const del = async (row: Row) => {
    if (await dbTrash("briefs", row.id, row.brand, row.creator || undefined)) {
      setRows((rows ?? []).filter((r) => r.id !== row.id));
      toastTrashed("briefs", row.id, () => setRows((prev) => [row, ...(prev ?? []).filter((x) => x.id !== row.id)]));
    } else toast("Erreur, réessaie");
  };

  // ── PDF joint au brief → aussi inséré comme ligne `documents` (type brief) pour
  //    apparaître dans Documents (agence) ET l'espace/portail du créateur. ──
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const attachTargetRef = useRef<Row | null>(null);
  const [pdfBusy, setPdfBusy] = useState<string | null>(null);

  const patchRow = (id: string, patch: Partial<Row>) =>
    setRows((prev) => {
      const next = (prev ?? []).map((r) => (r.id === id ? { ...r, ...patch } : r));
      setCache("briefs", next);
      return next;
    });

  const claude = useBriefResumeClaude((id, r) => patchRow(id, { resume: r }));

  const triggerAttach = (row: Row) => {
    attachTargetRef.current = row;
    pdfInputRef.current?.click();
  };

  const onPdfPicked = async (files: FileList | null) => {
    const file = files?.[0];
    const row = attachTargetRef.current;
    if (pdfInputRef.current) pdfInputRef.current.value = "";
    attachTargetRef.current = null;
    if (!file || !row) return;
    if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) return toast("Choisis un fichier PDF");
    if (file.size > 20 * 1024 * 1024) return toast("PDF trop lourd (max 20 Mo)");
    setPdfBusy(row.id);
    try {
      // Ordre sûr : nouveau fichier → doc → brief, et l'ancien PDF n'est supprimé qu'à la fin.
      const old = row.pdf;
      const slug = (row.brand || "brief").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "brief";
      const path = `briefs/${slug}-${Date.now()}.pdf`;
      const up = await supabase.storage.from("documents").upload(path, file, { contentType: "application/pdf", upsert: false });
      if (up.error) return toast("Upload échoué, réessaie");
      const docName = `Brief · ${row.brand}${row.creator ? ` · ${titleCase(row.creator)}` : ""}`;
      const doc = await dbInsert("documents", { creator: row.creator || null, name: docName, type: "brief", size: `${Math.max(1, Math.round(file.size / 1024))} Ko`, path, sort_order: 0 });
      if (!doc) {
        await supabase.storage.from("documents").remove([path]).catch(() => {});
        return toast("Erreur, le PDF n'a pas été joint");
      }
      const pdf = { name: file.name, path, docId: (doc as { id?: string }).id };
      if (!(await dbUpdate("briefs", row.id, { pdf }))) {
        await supabase.storage.from("documents").remove([path]).catch(() => {});
        if (pdf.docId) await supabase.from("documents").delete().eq("id", pdf.docId).then(() => {}, () => {});
        return toast("Le PDF n'a pas pu être joint, réessaie");
      }
      patchRow(row.id, { pdf });
      // Brief à jour : on peut maintenant nettoyer l'ancien fichier + son doc.
      if (old?.path) await supabase.storage.from("documents").remove([old.path]).catch(() => {});
      if (old?.docId) await supabase.from("documents").delete().eq("id", old.docId).then(() => {}, () => {});
      if (row.creator) notifyCreator("brief", row.creator, `PDF joint au brief ${row.brand}`, row.id);
      toast("PDF joint, visible dans Documents et le portail créateur");
    } finally {
      setPdfBusy(null);
    }
  };

  const openPdf = async (row: Row) => {
    const path = row.pdf?.path;
    if (!path) return;
    // Onglet ouvert dans le clic, avant l'await (sinon bloqué sur iPhone).
    const ok = await openLater(async () => {
      const { data, error } = await supabase.storage.from("documents").createSignedUrl(path, 3600);
      return error || !data?.signedUrl ? null : data.signedUrl;
    });
    if (!ok) toast("Lien indisponible, réessaie");
  };

  const removePdf = async (row: Row) => {
    const pdf = row.pdf;
    patchRow(row.id, { pdf: null });
    // Base d'abord : fichier et doc ne sont supprimés que si le brief est bien mis à jour.
    if (!(await dbUpdate("briefs", row.id, { pdf: null }))) {
      patchRow(row.id, { pdf });
      return toast("Erreur, réessaie");
    }
    if (pdf?.path) await supabase.storage.from("documents").remove([pdf.path]).catch(() => {});
    if (pdf?.docId) await supabase.from("documents").delete().eq("id", pdf.docId).then(() => {}, () => {});
    toast("PDF retiré");
  };


  const ALL = "__all__";
  // Base : recherche + créatrice (sans le statut) → sert aussi aux compteurs des pastilles de statut.
  const filteredBase = (rows ?? []).filter((row) => {
    if (!matchQuery(query, row.brand, row.creator, row.deliverables, row.status)) return false;
    if (creatorFilter !== "" && (row.creator ?? "").toLowerCase() !== creatorFilter.toLowerCase()) return false;
    return true;
  });
  const filtered = filteredBase.filter((row) => statusFilter === ALL || colKey(row.status) === statusFilter);

  // ---- rendu d'une carte (compacte pour le board, riche pour la liste) ----
  const menuItems = (row: Row) => [
                  { key: "envoyer", label: "Envoyer", icon: Send, onClick: () => setAEnvoyer(row) },
                  { key: "edit", label: "Modifier", icon: Pencil, onClick: () => startEdit(row) },
                  { key: "pdfcrea", label: "PDF du créateur", icon: FileDown, onClick: () => void pdfCreateur(row) },
                  { key: "pdf", label: "PDF de la marque", icon: FileDown, onClick: () => void pdfMarque(row) },
                  ...(row.pdf
                    ? [
                        { key: "pdfopen", label: "Ouvrir le PDF joint", icon: FileText, onClick: () => openPdf(row) },
                        { key: "pdfreplace", label: "Remplacer le PDF", icon: Paperclip, onClick: () => triggerAttach(row) },
                        { key: "pdfremove", label: "Retirer le PDF joint", icon: X, danger: true, onClick: () => removePdf(row) },
                      ]
                    : [{ key: "attach", label: pdfBusy === row.id ? "Envoi du PDF…" : "Joindre un PDF", icon: Paperclip, onClick: () => triggerAttach(row) }]),
                  { key: "delete", label: "Mettre à la corbeille", icon: Trash2, danger: true, onClick: () => del(row) },
                ];

  // `bare` : la carte sans son en-tête (marque, menu), affichée sous sa ligne dans la liste.
  const renderCard = (row: Row, bare = false): ReactElement => {
    if (editId === row.id) {
      const champs = (
        <>
          <Groupe>
            <TextField label="Marque" value={editBrand} onChange={setEditBrand} placeholder="Nom" />
            <CreatorPickerField label="Créateur" value={editCreator} onChange={setEditCreator} creators={creators} blocked={blockedEdit} />
            <ObjectCollabLink table="briefs" id={row.id} creator={editCreator || row.creator} withLabel />
          </Groupe>
          <Groupe>
            <TextField label="Échéance" type="date" value={editDue} onChange={setEditDue} />
            <TextField label="Livrables" value={editDeliverables} onChange={setEditDeliverables} placeholder="3 posts, 1 reel" />
            <TextField label="Budget" value={editBudget} onChange={setEditBudget} placeholder="1 500 €" />
            <TextField label="Objectif" value={editObjectif} onChange={setEditObjectif} />
          </Groupe>
          <AutoGrowTextField label="Script" value={editScript} onChange={setEditScript} placeholder="Le script à envoyer à la marque…" className="min-w-full" />
          <div className="border-t border-border pt-3 text-[12px] font-semibold text-foreground max-md:border-0 max-md:px-4 max-md:pt-1 max-md:font-medium">Résumé pour le créateur</div>
          <Groupe>
            {RESUME_BLOCKS.map((b) => (
              <AutoGrowTextField key={b.key} label={b.label} value={editResume[b.key]} onChange={(v) => setEditResume((r) => ({ ...r, [b.key]: v }))} placeholder="Un point par ligne" className="min-w-full" />
            ))}
          </Groupe>
        </>
      );
      if (iosPhone) return <InlineForm key={row.id} open title="Modifier le brief" submitLabel="Enregistrer" onClose={() => setEditId(null)} onSubmit={() => saveEdit(row.id)}>{champs}</InlineForm>;
      return (
        <div key={row.id} className="flex flex-col rounded-[24px] bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="text-sm font-semibold">Modifier</div>
            <button type="button" onClick={() => setEditId(null)} className="text-faint hover:text-foreground" title="Annuler">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex flex-col gap-3">
            {champs}
            <button
              type="button"
              onClick={() => saveEdit(row.id)}
              className="h-[42px] shrink-0 rounded-full bg-primary px-5 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90"
            >
              Enregistrer
            </button>
          </div>
        </div>
      );
    }
    const done = colKey(row.status) === "terminé";
    const deliverables = filled(row.deliverables);
    const budget = filled(row.budget);
    const objectif = filled(row.objectif);
    const due = fmtDayAny(row.due);
    const creatorName = filled(row.creator);
    // Carte terminée : l'essentiel sur une ligne (livrables, budget, échéance).
    const doneLine = [deliverables, budget, due && `Échéance ${due}`].filter(Boolean).join(" · ");
    const body = (
        <div
          // Un clic sur le brief efface son repère « nouveau ».
          onClickCapture={() => activity.keys.has(`brief:${row.id}`) && void markActivityRead("brief", row.id)}
          className={cn("flex flex-col", bare ? "px-4 pb-4 [&>*:first-child]:mt-0" : cn("rounded-[24px] bg-card transition-colors hover:bg-rowhover", done ? "p-3.5" : "p-4"))}
        >
          {!bare && <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="flex min-w-0 items-center gap-1.5 text-[14px] font-semibold tracking-tight text-foreground">
                {activity.keys.has(`brief:${row.id}`) && <NewDot label="Du nouveau d'un créateur" />}
                <span className="truncate">{row.brand}</span>
              </h2>
              {(creatorName || briefKind(row)) && (
                <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
                  {creatorName && <span className="truncate">{titleCase(creatorName)}</span>}
                  <DealBadge kind={briefKind(row)} />
                </p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <ActionMenu items={menuItems(row)} />
            </div>
          </div>}

          {done ? (
            doneLine && <p className="mt-2 truncate text-[12px] text-muted-foreground" title={doneLine}>{doneLine}</p>
          ) : (
            <>
              {(deliverables || budget || objectif) && (
                <dl className="mt-3 divide-y divide-border text-[13px]">
                  {([["Livrables", deliverables], ["Budget", budget], ["Objectif", objectif]] as const).filter(([, v]) => v).map(([l, v]) => (
                    <div key={l} className="flex gap-3 py-1.5">
                      <dt className="w-24 shrink-0 text-muted-foreground"><TitreChamp lecture>{l}</TitreChamp></dt>
                      <dd className="min-w-0 flex-1 leading-snug text-foreground">{v}</dd>
                    </div>
                  ))}
                </dl>
              )}

              {/* Résumé pour le créateur : le bloc s'affiche quand il existe ; sinon une ligne
                  discrète garde le bouton qui le demande à Claude. */}
              {hasResume(row.resume) ? (
                <div className="mt-2 rounded-xl bg-panel px-3 py-2.5">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                      <span className="truncate">Pour le créateur</span>
                      <HelpTip title="Résumé pour le créateur">
                        <p>Claude lit le brief de la marque et le résume ici.</p>
                      </HelpTip>
                    </span>
                    <ResumeClaudeButton has waiting={claude.waitingId === row.id} onClick={() => claude.ask(row)} onCancel={claude.cancel} />
                  </div>
                  <BriefResumeView resume={row.resume} dense />
                </div>
              ) : (
                <div className="mt-2.5 flex items-center gap-1.5 px-1">
                  <ResumeClaudeButton has={false} waiting={claude.waitingId === row.id} onClick={() => claude.ask(row)} onCancel={claude.cancel} />
                  <HelpTip title="Résumé pour le créateur">
                    <p>Claude lit le brief de la marque et le résume ici.</p>
                  </HelpTip>
                </div>
              )}
            </>
          )}

          {/* Le statut s'affiche une seule fois : dans son menu. */}
          <div className={done ? "mt-2.5" : "mt-3"}>
            <StatusSelect value={colKey(row.status)} options={STATUS_OPTS} onChange={(v) => changeStatus(row.id, v)} />
          </div>

          {row.pdf && !done && (
            <button
              type="button"
              onClick={() => openPdf(row)}
              title="Ouvrir le PDF joint"
              className="mt-3 flex items-center gap-1.5 rounded-lg border border-primary/20 bg-primary/[0.06] px-3 py-2 text-left text-[11px] font-medium text-primary transition-colors hover:bg-primary/10"
            >
              <FileText className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{row.pdf.name}</span>
            </button>
          )}

          {due && !done && (
            <div className="mt-3 flex items-center gap-1.5 border-t border-border pt-2.5 text-[11px] text-muted-foreground">
              <CalendarClock className="h-3.5 w-3.5 shrink-0 text-faint" />
              <span className="truncate">Échéance {due}</span>
            </div>
          )}
        </div>
    );
    if (bare) return body;
    return (
      <SwipeRow key={row.id} className="rounded-[24px]" actions={[{ key: "delete", label: "Supprimer", icon: Trash2, tone: "red", onClick: () => void del(row) }]}>
        {body}
      </SwipeRow>
    );
  };

  // Liste : une ligne par brief (statut, marque, créateur, livrables, échéance). Un clic
  // ouvre le détail juste dessous ; la modification s'ouvre à la place de la ligne.
  const renderRow = (row: Row): ReactElement => {
    if (editId === row.id) return <div key={row.id} id={`brief-${row.id}`} className="scroll-mt-20 border-t border-border first:border-t-0">{renderCard(row)}</div>;
    const isOpen = openId === row.id;
    const st = STATUS_OPTS.find((o) => o.value === colKey(row.status));
    const creatorName = filled(row.creator);
    const deliverables = filled(row.deliverables);
    const due = fmtDayAny(row.due);
    return (
      <div key={row.id} data-objet={row.id} className="border-t border-border first:border-t-0">
        <SwipeRow actions={[{ key: "delete", label: "Supprimer", icon: Trash2, tone: "red", onClick: () => void del(row) }]}>
          <div className="flex items-center gap-1 bg-card pr-2 transition-colors hover:bg-rowhover">
            <button
              type="button"
              onClick={() => { if (iosPhone) glisser("avant", () => setOpenId(row.id)); else setOpenId(isOpen ? null : row.id); if (activity.keys.has(`brief:${row.id}`)) void markActivityRead("brief", row.id); }}
              aria-expanded={isOpen}
              className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left"
            >
              {iosPhone ? <LogoMarque marque={row.brand ?? ""} className="h-[42px] w-[42px] shrink-0" /> : <span className={cn("size-2 shrink-0 rounded-full", st?.dot ?? "bg-closed")} title={st?.label} />}
              <span className="flex min-w-0 shrink items-center gap-1.5 md:w-[34%] md:shrink-0">
                {activity.keys.has(`brief:${row.id}`) && <NewDot label="Du nouveau d'un créateur" />}
                {/* Téléphone : la créatrice sous la marque, pour ne couper ni l'une ni l'autre. */}
                <span className="flex min-w-0 flex-col md:contents">
                  <span className="truncate text-[14px] font-semibold tracking-tight text-foreground">{row.brand}</span>
                  {creatorName && <span className="truncate text-[12px] text-muted-foreground">{titleCase(creatorName)}</span>}
                </span>
              </span>
              <span className="hidden min-w-0 flex-1 truncate text-[12px] text-muted-foreground md:block" title={deliverables || undefined}>{deliverables}</span>
              <span className="hidden shrink-0 lg:block"><DealBadge kind={briefKind(row)} /></span>
              {iosPhone ? (
                <span className="ml-auto flex shrink-0 flex-col items-end gap-1 pr-2">
                  <span className="text-[13px] leading-snug tabular-nums text-muted-foreground">{due}</span>
                  {st && <span className={cn("rounded-full px-2 py-px text-[12px] font-medium", PLEINE[st.dot] ?? PLEINE["bg-closed"])}>{st.label}</span>}
                </span>
              ) : (
                <span className="ml-auto shrink-0 text-[12px] tabular-nums text-muted-foreground">{due}</span>
              )}
            </button>
            {!iosPhone && <ActionMenu items={menuItems(row)} />}
            <ChevronRight className={cn("h-4 w-4 shrink-0 text-faint transition-transform duration-200 iphone:hidden", isOpen && "rotate-90")} />
          </div>
        </SwipeRow>
        {isOpen && !iosPhone && renderCard(row, true)}
      </div>
    );
  };

  let content: ReactElement;
  if (rows === null) {
    content = (
      <LoadingRows label="Chargement" />
    );
  } else if (error && rows.length === 0) {
    content = <div className="rounded-xl bg-card px-4 py-3 text-sm text-muted-foreground">Erreur de chargement.</div>;
  } else if (rows.length === 0) {
    content = <EmptyState icon={FileText} title="Aucun brief pour l'instant" text="Un brief dit ce que la marque attend." action={{ label: "Nouveau brief", onClick: () => setFormOpen(true) }} />;
  } else if (view === "board") {
    content = (
      <div className="flex items-start gap-4 overflow-x-auto pb-4 [-ms-overflow-style:none] [scrollbar-width:thin]">
        {STATUS_OPTS.map((col) => {
          const items = filtered.filter((r) => colKey(r.status) === col.value);
          return (
            <div key={col.value} className="flex w-[280px] shrink-0 flex-col">
              <div className="mb-3 flex items-center gap-2 px-1">
                <span className={cn("size-2 rounded-full", col.dot)} />
                <span className="text-[12px] font-semibold text-foreground">{col.label}</span>
                <span className="ml-auto rounded-full bg-rowhover px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">{items.length}</span>
              </div>
              <div className="flex flex-col gap-3 rounded-2xl bg-panel/60 p-2 min-h-[120px]">
                {items.length === 0 ? (
                  <p className="px-3 py-6 text-center text-[13px] text-muted-foreground">Aucun</p>
                ) : (
                  items.map((r) => renderCard(r))
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  } else if (filtered.length === 0) {
    content = <EmptyState icon={Search} title={query.trim() ? `Aucun résultat pour « ${query} »` : "Aucun brief pour ces filtres"} />;
  } else {
    // Liste : ce qui demande une action d'abord (À valider, en cours, en attente) ; les
    // terminés à la fin, repliés dans leur propre section.
    const sorted = sortByAction(filtered);
    const open = sorted.filter((r) => colKey(r.status) !== "terminé");
    const done = sorted.filter((r) => colKey(r.status) === "terminé");
    const list = "lignes iphone:[--retrait:70px] overflow-hidden rounded-[24px] bg-card";
    content =
      open.length === 0 || done.length === 0 ? (
        <div className={list}>{sorted.map((r) => renderRow(r))}</div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className={list}>{open.map((r) => renderRow(r))}</div>
          <section>
            <button
              type="button"
              onClick={() => setDoneOpen(doneOpen === "1" ? "0" : "1")}
              aria-expanded={doneOpen === "1"}
              className="flex items-center gap-1.5 rounded-lg px-1 py-1 text-[13px] font-semibold text-muted-foreground transition-colors hover:text-foreground"
            >
              <ChevronRight className={cn("h-4 w-4 transition-transform duration-200", doneOpen === "1" && "rotate-90")} />
              Terminés ({done.length})
            </button>
            {doneOpen === "1" && <div className={cn(list, "mt-3")}>{done.map((r) => renderRow(r))}</div>}
          </section>
        </div>
      );
  }

  // Téléphone : un brief s'ouvre sur sa page. Les gestes d'abord, puis une ligne par information.
  const ouvert = iosPhone ? (rows ?? []).find((r) => r.id === openId) : undefined;
  const pageBrief = (row: Row) => {
    // App iPhone : l'échéance et le contenu en tête, dans la carte bordeaux ; le reste ligne par ligne.
    const tuile = estMiseEnPageIphone() && !!(fmtDayAny(row.due) || filled(row.deliverables));
    const jours = tuile && colKey(row.status) !== "terminé" && toISODate(row.due) ? Math.round((Date.parse(toISODate(row.due)) - Date.parse(todayISO())) / 86_400_000) : null;
    const quand = jours === null ? "" : jours === 0 ? "Aujourd'hui" : jours === 1 ? "Demain" : jours > 1 ? `Dans ${jours} j` : `${-jours} j de retard`;
    const contenu = filled(row.deliverables);
    const [gros, petit] = quand ? [quand, [fmtDayAny(row.due), contenu].filter(Boolean).join(" · ")] : [contenu || fmtDayAny(row.due), contenu ? fmtDayAny(row.due) : ""];
    const lignes = ([
      ...(tuile ? [] : [["Contenus à produire", contenu], ["Échéance", fmtDayAny(row.due)]] as const),
      ["Budget", filled(row.budget)], ["Objectif", filled(row.objectif)], ["Script", filled(row.consignes)],
    ] as const).filter(([, v]) => v);
    const plus = menuItems(row).filter((m) => !["envoyer", "pdfcrea", "pdf"].includes(m.key));
    return (
      <div className="flex flex-col gap-3">
        <RetourFiche label="Briefs" onClick={() => setOpenId(null)} />
        <div className="flex items-center gap-3">
          <LogoMarque marque={row.brand ?? ""} className="h-14 w-14 shrink-0 rounded-[17px] text-[16px]" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[24px] font-semibold leading-tight tracking-[-0.02em] text-foreground">{row.brand}</h1>
            <p className="truncate text-[15px] text-muted-foreground">{titleCase(filled(row.creator) || "Sans créateur")}</p>
          </div>
          <StatusSelect pastille value={colKey(row.status)} options={STATUS_OPTS} onChange={(v) => changeStatus(row.id, v)} />
        </div>
        {tuile && (
          <section className="tuile-verre tuile-mate rounded-[24px] p-5">
            <p className="text-[13px] leading-snug text-muted-foreground">{quand ? "À rendre" : contenu ? "À produire" : "Échéance"}</p>
            <p className={cn("mt-0.5 font-medium leading-[1.12] tracking-[-0.03em] text-foreground [overflow-wrap:anywhere]", gros.length > 26 ? "text-[20px]" : "text-[32px]")}>{gros}</p>
            {petit && <p className="mt-1.5 text-[15px] leading-snug text-muted-foreground">{petit}</p>}
          </section>
        )}
        <ActionsFiche
          actions={[
            { mot: "Envoyer", nom: "Envoyer le brief", icone: Send, onClick: () => setAEnvoyer(row) },
            { mot: "Créateur", nom: "PDF du créateur", icone: FileDown, onClick: () => void pdfCreateur(row) },
            { mot: "Marque", nom: "PDF de la marque", icone: FileDown, onClick: () => void pdfMarque(row) },
          ]}
          plus={plus}
        />
        {lignes.length > 0 && (
          <div className="lignes iphone:[--retrait:16px] overflow-hidden rounded-[20px] border border-border bg-surface shadow-card">
            {lignes.map(([l, v]) => (
              <div key={l} className="px-4 py-3">
                <div className="text-[13px] leading-snug text-muted-foreground">{l}</div>
                <TexteRepliable lignes={3} className="mt-0.5 text-[16px] leading-snug text-foreground">{v}</TexteRepliable>
              </div>
            ))}
          </div>
        )}
        <section>
          <div className="titre-groupe flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-1.5 text-[20px] font-semibold tracking-[-0.02em] text-foreground">
              Pour le créateur
              <HelpTip title="Résumé pour le créateur"><p>Claude lit le brief de la marque et le résume ici.</p></HelpTip>
            </h2>
            <ResumeClaudeButton has={hasResume(row.resume)} waiting={claude.waitingId === row.id} onClick={() => claude.ask(row)} onCancel={claude.cancel} />
          </div>
          {hasResume(row.resume) && <BriefResumeLignes resume={row.resume} />}
        </section>
        {editId === row.id && renderCard(row)}
      </div>
    );
  };

  return (
    <div ref={haut}>
      {ouvert && pageBrief(ouvert)}
      {aEnvoyer && <EnvoyerDocument titre={`Envoyer le brief ${filled(aEnvoyer.brand)}`} choix={choixEnvoi(aEnvoyer)} onClose={() => setAEnvoyer(null)} />}
      <div className={ouvert ? "hidden" : undefined}>
      {/* Input caché pour joindre un PDF à un brief (cible = attachTargetRef) */}
      <input ref={pdfInputRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => onPdfPicked(e.target.files)} />
      <PageHeaderRow>
        <div className="text-sm text-muted-foreground iphone:hidden">{rows === null ? <LoadingBar className="inline-block h-3 w-24 align-middle" /> : rows.length ? `${rows.length} brief${rows.length > 1 ? "s" : ""}` : ""}</div>
        <AddButton label="Brief" onClick={() => setFormOpen(true)} />
      </PageHeaderRow>

      {/* Synthèse (bento) */}
      {rows !== null && rows.length > 0 && (() => {
        const cnt = (k: string) => rows.filter((r) => colKey(r.status) === k).length;
        const attente = cnt("attente"), valider = cnt("valider"), cours = cnt("cours"), termine = cnt("terminé");
        return (
          <div className="tuiles quatre mb-5 flex flex-wrap items-baseline gap-x-8 gap-y-2 rounded-[24px] bg-surface px-5 py-3.5 md:items-center max-md:grid max-md:grid-cols-4 max-md:gap-2 max-md:px-4">
            {/* Un sens par couleur, la même que la pastille de chaque ligne (Marc, 31/12/2026). À zéro, rien à signaler : gris. */}
            {([["À valider", valider, "info"], ["En cours", cours, "progress"], ["En attente", attente, "wait"], ["Terminés", termine, "ok"]] as const).map(([l, n, ton]) => (
              <span key={l} className="flex items-center gap-2 max-md:flex-col max-md:items-start max-md:gap-1.5">
                <span className={cn("grid h-8 min-w-8 place-items-center rounded-full px-2.5 text-[16px] font-medium leading-none tabular-nums", n ? TONE_PILL[ton] : "bg-field text-muted-foreground")}>{n}</span>
                <span className="text-[12px] text-muted-foreground">{l}</span>
              </span>
            ))}
          </div>
        );
      })()}

      {/* Panneau de filtres */}
      {rows !== null && rows.length > 0 && (() => {
        const activeCount = (statusFilter !== ALL ? 1 : 0) + (creatorFilter !== "" ? 1 : 0);
        const groups: FilterGroup[] = [
          {
            id: "statut",
            label: "Statut",
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { value: ALL, label: "Tous", count: filteredBase.length },
              ...STATUS_OPTS.map((s) => ({
                value: s.value,
                label: s.label,
                count: filteredBase.filter((r) => colKey(r.status) === s.value).length,
              })),
            ],
          },
        ];
        return (
          <FilterPanel
            className="mb-4"
            activeCount={activeCount}
            groups={groups}
            onClear={() => { setStatusFilter(ALL); setCreatorFilter(""); }}
            right={
              <Tabs
                size="sm"
                label="Affichage des briefs"
                items={[
                  { value: "list", label: "Liste", icon: <ListIcon className="h-3.5 w-3.5" />, hideLabel: "mobile" },
                  { value: "board", label: "Colonnes", icon: <Columns3 className="h-3.5 w-3.5" />, hideLabel: "mobile" },
                ]}
                value={view}
                onValueChange={(v) => setView(v as "list" | "board")}
              />
            }
            extra={creators.length > 0 ? (
              <Field label="Créateur" forme="ligne">
                <Picker size="sm" ariaLabel="Filtrer par créateur" className="min-w-[200px]" value={creatorFilter} onChange={setCreatorFilter}
                  options={[{ value: "", label: "Tous" }, ...creators.map((c) => ({ value: c.name, label: titleCase(c.name), img: c.photo_url }))]} />
              </Field>
            ) : undefined}
          />
        );
      })()}

      <InlineForm open={formOpen} title="Nouveau brief" onClose={() => { setFormOpen(false); collabTouched.current = false; }} onSubmit={submit}>
        <Groupe>
          <TextField label="Marque" value={brand} onChange={setBrand} placeholder="Nom" />
          <CreatorPickerField label="Créateur" value={creator} onChange={setCreator} creators={creators} blocked={blockedNew} />
          <CollabField value={collabId} onChange={pickCollab} creator={creator} />
        </Groupe>
        <Groupe>
          <TextField label="Échéance" type="date" value={due} onChange={setDue} />
          <SelectField label="Statut" value={status} onChange={setStatus} options={STATUS_OPTS.map((s) => ({ value: s.value, label: s.label }))} />
        </Groupe>
        <Groupe>
          <TextField label="Livrables" value={deliverables} onChange={setDeliverables} placeholder="3 posts, 1 reel" />
          <TextField label="Budget" value={budget} onChange={setBudget} placeholder="1 500 €" />
          <TextField label="Objectif" value={objectif} onChange={setObjectif} />
        </Groupe>
        <AutoGrowTextField
          label="Script"
          value={script}
          onChange={setScript}
          placeholder="Colle le script ici. Il part en PDF à la marque."
          className="min-w-full"
        />
      </InlineForm>

      {!ouvert && content}
      </div>
    </div>
  );
}
