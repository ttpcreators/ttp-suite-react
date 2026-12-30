import { FeuilleA4 } from "@/components/ui/feuille-a4";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Copy, Check, FileText, FileDown, Eye, X, Maximize2, PenLine, Trash2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { fmtDay } from "@/lib/dates";
import { useAppState, mergeAppStateDiff, listAppStateKey, getAppState, invalidateAppState, type AppState } from "@/lib/appState";
import { AutoGrowTextField, SelectField, TextField } from "@/components/ui/form";
import { ConfirmDialog } from "@/components/ui/action-menu";
import { toast } from "@/components/ui/toast";
import { Overlay } from "@/components/mobile/ios-sheet";
import type { ContractStatus } from "@/lib/contractRegistry";
import type { Suivi } from "@/lib/contratCircuit";
import type { Entry } from "@/lib/contractRegistryDb";
import { ContratOuvert, actionDuGenerateur, dossierDe, useContratEnCours, type CircuitContrats, type Dossier } from "@/components/contracts/contract-circuit";
import { useContractSettings } from "@/lib/contractModeles";
import { ArticleAdjuster, CasesBar, ContractDocument, FoldSection, HistoryPanel, PanelSection, SettingsPanel, SwitchRow, montrerInfos, docBtn, docIconBtn, docPrimaryBtn } from "@/components/contracts/contract-ui";
import {
  AP_GROUPS,
  AP_TITLE,
  apArticles,
  apDefaultConfig,
  apTxtKey,
  apVisibleFields,
  apporteurHTML,
  apporteurText,
  commissionSummary,
  type ApCfg,
  type ApField,
} from "@/lib/apporteurContract";

/*
 * Générateur « Apporteur d'affaires » de la page Contrats : même mécanisme que Marque ×
 * Créateur (réglages à gauche, le vrai PDF en direct à droite, « PDF » et « Signer » rangent le contrat
 * dans `brandContractHistory` avec ses réglages, « Modifier » les recharge). L'apporteur n'est pas
 * un créateur du roster : son nom se tape, et aucune fin de contrat n'est suivie.
 * Pensé pour le téléphone : une colonne, claviers adaptés, et chaque article se réajuste
 * à la main (« Ajuster les textes »).
 */

/** Un contrat d'apporteur rangé dans `brandContractHistory` (même forme que les contrats marque). */
export type ApporteurHist = {
  id: string;
  ts: number;
  ctType: "apporteur";
  ctName: string;
  brand: string;
  ref: string;
  title: string;
  html: string;
  status?: ContractStatus;
  /** Réglages du formulaire : « Modifier » les recharge. */
  form?: ApCfg;
};
type SavedCase = { id: string; name: string; config: ApCfg };
type Configs = Record<string, SavedCase[]>;

/** Les modèles sont communs à tous les apporteurs (ils ne sont pas liés à un créateur). */
const CASES_KEY = "modeles";
const HIST_KEY = "brandContractHistory";

let _uid = 0;
const uid = () => `aa${Date.now().toString(36)}${(_uid += 1)}`;

const primaryBtn = "rounded-lg bg-primary px-4 py-2 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90";
const ghostBtn = "rounded-lg border border-border bg-surface px-4 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground";

function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  return (
    <Overlay className="fixed inset-0 z-[90] flex items-start justify-center overflow-y-auto bg-black/40 p-3 sm:p-6" onClose={onClose}>
      <div className="my-2 w-full max-w-3xl rounded-[20px] border border-border bg-card shadow-lg" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="text-sm font-medium text-foreground">{title}</div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="grid h-9 w-9 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-[72vh] overflow-y-auto px-3 py-3 sm:px-5 sm:py-4">{children}</div>
        {footer && <div className="pied-fiche flex items-center justify-end gap-2 border-t border-border px-5 py-3.5">{footer}</div>}
      </div>
    </Overlay>
  );
}

