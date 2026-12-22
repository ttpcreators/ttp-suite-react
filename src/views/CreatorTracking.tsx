import { useEffect, useRef, useState } from "react";
import { Picker } from "@/components/ui/form";
import { Plus, Trash2, Save, Target, GripVertical, CalendarRange, AlertTriangle, MessageSquare, Pencil, X, Phone, MessageCircle, Users, Compass, Mic, Flag, Film, GalleryHorizontalEnd, CircleDashed, Music2, MonitorPlay, Check, ChevronLeft, ChevronRight, type LucideIcon } from "@/components/icons";
import { useAppState, mergeAppStateKey, type AppState } from "@/lib/appState";
import { supabase } from "@/lib/supabase";
import { toast } from "@/components/ui/toast";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { notifyAgency, notifyCreator } from "@/lib/push";
import { cn, titleCase } from "@/lib/utils";
import { DashPanel, DashSectionTitle } from "@/components/ui/dash";
import { useCreators } from "@/lib/useCreators";
import {
  norm, normProfile, emptyProfile, PROFILES_KEY, CADENCE_FIELDS, cadenceTotal, emptyCadence,
  PLATFORMS_PRIO, platPrioLabel, MONTHLY_KEY, emptyMonth, monthLabel, currentMonth,
  JOURNAL_KEY, EXCHANGE_META, computeAlerts, trajectoryOf, TRAJECTORY_META,
  contractDaysLeft, lastMonthOf, lastContact, nextPoint,
  ROADMAP_TABLE, roadmapFrom, normRoadmap, normSelfCadence,
  type EditorialProfile, type PlatPrio, type Cadence, type MonthEntry, type JournalEntry, type ExchangeType, type SelfCadence,
} from "@/lib/creatorTracking";
import { DateInput, MonthPicker } from "@/components/ui/date-range-picker";
import { useT } from "@/lib/i18n";
import { EMPTY, fmtDay } from "@/lib/dates";
import { LoadingRows } from "@/components/ui/loading";

const IN = "w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground outline-none transition-shadow focus:border-primary focus:ring-2 focus:ring-primary/15";
const LBL = "mb-1 block text-[12px] font-medium text-muted-foreground";

type Mode = "view" | "edit";

/** Un profil est-il vide (→ ouvrir directement en édition) ? */
function profileIsEmpty(p: EditorialProfile): boolean {
  return p.piliers.filter(Boolean).length === 0 && !p.positionnement && !p.tonalite && !p.objectifs90 && p.plateformes.length === 0 && cadenceTotal(p.cadenceReco) === 0 && !p.conformite && !p.dateEntree;
}
const frDMY = (iso: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
};
const EXCHANGE_ICON: Record<ExchangeType, typeof Phone> = { appel: Phone, message: MessageCircle, reunion: Users };

