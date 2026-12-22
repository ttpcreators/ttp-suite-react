import { useEffect, useMemo, useRef, useState } from "react";
import { FileText, Mail, Pencil, Search, ShieldAlert } from "@/components/icons";
import { Spin } from "@/components/ui/loader";
import { AddButton, InlineForm, TextField, TextAreaField, DeleteButton } from "@/components/ui/form";
import { ConfirmDialog } from "@/components/ui/action-menu";
import { HelpTip } from "@/components/ui/help-tip";
import { CreatorPickerField } from "@/components/ui/creator-picker";
import { PageHeaderRow } from "@/components/ui/page-header";
import { PhoneMenu } from "@/components/ui/phone-bar";
import { toast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { useAppState, type AppState } from "@/lib/appState";
import { useCreators } from "@/lib/useCreators";
import { fmtDay } from "@/lib/dates";
import { cn, titleCase } from "@/lib/utils";
import { TONE_SOFT } from "@/lib/statusTone";
import { openLater } from "@/lib/openLater";
import { requestIntent } from "@/lib/openIntent";
import { pdfText } from "@/lib/pdfText";
import { fileContractDoc } from "@/lib/exclusiviteDoc";
import { freshExclusivites, saveExclusivites, todayParis, useExclusivites } from "@/lib/useExclusivites";
import {
  alertesExclu, daysLeft, excluState, fromAppContract, phraseDouteuse, readContract, type Exclusivite, type ExcluState,
} from "../../supabase/functions/_shared/exclusivites.ts";
import { durationToMonths } from "@/lib/contractDuration";

/**
 * EXCLUSIVITÉS : qui est engagé en exclusivité avec quelle marque, jusqu'à quand, contre
 * quels concurrents, et les points clés de chaque collab. L'app s'en sert partout : un
 * créateur bloqué n'est jamais suggéré en premier (prospection, collab, brief, gifting) et
 * une alerte s'affiche au-dessus d'une réponse à une marque concurrente ; Claude le voit
 * aussi (connecteur). Sources : saisie, contrats faits dans l'app (Contrats → Marque ×
 * Créateur), ou contrat PDF lu par l'app (texte extrait dans le navigateur, règles fixes).
 * Les lignes lues toutes seules dans un contrat reçu par mail sont « à vérifier » (signalées
 * partout, jamais sûres) jusqu'à ce qu'on les confirme ou les écarte ici.
 * Stockage : blob agence `exclusivites` (src/lib/useExclusivites.ts).
 */

type Draft = { id: string | null; creator: string; brand: string; scope: string; competitors: string; start: string; end: string; points: string; source: Exclusivite["source"]; contractRef: string | null; docPath: string | null; quote: string };
const EMPTY_DRAFT: Draft = { id: null, creator: "", brand: "", scope: "", competitors: "", start: "", end: "", points: "", source: "manuel", contractRef: null, docPath: null, quote: "" };

type AppContract = { id: string; ts: number; ctType: string; ctName: string; brand: string; ref: string; status?: string; form?: { exclScope?: string; excl?: boolean; duration?: string; deliverables?: string; value?: string; rights?: string; rightsDuration?: string } };

const STATE_LABEL: Record<ExcluState, string> = { en_cours: "En cours", a_venir: "À venir", terminee: "Terminée" };
/** Concurrents montrés avant « + N autres ». */
const CONCURRENTS_MONTRES = 12;

const initiales = (n: string) => n.trim().split(/\s+/).slice(0, 2).map((m) => m[0]?.toUpperCase() ?? "").join("") || "?";

/** « Montant : Article 6 … » → libellé en avant, texte en gris (2 lignes, la suite au toucher). */
function PointCle({ texte }: { texte: string }) {
  const [ouvert, setOuvert] = useState(false);
  const m = texte.match(/^([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’ -]{1,22})\s?:\s?(.+)$/s);
  const [label, corps] = m ? [m[1].trim(), m[2].trim()] : [null, texte];
  return (
    <li>
      <button type="button" onClick={() => setOuvert((v) => !v)} className="w-full text-left">
        {label && <span className="block text-[13px] font-medium text-foreground">{label}</span>}
        <span className={cn("block text-[13px] leading-snug text-muted-foreground", !ouvert && "line-clamp-2")}>{corps}</span>
      </button>
    </li>
  );
}

/**
 * Une exclusivité (refaite le 22/12/2026, Marc : « faut que ce soit plus beau ») : en-tête avec
 * initiales, état et temps restant sur une barre ; concurrents repliés ; points clés lisibles.
 */
function CarteExclu({ e, today, onEdit, onDelete, onPdf }: { e: Exclusivite; today: string; onEdit: () => void; onDelete: () => void; onPdf: (path: string) => void }) {
  const [tousConcurrents, setTousConcurrents] = useState(false);
  const st = excluState(e, today);
  const left = daysLeft(e, today);
  const debut = Date.parse(e.start);
  const fin = e.end ? Date.parse(e.end) : NaN;
  const auj = Date.parse(today);
  const avance = st === "en_cours" && Number.isFinite(debut) && Number.isFinite(fin) && fin > debut ? Math.min(1, Math.max(0, (auj - debut) / (fin - debut))) : null;
  const bientot = st === "en_cours" && left !== null && left <= 14;
  const concurrents = tousConcurrents ? e.competitors : e.competitors.slice(0, CONCURRENTS_MONTRES);
  const reste = e.competitors.length - concurrents.length;
  return (
    <article className={cn("overflow-hidden rounded-[20px] border border-border bg-surface shadow-card", st === "terminee" && "opacity-70")}>
      <div className="flex items-start gap-3 p-4 sm:p-5">
        <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-field text-[13px] font-medium text-muted-foreground">{initiales(e.creator || "?")}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h4 className="min-w-0 truncate text-[16px] font-medium text-foreground">
              {titleCase(e.creator)} <span className="text-faint">×</span> {e.brand}
            </h4>
            <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-medium", st === "en_cours" ? (bientot ? TONE_SOFT.late : TONE_SOFT.ok) : st === "a_venir" ? TONE_SOFT.progress : "bg-field text-muted-foreground")}>
              {STATE_LABEL[st]}
            </span>
          </div>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            {fmtDay(e.start)} → {e.end ? fmtDay(e.end) : "sans fin connue"}
            {e.scope ? <> · <span className="text-foreground/80">{e.scope}</span></> : null}
          </p>
        </div>
        <div className="-mr-2 -mt-1 flex shrink-0 items-center">
          <button type="button" onClick={onEdit} title="Modifier" aria-label="Modifier" className="grid h-10 w-10 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground">
            <Pencil className="h-4 w-4" />
          </button>
          <DeleteButton onClick={onDelete} />
        </div>
      </div>

      {avance !== null && (
        <div className="-mt-1 flex items-center gap-3 px-4 pb-4 sm:px-5">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-field">
            <div className={cn("h-full rounded-full", bientot ? "bg-late" : "bg-primary")} style={{ width: `${Math.round(avance * 100)}%` }} />
          </div>
          <span className={cn("shrink-0 text-[12.5px] font-medium tabular-nums", bientot ? "text-late" : "text-muted-foreground")}>
            {left === 0 ? "Dernier jour" : `${left} j restant${(left ?? 0) > 1 ? "s" : ""}`}
          </span>
        </div>
      )}

      {e.competitors.length > 0 && (
        <div className="border-t border-border px-4 py-3.5 sm:px-5">
          <div className="mb-2 text-[12.5px] text-muted-foreground">Marques concurrentes · {e.competitors.length}</div>
          <div className="flex flex-wrap gap-1.5">
            {concurrents.map((c) => (
              <span key={c} className="rounded-[10px] border border-border bg-surface px-2.5 py-1 text-[12.5px] text-foreground">{c}</span>
            ))}
            {reste > 0 && (
              <button type="button" onClick={() => setTousConcurrents(true)} className="rounded-[10px] bg-field px-2.5 py-1 text-[12.5px] font-medium text-primary transition-colors hover:bg-rowhover">
                + {reste} autre{reste > 1 ? "s" : ""}
              </button>
            )}
            {tousConcurrents && e.competitors.length > CONCURRENTS_MONTRES && (
              <button type="button" onClick={() => setTousConcurrents(false)} className="rounded-[10px] px-2.5 py-1 text-[12.5px] text-muted-foreground hover:text-foreground">
                Réduire
              </button>
            )}
          </div>
        </div>
      )}

      {e.points.length > 0 && (
        <div className="border-t border-border px-4 py-3.5 sm:px-5">
          <div className="mb-2 text-[12.5px] text-muted-foreground">Points clés</div>
          <ul className="flex flex-col gap-2.5">
            {e.points.map((p, i) => <PointCle key={i} texte={p} />)}
          </ul>
        </div>
      )}

      {e.docPath && (
        <div className="border-t border-border px-4 py-3 sm:px-5">
          <button type="button" onClick={() => onPdf(e.docPath as string)} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-[13px] font-medium text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.05)] transition-colors hover:bg-rowhover">
            <FileText className="h-4 w-4 text-muted-foreground" /> Voir le contrat
          </button>
        </div>
      )}
    </article>
  );
}
const uid = () => `ex${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const splitList = (s: string) => s.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);

export function Exclusivites() {
  const creators = useCreators();
  const { list: loaded, loading } = useExclusivites();
  const [local, setLocal] = useState<Exclusivite[] | null>(null);
  const list = local ?? loaded;
  const { data: contracts } = useAppState<AppContract[]>((s: AppState) => (Array.isArray(s["brandContractHistory"]) ? (s["brandContractHistory"] as AppContract[]) : []));
  const [brands, setBrands] = useState<string[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [confirmDel, setConfirmDel] = useState<Exclusivite | null>(null);
  // Confirmation d'une ligne dont la phrase lue ne dit pas une exclusivité (« non exclusive »…) :
  // la phrase, puis ce qu'on fait si on confirme quand même.
  const [doute, setDoute] = useState<{ quote: string; suite: () => void } | null>(null);
  const [reading, setReading] = useState(false);
  const [check, setCheck] = useState("");
  const [showEnded, setShowEnded] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const today = todayParis();

  // Marques connues (collabs + contacts) : pour reconnaître la marque dans un contrat PDF.
  useEffect(() => {
    let alive = true;
    void Promise.all([supabase.from("collabs").select("brand"), fetchAllRows<{ brand: string | null }>((from, to) => supabase.from("contacts").select("brand").order("id").range(from, to))]).then(([a, b]) => {
      if (!alive) return;
      const all = [...((a.data as { brand: string | null }[] | null) ?? []), ...((b.data as { brand: string | null }[] | null) ?? [])].map((r) => (r.brand ?? "").trim()).filter(Boolean);
      setBrands([...new Set(all)]);
    });
    return () => {
      alive = false;
    };
  }, []);

  const groups = useMemo(() => {
    const by: Record<ExcluState, Exclusivite[]> = { en_cours: [], a_venir: [], terminee: [] };
    for (const e of list) if (!e.pending) by[excluState(e, today)].push(e);
    by.en_cours.sort((a, b) => (a.end ?? "9999").localeCompare(b.end ?? "9999"));
    by.a_venir.sort((a, b) => a.start.localeCompare(b.start));
    by.terminee.sort((a, b) => (b.end ?? "").localeCompare(a.end ?? ""));
    return by;
  }, [list, today]);

  // Contrats faits dans l'app avec une exclusivité, pas encore suivis.
  const fromContracts = useMemo(() => {
    const tracked = new Set(list.map((e) => e.contractRef).filter(Boolean));
    return (contracts ?? [])
      .filter((c) => c.ctType !== "repr" && c.ctType !== "apporteur" && c.ref && !tracked.has(c.ref) && c.status !== "changes")
      .map((c) => ({ c, d: fromAppContract(c, durationToMonths(c.form?.duration ?? "")) }))
      .filter((x): x is { c: AppContract; d: NonNullable<typeof x.d> } => !!x.d && excluState(x.d, today) !== "terminee");
  }, [contracts, list, today]);

  // Exclusivités lues toutes seules dans un contrat reçu par mail : à confirmer.
  const toConfirm = useMemo(() => list.filter((e) => e.pending).sort((a, b) => b.createdAt - a.createdAt), [list]);
  const confirm = async (e: Exclusivite, sur = false) => {
    if (!e.creator.trim() || !e.brand.trim()) {
      toast("Précise le créateur et la marque, puis enregistre");
      return openEdit(e);
    }
    // La phrase lue dit le contraire (« licence non exclusive », « exclusivement ») : on le dit avant.
    if (!sur && e.quote?.trim() && phraseDouteuse(e.quote, e.brand)) return setDoute({ quote: e.quote, suite: () => void confirm(e, true) });
    if (await persist([{ ...e, pending: false }])) {
      toast(e.competitors.length ? `Exclusivité ${e.brand} confirmée ✓` : `Exclusivité ${e.brand} confirmée ✓ · sans concurrents, elle sera « à vérifier » pour les autres marques`);
    }
  };
  const openMail = (m: NonNullable<Exclusivite["mail"]>) => {
    requestIntent("mail:open", JSON.stringify({ thread: m.threadId, box: m.box }));
    window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: "mails" }));
  };

  // « Vérifier une marque » : les bloqués, puis ceux à vérifier (ligne pas confirmée, exclusivité sans concurrents).
  const checkResult = useMemo(() => {
    if (!check.trim()) return null;
    const alertes = alertesExclu(list, check.trim(), today);
    const nom = (e: Exclusivite) => (e.creator.trim() ? titleCase(e.creator) : "Créateur non reconnu");
    return {
      bloques: [...new Set(alertes.filter((a) => a.niveau === "bloque").map((a) => `${nom(a.e)} (exclu ${a.e.brand}${a.e.end ? ` · ${fmtDay(a.e.end)}` : ""})`))],
      aVerifier: [...new Set(alertes.filter((a) => a.niveau === "a_verifier").map((a) => `${nom(a.e)} (exclu ${a.e.brand.trim() || "marque non lue"}${a.pourquoi === "a_confirmer" ? " non confirmée" : ", sans concurrents"})`))],
    };
  }, [check, list, today]);

  const persist = async (upsert: Exclusivite[], remove: string[] = []) => {
    const ok = await saveExclusivites(upsert, remove);
    if (!ok) {
      toast("Erreur, réessaie");
      return false;
    }
    const fresh = await freshExclusivites().catch(() => null);
    setLocal(fresh ?? [...upsert, ...list.filter((e) => !remove.includes(e.id) && !upsert.some((u) => u.id === e.id))]);
    return true;
  };

  const openNew = (d: Partial<Draft> = {}) => {
    setDraft({ ...EMPTY_DRAFT, start: today, ...d });
    setFormOpen(true);
  };
  const openEdit = (e: Exclusivite) => {
    setDraft({
      id: e.id, creator: e.creator, brand: e.brand, scope: e.scope, competitors: e.competitors.join(", "), start: e.start, end: e.end ?? "",
      points: e.points.join("\n"), source: e.source, contractRef: e.contractRef ?? null, docPath: e.docPath ?? null, quote: e.quote ?? "",
    });
    setFormOpen(true);
  };

  const submit = async (sur = false) => {
    if (!draft.creator.trim() || !draft.brand.trim()) return toast("Renseigne le créateur et la marque");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.start)) return toast("Date de début manquante");
    if (draft.end && draft.end < draft.start) return toast("La fin est avant le début");
    const prev = list.find((e) => e.id === draft.id);
    // Enregistrer une ligne « à confirmer » la confirme : même garde que le bouton Confirmer.
    if (!sur && prev?.pending && prev.quote?.trim() && phraseDouteuse(prev.quote, draft.brand)) return setDoute({ quote: prev.quote, suite: () => void submit(true) });
    const row: Exclusivite = {
      id: draft.id ?? uid(), creator: draft.creator.trim(), brand: draft.brand.trim(), scope: draft.scope.trim(),
      competitors: splitList(draft.competitors), start: draft.start, end: draft.end || null, points: draft.points.split("\n").map((p) => p.trim()).filter(Boolean),
      source: draft.source, contractRef: draft.contractRef, docPath: draft.docPath, collabId: prev?.collabId ?? null, createdAt: prev?.createdAt ?? Date.now(),
      // D'où vient la ligne (phrase lue, mail) : gardé quand on la confirme.
      ...(prev?.quote ? { quote: prev.quote } : {}),
      ...(prev?.mail ? { mail: prev.mail } : {}),
    };
    if (await persist([row])) {
      toast(`${prev?.pending ? "Exclusivité confirmée ✓" : prev ? "Exclusivité enregistrée ✓" : "Exclusivité suivie ✓"}${row.competitors.length ? "" : " · sans concurrents, elle sera « à vérifier » pour les autres marques"}`);
      setFormOpen(false);
      // Le contrat PDF rejoint Documents (agence + espace de la créatrice).
      if (!(await fileContractDoc(row))) toast("Le contrat n'a pas pu être rangé dans Documents, réessaie");
    }
  };

  const follow = async (c: AppContract, d: Omit<Exclusivite, "id" | "createdAt">) => {
    if (await persist([{ ...d, id: uid(), createdAt: Date.now() }])) {
      toast(`Exclusivité ${c.brand} suivie ✓`);
      if (!(await fileContractDoc(d))) toast("Le contrat n'a pas pu être rangé dans Documents, réessaie");
    }
  };

  // « Lire un contrat » : texte du PDF (navigateur), lecture par règles, fiche pré-remplie à vérifier.
  const onPdf = async (files: FileList | null) => {
    const file = files?.[0];
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) return toast("Choisis un fichier PDF");
    if (file.size > 20 * 1024 * 1024) return toast("PDF trop lourd (max 20 Mo)");
    setReading(true);
    try {
      const text = await pdfText(file);
      if (text.replace(/\s/g, "").length < 200) {
        toast("Ce PDF n'a pas de texte lisible (scan) : remplis la fiche à la main");
        openNew({ source: "pdf", contractRef: file.name });
        return;
      }
      const r = readContract(text, { creators: creators.map((c) => c.name), brands }, today);
      const slug = (r.brand || "contrat").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "contrat";
      const path = `contrats/${slug}-${Date.now()}.pdf`;
      const up = await supabase.storage.from("documents").upload(path, file, { contentType: "application/pdf", upsert: false });
      openNew({
        creator: r.creator ?? "", brand: r.brand ?? "", source: "pdf", contractRef: file.name, docPath: up.error ? null : path,
        scope: r.exclusivity?.scope ?? "", competitors: (r.exclusivity?.competitors ?? []).join(", "),
        start: r.exclusivity?.start ?? today, end: r.exclusivity?.end ?? "", points: r.points.join("\n"),
        quote: r.exclusivity?.quote ?? "",
      });
      toast(r.exclusivity ? "Contrat lu : vérifie la fiche puis enregistre" : "Aucune clause d'exclusivité trouvée : vérifie le contrat");
    } catch {
      toast("Lecture du PDF impossible, réessaie");
    } finally {
      setReading(false);
    }
  };

  const openPdf = (path: string) => {
    void openLater(async () => {
      const { data, error } = await supabase.storage.from("documents").createSignedUrl(path, 3600);
      return error || !data?.signedUrl ? null : data.signedUrl;
    }).then((ok) => !ok && toast("Lien indisponible, réessaie"));
  };

  const del = async (e: Exclusivite) => {
    setConfirmDel(null);
    if (await persist([], [e.id])) toast("Exclusivité retirée");
  };

  const card = (e: Exclusivite) => (
    <CarteExclu key={e.id} e={e} today={today} onEdit={() => openEdit(e)} onDelete={() => setConfirmDel(e)} onPdf={openPdf} />
  );

  const section = (title: string, items: Exclusivite[]) =>
    items.length > 0 && (
      <section className="flex flex-col gap-3">
        <h3 className="px-1 text-[13px] font-medium text-muted-foreground">{title} · {items.length}</h3>
        {items.map(card)}
      </section>
    );

  return (
    <div className="space-y-5">
      <PageHeaderRow>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <ShieldAlert className="h-4 w-4 text-faint" />
          <span className="font-semibold text-foreground">{groups.en_cours.length}</span>
          <span>en cours</span>
        </div>
        <div className="flex items-center gap-2">
          <input ref={fileRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(ev) => void onPdf(ev.target.files)} />
          <PhoneMenu items={[{ key: "pdf", label: reading ? "Lecture…" : "Lire un contrat", icon: FileText, onClick: () => fileRef.current?.click() }]} />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={reading}
            className="ios-phone-hide flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground disabled:opacity-50"
          >
            {reading ? <Spin size={14} /> : <FileText className="h-3.5 w-3.5" />} <span>{reading ? "Lecture…" : "Lire un contrat"}</span>
          </button>
          <AddButton label="Exclusivité" onClick={() => openNew()} />
        </div>
      </PageHeaderRow>

      {/* Vérifier une marque avant de proposer un créateur */}
      <label className="flex items-center gap-2 rounded-[16px] border border-border bg-surface px-4 py-1.5 shadow-card ring-1 ring-transparent focus-within:ring-primary/40">
        <Search className="h-4 w-4 shrink-0 text-faint" />
        <input
          value={check}
          onChange={(ev) => setCheck(ev.target.value)}
          placeholder="Vérifier une marque"
          aria-label="Marque à vérifier"
          className="h-10 min-w-0 flex-1 bg-transparent text-[16px] text-foreground outline-none placeholder:text-faint sm:text-[14px]"
        />
      </label>
      {checkResult && (
        <div className={cn("flex flex-col gap-1 rounded-[20px] px-4 py-3 text-[13px]", checkResult.bloques.length || checkResult.aVerifier.length ? "bg-wait-soft text-wait" : "bg-panel text-muted-foreground")}>
          {checkResult.bloques.length > 0 && <span>Ne pas proposer : {checkResult.bloques.join(", ")}</span>}
          {checkResult.aVerifier.length > 0 && <span>À vérifier avant : {checkResult.aVerifier.join(", ")}</span>}
          {!checkResult.bloques.length && !checkResult.aVerifier.length && <span>Aucun créateur en exclusivité contre {check.trim()}.</span>}
        </div>
      )}

      <InlineForm open={formOpen} title={draft.id ? "Modifier l'exclusivité" : "Nouvelle exclusivité"} onClose={() => setFormOpen(false)} onSubmit={() => submit()} submitLabel={draft.id ? "Enregistrer" : "Suivre"}>
        {draft.quote && (
          <p className="rounded-[20px] bg-panel px-3.5 py-2.5 text-[12.5px] leading-snug text-muted-foreground sm:basis-full">
            Lu dans le contrat : « {draft.quote} »
          </p>
        )}
        <CreatorPickerField label="Créateur" value={draft.creator} onChange={(v) => setDraft({ ...draft, creator: v })} creators={creators} className="sm:min-w-[180px]" />
        <TextField label="Marque" value={draft.brand} onChange={(v) => setDraft({ ...draft, brand: v })} />
        <TextField label="Secteur interdit" value={draft.scope} onChange={(v) => setDraft({ ...draft, scope: v })} placeholder="ex. vêtements de sport" />
        <TextField label="Concurrents" value={draft.competitors} onChange={(v) => setDraft({ ...draft, competitors: v })} placeholder="ex. Adidas, Puma" />
        <TextField label="Début" type="date" value={draft.start} onChange={(v) => setDraft({ ...draft, start: v })} />
        <TextField label="Fin" type="date" value={draft.end} onChange={(v) => setDraft({ ...draft, end: v })} />
        <TextAreaField label="Points clés (un par ligne)" value={draft.points} onChange={(v) => setDraft({ ...draft, points: v })} rows={4} placeholder="ex. Droits d'usage : 6 mois, réseaux de la marque" />
      </InlineForm>

      {toConfirm.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <h3 className="flex items-center gap-1.5 px-1 text-[13px] font-medium text-muted-foreground">
            À vérifier · {toConfirm.length}
            <HelpTip title="À vérifier">
              <p>Lues toutes seules dans des contrats reçus par mail, jamais confirmées : souvent une erreur de lecture (licence non exclusive, « exclusivement »…).</p>
              <p>En attendant, l'app et Claude les signalent « à vérifier » avant de proposer le créateur, sans le bloquer. Ouvre le contrat, puis confirme ou écarte.</p>
            </HelpTip>
          </h3>
          {toConfirm.map((e) => (
            <div key={e.id} className="flex flex-col gap-3 rounded-[20px] border border-dashed border-border bg-surface p-4 sm:p-5">
              <div className="min-w-0">
                <div className="truncate text-[16px] font-medium text-foreground">
                  {e.creator ? titleCase(e.creator) : "Créateur à préciser"} × {e.brand || "marque à préciser"}
                </div>
                <div className="mt-1 text-[12.5px] text-muted-foreground">
                  {fmtDay(e.start)} → {e.end ? fmtDay(e.end) : "sans fin lue"}{e.scope ? ` · ${e.scope}` : ""}
                  {e.competitors.length > 0 ? ` · ${e.competitors.join(", ")}` : ""}
                </div>
              </div>
              {e.quote && <p className="rounded-[20px] bg-panel px-3.5 py-2.5 text-[12.5px] leading-snug text-muted-foreground">« {e.quote} »</p>}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                {e.mail && (
                  <button type="button" onClick={() => openMail(e.mail!)} className="flex items-center gap-1.5 text-[12.5px] font-medium text-primary hover:underline">
                    <Mail className="h-3.5 w-3.5" /> Voir le mail
                  </button>
                )}
                {e.docPath && (
                  <button type="button" onClick={() => openPdf(e.docPath as string)} className="flex items-center gap-1.5 text-[12.5px] font-medium text-primary hover:underline">
                    <FileText className="h-3.5 w-3.5" /> Voir le contrat
                  </button>
                )}
                <span className="flex-1" />
                <button type="button" onClick={() => setConfirmDel(e)} className="h-9 rounded-full px-3 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground">
                  Écarter
                </button>
                <button type="button" onClick={() => openEdit(e)} className="h-9 rounded-full border border-border bg-surface px-3.5 text-[13px] font-medium text-foreground transition-colors hover:bg-rowhover">
                  Modifier
                </button>
                <button type="button" onClick={() => void confirm(e)} className="h-9 rounded-full bg-primary px-4 text-[13px] font-medium text-primary-foreground transition-opacity hover:opacity-90">
                  Confirmer
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {fromContracts.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <h3 className="px-1 text-[13px] font-medium text-muted-foreground">Dans tes contrats · {fromContracts.length}</h3>
          {fromContracts.map(({ c, d }) => (
            <div key={c.id} className="flex flex-wrap items-center gap-3 rounded-[20px] border border-dashed border-border bg-surface px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[14px] font-medium text-foreground">{titleCase(c.ctName)} × {c.brand}</div>
                <div className="text-[12px] text-muted-foreground">{d.scope} · {fmtDay(d.start)} → {d.end ? fmtDay(d.end) : "durée du contrat"}</div>
              </div>
              <button type="button" onClick={() => void follow(c, d)} className="h-10 shrink-0 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground transition-opacity hover:opacity-90">
                Suivre
              </button>
            </div>
          ))}
        </section>
      )}

      {loading && !list.length ? (
        <div className="flex justify-center py-10"><Spin size={18} /></div>
      ) : list.length === toConfirm.length && !toConfirm.length ? (
        <div className="rounded-[20px] border border-border bg-surface p-8 text-center text-sm text-muted-foreground shadow-card">Aucune exclusivité suivie.</div>
      ) : (
        <>
          {section("En cours", groups.en_cours)}
          {section("À venir", groups.a_venir)}
          {groups.terminee.length > 0 && (
            <button type="button" onClick={() => setShowEnded((v) => !v)} className="px-1 text-[13px] font-medium text-muted-foreground hover:text-foreground">
              {showEnded ? "Masquer les terminées" : `Terminées · ${groups.terminee.length}`}
            </button>
          )}
          {showEnded && section("Terminées", groups.terminee)}
        </>
      )}

      {confirmDel && (
        <ConfirmDialog
          title="Retirer cette exclusivité ?"
          message={`${confirmDel.creator.trim() ? titleCase(confirmDel.creator) : "Créateur à préciser"} × ${confirmDel.brand.trim() || "marque à préciser"} ne sera plus vérifiée.`}
          confirmLabel="Retirer"
          danger
          onConfirm={() => void del(confirmDel)}
          onCancel={() => setConfirmDel(null)}
        />
      )}
      {doute && (
        <ConfirmDialog
          title="La phrase lue ne prouve pas l'exclusivité"
          message={`« ${doute.quote} » : cette phrase ne parle pas d'une exclusivité du créateur (licence non exclusive, « exclusivement » au sens de « seulement »…). Confirme seulement si le contrat en prévoit vraiment une ailleurs.`}
          confirmLabel="Confirmer"
          onConfirm={() => {
            const { suite } = doute;
            setDoute(null);
            suite();
          }}
          onCancel={() => setDoute(null)}
        />
      )}
    </div>
  );
}