/** `suivi` : le contrat ouvert par « Modifier », ses réglages dans `initial`. */
export function ApporteurContract({ initial = null, suivi, circuit, onRange }: { initial?: ApCfg | null; suivi?: Suivi; circuit: CircuitContrats; onRange?: () => void }) {
  const [config, setConfig] = useState<ApCfg>(() => ({ ...apDefaultConfig(), ...(initial ?? {}) }));
  const [caseName, setCaseName] = useState(initial ? "Modifié" : "Standard");
  const [copied, setCopied] = useState(false);
  const [preview, setPreview] = useState<{ html: string; hist?: Dossier } | null>(null);
  const [pendingDel, setPendingDel] = useState<null | { title?: string; message: string; run: () => void }>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({ "L'apporteur": true, Commission: true });

  const { data: cfgData } = useAppState<Configs>((s: AppState) => (s["apporteurConfigs"] as Configs) ?? {});
  const [localCfg, setLocalCfg] = useState<Configs | null>(null);
  const cases = (localCfg ?? cfgData ?? {})[CASES_KEY] ?? [];
  const { data: histData } = useAppState<unknown[]>((s: AppState) => (Array.isArray(s[HIST_KEY]) ? (s[HIST_KEY] as unknown[]) : []));
  const [localHist, setLocalHist] = useState<unknown[] | null>(null);
  const history = ((localHist ?? histData ?? []) as ApporteurHist[]).filter((h) => h && h.ctType === "apporteur" && typeof h.html === "string");
  useEffect(() => {
    setLocalCfg(null);
  }, [cfgData]);
  useEffect(() => {
    setLocalHist(null);
  }, [histData]);

  // L'agence : reprise de la fiche de Contrats › Modèles (complétée par Facturation), une fois,
  // sans écraser une saisie. Les textes communs à tous les contrats d'apport viennent de là aussi.
  const { effectifs, agence, loading: modelesLoading } = useContractSettings();
  const agenceDone = useRef(!!initial);
  useEffect(() => {
    if (agenceDone.current || modelesLoading) return;
    agenceDone.current = true;
    setConfig((c) => ({
      ...c,
      agenceNom: c.agenceNom && c.agenceNom !== "TTP Creators" ? c.agenceNom : agence.nomCommercial,
      agenceEntrepreneur: c.agenceEntrepreneur || agence.entrepreneur,
      agenceSiret: c.agenceSiret || agence.siret,
      agenceAdresse: c.agenceAdresse || agence.adresse,
      agenceEmail: c.agenceEmail || agence.email,
      lieuSignature: c.lieuSignature && c.lieuSignature !== "Lyon" ? c.lieuSignature : agence.villeSignature,
    }));
  }, [modelesLoading, agence]);

  // Premier modèle enregistré : chargé à l'ouverture d'un contrat neuf.
  const caseDone = useRef(!!initial);
  useEffect(() => {
    if (caseDone.current || cfgData == null) return;
    caseDone.current = true;
    const first = (cfgData[CASES_KEY] ?? [])[0];
    if (first) loadCase(first, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfgData]);

  const set = (k: string, val: string) => setConfig((c) => ({ ...c, [k]: val }));
  const nom = (config.apporteurNom ?? "").trim();
  const enCours = useContratEnCours({ depart: suivi ?? null, serie: "TTP-AA", ctType: "apporteur", ctName: nom, brand: "", title: AP_TITLE, form: config, html: (r) => apporteurHTML(config, effectifs, r), onRange });
  const { ref } = enCours;
  const html = useMemo(() => apporteurHTML(config, effectifs, ref), [config, effectifs, ref]);
  // « Ajuster les textes » : chaque article tel qu'il s'imprime, et sans ajustement pour ce contrat.
  const articles = apArticles(config, effectifs);
  const base = apArticles(Object.fromEntries(Object.entries(config).filter(([k]) => !k.startsWith("txt:"))), effectifs);
  // Ajusté : on montre le texte tapé tel quel (le curseur ne saute pas pendant la frappe).
  const adjustable = articles.map((a) => ({ ...a, body: a.adjusted ? (config[apTxtKey(a.id)] ?? a.body) : a.body, base: base.find((b) => b.id === a.id)?.body ?? a.body }));

  // ── Modèles enregistrés ──
  const mutateConfigs = async (fn: (fresh: Configs) => Configs) => {
    try {
      invalidateAppState();
      const fresh = ((await getAppState())["apporteurConfigs"] as Configs) ?? {};
      const next = fn(fresh);
      const ok = await mergeAppStateDiff("apporteurConfigs", fresh, next);
      if (ok) setLocalCfg(next);
      else toast("Erreur, réessaie");
      return ok;
    } catch {
      toast("Erreur, réessaie");
      return false;
    }
  };
  const saveCase = async () => {
    const name = caseName.trim() || "Modèle";
    // Le modèle garde les conditions et l'agence, pas l'apporteur lui-même.
    const keep: ApCfg = { ...config, apporteurNom: "", apporteurSiret: "", apporteurRepresentant: "", apporteurAdresse: "", apporteurEmail: "", dateSignature: "", dateDebut: "" };
    const cs: SavedCase = { id: uid(), name, config: keep };
    let existed = false;
    const ok = await mutateConfigs((fresh) => {
      const list = fresh[CASES_KEY] ?? [];
      const idx = list.findIndex((c) => c.name.toLowerCase() === name.toLowerCase());
      existed = idx >= 0;
      return { ...fresh, [CASES_KEY]: idx >= 0 ? list.map((c, i) => (i === idx ? { ...cs, id: c.id } : c)) : [...list, cs] };
    });
    if (ok) toast(existed ? `Modèle « ${name} » mis à jour` : `Modèle « ${name} » enregistré`);
  };
  function loadCase(cs: SavedCase, keepPerson = true) {
    setConfig((c) => ({
      ...apDefaultConfig(),
      ...cs.config,
      ...(keepPerson
        ? { apporteurNom: c.apporteurNom ?? "", apporteurSiret: c.apporteurSiret ?? "", apporteurRepresentant: c.apporteurRepresentant ?? "", apporteurAdresse: c.apporteurAdresse ?? "", apporteurEmail: c.apporteurEmail ?? "" }
        : {}),
      // L'agence du modèle, sinon celle déjà remplie.
      agenceNom: cs.config.agenceNom || c.agenceNom || "",
      agenceSiret: cs.config.agenceSiret || c.agenceSiret || "",
      agenceAdresse: cs.config.agenceAdresse || c.agenceAdresse || "",
      agenceEmail: cs.config.agenceEmail || c.agenceEmail || "",
      agenceEntrepreneur: cs.config.agenceEntrepreneur || c.agenceEntrepreneur || "",
    }));
    setCaseName(cs.name);
  }
  const deleteCase = async (id: string) => {
    const ok = await mutateConfigs((fresh) => ({ ...fresh, [CASES_KEY]: (fresh[CASES_KEY] ?? []).filter((c) => c.id !== id) }));
    if (ok) toast("Modèle supprimé");
  };

  // ── Contrats enregistrés (même liste que les contrats marque) ──
  const mutateHistory = async (upsert: ApporteurHist[], remove: string[]) => {
    try {
      invalidateAppState();
      const fresh = (((await getAppState())[HIST_KEY] as unknown[]) ?? []) as { id: string }[];
      const ok = await listAppStateKey(HIST_KEY, upsert, remove, true);
      if (ok) setLocalHist([...upsert, ...fresh.filter((h) => !remove.includes(h.id) && !upsert.some((u) => u.id === h.id))]);
      else toast("Erreur, réessaie");
      return ok;
    } catch {
      toast("Erreur, réessaie");
      return false;
    }
  };
  /** Range le contrat : son numéro lui est donné ici, avant l'impression ou la signature. */
  const ranger = async (muet = false): Promise<Dossier | null> => {
    if (!nom) {
      toast("Renseigne le nom de l'apporteur");
      setOpen((o) => ({ ...o, "L'apporteur": true }));
      return null;
    }
    const r = await enCours.ranger();
    if (muet) return r?.d ?? null; // « Signer » ouvre sa fenêtre : pas de message par-dessus ses boutons.
    if (r?.quoi === "nouveau") toast(`Contrat ${r.d.r.ref} enregistré ✓`);
    if (r?.quoi === "remplacer") toast(`Contrat ${r.d.r.ref} mis à jour ✓`);
    return r?.d ?? null;
  };
  const downloadPDF = async () => {
    const d = await ranger();
    if (d) circuit.enregistrer(d);
  };
  const signer = async () => {
    const d = await ranger(true);
    if (d) circuit.signer(d, { completer: () => { setOpen((o) => ({ ...o, "L'apporteur": true })); montrerInfos("apporteur"); } });
  };
  const action = actionDuGenerateur(circuit, enCours.ouvert, () => void signer());
  /** Un contrat déjà rangé : son PDF signé s'il existe, sinon son aperçu. */
  const voirRange = (h: ApporteurHist) => {
    const d = dossierDe(h as unknown as Entry);
    if (circuit.pdfSigne(d)) circuit.ouvrir(d);
    else setPreview({ html: h.html, hist: d });
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(apporteurText(config, effectifs, ref));
      setCopied(true);
      toast("Contrat copié");
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      toast("Impossible de copier : presse-papier bloqué");
    }
  };

  // ── Champs ──
  const renderField = (f: ApField, wide: boolean) => {
    const val = config[f.key] ?? f.default;
    const help = f.help ? <p className="mt-1 text-[11.5px] text-faint">{f.help}</p> : null;
    if (f.type === "bool") {
      return (
        <div key={f.key} className="sm:col-span-2">
          <SwitchRow label={f.label} help={f.help} checked={val !== "false"} onChange={(on) => set(f.key, on ? "true" : "false")} />
        </div>
      );
    }
    if (f.type === "textarea") {
      return (
        <div key={f.key} className="min-w-0 sm:col-span-2">
          <AutoGrowTextField label={f.label} value={val} onChange={(x) => set(f.key, x)} placeholder={f.placeholder} minRows={3} />
          {help}
        </div>
      );
    }
    return (
      <div key={f.key} className={cn("min-w-0", wide && "sm:col-span-2")}>
        {f.type === "select" ? (
          <SelectField label={f.label} value={val} onChange={(x) => set(f.key, x)} options={f.options ?? []} />
        ) : (
          <TextField label={f.label} value={val} onChange={(x) => set(f.key, x)} placeholder={f.placeholder} type={f.type === "date" ? "date" : "text"} keyboard={f.keyboard} />
        )}
        {help}
      </div>
    );
  };
  // Champs courts (nombre, date) côte à côte sur grand écran ; tout en une colonne au téléphone.
  const short = (f?: ApField) => !!f && (f.type === "number" || f.type === "date");
  const renderGroup = (g: string) => {
    const list = apVisibleFields(config, g);
    const out: ReactNode[] = [];
    for (let k = 0; k < list.length; k++) {
      const pair = short(list[k]) && short(list[k + 1]);
      out.push(renderField(list[k], !pair));
      if (pair) out.push(renderField(list[++k], false));
    }
    return <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{out}</div>;
  };
  const summary = (g: string): string => {
    if (g === "L'apporteur") return nom || "À compléter";
    if (g === "Commission") return commissionSummary(config);
    if (g === "Paiement") return apVisibleFields(config, g)[0]?.options?.find((o) => o.value === config.delaiPaiement)?.label ?? "";
    if (g === "Durée") return `${config.dureeMois || "12"} mois${config.reconduction === "false" ? "" : ", renouvelable"}`;
    if (g === "L'agence") return [config.agenceNom, config.agenceEntrepreneur].filter(Boolean).join(" · ") || "À compléter";
    if (g === "Signature") return config.lieuSignature || "";
    if (g === "Conditions particulières") return config.conditionsParticulieres?.trim() ? "Ajoutées" : "Aucune";
    return "";
  };

  const docActions = (
    <>
      <button type="button" onClick={copy} className={docIconBtn} title="Copier le texte du contrat" aria-label="Copier le texte du contrat">
        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
      </button>
      <button type="button" onClick={() => setPreview({ html })} className={docIconBtn} title="Ouvrir en grand" aria-label="Ouvrir en grand">
        <Maximize2 className="h-4 w-4" />
      </button>
      <button type="button" onClick={downloadPDF} className={action ? docBtn : docPrimaryBtn}>
        <FileDown className="h-4 w-4" /> PDF
      </button>
      {action && (
        <button type="button" onClick={action.onClick} className={docPrimaryBtn}>
          <action.Icon className="h-4 w-4" /> {action.label}
        </button>
      )}
    </>
  );

  return (
    <>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(340px,440px)_minmax(0,1fr)]">
        {/* ============ RÉGLAGES ============ */}
        <SettingsPanel>
          <PanelSection title="Apporteur d'affaires" hint="La personne ou la société qui présente des marques ou des clients à l'agence, contre une commission.">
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
              empty="Aucun modèle. Règle la commission et l'agence une fois, puis enregistre-les sous un nom : tu n'auras plus qu'à taper l'apporteur."
            />
          </PanelSection>

          {AP_GROUPS.map((g) => (
            <FoldSection key={g} title={g} summary={summary(g)} open={!!open[g]} onToggle={() => setOpen((o) => ({ ...o, [g]: !o[g] }))}>
              {renderGroup(g)}
            </FoldSection>
          ))}

          {/* Chaque article, réécrit à la main si besoin. */}
          <ArticleAdjuster articles={adjustable} open={!!open.textes} onToggle={() => setOpen((o) => ({ ...o, textes: !o.textes }))} onChange={(id, x) => set(apTxtKey(id), x)} />

          {/* Téléphone : les actions au bout du formulaire, sans remonter. */}
          <div className="flex items-center gap-2 px-4 py-3.5 lg:hidden">
            <button type="button" onClick={() => setPreview({ html })} className={cn(docBtn, "h-11 flex-1")}>
              <Eye className="h-4 w-4" /> Voir
            </button>
            <button type="button" onClick={downloadPDF} className={cn(action ? docBtn : docPrimaryBtn, "h-11 flex-1")}>
              <FileDown className="h-4 w-4" /> PDF
            </button>
            {action && (
              <button type="button" onClick={action.onClick} className={cn(docPrimaryBtn, "h-11 flex-1")}>
                <action.Icon className="h-4 w-4" /> {action.label}
              </button>
            )}
          </div>
        </SettingsPanel>

        {/* ============ DOCUMENT (le vrai PDF, en direct) ============ */}
        <div className="lg:sticky lg:top-4">
          {enCours.avant && <ContratOuvert nom={`le contrat ${enCours.suivi}`} entree={enCours.avant} change={enCours.change} onDupliquer={enCours.dupliquer} />}
          <ContractDocument html={html} title={`Contrat ${ref}`} meta={`Apporteur d'affaires${nom ? ` · ${nom}` : ""} · Réf. ${ref}`} actions={docActions} />
        </div>
      </div>

      {history.length > 0 && (
        <div className="mt-4">
          <HistoryPanel title="Contrats d'apporteur enregistrés" count={history.length}>
            {history.map((h) => (
              <div key={h.id} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-rowhover/50 sm:px-5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"><FileText className="h-4 w-4" /></span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium text-foreground">{h.ctName || "Apporteur"}</div>
                  <div className="mt-0.5 truncate text-[12px] text-muted-foreground">{h.ref} · {fmtDay(h.ts)}</div>
                </div>
                {h.form && (
                  <button type="button" onClick={() => { setConfig({ ...apDefaultConfig(), ...h.form }); setCaseName("Modifié"); enCours.reprendre(h as unknown as Entry); }} title="Modifier" aria-label="Modifier" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground">
                    <PenLine className="h-4 w-4" />
                  </button>
                )}
                <button type="button" onClick={() => voirRange(h)} title="Ouvrir" aria-label="Ouvrir" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground">
                  <Eye className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => setPendingDel({ title: "Supprimer définitivement", message: `Retirer le contrat de ${h.ctName || "cet apporteur"} (${h.ref}) des contrats enregistrés ?${(h as unknown as Entry).docSigne || (h as unknown as Entry).docFinal ? " Le PDF signé reste dans Documents." : ""} Cette action est irréversible.`, run: () => void mutateHistory([], [h.id]) })} title="Supprimer définitivement" aria-label="Supprimer définitivement" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-rowhover hover:text-dangertext">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </HistoryPanel>
        </div>
      )}

      {preview && (
        <Modal
          title={`Contrat · ${preview.hist?.r.ref ?? ref}`}
          onClose={() => setPreview(null)}
          footer={
            <>
              <button type="button" className={cn(ghostBtn, "max-sm:hidden")} onClick={() => setPreview(null)}>Fermer</button>
              <button
                type="button"
                className={cn(action && !preview.hist ? ghostBtn : primaryBtn, "flex items-center gap-1.5")}
                onClick={() => {
                  // Contrat déjà rangé : simple réimpression, rien n'est rangé de nouveau.
                  if (preview.hist) return circuit.enregistrer(preview.hist);
                  setPreview(null);
                  void downloadPDF();
                }}
              >
                <FileDown className="h-3.5 w-3.5" /> Enregistrer en PDF
              </button>
              {action && !preview.hist && (
                <button type="button" className={cn(primaryBtn, "flex items-center gap-1.5")} onClick={() => { setPreview(null); action.onClick(); }}>
                  <action.Icon className="h-3.5 w-3.5" /> {action.label}
                </button>
              )}
            </>
          }
        >
          <FeuilleA4 title={`Contrat ${ref}`} html={preview.html} className="h-[70vh] rounded-lg border border-border" />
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
    </>
  );
}