/** Bouton « Modifier » (passe une carte en édition) — homogène sur les 3 cartes. */
function EditBtn({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground">
      <Pencil className="h-3.5 w-3.5" /> Modifier
    </button>
  );
}
/** Bloc lecture « label + valeur » (rien si vide). */
function ReadBlock({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className={LBL}>{label}</div>
      <div className="text-[13px] leading-relaxed text-foreground">{children}</div>
    </div>
  );
}
/** Tuiles de cadence (réel + éventuel /reco), lecture seule. */
function CadenceTiles({ cadence, reco }: { cadence: Cadence; reco?: Cadence }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {CADENCE_FIELDS.map((f) => {
        const r = reco?.[f.key] ?? 0;
        const below = r > 0 && cadence[f.key] < r;
        return (
          <div key={f.key} className={cn("rounded-xl border bg-panel/50 px-2.5 py-2.5 text-center", below ? "border-border" : "border-border")}>
            <div className={cn("text-lg font-semibold tabular-nums", below ? "text-amber" : "text-foreground")}>
              {cadence[f.key]}{r > 0 && <span className="text-[11px] font-medium text-faint"> / {r}</span>}
            </div>
            <div className="mt-0.5 whitespace-nowrap break-normal text-[11px] font-medium text-muted-foreground">{f.short}</div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Fiche ÉDITORIALE d'un créateur (piliers, tonalité, objectifs 90 j, plateformes
 * prioritaires, CADENCE RECOMMANDÉE, date d'entrée, conformité). Composant autonome :
 * lit/écrit son propre blob agence `creatorProfiles`, clé = nom en minuscules.
 */
export function EditorialProfileCard({ name }: { name: string }) {
  const key = norm(name);
  const { data, loading } = useAppState<Record<string, EditorialProfile>>(
    (s: AppState) => (s[PROFILES_KEY] as Record<string, EditorialProfile>) ?? {},
  );
  const [p, setP] = useState<EditorialProfile | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<Mode>("view");
  const [step, setStep] = useState(0); // étape du wizard d'édition
  const enterEdit = () => { setStep(0); setMode("edit"); };

  // Copie locale initialisée UNE fois par créateur (ne pas écraser une édition en cours
  // à chaque tick de rafraîchissement). Se ré-initialise quand on change de créateur.
  // Ouvre en LECTURE si la fiche a du contenu, sinon directement en édition.
  // Dernière copie enregistrée (le `data` du hook reste périmé jusqu'au tick suivant).
  const savedP = useRef<EditorialProfile | null>(null);
  // N'initialise que sur de VRAIES données lues (data !== null) : si la première lecture
  // échoue, on attend le tick suivant au lieu de partir d'une fiche vide (sinon
  // « Enregistrer » écraserait la fiche existante).
  useEffect(() => {
    if (data !== null && loadedKey !== key) {
      const np = normProfile(data?.[key]);
      savedP.current = np;
      setP(np);
      setLoadedKey(key);
      setMode(profileIsEmpty(np) ? "edit" : "view");
    }
  }, [data, key, loadedKey]);

  const cur = p ?? emptyProfile();
  const set = (patch: Partial<EditorialProfile>) => setP({ ...cur, ...patch });
  const setCad = (k: keyof Cadence, v: number) => set({ cadenceReco: { ...cur.cadenceReco, [k]: Math.max(0, v || 0) } });
  const togglePlat = (pl: PlatPrio) => set({ plateformes: cur.plateformes.includes(pl) ? cur.plateformes.filter((x) => x !== pl) : [...cur.plateformes, pl] });

  const save = async () => {
    if (saving) return;
    if (loadedKey !== key) return toast("Fiche pas encore chargée, patiente ou recharge");
    setSaving(true);
    try {
      // N'envoie QUE la fiche de ce créateur (fusion côté base, sous verrou) : jamais
      // la map complète (sinon on efface les fiches des autres créateurs).
      const ok = await mergeAppStateKey(PROFILES_KEY, { [key]: cur });
      // Miroir best-effort : recopie le partageable dans la table lue par le créateur.
      // `creator` = nom EXACT (= my_creator()), pas normalisé. N'écrase pas self_cadence
      // (upsert ne touche que les colonnes fournies). Une erreur ici (ex : SQL pas encore
      // lancé) ne bloque pas l'agence — le blob reste la source de vérité.
      if (ok) {
        savedP.current = cur;
        const { error } = await supabase.from(ROADMAP_TABLE).upsert({ creator: name, roadmap: roadmapFrom(cur) }, { onConflict: "creator" });
        setMode("view");
        if (!error) notifyCreator("roadmap", name, "Ta feuille de route a été mise à jour, jette un œil.");
        toast(error ? "Fiche enregistrée ✓ (pas encore visible dans son espace)" : "Fiche éditoriale enregistrée ✓");
        return;
      }
      toast("Erreur, réessaie");
    } catch {
      // Relecture du blob impossible (repli sans fonction SQL, réseau) : rien n'a été écrit.
      toast("Lecture impossible : rien n'a été enregistré, réessaie");
    } finally {
      setSaving(false);
    }
  };
  // Annuler l'édition : revient à la dernière copie enregistrée et repasse en lecture.
  const cancel = () => { setP(savedP.current ?? normProfile(data?.[key])); setMode("view"); };

  const recoTotal = cadenceTotal(cur.cadenceReco);

  return (
    <section className="rounded-[24px] bg-surface p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Target className="h-4 w-4 text-muted-foreground" /> Fiche éditoriale
        </div>
        {mode === "view" ? (
          <EditBtn onClick={enterEdit} />
        ) : (
          <button type="button" onClick={cancel} className="flex items-center gap-1.5 rounded-full border border-border px-3 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover">
            <X className="h-3.5 w-3.5" /> Annuler
          </button>
        )}
      </div>

      {/* ─────────── LECTURE ─────────── */}
      {mode === "view" && (
        profileIsEmpty(cur) ? (
          <div className="rounded-xl border border-dashed border-border bg-panel/40 px-4 py-8 text-center text-[13px] text-muted-foreground">
            Fiche éditoriale vide. <button type="button" onClick={enterEdit} className="font-semibold text-primary underline-offset-2 hover:underline">La remplir</button> pour cadrer la ligne du créateur.
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {cur.piliers.filter(Boolean).length > 0 && (
                <ReadBlock label="Piliers de contenu">
                  <div className="flex flex-wrap gap-1.5">
                    {cur.piliers.filter(Boolean).map((p2, i) => <span key={i} className="rounded-full bg-panel px-2.5 py-1 text-[12px] font-medium text-foreground">{p2}</span>)}
                  </div>
                </ReadBlock>
              )}
              {cur.plateformes.length > 0 && (
                <ReadBlock label="Plateformes prioritaires">
                  <div className="flex flex-wrap gap-1.5">
                    {cur.plateformes.map((pl) => (
                      <span key={pl} className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-[12px] font-semibold text-foreground">
                        <PlatformIcon platform={pl} className="h-3.5 w-3.5" /> {platPrioLabel[pl]}
                      </span>
                    ))}
                  </div>
                </ReadBlock>
              )}
              {cur.positionnement && <ReadBlock label="Niche & positionnement">{cur.positionnement}</ReadBlock>}
              {cur.tonalite && <ReadBlock label="Ton de voix">{cur.tonalite}</ReadBlock>}
            </div>
            {cur.objectifs90 && (
              <ReadBlock label="Objectifs 90 jours">
                <p className="whitespace-pre-wrap rounded-xl bg-panel/50 px-3.5 py-3 leading-relaxed">{cur.objectifs90}</p>
              </ReadBlock>
            )}
            {recoTotal > 0 && (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className={LBL + " mb-0"}>Cadence recommandée / mois</span>
                  <span className="text-[11px] text-faint">{recoTotal} contenus/mois</span>
                </div>
                <CadenceTiles cadence={cur.cadenceReco} />
              </div>
            )}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border pt-3">
              {cur.dateEntree && <ReadBlock label="Entrée agence">{frDMY(cur.dateEntree)}</ReadBlock>}
              {cur.conformite && (
                <ReadBlock label="Conformité (loi 2023-451)">
                  {(() => { const ok = ["ok", "conforme", "à jour", "a jour"].includes(norm(cur.conformite)); return (
                    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold", ok ? "bg-signal/10 text-signaltext" : "bg-foreground/[0.06] text-amber")}>
                      {ok ? "✓ " : <AlertTriangle className="h-3 w-3" />} {cur.conformite}
                    </span>
                  ); })()}
                </ReadBlock>
              )}
            </div>
          </div>
        )
      )}

      {/* ─────────── ÉDITION (wizard multi-étapes) ─────────── */}
      {mode === "edit" && (() => {
        const STEPS = ["Positionnement", "Piliers", "Plateformes", "Objectifs", "Agence"];
        const lastStep = STEPS.length - 1;
        const s = Math.min(step, lastStep);
        return (
          <div>
            {/* Indicateur de progression */}
            <div className="mb-5">
              <div className="mb-2 flex justify-between">
                {STEPS.map((title, i) => (
                  <button key={i} type="button" onClick={() => { if (i <= s) setStep(i); }} className="flex flex-1 flex-col items-center gap-1.5" aria-label={title}>
                    <span className={cn("h-3.5 w-3.5 rounded-full transition-colors", i < s ? "bg-primary" : i === s ? "bg-primary ring-4 ring-primary/15" : "bg-muted")} />
                    {/* Libellés lisibles partout (12 px) ; sur téléphone, seul celui de l'étape en cours. */}
                    <span className={cn("text-[12px] font-medium", i === s ? "text-primary" : "text-faint max-sm:hidden")}>{title}</span>
                  </button>
                ))}
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary transition-all duration-300" style={{ width: `${(s / lastStep) * 100}%` }} />
              </div>
            </div>

            {/* Contenu de l'étape */}
            <div className="min-h-[190px]">
              {s === 0 && (
                <div className="flex flex-col gap-3">
                  <div>
                    <label className={LBL}>Niche & positionnement</label>
                    <input value={cur.positionnement} onChange={(e) => set({ positionnement: e.target.value })} placeholder="Ex : Fitness premium, esthétique épurée" className={IN} />
                  </div>
                  <div>
                    <label className={LBL}>Tonalité / ton de voix</label>
                    <input value={cur.tonalite} onChange={(e) => set({ tonalite: e.target.value })} placeholder="Ex : Bienveillant, direct, expert accessible" className={IN} />
                  </div>
                </div>
              )}

              {s === 1 && (
                <div>
                  <label className={LBL}>Piliers de contenu</label>
                  <div className="flex flex-col gap-2">
                    {cur.piliers.map((pil, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <GripVertical className="h-3.5 w-3.5 shrink-0 text-faint" />
                        <input
                          value={pil}
                          onChange={(e) => set({ piliers: cur.piliers.map((x, j) => (j === i ? e.target.value : x)) })}
                          placeholder={`Pilier ${i + 1} (ex : routine sport, coulisses…)`}
                          className={IN}
                        />
                        <button type="button" onClick={() => set({ piliers: cur.piliers.filter((_, j) => j !== i) })} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-destructive">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <button type="button" onClick={() => set({ piliers: [...cur.piliers, ""] })} className="mt-2 flex items-center gap-1.5 rounded-full border border-dashed border-border px-3 py-1.5 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground">
                    <Plus className="h-3.5 w-3.5" /> Ajouter un pilier
                  </button>
                </div>
              )}

              {s === 2 && (
                <div>
                  <label className={LBL}>Plateformes prioritaires</label>
                  <div className="flex flex-wrap gap-2">
                    {PLATFORMS_PRIO.map((pl) => {
                      const on = cur.plateformes.includes(pl);
                      return (
                        <button key={pl} type="button" onClick={() => togglePlat(pl)} className={cn("flex items-center gap-1.5 rounded-full px-3 py-2 text-[12px] font-semibold transition-colors", on ? "bg-primary text-primary-foreground" : "border border-border text-muted-foreground hover:bg-rowhover")}>
                          <PlatformIcon platform={pl} className="h-3.5 w-3.5" /> {platPrioLabel[pl]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {s === 3 && (
                <div className="flex flex-col gap-4">
                  <div>
                    <label className={LBL}>Objectifs 90 jours</label>
                    <textarea value={cur.objectifs90} onChange={(e) => set({ objectifs90: e.target.value })} rows={3} placeholder="Ex : Passer de 45K à 60K abonnés, stabiliser 3 %+ d'engagement, lancer une série signature…" className={IN + " resize-y leading-relaxed"} />
                  </div>
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label className={LBL + " mb-0"}>Cadence recommandée / mois</label>
                      <span className="text-[11px] text-faint">{recoTotal} contenus/mois</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                      {CADENCE_FIELDS.map((f) => (
                        <label key={f.key} className="flex flex-col gap-1">
                          <span className="text-[11px] font-medium text-muted-foreground">{f.label}</span>
                          <input type="number" min={0} value={cur.cadenceReco[f.key]} onChange={(e) => setCad(f.key, parseInt(e.target.value, 10) || 0)} className="w-full rounded-md border border-border bg-surface px-2.5 py-2 text-center text-sm tabular-nums outline-none focus:border-primary" />
                        </label>
                      ))}
                    </div>
                    <p className="mt-1.5 text-[11px] text-faint">Sert de référence : le suivi mensuel compare le réel à cette cadence (et déclenche l'alerte sous-performance).</p>
                  </div>
                </div>
              )}

              {s === 4 && (
                <div className="flex flex-col gap-4">
                  <div>
                    <label className={LBL}>Date d'entrée dans l'agence</label>
                    <DateInput value={cur.dateEntree} onChange={(v) => set({ dateEntree: v })} className={IN} />
                  </div>
                  <div>
                    <label className={LBL}>Conformité (loi 2023-451)</label>
                    <input value={cur.conformite} onChange={(e) => set({ conformite: e.target.value })} placeholder="Ex : OK / à vérifier, mentions « Publicité » systématiques ?" className={IN} />
                    <p className="mt-1.5 text-[11px] text-faint">Écris « OK » quand c'est à jour ; tout autre texte lève une alerte de conformité.</p>
                  </div>
                </div>
              )}
            </div>

            {/* Navigation du wizard */}
            <div className="mt-5 flex items-center justify-between gap-3 border-t border-border pt-4">
              <button type="button" onClick={() => setStep((x) => Math.max(0, x - 1))} disabled={s === 0} className="flex items-center gap-1.5 rounded-full border border-border px-3.5 py-2 text-[12px] font-semibold text-muted-foreground transition-colors hover:bg-rowhover disabled:pointer-events-none disabled:opacity-40">
                <ChevronLeft className="h-4 w-4" /> Précédent
              </button>
              <span className="text-[11px] text-faint">Étape {s + 1} / {STEPS.length}</span>
              {s < lastStep ? (
                <button type="button" onClick={() => setStep((x) => Math.min(lastStep, x + 1))} className="flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-[12px] font-semibold text-primary-foreground transition-opacity hover:opacity-90">
                  Suivant <ChevronRight className="h-4 w-4" />
                </button>
              ) : (
                <button type="button" onClick={save} disabled={saving || loading || loadedKey !== key} className="flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-[12px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50">
                  <Check className="h-4 w-4" /> {saving ? "Enregistrement…" : "Enregistrer"}
                </button>
              )}
            </div>
          </div>
        );
      })()}
    </section>
  );
}

/**
 * SUIVI MENSUEL : un enregistrement par mois — cadence RÉELLE publiée comparée à la
 * cadence recommandée (fiche éditoriale), ER Insta/TikTok, vues moyennes, faits
 * marquants, dérive éditoriale. Blob agence `creatorMonthly`, clé = nom.
 */
export function MonthlyTracking({ name }: { name: string }) {
  const key = norm(name);
  const { data: monthlyMap, loading } = useAppState<Record<string, MonthEntry[]>>((s: AppState) => (s[MONTHLY_KEY] as Record<string, MonthEntry[]>) ?? {});
  const { data: profileMap } = useAppState<Record<string, EditorialProfile>>((s: AppState) => (s[PROFILES_KEY] as Record<string, EditorialProfile>) ?? {});
  const reco = normProfile(profileMap?.[key]).cadenceReco;

  const [local, setLocal] = useState<MonthEntry[] | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<Mode>("view");
  const savedList = useRef<MonthEntry[]>([]); // dernière copie enregistrée (pour Annuler)
  // N'initialise que sur de VRAIES données lues (monthlyMap !== null) : sur un échec de
  // lecture, partir d'une liste vide puis enregistrer effacerait l'historique.
  useEffect(() => {
    if (monthlyMap !== null && loadedKey !== key) {
      const arr = (monthlyMap[key] ?? []).map((m) => ({ ...emptyMonth(m.month), ...m }));
      savedList.current = arr;
      setLocal(arr);
      setLoadedKey(key);
      setMode(arr.length === 0 ? "edit" : "view");
    }
  }, [monthlyMap, key, loadedKey]);

  // Cadence RÉELLE auto-déclarée par le créateur (table creator_roadmap) — lecture seule
  // ici, pour la comparer à l'évaluation de l'agence. Best-effort (table peut manquer).
  const [selfCad, setSelfCad] = useState<SelfCadence>({});
  useEffect(() => {
    let alive = true;
    supabase.from("creator_roadmap").select("self_cadence").eq("creator", name).maybeSingle()
      .then(({ data }) => { if (alive) setSelfCad(normSelfCadence((data?.self_cadence as SelfCadence) ?? {})); });
    return () => { alive = false; };
  }, [name]);

  const list = local ?? [];
  const sorted = [...list].sort((a, b) => b.month.localeCompare(a.month)); // récent d'abord
  const editMonth = (month: string, patch: Partial<MonthEntry>) => setLocal((l) => (l ?? []).map((m) => (m.month === month ? { ...m, ...patch } : m)));
  const editCad = (month: string, k: keyof Cadence, v: number) => setLocal((l) => (l ?? []).map((m) => (m.month === month ? { ...m, cadence: { ...m.cadence, [k]: Math.max(0, v || 0) } } : m)));
  const addMonth = () => {
    const m = currentMonth();
    if (list.some((x) => x.month === m)) return toast("Le mois en cours existe déjà");
    setLocal((l) => [emptyMonth(m), ...(l ?? [])]);
  };

  const save = async () => {
    if (saving) return;
    if (loadedKey !== key) return toast("Suivi pas encore chargé, patiente ou recharge");
    setSaving(true);
    try {
      // N'envoie QUE le suivi de ce créateur (fusion côté base).
      const ok = await mergeAppStateKey(MONTHLY_KEY, { [key]: list });
      if (ok) {
        savedList.current = list;
        setMode("view");
      }
      toast(ok ? "Suivi mensuel enregistré ✓" : "Erreur, réessaie");
    } catch {
      // Relecture du blob impossible (repli sans fonction SQL, réseau) : rien n'a été écrit.
      toast("Lecture impossible : rien n'a été enregistré, réessaie");
    } finally {
      setSaving(false);
    }
  };
  const cancel = () => { setLocal(savedList.current.slice()); setMode("view"); };

  const recoTotal = cadenceTotal(reco);

  return (
    <section className="rounded-[24px] bg-surface p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <CalendarRange className="h-4 w-4 text-muted-foreground" /> Suivi mensuel
        </div>
        {mode === "view" ? (
          <EditBtn onClick={() => setMode("edit")} />
        ) : (
          <div className="flex items-center gap-2">
            {sorted.length > 0 && (
              <button type="button" onClick={cancel} className="flex items-center gap-1.5 rounded-full border border-border px-3 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover">
                <X className="h-3.5 w-3.5" /> Annuler
              </button>
            )}
            <button type="button" onClick={addMonth} className="flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground">
              <Plus className="h-3.5 w-3.5" /> Ajouter le mois
            </button>
            <button type="button" onClick={save} disabled={saving || loading || loadedKey !== key} className="flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50">
              <Save className="h-3.5 w-3.5" /> {saving ? "…" : "Enregistrer"}
            </button>
          </div>
        )}
      </div>

      {/* ─────────── LECTURE ─────────── */}
      {mode === "view" && (
        sorted.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-panel/40 px-4 py-8 text-center text-[13px] text-muted-foreground">
            Aucun mois suivi. <button type="button" onClick={() => setMode("edit")} className="font-semibold text-primary underline-offset-2 hover:underline">Ajouter un mois</button> pour suivre la cadence réelle.
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {sorted.map((m) => {
              const realTotal = cadenceTotal(m.cadence);
              const ratio = recoTotal > 0 ? realTotal / recoTotal : 1;
              const badge = recoTotal === 0 ? "bg-panel text-faint" : ratio >= 1 ? "bg-ok-soft text-ok" : "bg-wait-soft text-wait";
              return (
                <div key={m.month} className="rounded-xl border border-border bg-panel/40 p-4">
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-semibold text-foreground">{monthLabel(m.month)}</span>
                    <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums", badge)}>{realTotal}{recoTotal > 0 ? ` / ${recoTotal}` : ""} contenus</span>
                    {m.derive && <span className="inline-flex items-center gap-1 rounded-full bg-foreground/[0.06] px-2 py-0.5 text-[10px] font-semibold text-amber"><AlertTriangle className="h-3 w-3" /> Dérive</span>}
                  </div>
                  <CadenceTiles cadence={m.cadence} reco={reco} />
                  {selfCad[m.month] && (
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-dashed border-border bg-panel/40 px-3 py-2 text-[11px] text-muted-foreground">
                      <span className="font-medium text-muted-foreground">Déclaré par le créateur</span>
                      {CADENCE_FIELDS.map((f) => <span key={f.key} className="tabular-nums">{f.short} <span className="font-semibold text-foreground">{selfCad[m.month][f.key]}</span></span>)}
                    </div>
                  )}
                  {(m.erInsta || m.erTiktok || m.vuesMoy) && (
                    <div className="mt-3 grid grid-cols-3 gap-2">
                      {[{ l: "Engagement Instagram", v: m.erInsta }, { l: "Engagement TikTok", v: m.erTiktok }, { l: "Vues moyennes", v: m.vuesMoy }].map((x) => (
                        <div key={x.l} className="rounded-xl bg-panel/60 px-3 py-2.5">
                          <div className="text-[15px] font-semibold text-foreground">{x.v || "—"}</div>
                          <div className="mt-0.5 text-[11px] font-medium text-muted-foreground">{x.l}</div>
                        </div>
                      ))}
                    </div>
                  )}
                  {m.faits && <p className="mt-3 whitespace-pre-wrap rounded-xl bg-panel/50 px-3.5 py-3 text-[13px] leading-relaxed text-foreground">{m.faits}</p>}
                  {m.derive && m.deriveNote && (
                    <div className="mt-2 flex items-start gap-2 rounded-xl bg-foreground/[0.06] px-3.5 py-3 text-[13px] leading-relaxed text-amber">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{m.deriveNote}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      )}

      {/* ─────────── ÉDITION ─────────── */}
      {mode === "edit" && (sorted.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-panel/40 px-4 py-8 text-center text-[13px] text-muted-foreground">
          Aucun mois suivi. « Ajouter le mois » crée l'enregistrement du mois en cours.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {sorted.map((m) => {
            const realTotal = cadenceTotal(m.cadence);
            const ratio = recoTotal > 0 ? realTotal / recoTotal : 1;
            const badge = recoTotal === 0 ? "bg-panel text-faint" : ratio >= 1 ? "bg-ok-soft text-ok" : "bg-wait-soft text-wait";
            return (
              <div key={m.month} className="rounded-xl border border-border bg-panel/40 p-3.5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-semibold text-foreground">{monthLabel(m.month)}</span>
                    <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums", badge)}>
                      {realTotal}{recoTotal > 0 ? ` / ${recoTotal}` : ""} contenus
                    </span>
                    {m.derive && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-foreground/[0.06] px-2 py-0.5 text-[10px] font-semibold text-amber">
                        <AlertTriangle className="h-3 w-3" /> Dérive
                      </span>
                    )}
                  </div>
                  <button type="button" onClick={() => setLocal((l) => (l ?? []).filter((x) => x.month !== m.month))} className="grid h-7 w-7 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-destructive">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Cadence réelle vs recommandée */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {CADENCE_FIELDS.map((f) => (
                    <label key={f.key} className="flex flex-col gap-1">
                      <span className="text-[11px] font-medium text-muted-foreground">
                        {f.short} <span className="text-faint/70">/ {reco[f.key]}</span>
                      </span>
                      <input type="number" min={0} value={m.cadence[f.key]} onChange={(e) => editCad(m.month, f.key, parseInt(e.target.value, 10) || 0)} className={cn("w-full rounded-md border bg-surface px-2 py-1.5 text-center text-sm tabular-nums outline-none focus:border-primary", reco[f.key] > 0 && m.cadence[f.key] < reco[f.key] ? "border-border" : "border-border")} />
                    </label>
                  ))}
                </div>

                {/* Cadence auto-déclarée par le créateur (rappel, lecture seule) */}
                {selfCad[m.month] && (
                  <button
                    type="button"
                    onClick={() => editMonth(m.month, { cadence: { ...selfCad[m.month] } })}
                    title="Cliquer pour reprendre ces chiffres dans ton évaluation"
                    className="mt-2 flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-dashed border-border bg-panel/40 px-3 py-2 text-left text-[11px] text-muted-foreground transition-colors hover:bg-rowhover"
                  >
                    <span className="font-medium text-muted-foreground">Déclaré par le créateur</span>
                    {CADENCE_FIELDS.map((f) => (
                      <span key={f.key} className="tabular-nums">{f.short} <span className="font-semibold text-foreground">{selfCad[m.month][f.key]}</span></span>
                    ))}
                    <span className="ml-auto text-[10px] text-faint">↳ reprendre</span>
                  </button>
                )}

                {/* Engagement + vues */}
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <Field label="Engagement Instagram"><input value={m.erInsta} onChange={(e) => editMonth(m.month, { erInsta: e.target.value })} placeholder="3,5 %" className={IN} /></Field>
                  <Field label="Engagement TikTok"><input value={m.erTiktok} onChange={(e) => editMonth(m.month, { erTiktok: e.target.value })} placeholder="6 %" className={IN} /></Field>
                  <Field label="Vues moyennes"><input value={m.vuesMoy} onChange={(e) => editMonth(m.month, { vuesMoy: e.target.value })} placeholder="45 K" className={IN} /></Field>
                </div>

                {/* Faits marquants */}
                <div className="mt-2">
                  <label className={LBL}>Faits marquants du mois</label>
                  <textarea value={m.faits} onChange={(e) => editMonth(m.month, { faits: e.target.value })} rows={2} placeholder="Ex : Reel viral 300K, collab Sephora signée, baisse de régularité mi-mois…" className={IN + " resize-y leading-relaxed"} />
                </div>

                {/* Dérive éditoriale */}
                <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-start">
                  <button type="button" onClick={() => editMonth(m.month, { derive: !m.derive })} className={cn("flex shrink-0 items-center gap-2 rounded-full px-3 py-2 text-[12px] font-semibold transition-colors", m.derive ? "bg-foreground/[0.06] text-amber" : "border border-border text-muted-foreground hover:bg-rowhover")}>
                    <span className={cn("grid h-4 w-4 place-items-center rounded", m.derive ? "bg-primary text-primary-foreground" : "border border-border")}>{m.derive && "!"}</span>
                    Dérive éditoriale
                  </button>
                  {m.derive && (
                    <input value={m.deriveNote} onChange={(e) => editMonth(m.month, { deriveNote: e.target.value })} placeholder="Décris l'écart à la ligne éditoriale…" className={IN} />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className={LBL + " mb-0"}>{label}</span>
      {children}
    </label>
  );
}

let _jid = 0;
const jid = () => `j${Date.now().toString(36)}${(_jid += 1)}`;
// Date LOCALE (toISOString = UTC → la veille entre minuit et 2 h en France).
const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * JOURNAL D'ACCOMPAGNEMENT : timeline chronologique des échanges (appel/message/
 * réunion), décisions, actions à suivre et prochain point. Blob agence `creatorJournal`.
 */
export function JournalCard({ name }: { name: string }) {
  const key = norm(name);
  const { data: map, loading } = useAppState<Record<string, JournalEntry[]>>((s: AppState) => (s[JOURNAL_KEY] as Record<string, JournalEntry[]>) ?? {});
  const [local, setLocal] = useState<JournalEntry[] | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<Mode>("view");
  const savedJ = useRef<JournalEntry[]>([]); // dernière copie enregistrée (pour Annuler)
  // N'initialise que sur de VRAIES données lues (map !== null) : sur un échec de
  // lecture, partir d'un journal vide puis enregistrer effacerait l'historique.
  useEffect(() => {
    if (map !== null && loadedKey !== key) {
      const arr = (map[key] ?? []).slice();
      savedJ.current = arr;
      setLocal(arr);
      setLoadedKey(key);
      setMode(arr.length === 0 ? "edit" : "view");
    }
  }, [map, key, loadedKey]);

  const list = local ?? [];
  const sorted = [...list].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const edit = (id: string, patch: Partial<JournalEntry>) => setLocal((l) => (l ?? []).map((e) => (e.id === id ? { ...e, ...patch } : e)));
  const add = () => setLocal((l) => [{ id: jid(), date: todayISO(), type: "appel", resume: "", decisions: "", actions: "", prochainPoint: "" }, ...(l ?? [])]);

  const save = async () => {
    if (saving) return;
    if (loadedKey !== key) return toast("Journal pas encore chargé, patiente ou recharge");
    setSaving(true);
    try {
      // N'envoie QUE le journal de ce créateur (fusion côté base).
      const ok = await mergeAppStateKey(JOURNAL_KEY, { [key]: list });
      if (ok) {
        savedJ.current = list;
        setMode("view");
      }
      toast(ok ? "Journal enregistré ✓" : "Erreur, réessaie");
    } catch {
      // Relecture du blob impossible (repli sans fonction SQL, réseau) : rien n'a été écrit.
      toast("Lecture impossible : rien n'a été enregistré, réessaie");
    } finally {
      setSaving(false);
    }
  };
  const cancel = () => { setLocal(savedJ.current.slice()); setMode("view"); };

  return (
    <section className="rounded-[24px] bg-surface p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <MessageSquare className="h-4 w-4 text-muted-foreground" /> Journal d'accompagnement
        </div>
        {mode === "view" ? (
          <EditBtn onClick={() => setMode("edit")} />
        ) : (
          <div className="flex items-center gap-2">
            {sorted.length > 0 && (
              <button type="button" onClick={cancel} className="flex items-center gap-1.5 rounded-full border border-border px-3 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover">
                <X className="h-3.5 w-3.5" /> Annuler
              </button>
            )}
            <button type="button" onClick={add} className="flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground">
              <Plus className="h-3.5 w-3.5" /> Échange
            </button>
            <button type="button" onClick={save} disabled={saving || loading || loadedKey !== key} className="flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50">
              <Save className="h-3.5 w-3.5" /> {saving ? "…" : "Enregistrer"}
            </button>
          </div>
        )}
      </div>

      {/* ─────────── LECTURE ─────────── */}
      {mode === "view" && (
        sorted.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-panel/40 px-4 py-8 text-center text-[13px] text-muted-foreground">
            Aucun échange noté. <button type="button" onClick={() => setMode("edit")} className="font-semibold text-primary underline-offset-2 hover:underline">Ajouter un échange</button> (appel, message, réunion).
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {sorted.map((e) => {
              const Icon = EXCHANGE_ICON[e.type];
              return (
                <div key={e.id} className="relative rounded-xl border border-border bg-panel/40 p-4 pl-5">
                  <span className="absolute left-0 top-4 h-[calc(100%-2rem)] w-[3px] rounded-full bg-foreground/30" />
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-field px-2.5 py-1 text-[11px] font-semibold text-foreground">
                      <Icon className="h-3.5 w-3.5" /> {EXCHANGE_META[e.type].label}
                    </span>
                    <span className="text-[12px] font-medium text-muted-foreground">{frDMY(e.date)}</span>
                    {e.prochainPoint && <span className="ml-auto text-[11px] text-faint">Prochain point : <span className="font-semibold text-foreground">{frDMY(e.prochainPoint)}</span></span>}
                  </div>
                  {e.resume && <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-foreground">{e.resume}</p>}
                  {(e.decisions || e.actions) && (
                    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {e.decisions && <div className="rounded-lg bg-panel/60 px-3 py-2"><div className={LBL}>Décisions</div><p className="whitespace-pre-wrap text-[12px] leading-relaxed text-foreground">{e.decisions}</p></div>}
                      {e.actions && <div className="rounded-lg bg-panel/60 px-3 py-2"><div className={LBL}>Actions à suivre</div><p className="whitespace-pre-wrap text-[12px] leading-relaxed text-foreground">{e.actions}</p></div>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      )}

      {/* ─────────── ÉDITION ─────────── */}
      {mode === "edit" && (sorted.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-panel/40 px-4 py-8 text-center text-[13px] text-muted-foreground">
          Aucun échange noté. « Échange » ajoute un point (appel, message, réunion).
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {sorted.map((e) => (
            <div key={e.id} className="relative rounded-xl border border-border bg-panel/40 p-3.5 pl-4">
              <span className="absolute left-0 top-3.5 h-[calc(100%-1.75rem)] w-[3px] rounded-full bg-foreground/30" />
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <DateInput value={e.date} onChange={(v) => edit(e.id, { date: v })} clearable={false} className="rounded-md border border-border bg-surface px-2 py-1 text-[12px] outline-none focus:border-primary" />
                <Picker size="xs" ariaLabel="Type d'échange" className="min-w-[140px]" value={e.type} onChange={(v) => edit(e.id, { type: v as ExchangeType })}
                  options={(Object.keys(EXCHANGE_META) as ExchangeType[]).map((t) => ({ value: t, label: EXCHANGE_META[t].label }))} />
                <div className="flex-1" />
                <button type="button" onClick={() => setLocal((l) => (l ?? []).filter((x) => x.id !== e.id))} className="grid h-7 w-7 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-destructive">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                <Field label="Résumé de l'échange"><textarea value={e.resume} onChange={(ev) => edit(e.id, { resume: ev.target.value })} rows={2} placeholder="Ce qui s'est dit…" className={IN + " resize-y"} /></Field>
                <Field label="Décisions prises"><textarea value={e.decisions} onChange={(ev) => edit(e.id, { decisions: ev.target.value })} rows={2} placeholder="Ce qui a été décidé…" className={IN + " resize-y"} /></Field>
                <Field label="Actions à suivre"><textarea value={e.actions} onChange={(ev) => edit(e.id, { actions: ev.target.value })} rows={2} placeholder="Qui fait quoi…" className={IN + " resize-y"} /></Field>
                <Field label="Prochain point prévu"><DateInput value={e.prochainPoint} onChange={(v) => edit(e.id, { prochainPoint: v })} className={IN} /></Field>
              </div>
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}

// ───────────────────────── alertes + roster trajectoire ─────────────────────

type CtDeadline = { id: string; creator: string; start: string; months: number };
const frShort = (iso: string | null): string => {
  if (!iso) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
};

/** Lit tous les blobs de suivi (profils, mensuel, journal, échéances) en une fois. */
function useTracking() {
  const { data: profiles } = useAppState<Record<string, EditorialProfile>>((s: AppState) => (s[PROFILES_KEY] as Record<string, EditorialProfile>) ?? {});
  const { data: monthly } = useAppState<Record<string, MonthEntry[]>>((s: AppState) => (s[MONTHLY_KEY] as Record<string, MonthEntry[]>) ?? {});
  const { data: journal } = useAppState<Record<string, JournalEntry[]>>((s: AppState) => (s[JOURNAL_KEY] as Record<string, JournalEntry[]>) ?? {});
  const { data: deadlines } = useAppState<CtDeadline[]>((s: AppState) => (s["contractDeadlines"] as CtDeadline[]) ?? []);
  return { profiles: profiles ?? {}, monthly: monthly ?? {}, journal: journal ?? {}, deadlines: deadlines ?? [] };
}
function deadlineDaysFor(name: string, deadlines: CtDeadline[]): number | null {
  // Contrat dont la fin est la PLUS TARDIVE (pas le premier trouvé).
  let best: number | null = null;
  for (const d of deadlines) {
    if (norm(d.creator) !== norm(name)) continue;
    const left = contractDaysLeft(d.start, d.months);
    if (left != null && (best == null || left > best)) best = left;
  }
  return best;
}

/** Bandeau d'alertes d'un créateur (haut de sa fiche). */
export function CreatorAlerts({ name }: { name: string }) {
  const { profiles, monthly, deadlines } = useTracking();
  const k = norm(name);
  const alerts = computeAlerts({ profile: normProfile(profiles[k]), lastMonth: lastMonthOf(monthly[k]), deadlineInDays: deadlineDaysFor(name, deadlines) });
  const traj = trajectoryOf(alerts);
  const meta = TRAJECTORY_META[traj];
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-[24px] bg-surface px-4 py-3">
      <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
        <span className={cn("size-2.5 rounded-full", meta.dot)} /> {meta.label}
      </span>
      {alerts.length > 0 && <span className="text-faint">·</span>}
      {alerts.map((a, i) => (
        <span key={i} className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold", a.level === "danger" ? "bg-wait-soft text-wait" : "bg-info-soft text-info")}>
          <AlertTriangle className="h-3 w-3" /> {a.label}
        </span>
      ))}
    </div>
  );
}

/** Tableau de bord ROSTER : trajectoire, dernier contact, prochain point, alertes. */
export function RosterTracking({ onOpen }: { onOpen?: (name: string) => void }) {
  const creators = useCreators();
  const t = useTracking();
  const rows = creators
    .map((c) => {
      const k = norm(c.name);
      const alerts = computeAlerts({ profile: normProfile(t.profiles[k]), lastMonth: lastMonthOf(t.monthly[k]), deadlineInDays: deadlineDaysFor(c.name, t.deadlines) });
      return { name: c.name, traj: trajectoryOf(alerts), alerts, last: lastContact(t.journal[k]), next: nextPoint(t.journal[k]) };
    })
    .sort((a, b) => (a.traj === "difficulte" ? -2 : a.traj === "surveiller" ? -1 : 0) - (b.traj === "difficulte" ? -2 : b.traj === "surveiller" ? -1 : 0) || b.alerts.length - a.alerts.length);

  const counts = { difficulte: rows.filter((r) => r.traj === "difficulte").length, surveiller: rows.filter((r) => r.traj === "surveiller").length, bonne: rows.filter((r) => r.traj === "bonne").length };

  return (
    <div className="space-y-4">
      {/* Chiffres clés : une carte blanche, grands chiffres fins (style B) */}
      <div className="grid grid-cols-3 gap-x-4 rounded-[24px] bg-surface p-5 sm:p-6">
        {(["bonne", "surveiller", "difficulte"] as const).map((tr) => (
          <div key={tr} className="flex min-w-0 flex-col px-1 py-1">
            <div className="flex items-center gap-1.5 text-[12px] text-muted-foreground sm:text-[13px]">
              <span className={cn("size-2 shrink-0 rounded-full", TRAJECTORY_META[tr].dot)} />
              <span className="truncate">{TRAJECTORY_META[tr].label}</span>
            </div>
            <div className="mt-1.5 text-[26px] font-extralight leading-none tracking-[-0.03em] tabular-nums text-foreground sm:text-[36px]">{counts[tr]}</div>
            <div className="mt-3 text-[12px] text-muted-foreground">
              {rows.length ? `${Math.round((counts[tr] / rows.length) * 100)} % du roster` : "—"}
            </div>
          </div>
        ))}
      </div>

      {/* Téléphone : une carte par créateur (le tableau de 720 px ne tient pas). Toucher ouvre la fiche. */}
      <div className="flex flex-col gap-2.5 md:hidden">
        {rows.length === 0 && (
          <div className="rounded-2xl border border-dashed border-border bg-surface px-4 py-10 text-center text-[13px] text-muted-foreground">Aucun créateur au roster.</div>
        )}
        {rows.map((r) => {
          const body = (
            <>
              <div className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate text-[15px] font-semibold text-foreground">{titleCase(r.name)}</span>
                <span className="inline-flex shrink-0 items-center gap-1.5 text-[12px] text-muted-foreground">
                  <span className={cn("size-2 rounded-full", TRAJECTORY_META[r.traj].dot)} /> {TRAJECTORY_META[r.traj].label}
                </span>
              </div>
              <div className="mt-1 text-[12px] tabular-nums text-muted-foreground">
                Dernier contact {fmtDay(r.last) || EMPTY} <span className="text-faint">·</span> Prochain point {fmtDay(r.next) || EMPTY}
              </div>
              {r.alerts.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {r.alerts.map((a, i) => (
                    <span key={i} className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", a.level === "danger" ? "bg-wait-soft text-wait" : "bg-muted text-muted-foreground")}>
                      {a.label}
                    </span>
                  ))}
                </div>
              )}
            </>
          );
          const card = "block w-full rounded-[24px] bg-surface p-3.5 text-left";
          return onOpen ? (
            <button key={r.name} type="button" data-haptic="nav" onClick={() => onOpen(r.name)} className={cn(card, "transition-colors hover:bg-rowhover")}>
              {body}
            </button>
          ) : (
            <div key={r.name} className={card}>{body}</div>
          );
        })}
      </div>

      {/* Ordinateur : tableau dans UN panneau, lignes séparées par des filets */}
      <div className="hidden overflow-hidden rounded-[24px] bg-surface md:block">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left">
            <thead>
              <tr className="border-b border-border text-[12px] text-muted-foreground">
                <th className="px-5 py-3 font-normal">Créateur</th>
                <th className="px-5 py-3 font-normal">Trajectoire</th>
                <th className="px-5 py-3 font-normal">Dernier contact</th>
                <th className="px-5 py-3 font-normal">Prochain point</th>
                <th className="px-5 py-3 font-normal">Alertes actives</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-[13px] text-muted-foreground">Aucun créateur au roster.</td>
                </tr>
              )}
              {rows.map((r) => (
                <tr key={r.name} onClick={() => onOpen?.(r.name)} className={cn("transition-colors hover:bg-rowhover", onOpen && "cursor-pointer")}>
                  <td className="px-5 py-3.5 text-[13px] font-semibold text-foreground">{titleCase(r.name)}</td>
                  <td className="px-5 py-3.5">
                    <span className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground">
                      <span className={cn("size-2 rounded-full", TRAJECTORY_META[r.traj].dot)} /> {TRAJECTORY_META[r.traj].label}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-[13px] tabular-nums text-muted-foreground">{frShort(r.last)}</td>
                  <td className="px-5 py-3.5 text-[13px] tabular-nums text-muted-foreground">{frShort(r.next)}</td>
                  <td className="px-5 py-3.5">
                    {r.alerts.length === 0 ? (
                      <span className="text-[13px] text-faint">—</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {r.alerts.map((a, i) => (
                          <span key={i} className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", a.level === "danger" ? "bg-wait-soft text-wait" : "bg-muted text-muted-foreground")}>
                            {a.label}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ───────────────────── côté CRÉATEUR : ma feuille de route ───────────────────

// Icône par format de contenu (report de cadence + cadence recommandée).
const FMT_ICON: Record<keyof Cadence, LucideIcon> = {
  reels: Film,
  carrousels: GalleryHorizontalEnd,
  stories: CircleDashed,
  tiktoks: Music2,
  youtube: MonitorPlay,
};

/**
 * Vue CRÉATEUR de sa feuille de route (lecture seule : piliers, positionnement,
 * ton, plateformes, objectifs 90 j, cadence recommandée) + report de SA cadence
 * réelle du mois. Lit/écrit UNIQUEMENT sa ligne `creator_roadmap` (RLS) ; le
 * journal, les alertes et l'évaluation de l'agence lui restent invisibles.
 */
export function CreatorRoadmap({ name, preview = false }: { name: string; /** agence en aperçu → pas de push agence */ preview?: boolean }) {
  const t = useT();
  const [roadmap, setRoadmap] = useState<Record<string, unknown> | null>(null);
  const [selfCad, setSelfCad] = useState<SelfCadence>({});
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState(false);
  const [retry, setRetry] = useState(0); // « Réessayer » relance le chargement
  const [month, setMonth] = useState<string>(currentMonth());
  const [draft, setDraft] = useState<Cadence>(emptyCadence());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    // Repart de zéro à chaque créateur : ne jamais montrer (ni réenregistrer) la
    // feuille de route du précédent pendant le chargement.
    setLoading(true);
    setLoadErr(false);
    setRoadmap(null);
    setSelfCad({});
    supabase.from("creator_roadmap").select("roadmap, self_cadence").eq("creator", name).maybeSingle()
      .then(({ data, error }) => {
        if (!alive) return;
        // Erreur de lecture ≠ « pas encore définie » : on affiche l'erreur + Réessayer.
        if (error) {
          setLoadErr(true);
          setLoading(false);
          return;
        }
        setRoadmap((data?.roadmap as Record<string, unknown>) ?? null);
        setSelfCad(normSelfCadence((data?.self_cadence as SelfCadence) ?? {}));
        setLoading(false);
      }, () => {
        if (!alive) return;
        setLoadErr(true);
        setLoading(false);
      });
    return () => { alive = false; };
  }, [name, retry]);

  // À chaque changement de mois sélectionné, précharge la cadence déjà déclarée.
  useEffect(() => { setDraft(selfCad[month] ? { ...selfCad[month] } : emptyCadence()); }, [month, selfCad]);

  const rm = normRoadmap(roadmap as never);
  const hasRoadmap = roadmap != null;

  const saveCadence = async () => {
    if (saving) return;
    setSaving(true);
    // Relit FRAIS avant l'upsert : si le chargement initial a échoué (selfCad vide),
    // on n'écrase pas les autres mois déjà déclarés.
    const { data: cur, error: readErr } = await supabase.from("creator_roadmap").select("self_cadence").eq("creator", name).maybeSingle();
    if (readErr) {
      setSaving(false);
      return toast(t("Erreur, réessaie"));
    }
    const fresh = normSelfCadence((cur?.self_cadence as SelfCadence) ?? {});
    const next = { ...fresh, [month]: draft };
    const { error } = await supabase.from("creator_roadmap").upsert({ creator: name, self_cadence: next }, { onConflict: "creator" });
    setSaving(false);
    if (error) return toast(t("Erreur, réessaie"));
    setSelfCad(next);
    if (!preview) notifyAgency("stats", name, `Cadence ${monthLabel(month)} : ${cadenceTotal(draft)} contenus`);
    toast(t("Cadence du mois envoyée à l'agence ✓"));
  };

  if (loading) return <LoadingRows label={t("Chargement")} />;
  if (loadErr)
    return (
      <div className="rounded-[24px] bg-surface p-8 text-center">
        <div className="text-sm font-medium text-foreground">{t("Chargement impossible")}</div>
        <p className="mt-1 text-xs text-muted-foreground">{t("Ta feuille de route n'a pas pu être récupérée.")}</p>
        <button
          type="button"
          onClick={() => setRetry((n) => n + 1)}
          className="mt-3 rounded-full border border-border px-4 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground"
        >
          {t("Réessayer")}
        </button>
      </div>
    );

  const recoTot = cadenceTotal(rm.cadenceReco);
  const draftTot = cadenceTotal(draft);

  // Libellés complets des formats (pas d'abréviations côté créatrice).
  const FMT_LABEL: Record<keyof Cadence, string> = { reels: "Reels", carrousels: t("Carrousels"), stories: "Stories", tiktoks: "TikTok", youtube: "YouTube" };
  const chip = "inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-[12px] font-medium text-foreground";

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      {/* ── Ma stratégie (lecture seule, définie avec l'agence) ── */}
      <DashPanel className="p-5 xl:col-span-7">
        <DashSectionTitle icon={Target} right={<span className="text-[12px] text-muted-foreground">{t("Définie avec ton agence")}</span>}>
          {t("Ma stratégie")}
        </DashSectionTitle>

        {!hasRoadmap ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-4 py-10 text-center">
            <Compass className="h-6 w-6 text-faint" />
            <p className="text-[13px] text-muted-foreground">{t("Ta feuille de route n'est pas encore définie.")}<br />{t("Ton agence la partagera ici prochainement.")}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            {/* Niche + ton : deux tuiles grises */}
            {(rm.positionnement || rm.tonalite) && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {rm.positionnement && <BentoField icon={Compass} label={t("Niche & positionnement")}>{rm.positionnement}</BentoField>}
                {rm.tonalite && <BentoField icon={Mic} label={t("Ton de voix")}>{rm.tonalite}</BentoField>}
              </div>
            )}

            {rm.piliers.length > 0 && (
              <div>
                <div className={LBL}>{t("Piliers de contenu")}</div>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {rm.piliers.map((p, i) => (
                    <span key={i} className={chip}>
                      <span className="h-1.5 w-1.5 rounded-full bg-foreground/40" /> {p.replace(/\(\s+/g, "(").replace(/\s+\)/g, ")")}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {rm.plateformes.length > 0 && (
              <div>
                <div className={LBL}>{t("Plateformes prioritaires")}</div>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {rm.plateformes.map((pl) => (
                    <span key={pl} className={chip}>
                      <PlatformIcon platform={pl} className="h-3.5 w-3.5" /> {platPrioLabel[pl]}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Objectifs 90 jours : le cap, mis en avant sobrement */}
            {rm.objectifs90 && (
              <div className="rounded-xl bg-muted p-4">
                <div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-medium text-muted-foreground">
                  <Flag className="h-3.5 w-3.5" /> {t("Objectifs 90 jours")}
                </div>
                <p className="whitespace-pre-wrap text-[14px] font-medium leading-relaxed text-foreground">{rm.objectifs90}</p>
              </div>
            )}

            {/* Cadence recommandée : bandeau de chiffres */}
            {recoTot > 0 && (
              <div>
                <div className={LBL}>{t("Cadence recommandée par mois")}</div>
                <div className="mt-1.5 grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {CADENCE_FIELDS.map((f) => {
                    const Icon = FMT_ICON[f.key];
                    return (
                      <div key={f.key} className="flex min-w-0 flex-col rounded-[20px] bg-field px-2.5 py-3 sm:px-3">
                        <span className="flex min-w-0 items-start gap-1 text-[12px] leading-tight text-muted-foreground sm:gap-1.5">
                          <Icon className="mt-px hidden h-3.5 w-3.5 shrink-0 min-[400px]:block" /> <span className="min-w-0 whitespace-nowrap">{FMT_LABEL[f.key]}</span>
                        </span>
                        <span className="mt-1.5 text-[24px] font-extralight leading-none tracking-[-0.03em] tabular-nums text-foreground">{rm.cadenceReco[f.key]}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </DashPanel>

      {/* ── Reporter ma cadence du mois ── */}
      <DashPanel className="flex flex-col p-5 xl:col-span-5 xl:self-start">
        <DashSectionTitle
          icon={CalendarRange}
          right={
            <div className="max-md:hidden"><MonthPicker value={month} onChange={setMonth} max={currentMonth()} /></div>
          }
        >
          {t("Reporter ma cadence")}
        </DashSectionTitle>
        <p className="-mt-2 text-[12px] leading-relaxed text-muted-foreground">{t("Ce que tu as réellement publié ce mois-ci, pour suivre ta régularité.")}</p>
        {/* Téléphone : le mois sur sa propre ligne, sinon le titre se casse en deux. */}
        <div className="mt-3 flex md:hidden [&>div]:h-11 [&>div]:w-full [&>div]:justify-between [&>div]:px-2 [&_span]:text-[15px]">
          <MonthPicker value={month} onChange={setMonth} max={currentMonth()} />
        </div>

        <div className="mt-3 divide-y divide-border border-y border-border">
          {CADENCE_FIELDS.map((f) => {
            const Icon = FMT_ICON[f.key];
            const reco = rm.cadenceReco[f.key];
            const val = draft[f.key];
            const pct = reco > 0 ? Math.min(100, (val / reco) * 100) : 0;
            const reached = reco > 0 && val >= reco;
            return (
              <label key={f.key} className="flex items-center gap-3 py-2.5">
                <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="w-24 shrink-0 text-[13px] font-medium text-foreground max-md:text-[15px]">{FMT_LABEL[f.key]}</span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  {reco > 0 ? (
                    <>
                      <span className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <span className={cn("block h-full rounded-full transition-all", reached ? "bg-signal" : "bg-foreground/60")} style={{ width: `${pct}%` }} />
                      </span>
                      <span className="flex items-center gap-1 text-[11px] text-muted-foreground max-md:text-[12px]">
                        {reached && <Check className="h-3 w-3 text-signaltext" />}{t("objectif {n}", { n: reco })}
                      </span>
                    </>
                  ) : (
                    <span className="text-[11px] text-muted-foreground max-md:text-[12px]">{t("pas d'objectif")}</span>
                  )}
                </span>
                <input
                  type="number"
                  min={0}
                  value={draft[f.key]}
                  onChange={(e) => setDraft({ ...draft, [f.key]: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                  className="w-16 shrink-0 rounded-md border border-border bg-surface px-2 py-1.5 text-center text-[14px] font-semibold tabular-nums text-foreground outline-none focus:border-foreground/30"
                />
              </label>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[22px] font-semibold leading-none tabular-nums text-foreground">{draftTot}</span>
            <span className="text-[12px] text-muted-foreground">
              {draftTot > 1 ? t("contenus") : t("contenu")}{recoTot > 0 ? t(" sur {n} recommandés", { n: recoTot }) : ""}
            </span>
          </div>
          <button type="button" onClick={saveCadence} disabled={saving} className="flex items-center gap-1.5 rounded-full bg-primary px-4 py-2.5 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50">
            <Save className="h-3.5 w-3.5" /> {saving ? t("Envoi…") : t("Envoyer ma cadence")}
          </button>
        </div>
      </DashPanel>
    </div>
  );
}

function BentoField({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[20px] bg-field p-4">
      <div className="mb-1.5 flex items-center gap-1.5 text-[12px] text-muted-foreground">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <p className="whitespace-pre-wrap text-[15px] font-semibold leading-snug text-foreground">{children}</p>
    </div>
  );
}
