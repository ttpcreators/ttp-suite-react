import { FeuilleA4 } from "@/components/ui/feuille-a4";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Copy, Check, FileText, FileDown, Eye, X, Save, Maximize2, Link2, PenLine, Trash2 } from "@/components/icons";
import { supabase } from "@/lib/supabase";
import { cn, titleCase } from "@/lib/utils";
import { useCreators } from "@/lib/useCreators";
import { aideImpression, printHtml } from "@/lib/printPdf";
import { useAppState, mergeAppStateDiff, listAppStateKey, getAppState, invalidateAppState, type AppState } from "@/lib/appState";
import { TextField, SelectField, TextAreaField } from "@/components/ui/form";
import { ConfirmDialog } from "@/components/ui/action-menu";
import { toast } from "@/components/ui/toast";
import { Select, SelectTrigger, SelectContent, SelectItem } from "@/components/ui/select";
import {
  RC_FIELDS,
  RC_GROUPS,
  RC_VARIANTS,
  rcDefaultConfig,
  representationText,
  representationHTML,
  buildRepresentation,
  RC_REGLAGES_KEY,
  finIncoherente,
} from "@/lib/representationContract";
import { copieReglages, txtKey, useContractSettings } from "@/lib/contractModeles";
import { Overlay } from "@/components/mobile/ios-sheet";
import { fmtDay, todayISO } from "@/lib/dates";
import { lienPartage } from "@/lib/lienPartage";
import { remplacerFichier } from "@/lib/rangerDocument";
import { dbTrash } from "@/lib/trash";
import { memeValeur } from "@/lib/ecritureConditionnelle";
import { aRanger, aRefaire, aSignatureAuto, memeContrat, type Circuit, type Suivi } from "@/lib/contratCircuit";
import { cheminDocument, type Entry } from "@/lib/contractRegistryDb";
import { ContratOuvert, actionDuGenerateur, dossierDe, type CircuitContrats, type Dossier } from "@/components/contracts/contract-circuit";
import { CONTRACT_DRAFTS_KEY, lireBrouillons, type ContractDraft } from "../../supabase/functions/_shared/contractDraft.ts";
import { ArticleAdjuster, CasesBar, ContractDocument, FoldSection, HistoryPanel, PanelSection, SettingsPanel, SwitchRow, montrerInfos, docBtn, docIconBtn, docPrimaryBtn } from "@/components/contracts/contract-ui";

type Cfg = Record<string, string>;
type SavedCase = { id: string; name: string; config: Cfg };
type Configs = Record<string, SavedCase[]>;

/** Sentinelle « créateur externe » (hors roster) : on ne préremplit rien. */
const EXT = "__ext__";

/** Contrat enregistré (historique agence). Le fichier vit aussi dans `documents`
 *  (type='contract') → visible sur le portail du créateur concerné. */
export type ContractHist = Circuit & {
  id: string;
  creator: string | null;
  title: string;
  variante: string;
  config: Cfg;
  createdAt: string;
  path: string;
  /** Statut de signature (page d'arrivée Contrats). Absent sur les anciens contrats = « En attente ». */
  status?: "signed" | "pending" | "changes";
};

let _uid = 0;
const uid = () => `rc${Date.now().toString(36)}${(_uid += 1)}`;

const primaryBtn = "rounded-lg bg-primary px-4 py-2 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90";
const ghostBtn = "rounded-lg border border-border bg-surface px-4 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground";

/** "16/09/2002" ou "2002-09-16" → "2002-09-16" (ou "" si non reconnu). */
function toISO(s: string | null | undefined): string {
  const v = (s ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return "";
}

const defaultConfig = (variant: string): Cfg => rcDefaultConfig(variant);

type Fiche = { name: string; birth: string | null; address: string | null; siren: string | null; email: string | null; email_pro: string | null };
const lireFiche = (nom: string) =>
  supabase.from("creators").select("name,birth,address,siren,email,email_pro").eq("name", nom).limit(1).then(({ data }) => (data?.[0] as Fiche | undefined) ?? null);
/** Les infos du Talent lues dans la fiche du créateur ; vides sans fiche, pour ne pas garder celles d'un autre. */
const infosTalent = (f: Fiche | null): Cfg => ({
  talentNom: f ? titleCase(f.name) : "",
  talentDateNaissance: toISO(f?.birth),
  talentAdresse: f?.address ?? "",
  talentSiret: f?.siren ?? "",
  talentMail: f?.email || f?.email_pro || "",
  talentEmailPro: f?.email_pro ?? "",
  talentPays: "",
});
/** La fiche ne remplit que les trous : ce qui est déjà réglé reste. */
const avecFiche = (c: Cfg, f: Fiche | null): Cfg => ({ ...c, ...Object.fromEntries(Object.entries(infosTalent(f)).filter(([k, v]) => v && !c[k])) });

function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  return (
    <Overlay className="fixed inset-0 z-[90] flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-6" onClose={onClose}>
      <div className={cn("my-2 w-full rounded-2xl border border-border bg-card shadow-lg", wide ? "max-w-3xl" : "max-w-lg")} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="text-sm font-medium text-foreground">{title}</div>
          <button type="button" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="max-h-[72vh] overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="pied-fiche flex items-center justify-end gap-2 border-t border-border px-5 py-3.5">{footer}</div>}
      </div>
    </Overlay>
  );
}

