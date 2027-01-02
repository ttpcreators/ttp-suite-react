import { glisser } from "@/lib/glisser";
import { FicheOuverte, RetourFiche } from "@/components/mobile/retour-fiche";
import { supabase } from "@/lib/supabase";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { cn } from "@/lib/utils";
import { useSearch, matchQuery } from "@/lib/search";
import { dbInsert, dbUpdate, nextOrder } from "@/lib/db";
import { dbTrash } from "@/lib/trash";
import { toast } from "@/components/ui/toast";
import { toastTrashed } from "@/lib/trashUndo";
import { mergeAppStateKey, useAppState, type AppState } from "@/lib/appState";
import {
  AddButton,
  InlineForm,
  TextField,
  TextAreaField,
  SelectField,
} from "@/components/ui/form";
import { ActionMenu } from "@/components/ui/action-menu";
import { ArrowRight, Handshake, Pencil, Trash2, PanelsTopLeft, Columns3, ChevronLeft, Mail, Clock, UserRound, Search } from "@/components/icons";
import { CreatorPickerField } from "@/components/ui/creator-picker";
import { todayParis, useBlockedCreators, useExclusivites } from "@/lib/useExclusivites";
import { conflictsFor } from "../../supabase/functions/_shared/exclusivites.ts";
import { useCreators } from "@/lib/useCreators";
import { cachetOf, collabFromProspect, type Proposal } from "@/lib/prospectProposal";
import { markProspectSigned, proposalColumnsReady, prospectCollabId } from "@/lib/prospectsDb";
import { openCollab } from "@/lib/collabLinksDb";
import { fmtAgoDays, fmtAgoSince, fmtDay } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { FilterPanel } from "@/components/ui/filter-panel";
import { useIsPhone } from "@/lib/iosUi";
import { HelpTip } from "@/components/ui/help-tip";
import { TONE_PILL, TONE_TEXT } from "@/lib/statusTone";
import {
  IMMOBILE_JOURS, cleMarque, clientesQuiDorment, dernierEchange, dernierMouvement, joursImmobile, plusAnciennesDabord,
  quelMouvement, updatedAtAbsente, type MarqueDormante,
} from "@/lib/prospectMouvement";
import type { CollabIn } from "../../supabase/functions/_shared/marquesDormantes.ts";
import { useEffect, useState, type ReactNode } from "react";
import { useStickyState } from "@/lib/useStickyState";
import { requestIntent, useIntent } from "@/lib/openIntent";
import { TtpProposition } from "@/components/icons/ttp-icons";
import { StatsBento } from "@/components/ui/stats-bento";
import { BrandTile, DetailRows, MasterList } from "@/components/brand-tile";
import { Picker } from "@/components/ui/form";
import { CachetField } from "@/components/cachet-field";
import { NewMailDialog } from "@/components/mail-tools";
import { priceRange } from "@/lib/pricingForm";
import { formatEuro } from "@/lib/money";
import { firstNameOf } from "@/lib/gifting";
import { negotiationCounts, stageEnregistre } from "@/lib/collabTabs";
import { useLiveKey } from "@/lib/useLive";
import { getCache, setCache } from "@/lib/viewCache";
import { PageHeaderRow } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/animated-tabs";
import { BrandIgInline } from "@/components/BrandInstagram";
import { useIgColumn, type IgBrand } from "@/lib/instagram";
import { myDisplayName } from "@/lib/team";
import { FilCommentaires } from "@/components/comment-thread";
import { AlfredSurFiche } from "@/components/alfred-app";
import { buildDeepLink } from "@/lib/deepLink";
import { cibleProspect } from "../../supabase/functions/_shared/commentaires.ts";
import { RAISONS_PERTE, type RaisonPerte } from "@/lib/pilotage";
import {
  CHAMPS_RELAIS, CHAMPS_VIDES, PORTEURS, champsManquants, issueDe, lignesRelais, noteRelais, porteurDe, porteurDeNom, porteurLabel,
  relaisDe, resultatDeStage, type ChampsRelais, type Porteur, type Relais,
} from "../../supabase/functions/_shared/dealsEquipe.ts";
import { LoadingRows } from "@/components/ui/loading";
import { EmptyState } from "@/components/ui/empty-state";

type Row = {
  id: string;
  brand: string;
  contact: string | null;
  value: string | null;
  stage: string | null;
  tone: "success" | "warning" | "danger" | "neutral" | "info" | null;
  sort_order: number | null;
  // Colonnes du SQL 2026-10-23-prospects-proposition.sql (absentes avant lui).
  creator?: string | null;
  deliverables?: string | null;
  proposal?: Proposal | null;
  contact_id?: string | null;
  collab_id?: string | null;
  // Dernier mouvement du prospect (SQL 2026-11-27, posé par la base ; absente avant).
  updated_at?: string | null;
};

// Ordre de colonnes fidèle à l'original (app.js : stages), puis « Perdue » en dernier : une
// piste perdue sort des chiffres et n'est jamais montrée au créateur (constats D2, W22).
/** Maintenant, en ISO : appelé par les actions (enregistrer, passer à Marc), jamais pendant l'affichage. */
const maintenant = () => new Date().toISOString();

const STAGE_ORDER = ["Prospection", "Contact", "Négociation", "Signé", "Perdu"];
// Libellés affichés (les valeurs enregistrées restent celles de STAGE_ORDER).
const STAGE_LABEL: Record<string, string> = {
  Prospection: "Repérée",
  Contact: "Contactée",
  Négociation: "En négociation",
  Signé: "Signée",
  Perdu: "Perdue",
};
const stageLabel = (s: string) => STAGE_LABEL[s] ?? s;
// Étape d'une ligne pour les colonnes et les filtres : un libellé écrit par le connecteur
// (« Repérée », « Perdue »…) rejoint la colonne de sa valeur, au lieu d'en ouvrir une deuxième.
const stageKey = (s: string | null | undefined) => stageEnregistre(s) ?? s ?? "Sans étape";

// Couleur de la pastille par tone (équivalents de toneHex de l'original).
const DOT_CLASS: Record<NonNullable<Row["tone"]>, string> = {
  success: "bg-signal",
  info: "bg-indigo",
  neutral: "bg-cyan",
  warning: "bg-amber",
  danger: "bg-signal",
};

const STAGE_OPTIONS = STAGE_ORDER.map((s) => ({ value: s, label: stageLabel(s) }));

// Onglet « Clientes qui dorment » de la barre des étapes : la liste d'Alfred (marques_dormantes),
// pas une étape du pipeline.
const DORMANTES = "__dormantes__";
const chipLabel = (s: string) => (s === DORMANTES ? "Clientes qui dorment" : stageLabel(s));

type ContactRow = { id: string; brand: string | null; person: string | null; email: string | null; touches?: unknown; last_contacted?: string | null };

/**
 * `embedded` : onglet « Négociations » de la page Collabs (classeur). Maître-détail par
 * défaut (Colonnes en option), compteurs en tête, « Écrire » au contact de la marque. La page
 * Pipeline autonome (anciens liens) reste identique.
 */
export function Prospection({ embedded = false, onFiche }: { embedded?: boolean; onFiche?: (ouverte: boolean) => void } = {}) {
  // Lot 8, puis idée 12 du 13/12 : prospects passés à Marc pour le closing, avec 4 champs
  // obligatoires (blob agence `prospectRelais`, clé = id ; forme dans _shared/dealsEquipe.ts).
  const { data: relaisBlob } = useAppState<Record<string, Relais>>((st: AppState) => (st.prospectRelais as Record<string, Relais> | undefined) ?? {});
  const phone = useIsPhone();
  const [relaisLocal, setRelaisLocal] = useState<Record<string, Relais | null>>({});
  const relais: Record<string, Relais> = Object.fromEntries(
    Object.entries({ ...(relaisBlob ?? {}), ...relaisLocal }).filter((e): e is [string, Relais] => !!e[1]),
  );
  const setRelais = async (id: string, v: Relais | null) => {
    setRelaisLocal((m) => ({ ...m, [id]: v }));
    const ok = v ? await mergeAppStateKey("prospectRelais", { [id]: v }) : await mergeAppStateKey("prospectRelais", {}, [id]);
    if (!ok) {
      setRelaisLocal(({ [id]: _drop, ...rest }) => rest);
      toast("Non enregistré, réessaie");
    } else toast(v ? "Passé à Marc pour le closing ✓" : "Retiré ✓");
    return ok;
  };
  const [relaisPour, setRelaisPour] = useState<Row | null>(null);
  const [champs, setChamps] = useState<ChampsRelais>(CHAMPS_VIDES);
  // Idée 14 : qui suit chaque marque, Gianni ou Marc (blob `prospectSuivi`, clé = id).
  const { data: suiviBlob } = useAppState<Record<string, Porteur>>((st: AppState) => (st.prospectSuivi as Record<string, Porteur> | undefined) ?? {});
  const [suiviLocal, setSuiviLocal] = useState<Record<string, Porteur>>({});
  const suivi: Record<string, Porteur> = { ...(suiviBlob ?? {}), ...suiviLocal };
  const porteurOf = (id: string) => porteurDe(id, suivi, relais);
  const setSuivi = async (id: string, p: Porteur, quiet = false) => {
    setSuiviLocal((m) => ({ ...m, [id]: p }));
    const ok = await mergeAppStateKey("prospectSuivi", { [id]: p });
    if (!ok) {
      setSuiviLocal(({ [id]: _drop, ...rest }) => rest);
      toast("Non enregistré, réessaie");
    } else if (!quiet) toast(`Suivie par ${porteurLabel(p)} ✓`);
  };
  // Le compte connecté (id et prénom) : qui passe à Marc, qui ferme un deal (la cloche prévient l'autre).
  const [moi, setMoi] = useState<{ uid: string; nom: string } | null>(null);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const { data } = await supabase.auth.getSession();
      const uid = data.session?.user.id ?? "";
      const nom = uid ? await myDisplayName() : "";
      if (alive && uid) setMoi({ uid, nom });
    })();
    return () => {
      alive = false;
    };
  }, []);
  const moiPorteur = porteurDeNom(moi?.nom);
  // Idée 13 : une marque suivie par Gianni passe en « Perdue » : la raison d'abord, il est prévenu avec.
  const [perte, setPerte] = useState<{ r: Row; next: string } | null>(null);
  const [raison, setRaison] = useState("");
  const [motPerte, setMotPerte] = useState("");
  const [rows, setRows] = useState<Row[] | null>(() =>
    getCache<Row[]>("prospects"),
  );
  const [error, setError] = useState(false);
  const { query } = useSearch();
  const live = useLiveKey();

  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null); // null = création
  const [brand, setBrand] = useState("");
  const [contact, setContact] = useState("");
  const [value, setValue] = useState("");
  const [stage, setStage] = useState(STAGE_ORDER[0]);
  const [stageFilter, setStageFilter] = useState("Tous");
  const [layout, setLayout] = useStickyState<"detail" | "colonnes">("collabs:nego-vue", ["detail", "colonnes"], "detail");
  const detailMode = embedded && layout === "detail";
  const [selId, setSelId] = useState<string | null>(null);
  const [phoneDetail, setPhoneDetail] = useState(false);
  // Notification ou mention sur une négociation : sa fiche.
  useIntent("prospect:voir", (id) => {
    if (!id) return;
    setStageFilter("Tous");
    setLayout("detail");
    setSelId(id);
    setPhoneDetail(true);
  });
  const [mail, setMail] = useState<{ key: string; to: string; subject: string; body: string } | null>(null);
  // Contacts des marques (fiche Contacts) : lien contact_id, sinon même nom de marque. Leur
  // journal (touches, last_contacted) donne le dernier échange noté avec la marque.
  // null tant qu'ils ne sont pas lus avec succès (chargement, ou lecture ratée) : le badge
  // « Immobile », le compteur, l'ordre « anciennes » et « Clientes qui dorment » restent alors
  // cachés, plutôt que calculés sans les échanges (faux « immobiles »).
  const [brandContacts, setBrandContacts] = useState<ContactRow[] | null>(null);
  const contactsLus = brandContacts ?? [];
  useEffect(() => {
    let alive = true;
    void fetchAllRows((from, to) => supabase.from("contacts").select("id, brand, person, email, touches, last_contacted").order("id").range(from, to)).then(({ data, error }) => {
      if (alive && !error && data) setBrandContacts(data as ContactRow[]);
    });
    return () => {
      alive = false;
    };
  }, []);
  // Collabs (marque, créateur, étape, statut, dates) : pour « Clientes qui dorment », la règle
  // d'Alfred. Lecture ratée : l'onglet ne s'affiche pas.
  const [collabsLite, setCollabsLite] = useState<CollabIn[] | null>(null);
  useEffect(() => {
    let alive = true;
    void supabase.from("collabs").select("brand, creator, step, status, updated_at, created_at").limit(5000).then(({ data, error }) => {
      if (alive && !error && data) setCollabsLite(data as CollabIn[]);
    });
    return () => {
      alive = false;
    };
  }, []);
  // Ordre des marques : celui du pipeline, ou le dernier mouvement le plus ancien d'abord.
  const [ordre, setOrdre] = useStickyState<"pipeline" | "anciennes">("collabs:nego-ordre", ["pipeline", "anciennes"], "pipeline");
  // Chiffres Instagram de la marque (fiche contact du même nom, mis à jour par ig-sync).
  const [igByBrand] = useIgColumn<IgBrand>("contacts", "brand");

  // « Transformer en collab » : créateur, livrables et cachet repris de la proposition.
  const creators = useCreators();
  const [convert, setConvert] = useState<Row | null>(null);
  const [cvCreator, setCvCreator] = useState("");
  const blockedCv = useBlockedCreators(convert?.brand); // exclusivité avec un concurrent : signalé
  const { list: exclus } = useExclusivites();
  /** Exclusivité d'un créateur qui interdit cette marque (« Exclu Nike · 12 déc. »), sinon null. */
  const excluOf = (creator: string | null | undefined, brand: string) => {
    if (!creator) return null;
    const hit = conflictsFor(exclus, creator, brand, todayParis())[0];
    return hit ? `Exclu ${hit.brand}${hit.end ? ` · ${fmtDay(hit.end)}` : ""}` : null;
  };
  const [cvDeliv, setCvDeliv] = useState("");
  const [cvCachet, setCvCachet] = useState("");
  const [cvCachetBad, setCvCachetBad] = useState<string | null>(null);
  const startConvert = (r: Row) => {
    setConvert(r);
    setCvCreator(r.creator ?? r.proposal?.creator ?? "");
    setCvDeliv(r.deliverables ?? r.proposal?.deliverables ?? "");
    setCvCachet(cachetOf(r));
    setCvCachetBad(null);
  };
  const submitConvert = async () => {
    const r = convert;
    if (!r) return;
    if (cvCachetBad) return toast(cvCachetBad);
    // Déjà signé par un collègue entre-temps : on ouvre sa collab au lieu d'en créer une deuxième.
    const already = await prospectCollabId(r.id);
    if (already) {
      setRows((rs) => (rs ?? []).map((x) => (x.id === r.id ? { ...x, stage: "Signé", collab_id: already } : x)));
      setConvert(null);
      toast("Déjà signé : collab ouverte");
      return void openCollab(already);
    }
    const { data: last } = await supabase.from("collabs").select("sort_order").order("sort_order", { ascending: false }).limit(1);
    const order = ((last?.[0] as { sort_order?: number } | undefined)?.sort_order ?? 0) + 1;
    const created = await dbInsert("collabs", collabFromProspect(r, { creator: cvCreator, deliverables: cvDeliv, cachet: cvCachet }, order));
    if (!created) return toast("Erreur, réessaie");
    const collabId = (created as { id: string }).id;
    const ok = await markProspectSigned(r.id, collabId);
    if (ok) {
      setRows((rs) => (rs ?? []).map((x) => (x.id === r.id ? { ...x, stage: "Signé", collab_id: collabId } : x)));
      void suiteEtape(r, "Signé");
      // Deal amené par Gianni : la collab lui est comptée (apporteur, page Objectifs).
      if (porteurOf(r.id) === "gianni") void mergeAppStateKey("collabApporteur", { [collabId]: "gianni" });
    }
    setConvert(null);
    toast(ok ? "Collab créée ✓" : "Collab créée, mais le prospect n'est pas passé en « Signé »");
    void openCollab(collabId);
  };

  useEffect(() => {
    let active = true;
    void (async () => {
      const full = await proposalColumnsReady();
      const cols = full ? "id, brand, contact, value, stage, tone, sort_order, creator, deliverables, proposal, contact_id, collab_id" : "id, brand, contact, value, stage, tone, sort_order";
      const load = (c: string) => supabase.from("prospects").select(c).order("sort_order");
      // Date du dernier changement (SQL 2026-11-27) ; colonne absente : on recharge sans elle.
      let res = await load(`${cols}, updated_at`);
      if (updatedAtAbsente(res.error)) res = await load(cols);
      const { data, error } = res;
      if (!active) return;
      // Échec d'un rafraîchissement : on garde la liste déjà affichée (jamais vidée)
      if (error) {
        setError(true);
        setRows((r) => r ?? []);
        return;
      }
      const list = (data as unknown as Row[]) ?? [];
      setCache("prospects", list);
      setRows(list);
      setError(false); // un chargement réussi efface l'erreur précédente
    })();
    return () => {
      active = false;
    };
  }, [live]);

  const resetForm = () => {
    setFormOpen(false);
    setEditId(null);
    setBrand("");
    setContact("");
    setValue("");
    setStage(STAGE_ORDER[0]);
    setRaison("");
    setMotPerte("");
  };
  const startEdit = (r: Row) => {
    setEditId(r.id);
    setBrand(r.brand);
    setContact(r.contact ?? "");
    setValue(r.value && r.value !== "—" ? r.value : "");
    setStage(stageEnregistre(r.stage) ?? r.stage ?? STAGE_ORDER[0]);
    setFormOpen(true);
  };
  // Modification (marque, contact, valeur, étape) : optimiste avec retour arrière si échec.
  const saveEdit = async (id: string, patch: Partial<Row>) => {
    const before = rows ?? [];
    // La base repose updated_at à l'écriture : la ligne n'est plus « immobile » tout de suite.
    const now = maintenant();
    setRows(before.map((r) => (r.id === id ? { ...r, ...patch, ...(r.updated_at !== undefined ? { updated_at: now } : {}) } : r)));
    if (await dbUpdate("prospects", id, patch)) return true;
    setRows(before);
    toast("Erreur, réessaie");
    return false;
  };

  // Idée 13 : après un changement d'étape réussi, la fin du deal est notée (blob `prospectIssue`)
  // pour prévenir celui qui suit la marque (sa cloche), avec la raison de la perte (`prospectPerte`,
  // la même que la page Pilotage). Une piste rouverte efface la fin notée.
  const suiteEtape = async (r: Row, next: string, extra?: { raison?: string; detail?: string }) => {
    const avant = resultatDeStage(r.stage);
    const apres = resultatDeStage(next);
    if (avant === apres) return;
    if (!apres) {
      await mergeAppStateKey("prospectIssue", {}, [r.id]);
      return;
    }
    const raisonNotee: RaisonPerte | undefined = apres === "perdu" ? RAISONS_PERTE.find((x) => x === extra?.raison) : undefined;
    const oks = await Promise.all([
      mergeAppStateKey("prospectIssue", { [r.id]: issueDe(apres, r.brand, maintenant(), { nom: moi?.nom, uid: moi?.uid }, extra?.detail ?? "") }),
      ...(raisonNotee ? [mergeAppStateKey("prospectPerte", { [r.id]: raisonNotee })] : []),
    ]);
    if (oks.some((x) => !x)) toast(porteurOf(r.id) === "gianni" ? "Étape enregistrée, mais Gianni n'a pas été prévenu" : "Étape enregistrée, mais la fin du deal n'est pas notée");
  };
  // Changement d'étape depuis le menu d'une carte ou le sélecteur du détail.
  const passerEtape = (r: Row, next: string) => {
    if (resultatDeStage(next) === "perdu" && resultatDeStage(r.stage) !== "perdu" && porteurOf(r.id) === "gianni") {
      setRaison("");
      setMotPerte("");
      setPerte({ r, next });
      return;
    }
    void saveEdit(r.id, { stage: next }).then((ok) => {
      if (!ok) return;
      toast(`Passé en « ${stageLabel(next)} » ✓`);
      void suiteEtape(r, next);
    });
  };
  const submitPerte = async () => {
    if (!perte) return;
    if (!raison) return toast("Choisis la raison de la perte");
    const { r, next } = perte;
    if (!(await saveEdit(r.id, { stage: next }))) return;
    setPerte(null);
    toast(`Passé en « ${stageLabel(next)} » ✓`);
    await suiteEtape(r, next, { raison, detail: motPerte });
  };
  const submitRelais = async () => {
    if (!relaisPour) return;
    const manque = champsManquants(champs);
    if (manque.length) return toast(manque.length === 1 ? `Il manque : ${manque[0]}` : `Il manque ${manque.length} champs sur 4`);
    if (await setRelais(relaisPour.id, relaisDe(champs, maintenant(), { nom: moi?.nom, uid: moi?.uid }, relaisPour.brand))) setRelaisPour(null);
  };
  // Formulaire « Modifier » : passer une marque de Gianni en « Perdue » demande aussi la raison.
  const editAvant = editId ? rows?.find((x) => x.id === editId) ?? null : null;
  const perteRequise = !!editAvant && resultatDeStage(stage) === "perdu" && resultatDeStage(editAvant.stage) !== "perdu" && porteurOf(editAvant.id) === "gianni";

  const submit = async () => {
    if (!brand.trim()) {
      toast("Renseigne la marque");
      return;
    }
    if (editId) {
      if (perteRequise && !raison) return toast("Choisis la raison de la perte");
      const avant = editAvant;
      const extra = { raison, detail: motPerte };
      const ok = await saveEdit(editId, { brand: brand.trim(), contact: contact.trim() || null, value: value.trim() || "—", stage });
      if (ok) {
        toast("Prospect modifié ✓");
        if (avant) void suiteEtape(avant, stage, extra);
        resetForm();
      }
      return;
    }
    const row = {
      brand: brand.trim(),
      contact: contact.trim() || null,
      value: value.trim() || "—",
      stage,
      tone: "neutral" as const,
      sort_order: nextOrder(rows ?? []),
    };
    const created = await dbInsert("prospects", row);
    if (!created) {
      toast("Erreur, réessaie");
      return;
    }
    setRows([created as unknown as Row, ...(rows ?? [])]);
    setError(false);
    toast("Prospect ajouté ✓");
    // Idée 14 : la marque est suivie par la personne qui l'ajoute.
    if (moiPorteur) void setSuivi((created as { id: string }).id, moiPorteur, true);
    resetForm();
  };

  // Erreur affichée seulement s'il n'y a rien à montrer
  const showError = error && !rows?.length;

  // Dernier mouvement de chaque marque (échange noté ou changement de la ligne) et pistes
  // ouvertes immobiles depuis IMMOBILE_JOURS (src/lib/prospectMouvement.ts). Seulement une fois
  // les contacts lus : sans leurs échanges, une marque relancée hier paraîtrait immobile.
  const nowMs = Date.now();
  const mouvementOf = (r: Row) => (brandContacts ? dernierMouvement(r, brandContacts) : null);
  const immobileOf = (r: Row) => (brandContacts ? joursImmobile(r, brandContacts, nowMs) : null);
  const immobiles = rows && brandContacts ? rows.filter((r) => immobileOf(r) !== null).length : 0;
  // Ordre « les plus anciennes d'abord » : seulement avec les contacts (sinon celui du pipeline).
  const ordreEff = brandContacts ? ordre : "pipeline";

  const header = (
    <PageHeaderRow>
      <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
        {rows === null || showError ? null : (
          <>
            <span className="iphone:hidden">{`${rows.length} marque${rows.length > 1 ? "s" : ""} en cours`}</span>
            {immobiles > 0 && (
              <>
                <span className="iphone:hidden">·</span>
                <span className={TONE_TEXT.wait}>{`${immobiles} immobile${immobiles > 1 ? "s" : ""} depuis ${IMMOBILE_JOURS} j ou +`}</span>
                <HelpTip title="Marques immobiles">
                  <p>Aucun échange ni changement depuis {IMMOBILE_JOURS} jours.</p>
                </HelpTip>
              </>
            )}
          </>
        )}
      </div>
      <AddButton label={embedded ? "Négociation" : "Prospect"} onClick={() => { resetForm(); setFormOpen(true); }} />
    </PageHeaderRow>
  );

  const convertForm = (
    <InlineForm
      open={!!convert}
      title={convert ? `Collab ${convert.brand}` : "Collab"}
      onClose={() => setConvert(null)}
      onSubmit={submitConvert}
      submitLabel="Créer"
    >
      <CreatorPickerField label="Créateur" value={cvCreator} onChange={setCvCreator} creators={creators} blocked={blockedCv} />
      <TextField label="Livrables" value={cvDeliv} onChange={setCvDeliv} placeholder="ex. 2 reels Instagram" />
      <CachetField value={cvCachet} onChange={setCvCachet} onInvalid={setCvCachetBad} />
    </InlineForm>
  );

  const raisonOptions = RAISONS_PERTE.map((x) => ({ value: x, label: x }));
  const relaisForm = (
    <InlineForm
      open={!!relaisPour}
      title={relaisPour ? `${relaisPour.brand} : passer à Marc` : "Passer à Marc"}
      onClose={() => setRelaisPour(null)}
      onSubmit={submitRelais}
      submitLabel="Transmettre"
    >
      <p className="text-[13px] leading-snug text-muted-foreground">Les 4 champs sont obligatoires : Marc reprend la marque avec.</p>
      {CHAMPS_RELAIS.map((c) =>
        c.key === "besoin" ? (
          <TextAreaField key={c.key} label={c.label} value={champs[c.key]} onChange={(v) => setChamps((m) => ({ ...m, [c.key]: v }))} placeholder={c.placeholder} rows={2} />
        ) : (
          <TextField key={c.key} label={c.label} value={champs[c.key]} onChange={(v) => setChamps((m) => ({ ...m, [c.key]: v }))} placeholder={c.placeholder} />
        ),
      )}
    </InlineForm>
  );
  const perteForm = (
    <InlineForm
      open={!!perte}
      title={perte ? `${perte.r.brand} : perdue` : "Perdue"}
      onClose={() => setPerte(null)}
      onSubmit={submitPerte}
      submitLabel="Enregistrer"
    >
      <p className="text-[13px] leading-snug text-muted-foreground">
        {moiPorteur === "gianni" ? "La raison sert au bilan des deals perdus." : "Gianni suit cette marque : il est prévenu dans sa cloche, avec la raison."}
      </p>
      <SelectField label="Raison de la perte" value={raison} onChange={setRaison} options={raisonOptions} />
      <TextField label={moiPorteur === "gianni" ? "Précision" : "Un mot pour Gianni"} value={motPerte} onChange={setMotPerte} placeholder="Facultatif" />
    </InlineForm>
  );

  const form = (
    <InlineForm
      open={formOpen}
      title={editId ? (embedded ? "Modifier la négociation" : "Modifier le prospect") : embedded ? "Nouvelle négociation" : "Nouveau prospect"}
      onClose={resetForm}
      onSubmit={submit}
      submitLabel={editId ? "Enregistrer" : "Ajouter"}
    >
      <TextField label="Marque" value={brand} onChange={setBrand} />
      <TextField label="Contact" value={contact} onChange={setContact} />
      <TextField
        label="Budget estimé"
        value={value}
        onChange={setValue}
        placeholder="ex. 32 000 €"
      />
      <SelectField
        label="Étape"
        value={stage}
        onChange={setStage}
        options={STAGE_OPTIONS}
      />
      {perteRequise && (
        <>
          <SelectField label="Raison de la perte" value={raison} onChange={setRaison} options={raisonOptions} />
          <TextField label={moiPorteur === "gianni" ? "Précision" : "Un mot pour Gianni"} value={motPerte} onChange={setMotPerte} placeholder="Facultatif" />
        </>
      )}
    </InlineForm>
  );

  if (rows === null) {
    return (
      <div>
        {header}
        {form}
        {convertForm}
        {relaisForm}
        {perteForm}
        <LoadingRows label="Chargement" />
      </div>
    );
  }

  if (showError || rows.length === 0) {
    return (
      <div>
        {header}
        {form}
        {convertForm}
        {relaisForm}
        {perteForm}
        {showError ? (
          <EmptyState title="Chargement impossible" text="Les marques n'ont pas pu être chargées. Réessaie dans un instant." />
        ) : (
          <EmptyState icon={Handshake} title="Aucune marque en cours" text="Ajoute une marque à démarcher : elle avance ici d'étape en étape." action={{ label: embedded ? "Nouvelle négociation" : "Nouveau prospect", onClick: () => { resetForm(); setFormOpen(true); } }} />
        )}
      </div>
    );
  }

  // Stages présents dans les données, dans l'ordre canonique du pipeline puis
  // toute étape hors liste (pour les chips de filtre).
  const presentStages = new Set(rows.map((row) => stageKey(row.stage)));
  // Clientes qui dorment : la liste d'Alfred (marques_dormantes), onglet affiché s'il y en a.
  // Contacts et collabs lus tous les deux : sans le journal des contacts, la règle « échange noté
  // depuis moins de 30 jours » ne s'appliquerait pas.
  const dormantes: MarqueDormante[] = collabsLite && brandContacts ? clientesQuiDorment(collabsLite, rows, brandContacts, todayParis()) : [];
  const stageChips = [
    "Tous",
    ...STAGE_ORDER.filter((s) => presentStages.has(s)),
    ...[...presentStages].filter((s) => !STAGE_ORDER.includes(s)),
    ...(dormantes.length ? [DORMANTES] : []),
  ];
  // Étape filtrée disparue (dernière ligne déplacée/supprimée) → on retombe sur « Tous ».
  const effStage = stageChips.includes(stageFilter) ? stageFilter : "Tous";
  const dormantMode = effStage === DORMANTES;

  const stageTabs = (
    <Tabs
      label="Filtrer par étape"
      items={stageChips.map((chip) => ({ value: chip, label: chipLabel(chip), ...(chip === DORMANTES ? { count: dormantes.length } : {}) }))}
      value={effStage}
      onValueChange={setStageFilter}
    />
  );
  const layoutTabs = embedded ? (
    <Tabs
      size="sm"
      label="Affichage des négociations"
      value={layout}
      onValueChange={(v) => setLayout(v as "detail" | "colonnes")}
      items={[
        { value: "detail", label: "Détail", icon: <PanelsTopLeft className="h-3.5 w-3.5" />, hideLabel: "mobile" },
        { value: "colonnes", label: "Colonnes", icon: <Columns3 className="h-3.5 w-3.5" />, hideLabel: "mobile" },
      ]}
    />
  ) : undefined;
  const toolbar = (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 empty:hidden iphone:mb-0">
      {/* Téléphone : l'étape est avec les autres filtres, en haut à côté du titre. */}
      {!phone && stageTabs}
      {/* Filtre d'ordre seulement une fois les contacts lus (dernier échange noté connu). */}
      {!brandContacts && !phone ? layoutTabs : (
        <FilterPanel
          activeCount={(ordre === "anciennes" ? 1 : 0) + (phone && effStage !== "Tous" ? 1 : 0)}
          onClear={() => { setOrdre("pipeline"); if (phone) setStageFilter("Tous"); }}
          groups={[...(phone ? [{
            id: "etape",
            label: "Étape",
            value: effStage,
            onChange: setStageFilter,
            options: stageChips.map((chip) => ({ value: chip, label: chipLabel(chip), count: chip === DORMANTES ? dormantes.length : undefined })),
          }] : []), ...(brandContacts ? [{
            id: "ordre",
            label: "Ordre",
            value: ordre,
            onChange: (v: string) => setOrdre(v === "anciennes" ? "anciennes" : "pipeline"),
            options: [{ value: "pipeline", label: "Pipeline" }, { value: "anciennes", label: "Les plus anciennes d'abord" }],
          }] : [])]}
          right={layoutTabs}
        />
      )}
    </div>
  );

  const matched = rows.filter(
    (row) =>
      matchQuery(query, row.brand, row.contact, row.stage) &&
      (effStage === "Tous" || stageKey(row.stage) === effStage),
  );
  // « Les plus anciennes d'abord » : dernier mouvement le plus ancien en tête de chaque étape.
  const filtered = ordreEff === "anciennes" ? plusAnciennesDabord(matched, (r) => mouvementOf(r)?.date) : matched;

  if (!dormantMode && query.trim() && filtered.length === 0) {
    return (
      <div>
        {header}
        {form}
        {convertForm}
        {relaisForm}
        {perteForm}
        {toolbar}
        <EmptyState icon={Search} title={`Aucun résultat pour « ${query} »`} />
      </div>
    );
  }

  // Groupement par étape : d'abord l'ordre canonique du pipeline, puis toute
  // étape hors liste rencontrée dans les données (fallback "Sans étape").
  const present = new Set(filtered.map((row) => stageKey(row.stage)));
  const stages = [
    ...STAGE_ORDER.filter((s) => present.has(s)),
    ...[...present].filter((s) => !STAGE_ORDER.includes(s)),
  ];

  const removeCard = async (id: string) => {
    const r = rows.find((x) => x.id === id);
    if (await dbTrash("prospects", id, r?.brand ?? "Prospect", r?.contact ?? undefined)) {
      setRows(rows.filter((x) => x.id !== id));
      if (r) toastTrashed("prospects", id, () => setRows((prev) => [r, ...(prev ?? []).filter((x) => x.id !== r.id)]));
      else toast("Déplacé dans la corbeille");
    } else toast("Erreur, réessaie");
  };

  // Fiche contact de la négociation : son lien, sinon la personne écrite dans « Contact »
  // (adresse ou prénom) parmi les contacts de la marque, sinon un contact de la marque
  // (audit du 2 nov., n° 42 : la personne nommée chez la marque, pas l'adresse générique press@).
  const contactOf = (r: Row) => {
    const byId = r.contact_id ? contactsLus.find((c) => c.id === r.contact_id) : undefined;
    if (byId) return byId;
    const said = (r.contact ?? "").trim().toLowerCase();
    if (said) {
      const exact = contactsLus.find((c) => (c.email ?? "").toLowerCase() === said);
      if (exact) return exact;
    }
    const same = contactsLus.filter((c) => (c.brand ?? "").trim().toLowerCase() === r.brand.trim().toLowerCase() && c.email);
    const named = said && !said.includes("@") ? same.find((c) => (c.person ?? "").toLowerCase().split(/\s+/).includes(said.split(/\s+/)[0])) : undefined;
    return named ?? same.find((c) => c.person && c.person !== "—") ?? same[0];
  };
  const photoOf = (name?: string | null) => (name ? creators.find((c) => c.name.toLowerCase() === name.toLowerCase())?.photo_url ?? null : null);
  // Idée 12 : « Passer à Marc pour closer » ouvre le formulaire des 4 champs, pré-remplis avec ce
  // que la fiche sait déjà (budget, contact de la marque).
  const startRelais = (r: Row) => {
    const ct = contactOf(r);
    const personne = ct?.person && ct.person !== "—" ? ct.person : "";
    setChamps({
      ...CHAMPS_VIDES,
      budget: r.value && r.value !== "—" ? r.value : r.proposal ? priceRange(r.proposal.min, r.proposal.max, false) : "",
      decideur: [personne, ct?.email ?? ""].filter(Boolean).join(" · ") || (r.contact ?? ""),
    });
    setRelaisPour(r);
  };
  // Idée 14 : la date du dernier échange noté avec la marque (journal de sa fiche contact, mails envoyés).
  const echangeTxt = (r: Row) => {
    if (!brandContacts) return "";
    const d = dernierEchange(r, brandContacts);
    return d ? `Échange le ${fmtDay(d)}` : "Aucun échange noté";
  };
  /** Badge « Immobile depuis X j » : ce que dit la date, au survol (échange noté ou fiche modifiée). */
  const immobileBadge = (r: Row, className?: string) => {
    const d = immobileOf(r);
    const m = d !== null ? mouvementOf(r) : null;
    if (d === null || !m) return null;
    return (
      <span
        className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold", TONE_PILL.wait, className)}
        title={`${quelMouvement(m)} le ${fmtDay(m.date)}${m.source === "fiche" ? ", aucun échange noté depuis" : ""}`}
      >
        <Clock className="h-3 w-3" /> Immobile depuis {fmtAgoDays(d)}
      </span>
    );
  };

  const bento = embedded ? (() => {
    const c = negotiationCounts(rows);
    return (
      <StatsBento phoneStrip
        className="mb-5"
        primary={{ eyebrow: "Pistes ouvertes", value: String(c.open), caption: `Pas encore signées, sur ${rows.length} marque${rows.length > 1 ? "s" : ""} au total.` }}
        // Sous-ensemble des pistes ouvertes : écrit « dont », avec les autres stades en légende.
        bars={{ label: "Dont en négociation", value: String(c.negotiating), caption: `${c.spotted} repérée${c.spotted > 1 ? "s" : ""} · ${c.contacted} contactée${c.contacted > 1 ? "s" : ""}` }}
        small={{ value: String(c.signed), label: "Signées" }}
        accent={{ value: c.proposed ? formatEuro(c.proposed) : "—", label: "Valeur proposée", icon: Handshake }}
      />
    );
  })() : null;

  // « Clientes qui dorment » : la liste d'Alfred, avec « Écrire » au contact de la marque.
  if (dormantMode) {
    const visibles = dormantes.filter((d) => matchQuery(query, d.marque, ...d.createurs));
    const liste = ordreEff === "anciennes" ? [...visibles].sort((a, b) => a.derniere.localeCompare(b.derniere)) : visibles;
    const contactDeMarque = (marque: string) => {
      const k = cleMarque(marque);
      const same = contactsLus.filter((c) => c.email && cleMarque(c.brand) === k);
      return same.find((c) => c.person && c.person !== "—") ?? same[0];
    };
    return (
      <div>
        {header}
        {form}
        {convertForm}
        {relaisForm}
        {perteForm}
        {bento}
        {toolbar}
        <div className="mb-2 flex items-center gap-1.5 px-1 text-[12px] font-medium text-muted-foreground">
          Sans collab depuis 4 mois ou plus
          <HelpTip title="Clientes qui dorment">
            <p>Elles ont déjà fait une collab, et plus rien depuis 4 mois.</p>
            <p>Relance-les avec les nouveaux chiffres et le dernier bilan.</p>
          </HelpTip>
        </div>
        {liste.length === 0 ? (
          <EmptyState icon={query.trim() ? Search : Handshake} title={query.trim() ? `Aucun résultat pour « ${query} »` : "Aucune marque ici"} />
        ) : (
          <div className="lignes flex flex-col gap-0.5 rounded-[24px] bg-surface p-3">
            {liste.map((d) => {
              const ct = contactDeMarque(d.marque);
              return (
                <div key={d.marque} className="flex min-h-11 items-center gap-3 rounded-[20px] px-2.5 py-2">
                  <BrandTile brand={d.marque} email={ct?.email} creator={d.createurs[0]} photoUrl={photoOf(d.createurs[0])} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-semibold text-foreground">{d.marque}</div>
                    <div className="truncate text-[12px] text-muted-foreground">
                      {[
                        `${d.collabs} collab${d.collabs > 1 ? "s" : ""}`,
                        d.createurs.map((n) => titleCase(n)).join(", "),
                        `dernière il y a ${fmtAgoSince(d.derniere, nowMs)}`,
                      ].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  {ct?.email && (
                    <button
                      type="button"
                      onClick={() => setMail({ key: `dort:${d.marque}`, to: ct.email as string, subject: d.marque, body: "" })}
                      className="flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-field px-4 text-[14px] font-semibold text-foreground transition-colors hover:bg-rowhover"
                    >
                      <Mail className="h-4 w-4" /> Écrire
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <NewMailDialog open={!!mail} floating defaultBox="partnerships" prefill={mail} onClose={() => setMail(null)} />
      </div>
    );
  }

  if (detailMode) {
    const sel = filtered.find((r) => r.id === selId) ?? filtered[0];
    return (
      <div>
        {header}
        {form}
        {convertForm}
        {relaisForm}
        {perteForm}
        <div className={cn(phoneDetail && sel && "max-lg:hidden")}>
          {bento}
          {toolbar}
        </div>
        <div className="grid items-start gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
          <div className={cn("min-w-0", phoneDetail && "max-lg:hidden")}>
            <MasterList
              groups={stages.map((st) => ({ key: st, label: stageLabel(st), items: filtered.filter((r) => stageKey(r.stage) === st) }))}
              selectedId={sel?.id}
              onPick={(id) => {
                glisser("avant", () => {
                  setSelId(id);
                  setPhoneDetail(true);
                });
              }}
              row={(r, on) => ({
                tile: <BrandTile brand={r.brand} email={contactOf(r)?.email} creator={r.creator} photoUrl={photoOf(r.creator)} onAccent={on} />,
                title: `${r.brand}${r.creator ? ` × ${firstNameOf(r.creator)}` : ""}`,
                sub: (() => {
                  const d = immobileOf(r);
                  const imm = d !== null ? `Immobile depuis ${fmtAgoDays(d)}` : "";
                  // Idée 14 : « À closer » une fois passée à Marc, puis le dernier échange noté.
                  return [relais[r.id] ? "À closer" : "", echangeTxt(r), imm, excluOf(r.creator, r.brand) ?? "", r.deliverables ?? "", r.proposal ? priceRange(r.proposal.min, r.proposal.max, false) : r.value && r.value !== "—" ? r.value : ""].filter(Boolean).slice(0, imm ? 4 : 3).join(" · ");
                })(),
                right: porteurLabel(porteurOf(r.id)),
              })}
            />
          </div>
          {sel && (
            <div className={cn("min-w-0", !phoneDetail && "max-lg:hidden")}>
              {phoneDetail && <FicheOuverte dire={onFiche} />}
                  <RetourFiche label="Négociations" onClick={() => setPhoneDetail(false)} ouvert={phoneDetail}><button type="button" onClick={() => setPhoneDetail(false)} className="mb-2 flex min-h-11 items-center gap-1 text-[16px] font-medium text-primary lg:hidden">
                <ChevronLeft className="h-4 w-4" /> Négociations
              </button></RetourFiche>
              {(() => {
                const ct = contactOf(sel);
                const rowsInfo: [string, ReactNode][] = [
                  // Idée 14 : qui suit la marque, changeable ici.
                  ["Suivi par", (
                    <div key="suivi" className="w-[160px] max-w-full">
                      <Picker
                        ariaLabel="Qui suit la marque"
                        size="sm"
                        value={porteurOf(sel.id)}
                        onChange={(v) => void setSuivi(sel.id, v === "gianni" ? "gianni" : "marc")}
                        options={PORTEURS.map((p) => ({ value: p.value, label: p.label }))}
                      />
                    </div>
                  )],
                  ["Créateur", sel.creator ? (
                    <span className="inline-flex flex-wrap items-center gap-2">
                      {titleCase(sel.creator)}
                      {excluOf(sel.creator, sel.brand) && <span className="rounded-full bg-pill-wait text-white px-2 py-0.5 text-[11px] font-medium">{excluOf(sel.creator, sel.brand)}</span>}
                    </span>
                  ) : "—"],
                  ["Livrables", sel.deliverables || sel.proposal?.deliverables || "—"],
                  ["Proposition", sel.proposal ? `${priceRange(sel.proposal.min, sel.proposal.max)} · cible ${formatEuro(sel.proposal.target)}` : sel.value && sel.value !== "—" ? sel.value : "—"],
                  ["Contact", ct ? [ct.person, ct.email].filter(Boolean).join(" · ") || "—" : sel.contact || "—"],
                  ["Proposée le", sel.proposal?.at ? fmtDay(sel.proposal.at) : "—"],
                  // Ligne affichée une fois les contacts lus (sinon la date ignorerait les échanges).
                  ...(brandContacts ? [["Dernier mouvement", (() => {
                    // Le libellé dit ce que date la ligne : un échange noté, ou seulement la fiche modifiée.
                    const m = mouvementOf(sel);
                    if (!m) return "—";
                    const txt = `${quelMouvement(m)} le ${fmtDay(m.date)} · ${fmtAgoSince(m.date, nowMs)}`;
                    return immobileOf(sel) !== null ? <span className={TONE_TEXT.wait}>{txt}</span> : txt;
                  })()] as [string, ReactNode]] : []),
                  // Idée 12 : ce qui a été transmis en passant la marque à Marc.
                  ...(relais[sel.id] ? [
                    ["Passée à Marc", `Le ${fmtDay(relais[sel.id].at)}${relais[sel.id].par ? ` par ${relais[sel.id].par}` : ""}`] as [string, ReactNode],
                    ...lignesRelais(relais[sel.id]).map((l) => [l.label, l.value] as [string, ReactNode]),
                  ] : []),
                ];
                return (
                  <div className="flex flex-col gap-4 rounded-[24px] bg-surface p-4 sm:p-5">
                    <div className="flex items-start gap-3">
                      <BrandTile brand={sel.brand} email={ct?.email} creator={sel.creator} photoUrl={photoOf(sel.creator)} size="lg" />
                      <div className="min-w-0 flex-1">
                        <h2 className="text-[22px] font-semibold leading-tight tracking-[-0.02em] text-foreground [overflow-wrap:anywhere]">
                          {sel.brand}{sel.creator ? ` × ${titleCase(sel.creator)}` : ""}
                        </h2>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <div className="w-[200px] max-w-full">
                            <Picker
                              ariaLabel="Étape de la négociation"
                              size="sm"
                              value={stageEnregistre(sel.stage) ?? sel.stage ?? STAGE_ORDER[0]}
                              onChange={(v) => passerEtape(sel, v)}
                              options={STAGE_OPTIONS}
                            />
                          </div>
                          {relais[sel.id] && <span className="rounded-full bg-field px-2.5 py-1 text-[12px] font-semibold text-foreground">À closer</span>}
                        </div>
                      </div>
                      <ActionMenu
                        items={[
                          { key: "edit", label: "Modifier", icon: Pencil, onClick: () => startEdit(sel) },
                          relais[sel.id]
                            ? { key: "relais", label: "Retirer « À closer »", icon: ArrowRight, onClick: () => void setRelais(sel.id, null) }
                            : { key: "relais", label: "Passer à Marc pour closer", icon: ArrowRight, onClick: () => startRelais(sel) },
                          {
                            key: "delete",
                            label: "Supprimer",
                            icon: Trash2,
                            danger: true,
                            onClick: () => removeCard(sel.id),
                            confirm: { title: "Supprimer la négociation", message: `Supprimer « ${sel.brand} » ? Tu pourras la reprendre dans la Corbeille.` },
                          },
                        ]}
                      />
                    </div>
                    <DetailRows rows={rowsInfo} />
                    <div className="flex flex-wrap gap-2">
                      {sel.collab_id ? (
                        <button type="button" onClick={() => void openCollab(sel.collab_id as string)} className="flex h-11 items-center gap-1.5 rounded-full bg-field px-4 text-[14px] font-semibold text-foreground transition-colors hover:bg-rowhover">
                          <Handshake className="h-4 w-4" /> Ouvrir la collab
                        </button>
                      ) : (
                        <button type="button" onClick={() => startConvert(sel)} title="La marque a dit oui : crée la collab avec la proposition" className={cn("flex h-11 items-center gap-1.5 rounded-full px-4 text-[14px] font-semibold transition-opacity hover:opacity-90", stageKey(sel.stage) === "Négociation" || stageKey(sel.stage) === "Signé" ? "bg-primary text-primary-foreground" : "bg-field text-foreground")}>
                          <Handshake className="h-4 w-4" /> Signer
                        </button>
                      )}
                      {moiPorteur === "gianni" && !relais[sel.id] && !resultatDeStage(sel.stage) && (
                        <button type="button" onClick={() => startRelais(sel)} className="flex h-11 items-center gap-1.5 rounded-full bg-field px-4 text-[14px] font-semibold text-foreground transition-colors hover:bg-rowhover">
                          <ArrowRight className="h-4 w-4" /> Passer à Marc
                        </button>
                      )}
                      {ct?.email && (
                        <button
                          type="button"
                          onClick={() => setMail({ key: `nego:${sel.id}`, to: ct.email as string, subject: `${sel.brand}${sel.creator ? ` × ${titleCase(sel.creator)}` : ""}`, body: "" })}
                          className="flex h-11 items-center gap-1.5 rounded-full bg-field px-4 text-[14px] font-semibold text-foreground transition-colors hover:bg-rowhover"
                        >
                          <Mail className="h-4 w-4" /> Écrire
                        </button>
                      )}
                      {/* La page de vente de cette marque : ouverte si elle existe, sinon à préparer. */}
                      <button
                        type="button"
                        onClick={() => { requestIntent("page-vente:deal", sel.id); window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: "pagesvente" })); }}
                        className="flex h-11 items-center gap-1.5 rounded-full bg-field px-4 text-[14px] font-semibold text-foreground transition-colors hover:bg-rowhover"
                      >
                        <TtpProposition className="h-4 w-4" /> Page de vente
                      </button>
                    </div>
                    <FilCommentaires key={sel.id} cible={cibleProspect(sel.id)} titre={`${sel.brand}${sel.creator ? ` × ${titleCase(sel.creator)}` : ""}`} />
                    <AlfredSurFiche
                      key={`alfred-${sel.id}`}
                      contexte={`Marque ${sel.brand}${sel.creator ? ` × ${titleCase(sel.creator)}` : ""}`}
                      lien={buildDeepLink({ open: "view", view: "prospection", item: sel.id })}
                      exemple="Ex : prépare un devis"
                    />
                  </div>
                );
              })()}
            </div>
          )}
        </div>
        <NewMailDialog open={!!mail} floating defaultBox="partnerships" prefill={mail} onClose={() => setMail(null)} />
      </div>
    );
  }

  return (
    <div>
      {header}
      {form}
      {convertForm}
      {relaisForm}
      {perteForm}
      {bento}
      {toolbar}
      {/* Cinq colonnes quand « Perdue » est là : sinon elle passe seule sur une deuxième ligne. */}
      <div className={cn("grid grid-cols-1 md:grid-cols-2 gap-3.5 items-start", stages.length > 4 ? "lg:grid-cols-5" : "lg:grid-cols-4")}>
        {stages.map((stage) => {
          const cards = filtered.filter(
            (row) => stageKey(row.stage) === stage,
          );
          return (
            <section key={stage}>
              <div className="flex items-center justify-between px-1.5 pb-3">
                <h3 className="text-[12px] font-medium text-foreground">
                  {stageLabel(stage)}
                </h3>
                <span className="text-[10px] font-semibold tabular-nums text-muted-foreground">
                  {cards.length}
                </span>
              </div>
              <div className="flex flex-col gap-2.5">
                {cards.map((card) => (
                  <div
                    key={card.id}
                    className={cn(
                      "rounded-xl bg-surface p-3.5 transition-colors hover:bg-rowhover iphone:rounded-[24px] iphone:px-4",
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "h-[7px] w-[7px] shrink-0 rounded-full",
                          card.tone ? DOT_CLASS[card.tone] : "bg-cyan",
                        )}
                      />
                      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-foreground">
                        {card.brand}
                      </span>
                      {card.value && <span className="shrink-0 text-[13px] font-medium tabular-nums text-foreground">{card.value}</span>}
                      {relais?.[card.id] && (
                        <span className="shrink-0 rounded-full bg-field px-2 py-0.5 text-[10px] font-semibold text-foreground" title={noteRelais(relais[card.id]) || relais[card.id].note || "Passé à Marc pour le closing"}>
                          À closer
                        </span>
                      )}
                      <ActionMenu
                        buttonClassName="-my-2.5"
                        items={[
                          {
                            key: "edit",
                            label: "Modifier",
                            icon: Pencil,
                            onClick: () => startEdit(card),
                          },
                          // Lot 8 puis idée 12 : passage de relais (Gianni amène, Marc close), 4 champs obligatoires.
                          relais?.[card.id]
                            ? { key: "relais", label: "Retirer « À closer »", icon: ArrowRight, onClick: () => void setRelais(card.id, null) }
                            : { key: "relais", label: "Passer à Marc pour closer", icon: ArrowRight, onClick: () => startRelais(card) },
                          // Idée 14 : qui suit la marque.
                          porteurOf(card.id) === "gianni"
                            ? { key: "suivi", label: "Confier à Marc", icon: UserRound, onClick: () => void setSuivi(card.id, "marc") }
                            : { key: "suivi", label: "Confier à Gianni", icon: UserRound, onClick: () => void setSuivi(card.id, "gianni") },
                          card.collab_id
                            ? { key: "collab", label: "Ouvrir la collab", icon: Handshake, onClick: () => void openCollab(card.collab_id as string) }
                            : { key: "collab", label: "Signer", icon: Handshake, onClick: () => startConvert(card) },
                          // Changement d'étape direct depuis le menu de la carte.
                          ...STAGE_ORDER.filter((s) => s !== stageKey(card.stage)).map((s) => ({
                            key: `stage-${s}`,
                            label: `Passer en « ${stageLabel(s)} »`,
                            icon: ArrowRight,
                            onClick: () => passerEtape(card, s),
                          })),
                          {
                            key: "delete",
                            label: "Supprimer",
                            icon: Trash2,
                            danger: true,
                            onClick: () => removeCard(card.id),
                          },
                        ]}
                      />
                    </div>
                    {card.contact && (
                      <p className="mt-0.5 truncate pl-[15px] text-[11px] text-muted-foreground">
                        {card.contact}
                      </p>
                    )}
                    {/* Idée 14 : qui suit la marque, et la date du dernier échange noté. */}
                    <p className="mt-1.5 flex min-w-0 items-center gap-1.5 pl-[15px] text-[11px] text-muted-foreground">
                      <span className="shrink-0 rounded-full bg-field px-2 py-0.5 text-[10px] font-semibold text-foreground">{porteurLabel(porteurOf(card.id))}</span>
                      <span className="truncate">{echangeTxt(card)}</span>
                    </p>
                    {immobileBadge(card, "mt-1.5 ml-[15px]")}
                    <BrandIgInline ig={igByBrand[card.brand.trim().toLowerCase()]} className="mt-0.5 block truncate pl-[15px] text-[11px] text-faint empty:hidden" />
                    {(card.creator || card.deliverables) && (
                      <p className="mt-1.5 truncate pl-[15px] text-[11px] text-muted-foreground" title={[card.creator ? titleCase(card.creator) : "", card.deliverables ?? ""].filter(Boolean).join(" · ")}>
                        {[card.creator ? titleCase(card.creator) : "", card.deliverables ?? "", card.proposal?.at ? fmtDay(card.proposal.at) : ""].filter(Boolean).join(" · ")}
                      </p>
                    )}
                    {!card.collab_id && (stageKey(card.stage) === "Négociation" || stageKey(card.stage) === "Signé") && (
                      <button
                        type="button"
                        title="La marque a dit oui : crée la collab avec la proposition"
                        onClick={() => startConvert(card)}
                        className="mt-2.5 ml-[15px] inline-flex h-8 items-center gap-1.5 rounded-full bg-field px-3 text-[12px] font-semibold text-foreground transition-colors hover:bg-rowhover"
                      >
                        <Handshake className="h-3.5 w-3.5" /> Signer
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