/** `initial` : contrat enregistré à recharger (« Modifier » depuis la page d'arrivée Contrats). */
export function RepresentationContract({ initial = null, draftId, circuit, onRange }: { initial?: ContractHist | null; draftId?: string; circuit: CircuitContrats; onRange?: () => void }) {
  const creators = useCreators();
  const { data: cfgData } = useAppState<Configs>((s: AppState) => (s["representationConfigs"] as Configs) ?? {});
  const [localCfg, setLocalCfg] = useState<Configs | null>(null);
  const configs = localCfg ?? cfgData ?? {};

  const [creatorName, setCreatorName] = useState(() => (initial ? (initial.creator ?? EXT) : ""));
  const [config, setConfig] = useState<Cfg>(() => (initial ? { ...defaultConfig(initial.variante || "exclusif"), ...initial.config } : defaultConfig("exclusif")));
  const [caseName, setCaseName] = useState(initial ? "Modifié" : "Standard");
  const [pendingDel, setPendingDel] = useState<null | { title?: string; message: string; run: () => void }>(null);
  // « Modifier » depuis l'historique : le préremplissage créateur ne doit pas écraser le contrat chargé
  const skipPrefillRef = useRef(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({ Général: true, Talent: true, "Conditions particulières": !!initial?.config?.conditionsParticulieres?.trim() });

  // Historique des contrats enregistrés (blob agence ; le fichier va aussi dans documents).
  const { data: histData } = useAppState<ContractHist[]>((s: AppState) => (s["contractHistory"] as ContractHist[]) ?? []);
  const [localHist, setLocalHist] = useState<ContractHist[] | null>(null);
  // Défensif : n'affiche que les entrées BIEN formées (le blob a pu contenir un temps
  // des entrées d'un autre format — cf. fix collision brandContractHistory).
  const hist = (localHist ?? histData ?? []).filter((e): e is ContractHist => !!e && typeof e.path === "string" && !!e.config);
  // Copies locales (après une écriture réussie) : le blob live redevient la source dès qu'il change.
  useEffect(() => {
    setLocalCfg(null);
  }, [cfgData]);
  useEffect(() => {
    setLocalHist(null);
  }, [histData]);
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const ctName = creatorName || creators[0]?.name || "";
  const cases = configs[ctName] ?? [];
  const isExternal = ctName === EXT;

  // Au changement de créateur : préremplit les infos Talent + charge le 1er cas enregistré.
  // Relancé aussi quand les modèles arrivent APRÈS les créateurs (sinon le modèle enregistré
  // était raté) ; garde : une seule fois par créateur une fois les modèles chargés, pour
  // qu'un rafraîchissement live n'écrase jamais la saisie en cours.
  const cfgLoaded = cfgData != null;
  // Contrat chargé au montage : considéré comme déjà prérempli (le roster et les modèles ne l'écrasent pas).
  const prefilledRef = useRef<{ ct: string; withCfg: boolean } | null>(initial ? { ct: initial.creator ?? EXT, withCfg: true } : null);
  // Brouillon préparé par Claude pour un créateur du roster : les infos Talent qu'il n'a pas mises
  // viennent de la fiche du créateur (sans toucher à ce qu'il a réglé).
  const draftFilledRef = useRef(false);
  useEffect(() => {
    if (!draftId || draftFilledRef.current || !initial?.creator) return;
    let alive = true;
    void lireFiche(initial.creator).then((f) => {
      if (!alive || !f || draftFilledRef.current) return;
      draftFilledRef.current = true;
      setConfig((prev) => avecFiche(prev, f));
    });
    return () => {
      alive = false;
    };
  }, [draftId, initial?.creator]);

  // Brouillon ouvert : chaque modification y est gardée (Alfred relit ainsi la dernière version
  // avec lire_contrat, et rien n'est perdu en fermant la page avant d'enregistrer).
  const draftCfgRef = useRef<string | null>(null);
  useEffect(() => {
    if (!draftId) return;
    const json = JSON.stringify(config);
    if (draftCfgRef.current === null) {
      draftCfgRef.current = json; // état de départ : rien à écrire
      return;
    }
    if (draftCfgRef.current === json) return;
    const t = setTimeout(async () => {
      try {
        invalidateAppState();
        const d = lireBrouillons((await getAppState())[CONTRACT_DRAFTS_KEY]).find((x) => x.id === draftId);
        if (!d) return; // déjà enregistré (brouillon retiré) : on ne le recrée pas
        const next: ContractDraft = { ...d, config, ts: Date.now() };
        if (await listAppStateKey(CONTRACT_DRAFTS_KEY, [next], [])) draftCfgRef.current = json;
      } catch {
        /* réseau : réessayé à la prochaine modification */
      }
    }, 1500);
    return () => clearTimeout(t);
  }, [config, draftId]);

  useEffect(() => {
    if (!ctName) return;
    const done = prefilledRef.current;
    if (done && done.ct === ctName && (done.withCfg || !cfgLoaded)) return;
    prefilledRef.current = { ct: ctName, withCfg: cfgLoaded };
    if (skipPrefillRef.current) {
      skipPrefillRef.current = false;
      return;
    }
    if (ctName === EXT) {
      // Externe : aucun préremplissage roster (tout se saisit dans « Talent »).
      const saved = (configs[EXT] ?? [])[0];
      if (saved) {
        setConfig((prev) => ({ ...defaultConfig(prev.variante), ...saved.config }));
        setCaseName(saved.name);
      }
      return;
    }
    let alive = true;
    void lireFiche(ctName).then((f) => {
      if (!alive) return;
      const saved = (configs[ctName] ?? [])[0];
      // Cas enregistré pour ce créateur : ses valeurs d'abord. Sinon la fiche remplace les infos du
      // créateur d'avant (elles restaient, ex. Romane au lieu de Zoé).
      setConfig((prev) => (saved ? avecFiche({ ...defaultConfig(prev.variante), ...saved.config }, f) : { ...prev, ...infosTalent(f) }));
      if (saved) setCaseName(saved.name);
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctName, cfgLoaded]);

  const set = (k: string, v: string) => setConfig((c) => ({ ...c, [k]: v }));
  // Contrats › Modèles : fiche de l'agence et textes communs (un contrat enregistré en garde une copie).
  const { effectifs, agence } = useContractSettings();
  const htmlOf = (c: Cfg) => representationHTML(c, effectifs);
  const changeVariant = (variant: string) => setConfig((c) => ({ ...c, ...RC_VARIANTS.find((x) => x.key === variant)?.defaults, variante: variant }));

  const variantMeta = RC_VARIANTS.find((x) => x.key === config.variante) ?? RC_VARIANTS[0];

  // Une fin qui tombe avant le début : le contrat ne s'enregistre pas, ne s'imprime pas, ne se copie pas.
  const fin = finIncoherente(config);
  const finRefusee = () => {
    if (fin?.bloque) toast("Date de fin à corriger, dans « Durée »");
    return !!fin?.bloque;
  };

  const copy = async () => {
    if (finRefusee()) return;
    try {
      await navigator.clipboard.writeText(representationText(config, effectifs));
      setCopied(true);
      toast("Contrat copié");
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      toast("Copie impossible");
    }
  };
  // Le contrat ouvert par « Modifier », ou celui qu'on vient d'enregistrer : le suivant prend sa place.
  const moi = { ctType: "repr", ctName: isExternal ? EXT : ctName, brand: isExternal ? (config.talentNom ?? "").trim() : "" };
  const suivre = (e: ContractHist, modif: boolean): Suivi => ({ id: e.id, ref: "", ctType: "repr", ctName: e.creator ?? EXT, brand: e.creator ? "" : (e.config.talentNom ?? "").trim(), modif });
  const [suivi, setSuivi] = useState<Suivi | null>(() => (initial && !draftId ? suivre(initial, true) : null));
  const avant = memeContrat(suivi, moi) ? hist.find((h) => h.id === suivi!.id) : undefined;
  const dossier = (e: ContractHist) => dossierDe(e as unknown as Entry, "contractHistory");
  /** Copie des modèles gardée dans le contrat : il se réimprime tel qu'il a été fait. */
  const aGarder = (): Cfg => ({ ...config, [RC_REGLAGES_KEY]: copieReglages(effectifs, "repr", agence) });
  const rangementDe = (e: ContractHist | undefined, c: Cfg) => aRanger(e, { memesReglages: memeValeur(e?.config, c), memeTexte: !!e?.config && representationHTML(e.config) === representationHTML(c) });
  const change = !!avant && rangementDe(avant, aGarder()) !== "garder";
  const downloadPDF = () => {
    if (finRefusee()) return;
    // Ouvre la boîte d'impression → « Enregistrer au format PDF » (vrai PDF, texte net).
    printHtml(htmlOf(config));
    aideImpression();
  };

  // Relecture fraîche avant merge : ne pas écraser les cas d'autres créateurs.
  // Copie locale appliquée SEULEMENT après écriture réussie (pas d'affichage fantôme).
  const mutateConfigs = async (fn: (fresh: Configs) => Configs) => {
    try {
      invalidateAppState();
      const fresh = ((await getAppState())["representationConfigs"] as Configs) ?? {};
      const next = fn(fresh);
      // Seuls les créateurs changés sont écrits (un autre poste peut modifier un autre créateur).
      const ok = await mergeAppStateDiff("representationConfigs", fresh, next);
      if (ok) setLocalCfg(next);
      else toast("Erreur, réessaie");
      return ok;
    } catch {
      toast("Erreur, réessaie");
      return false;
    }
  };
  const saveCase = async () => {
    if (!ctName) {
      toast("Choisis d'abord un créateur");
      return;
    }
    const name = caseName.trim() || "Cas";
    const cs: SavedCase = { id: uid(), name, config: Object.fromEntries(Object.entries(config).filter(([k]) => k !== RC_REGLAGES_KEY)) };
    let existed = false;
    const ok = await mutateConfigs((fresh) => {
      const list = fresh[ctName] ?? [];
      const idx = list.findIndex((c) => c.name.toLowerCase() === name.toLowerCase());
      existed = idx >= 0;
      const nextList = idx >= 0 ? list.map((c, i) => (i === idx ? { ...cs, id: c.id } : c)) : [...list, cs];
      return { ...fresh, [ctName]: nextList };
    });
    if (ok) toast(existed ? `Modèle « ${name} » mis à jour` : `Modèle « ${name} » enregistré`);
  };
  const loadCase = (cs: SavedCase) => {
    setConfig({ ...defaultConfig(cs.config.variante || "exclusif"), ...cs.config });
    setCaseName(cs.name);
  };
  const deleteCase = async (id: string) => {
    const ok = await mutateConfigs((fresh) => ({
      ...fresh,
      [ctName]: (fresh[ctName] ?? []).filter((c) => c.id !== id),
    }));
    if (ok) toast("Modèle supprimé");
  };

  // ── Historique des contrats : enregistrer / charger / partager / supprimer ──
  /** `garde` : rien n'a changé, le contrat rangé reste tel quel. */
  const saveContract = async (muet = false): Promise<{ d: Dossier; garde: boolean } | null> => {
    // Garde synchrone : un double clic ne crée plus deux contrats (audit du 2 nov., n° 57).
    if (saving || savingRef.current) return null;
    if (!config.talentNom?.trim()) {
      toast("Renseigne le nom du Talent avant d'enregistrer");
      return null;
    }
    if (finRefusee()) return null;
    savingRef.current = true;
    setSaving(true);
    try {
      const saved = aGarder();
      const html = representationHTML(saved);
      const title = `Contrat de représentation · ${config.talentNom.trim()}`;
      invalidateAppState();
      const enBase = await getAppState().then((s) => (Array.isArray(s["contractHistory"]) ? (s["contractHistory"] as ContractHist[]) : []), () => null);
      if (!enBase) {
        toast("Enregistrement échoué, réessaie");
        return null;
      }
      const ancien = memeContrat(suivi, moi) ? enBase.find((x) => x?.id === suivi!.id) : undefined;
      const quoi = rangementDe(ancien, saved);
      if (ancien && quoi === "garder") return { d: dossier(ancien), garde: true };
      const slug = (config.talentNom.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) || "talent").replace(/^-|-$/g, "");
      const path = `contracts/${slug}-${Date.now()}.html`;
      const creator = isExternal ? null : ctName || null;
      const fichier = new File([html], `${slug}.html`, { type: "text/html;charset=utf-8" });
      // Même contrat : son fichier est remplacé, le créateur n'en voit qu'un. Sinon, un nouveau document.
      let doc = ancien && quoi === "remplacer" ? await remplacerFichier(ancien.id, fichier, title, path) : null;
      if (!doc) {
        const up = await supabase.storage.from("documents").upload(path, fichier, { contentType: "text/html;charset=utf-8", upsert: false });
        if (up.error) {
          toast("Enregistrement échoué, réessaie");
          return null;
        }
        const size = `${Math.max(1, Math.round(html.length / 1024))} Ko`;
        const { data, error: docErr } = await supabase
          .from("documents")
          .insert({ creator, name: title, type: "contract", size, path, sort_order: 0 })
          .select("id")
          .single();
        if (docErr || !data) {
          await supabase.storage.from("documents").remove([path]).catch(() => {});
          toast("Enregistrement échoué, réessaie");
          return null;
        }
        doc = { id: (data as { id: string }).id, path };
      }
      const entry: ContractHist = {
        ...(quoi === "remplacer" ? ancien : {}),
        id: doc.id,
        creator,
        title,
        variante: config.variante,
        config: saved,
        createdAt: new Date().toISOString(),
        path,
        ...aRefaire,
        signeAuto: aSignatureAuto(html),
      };
      // Son document avait été supprimé de la page Documents : l'entrée suit le nouveau.
      const retires = ancien && quoi === "remplacer" && ancien.id !== entry.id ? [ancien.id] : [];
      let next: ContractHist[] = [];
      let ok = false;
      try {
        invalidateAppState();
        const fresh = ((await getAppState())["contractHistory"] as ContractHist[]) ?? [];
        next = [entry, ...fresh.filter((x) => x?.id !== entry.id && !retires.includes(x?.id))];
        // N'envoie QUE cette entrée (nouvelle : ajoutée en tête côté base).
        ok = await listAppStateKey("contractHistory", [entry], retires, true);
      } catch {
        ok = false;
      }
      if (!ok) {
        toast("Contrat stocké, mais pas ajouté aux contrats enregistrés. Réessaie");
        return null;
      }
      setLocalHist(next); // liste FRAÎCHE (pas l'affichage du moment, possiblement périmé)
      setSuivi(suivre(entry, quoi === "remplacer" && !!suivi?.modif));
      onRange?.();
      // Contrat enregistré depuis un brouillon de Claude : le brouillon a servi, on le retire.
      if (draftId) void listAppStateKey(CONTRACT_DRAFTS_KEY, [], [draftId]);

      // Auto-échéance : crée/actualise le suivi d'échéance (Marc risque d'oublier).
      // Bonus best-effort : n'empêche JAMAIS l'enregistrement du contrat s'il échoue.
      let deadlineOk = false;
      try {
        const dlCreator = (creator ?? config.talentNom.trim()) || "";
        if (dlCreator) {
          const start = toISO(config.dateDebut) || toISO(config.dateSignature) || todayISO(); // date LOCALE (pas d'UTC)
          const months = Math.max(1, parseInt(config.dureeMois, 10) || 12);
          type Dl = { id: string; creator: string; type: string; start: string; months: number; note?: string };
          invalidateAppState();
          const freshDl = ((await getAppState())["contractDeadlines"] as Dl[]) ?? [];
          // Remplace l'éventuelle échéance « représentation » existante du même créateur (pas de doublon).
          // Seules l'ancienne (retirée) et la nouvelle (ajoutée en tête) sont envoyées.
          const replaced = freshDl.filter((d) => d.type === "représentation" && d.creator.trim().toLowerCase() === dlCreator.trim().toLowerCase()).map((d) => d.id);
          const dl: Dl = { id: uid(), creator: dlCreator, type: "représentation", start, months, note: "Auto — contrat de représentation" };
          deadlineOk = await listAppStateKey("contractDeadlines", [dl], replaced, true);
        }
      } catch { /* échéance = bonus, on ignore l'erreur */ }

      const fait = quoi === "remplacer" ? "Contrat mis à jour" : "Contrat enregistré";
      // « Signer » ouvre sa fenêtre : un message par-dessus cacherait ses boutons au téléphone.
      if (!muet) toast(`${fait}${creator ? " et visible dans le portail du créateur" : ""}${deadlineOk ? " · échéance suivie" : ""}`);
      return { d: dossier(entry), garde: false };
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const enregistrer = async () => {
    if ((await saveContract())?.garde) toast("Contrat déjà enregistré");
  };
  const signer = async () => {
    const r = await saveContract(true);
    if (r) circuit.signer(r.d, { completer: () => { setOpenGroups((o) => ({ ...o, Talent: true })); montrerInfos("repr"); } });
  };
  const action = actionDuGenerateur(circuit, avant && !change ? dossier(avant) : null, () => void signer());
  /** Un contrat déjà rangé : son PDF signé s'il existe, sinon son aperçu. */
  const voirRange = (e: ContractHist) => {
    if (circuit.pdfSigne(dossier(e))) circuit.ouvrir(dossier(e));
    else setPreview(representationHTML(e.config));
  };
  const loadContract = (e: ContractHist) => {
    setSuivi(suivre(e, true));
    setConfig({ ...defaultConfig(e.variante || "exclusif"), ...e.config });
    // Le changement de créateur déclenche le préremplissage : on le saute une fois
    if ((e.creator ?? EXT) !== ctName) skipPrefillRef.current = true;
    setCreatorName(e.creator ?? EXT);
    setCaseName("Modifié");
    rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const shareContract = async (e: ContractHist) => {
    // Signé par tous : c'est ce PDF-là qui se partage.
    const url = await lienPartage((e.docFinal && (await cheminDocument(e.docFinal))) || e.path, e.title);
    if (!url) {
      toast("Lien indisponible, réessaie");
      return;
    }
    // Après un await, iOS refuse souvent le presse-papiers : repli partage natif puis affichage du lien
    try {
      if (!navigator.clipboard) throw new Error("no clipboard");
      await navigator.clipboard.writeText(url);
      toast("Lien du contrat copié (valable 7 jours)");
      return;
    } catch { /* repli ci-dessous */ }
    if (navigator.share) {
      try {
        await navigator.share({ title: e.title, url });
        return;
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return; // partage annulé par l'utilisateur
      }
    }
    window.prompt("Copie le lien du contrat (valable 7 jours) :", url);
  };
  const deleteContract = async (e: ContractHist) => {
    let next: ContractHist[] = [];
    let ok = false;
    try {
      invalidateAppState();
      const fresh = ((await getAppState())["contractHistory"] as ContractHist[]) ?? [];
      next = fresh.filter((x) => x.id !== e.id);
      ok = await listAppStateKey("contractHistory", [], [e.id]);
    } catch {
      ok = false;
    }
    if (!ok) {
      toast("Erreur, réessaie");
      return;
    }
    setLocalHist(next);
    // Le document passe par la Corbeille (fichier gardé, restaurable).
    const docOk = await dbTrash("documents", e.id, e.title || "Contrat de représentation");
    toast(docOk ? "Contrat déplacé dans la corbeille" : "Contrat retiré des contrats enregistrés, mais toujours visible dans Documents. Supprime-le là-bas");
  };

  // Champs courts (nombre, date, petit menu) côte à côte par deux ; un champ court sans
  // voisin court prend toute la ligne (pas de demi-ligne vide).
  const isShort = (f?: (typeof RC_FIELDS)[number]) =>
    !!f && (f.type === "number" || f.type === "date" || (f.type === "select" && !(f.options ?? []).some((o) => o.label.length > 26))) && f.label.length <= 34;
  const halfKeys = new Set<string>();
  for (const g of RC_GROUPS) {
    const list = RC_FIELDS.filter((f) => f.group === g);
    for (let k = 0; k < list.length; k++) {
      if (isShort(list[k]) && isShort(list[k + 1])) {
        halfKeys.add(list[k].key);
        halfKeys.add(list[k + 1].key);
        k++;
      }
    }
  }
  const fieldWide = (f: (typeof RC_FIELDS)[number]) => !halfKeys.has(f.key);

  const renderField = (key: string) => {
    const f = RC_FIELDS.find((x) => x.key === key);
    if (!f) return null;
    const val = config[f.key] ?? f.default;
    if (f.type === "bool") {
      return (
        <div key={f.key} className="sm:col-span-2">
          <SwitchRow label={f.label} help={f.help} checked={val === "true"} onChange={(on) => set(f.key, on ? "true" : "false")} />
        </div>
      );
    }
    if (f.type === "textarea") {
      return (
        <div key={f.key} className="min-w-0 sm:col-span-2">
          <TextAreaField label={f.label} value={val} onChange={(v) => set(f.key, v)} rows={8} placeholder="Ex. Par dérogation à l'article 4, aucune commission n'est due sur…" />
          {f.help && <p className="mt-1 text-[11.5px] text-faint">{f.help}</p>}
        </div>
      );
    }
    const field =
      f.type === "select" ? (
        <SelectField label={f.label} value={val} onChange={(v) => set(f.key, v)} options={f.options ?? []} />
      ) : (
        <TextField label={f.label} value={val} onChange={(v) => set(f.key, v)} type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"} />
      );
    return (
      <div key={f.key} className={cn("min-w-0", fieldWide(f) && "sm:col-span-2")}>
        {field}
        {f.key === "dateFin" && fin ? (
          <p role="alert" className={cn("mt-1 text-[12.5px] leading-snug", fin.bloque ? "text-danger" : "text-muted")}>
            {fin.texte}{" "}
            <button type="button" className="font-medium underline underline-offset-2" onClick={() => set("dateFin", "")}>
              Laisser l'app la calculer
            </button>
          </p>
        ) : (
          f.help && <p className="mt-1 text-[11.5px] text-faint">{f.help}</p>
        )}
      </div>
    );
  };

  // Résumé affiché sur une section repliée.
  const optLabel = (key: string) => {
    const f = RC_FIELDS.find((x) => x.key === key);
    const v = config[key] ?? f?.default ?? "";
    return f?.options?.find((o) => o.value === v)?.label ?? v;
  };
  const groupSummary = (g: string): string => {
    if (g === "Talent") return config.talentNom?.trim() || "À compléter";
    if (g === "Général") return [optLabel("variante"), config.lieuSignature].filter(Boolean).join(" · ");
    if (g === "Durée") return [config.dureeMois ? `${config.dureeMois} mois` : "", optLabel("modeDuree")].filter(Boolean).join(" · ");
    if (g === "Commission") return optLabel("modeCommission");
    if (g === "Conditions particulières") return config.conditionsParticulieres?.trim() ? "Ajoutées" : "Aucune";
    const bools = RC_FIELDS.filter((f) => f.group === g && f.type === "bool");
    if (!bools.length) return "";
    const on = bools.filter((f) => (config[f.key] ?? f.default) === "true").length;
    return `${on} sur ${bools.length} activé${on > 1 ? "s" : ""}`;
  };
  const [variantName, ...variantRest] = variantMeta.label.split(/\s+—\s+/);
  const html = htmlOf(config);
  // « Ajuster les textes » : chaque article tel qu'il s'imprime, et sans ajustement pour ce contrat.
  const sansAjustements = Object.fromEntries(Object.entries(config).filter(([k]) => !k.startsWith("txt:")));
  const built = buildRepresentation(config, effectifs);
  const base = buildRepresentation(sansAjustements, effectifs);
  const adjustable = [
    { id: "preambule", title: "Préambule", body: built.preambule, base: base.preambule },
    ...built.articles.filter((a) => a.id && a.id !== "conditions_particulieres").map((a) => ({ id: a.id as string, title: a.title, body: a.body, base: base.articles.find((b) => b.id === a.id)?.body ?? a.body })),
  ].map((a) => {
    // Ajusté : on montre le texte tapé tel quel (le curseur ne saute pas pendant la frappe).
    const own = config[txtKey(a.id)] ?? "";
    return { ...a, body: own.trim() ? own : a.body, adjusted: !!own.trim(), modele: !own.trim() && (a.id.startsWith("+") || !!effectifs.textes.repr?.[a.id]) };
  });

  return (
    <div ref={rootRef} className="scroll-mt-4">
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(340px,440px)_minmax(0,1fr)]">
        {/* ── Réglages ── */}
        <SettingsPanel>
          <PanelSection title="Formule">
            <div role="radiogroup" aria-label="Formule du contrat" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {RC_VARIANTS.map((v) => {
                const on = config.variante === v.key;
                const [name, ...rest] = v.label.split(/\s+—\s+/);
                return (
                  <button
                    key={v.key}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => changeVariant(v.key)}
                    className={cn("rounded-xl border px-3.5 py-3 text-left transition-colors", on ? "border-primary bg-primary text-primary-foreground" : "border-border text-foreground hover:bg-rowhover")}
                  >
                    <span className="block text-[13px] font-medium">{name}</span>
                    {rest.length > 0 && <span className={cn("mt-0.5 block text-[12px]", on ? "text-background/70" : "text-muted-foreground")}>{rest.join(" · ")}</span>}
                  </button>
                );
              })}
            </div>
            <p className="mt-2.5 text-[12px] leading-relaxed text-muted-foreground">{variantMeta.commissionSummary}</p>
          </PanelSection>

          <PanelSection title="Créateur" hint={isExternal ? "Créateur hors roster : son nom et ses coordonnées se remplissent dans la section Talent." : "Ses coordonnées sont reprises de sa fiche."}>
            <Select value={ctName} onValueChange={setCreatorName}>
              <SelectTrigger className="h-[42px] w-full rounded-lg bg-surface" placeholder="Choisir un créateur" />
              <SelectContent>
                {creators.map((c, i) => (
                  <SelectItem key={c.id} index={i} value={c.name} img={c.photo_url}>{titleCase(c.name)}</SelectItem>
                ))}
                <SelectItem index={creators.length} value={EXT}>Externe (hors roster)</SelectItem>
              </SelectContent>
            </Select>
            <CasesBar
              cases={cases}
              active={caseName}
              onLoad={(id) => {
                const cs = cases.find((c) => c.id === id);
                if (cs) loadCase(cs);
              }}
              onDelete={(id) => {
                const cs = cases.find((c) => c.id === id);
                if (cs) setPendingDel({ message: `Supprimer définitivement le modèle « ${cs.name} » ? Cette action est irréversible.`, run: () => deleteCase(cs.id) });
              }}
              name={caseName}
              onName={setCaseName}
              onSave={saveCase}
            />
          </PanelSection>

          {RC_GROUPS.map((g) => {
            const fields = RC_FIELDS.filter((f) => f.group === g);
            if (fields.length === 0) return null;
            const open = openGroups[g] ?? false;
            return (
              <FoldSection key={g} title={g} summary={groupSummary(g)} open={open} onToggle={() => setOpenGroups((o) => ({ ...o, [g]: !open }))}>
                <div className="grid grid-cols-1 gap-x-3 gap-y-3 sm:grid-cols-2">{fields.map((f) => renderField(f.key))}</div>
              </FoldSection>
            );
          })}

          <ArticleAdjuster
            articles={adjustable}
            open={!!openGroups.__textes}
            onToggle={() => setOpenGroups((o) => ({ ...o, __textes: !o.__textes }))}
            onChange={(id, text) => set(txtKey(id), text)}
          />
        </SettingsPanel>

        {/* ── Document (le vrai PDF, en direct) ── */}
        <div className="lg:sticky lg:top-4">
          {avant && <ContratOuvert nom="ce contrat" entree={avant} change={change} onDupliquer={() => setSuivi(null)} />}
          <ContractDocument
            html={html}
            title="Contrat de représentation"
            meta={[variantName, ...variantRest].join(" · ") + (config.talentNom?.trim() ? ` · ${config.talentNom.trim()}` : "")}
            actions={
              <>
                <button type="button" onClick={copy} className={docIconBtn} title="Copier le texte du contrat" aria-label="Copier le texte du contrat">
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                </button>
                <button type="button" onClick={() => setPreview(html)} className={docIconBtn} title="Ouvrir en grand" aria-label="Ouvrir en grand">
                  <Maximize2 className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => void enregistrer()} disabled={saving} className={docBtn} title="Le contrat est rangé ici et envoyé sur l'espace du créateur">
                  <Save className="h-4 w-4" /> {saving ? "Enregistrement…" : "Enregistrer"}
                </button>
                <button type="button" onClick={downloadPDF} className={action ? docBtn : docPrimaryBtn}>
                  <FileDown className="h-4 w-4" /> PDF
                </button>
                {action && (
                  <button type="button" onClick={action.onClick} disabled={saving} className={docPrimaryBtn}>
                    <action.Icon className="h-4 w-4" /> {action.label}
                  </button>
                )}
              </>
            }
          />
        </div>
      </div>

      {/* ── Contrats enregistrés ── */}
      <div className="mt-4">
        <HistoryPanel title="Contrats enregistrés" count={hist.length} empty="Aucun contrat enregistré. « Enregistrer » le range ici et l'envoie sur l'espace du créateur concerné.">
          {hist.map((e) => (
            <div key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-3 transition-colors hover:bg-rowhover/50 sm:px-5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"><FileText className="h-4 w-4" /></span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium text-foreground">{e.title}</div>
                <div className="truncate text-[12px] text-muted-foreground">
                  {e.creator ? titleCase(e.creator) : "Externe"} · {fmtDay(e.createdAt)}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => voirRange(e)} title="Ouvrir" aria-label="Ouvrir" className="grid h-8 w-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground"><Eye className="h-4 w-4" /></button>
                <button type="button" onClick={() => loadContract(e)} title="Modifier" aria-label="Modifier" className="grid h-8 w-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground"><PenLine className="h-4 w-4" /></button>
                <button type="button" onClick={() => shareContract(e)} title="Copier un lien de partage (7 jours)" aria-label="Partager" className="grid h-8 w-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground"><Link2 className="h-4 w-4" /></button>
                <button
                  type="button"
                  onClick={() => setPendingDel({ title: "Supprimer définitivement", message: `Supprimer « ${e.title} » ?${e.creator ? " Il sera aussi retiré de l'espace du créateur." : ""} Cette action est irréversible.`, run: () => deleteContract(e) })}
                  title="Supprimer définitivement"
                  aria-label="Supprimer définitivement"
                  className="grid h-8 w-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-rowhover hover:text-dangertext"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </HistoryPanel>
      </div>

      {preview && (
        <Modal title="Contrat de représentation" onClose={() => setPreview(null)} wide footer={
          <>
            <button type="button" className={ghostBtn} onClick={() => setPreview(null)}>Fermer</button>
            <button type="button" className={cn(primaryBtn, "flex items-center gap-1.5")} onClick={() => printHtml(preview)}>
              <FileDown className="h-3.5 w-3.5" /> Enregistrer en PDF
            </button>
          </>
        }>
          <FeuilleA4 title="Contrat de représentation" html={preview} className="h-[70vh] rounded-lg border border-border" />
        </Modal>
      )}
      {pendingDel && (
        <ConfirmDialog
          title={pendingDel.title ?? "Supprimer définitivement le modèle"}
          message={pendingDel.message}
          confirmLabel="Supprimer définitivement"
          danger
          onCancel={() => setPendingDel(null)}
          onConfirm={() => {
            pendingDel.run();
            setPendingDel(null);
          }}
        />
      )}
    </div>
  );
}
