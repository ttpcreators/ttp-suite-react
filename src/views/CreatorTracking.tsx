import { useEffect, useRef, useState } from "react";
import { Picker } from "@/components/ui/form";
import { Minus, Plus, Trash2, Save, Target, CalendarRange, AlertTriangle, Pencil, X, Phone, MessageCircle, Users, Compass, Mic, Flag, Film, GalleryHorizontalEnd, CircleDashed, Music2, MonitorPlay, Check, ChevronLeft, ChevronRight, type LucideIcon } from "@/components/icons";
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
  JOURNAL_KEY, EXCHANGE_META, trajectoryOf, TRAJECTORY_META,
  lastContact, nextPoint, pointEnAttente,
  ROADMAP_TABLE, roadmapFrom, normRoadmap, normSelfCadence,
  type Alert, type EditorialProfile, type PlatPrio, type Cadence, type MonthEntry, type JournalEntry, type ExchangeType, type SelfCadence,
} from "@/lib/creatorTracking";
import { DateInput, MonthPicker } from "@/components/ui/date-range-picker";
import { useT } from "@/lib/i18n";
import { EMPTY, fmtDay } from "@/lib/dates";
import { alertesCreateur } from "@/lib/suiviCreateur";
import { enregistrerJournal } from "@/lib/creatorJournalDb";
import { useSuiviBlobs, useSuiviSignals } from "@/lib/useSuiviCreateur";
import { LoadingRows } from "@/components/ui/loading";
import { EmptyState } from "@/components/ui/empty-state";
import { TitreChamp } from "@/components/ui/titre-champ";
import { Accordeon } from "@/components/ui/accordeon";
import { HelpTip } from "@/components/ui/help-tip";
import { useIsPhone } from "@/lib/iosUi";
import { TexteRepliable } from "@/components/ui/texte-repliable";

const LBL = "mb-1 block text-[12px] font-medium text-muted-foreground";

type Mode = "view" | "edit";

// Cartes du suivi sur la fiche créateur (agence) : la carte commune de l'app, des boutons à coins de
// 12 px, des tuiles et des filets à la place des cadres dans les cadres. `@container` : le contenu
// se range selon la largeur de la carte (une ou deux colonnes sur la fiche), pas selon l'écran.
const CARTE = "@container rounded-[20px] border border-border bg-surface p-4 shadow-card md:p-5";
const TITRE = "text-[17px] font-medium leading-tight text-foreground";
const BTN_CLAIR = "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-[12px] border border-input bg-surface px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-rowhover disabled:pointer-events-none disabled:opacity-40";
const BTN_BLEU = "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-[12px] bg-primary px-3.5 text-[13px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50";
const BTN_SUPPR = "grid h-9 w-9 shrink-0 place-items-center rounded-[12px] text-muted-foreground transition-colors hover:bg-rowhover hover:text-destructive";
const CHAMP = "w-full rounded-[12px] border border-input bg-surface px-3 py-2 text-sm text-foreground outline-none transition-shadow focus:border-primary focus:ring-2 focus:ring-primary/15";
const NOMBRE = "h-10 w-full min-w-0 rounded-[12px] border border-input bg-surface px-2 text-center text-sm tabular-nums text-foreground outline-none transition-shadow focus:border-primary focus:ring-2 focus:ring-primary/15";
const PUCE = "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium";
const VIDE = "py-2 text-[14px] leading-relaxed text-muted-foreground";
const LIEN = "font-medium text-primary underline-offset-2 hover:underline";
/** Un mois, un échange : l'un sous l'autre, séparés par un filet. */
const ENTREE = "py-4 first:pt-0 last:pb-0";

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
    <button type="button" onClick={onClick} className={BTN_CLAIR}>
      <Pencil className="h-3.5 w-3.5" /> Modifier
    </button>
  );
}
/** Ligne de fiche « libellé | valeur » (l'un sous l'autre quand la carte est étroite). */
function Ligne({ label, note, children }: { label: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-x-5 gap-y-1.5 py-3.5 first:pt-0 last:pb-0 @[30rem]:grid-cols-[180px_minmax(0,1fr)]">
      <div className="text-[13px] leading-snug text-muted-foreground @[30rem]:pt-0.5">
        {label}
        {note && <div className="mt-0.5 text-[12px] tabular-nums">{note}</div>}
      </div>
      <div className="min-w-0 text-[14px] leading-relaxed text-foreground">{children}</div>
    </div>
  );
}
/** Tuiles de cadence (réel + éventuel /reco), lecture seule : les 5 types de contenu sur une rangée.
 *  Face à une cadence recommandée, le chiffre passe au vert quand elle est tenue. */
function CadenceTiles({ cadence, reco }: { cadence: Cadence; reco?: Cadence }) {
  return (
    <div className="grid grid-cols-5 gap-1.5">
      {CADENCE_FIELDS.map((f) => {
        const r = reco?.[f.key] ?? 0;
        const tenue = r > 0 && cadence[f.key] >= r;
        return (
          <div key={f.key} className="min-w-0 rounded-[12px] bg-field px-1 py-2 text-center">
            <div className={cn("whitespace-nowrap text-[17px] font-medium leading-tight tabular-nums", tenue ? "text-ok" : "text-foreground")}>
              {cadence[f.key]}{r > 0 && <span className="text-[12px] font-normal text-muted-foreground"> / {r}</span>}
            </div>
            <div className="mt-0.5 truncate text-[12px] text-muted-foreground">{f.short}</div>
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
  const piliers = cur.piliers.filter(Boolean);
  const conformiteOk = ["ok", "conforme", "à jour", "a jour"].includes(norm(cur.conformite));

  return (
    <section className={CARTE}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className={TITRE}>Fiche éditoriale</h2>
        {mode === "view" ? (
          <EditBtn onClick={enterEdit} />
        ) : (
          <button type="button" onClick={cancel} className={BTN_CLAIR}>
            <X className="h-3.5 w-3.5" /> Annuler
          </button>
        )}
      </div>

      {/* ─────────── LECTURE : une ligne par rubrique, dans l'ordre des étapes ─────────── */}
      {mode === "view" && (
        profileIsEmpty(cur) ? (
          <div className={VIDE}>
            Fiche éditoriale vide. <button type="button" onClick={enterEdit} className={LIEN}>La remplir</button> pour cadrer la ligne du créateur.
          </div>
        ) : (
          <div className="divide-y divide-border">
            {cur.positionnement && <Ligne label="Niche & positionnement">{cur.positionnement}</Ligne>}
            {cur.tonalite && <Ligne label="Ton de voix">{cur.tonalite}</Ligne>}
            {piliers.length > 0 && (
              <Ligne label="Piliers de contenu">
                <div className="flex flex-wrap gap-1.5">
                  {piliers.map((p2, i) => <span key={i} className={cn(PUCE, "bg-field text-foreground")}>{p2}</span>)}
                </div>
              </Ligne>
            )}
            {cur.plateformes.length > 0 && (
              <Ligne label="Plateformes prioritaires">
                <div className="flex flex-wrap gap-1.5">
                  {cur.plateformes.map((pl) => (
                    <span key={pl} className={cn(PUCE, "bg-field text-foreground")}>
                      <PlatformIcon platform={pl} className="h-3.5 w-3.5" /> {platPrioLabel[pl]}
                    </span>
                  ))}
                </div>
              </Ligne>
            )}
            {cur.objectifs90 && (
              <Ligne label="Objectifs 90 jours">
                <TexteRepliable>{cur.objectifs90}</TexteRepliable>
              </Ligne>
            )}
            {recoTotal > 0 && (
              <Ligne label="Cadence recommandée / mois" note={`${recoTotal} contenus/mois`}>
                <CadenceTiles cadence={cur.cadenceReco} />
              </Ligne>
            )}
            {cur.dateEntree && (
              <Ligne label="Entrée agence">
                <span className="tabular-nums">{frDMY(cur.dateEntree)}</span>
              </Ligne>
            )}
            {cur.conformite && (
              <Ligne label="Conformité (loi 2023-451)">
                <span className={cn("inline-flex items-start gap-1.5", conformiteOk ? "text-ok" : "text-wait")}>
                  {conformiteOk ? <Check className="mt-1 h-3.5 w-3.5 shrink-0" /> : <AlertTriangle className="mt-1 h-3.5 w-3.5 shrink-0" />} {cur.conformite}
                </span>
              </Ligne>
            )}
          </div>
        )
      )}

      {/* ─────────── ÉDITION (5 étapes) ─────────── */}
      {mode === "edit" && (() => {
        const STEPS = ["Positionnement", "Piliers", "Plateformes", "Objectifs", "Agence"];
        const lastStep = STEPS.length - 1;
        const s = Math.min(step, lastStep);
        return (
          <div>
            {/* Un trait par étape, bleu jusqu'à celle en cours ; un clic ramène à une étape déjà vue. */}
            <div className="mb-5 flex gap-1.5">
              {STEPS.map((title, i) => (
                <button key={i} type="button" onClick={() => { if (i <= s) setStep(i); }} aria-label={title} aria-current={i === s ? "step" : undefined} className={cn("flex min-w-0 flex-1 flex-col gap-2 py-1 text-left", i > s && "cursor-default")}>
                  <span className={cn("h-1 w-full rounded-full transition-colors", i <= s ? "bg-primary iphone:bg-[var(--progres)]" : "bg-muted iphone:bg-[var(--progres-vide)]")} />
                  {/* Carte étroite (téléphone) : seul le nom de l'étape en cours. */}
                  <span className={cn("whitespace-nowrap text-[12px]", i === s ? "font-medium text-primary" : "text-muted-foreground @max-md:hidden")}>{title}</span>
                </button>
              ))}
            </div>

            {/* Contenu de l'étape */}
            <div className="min-h-[190px]">
              {s === 0 && (
                <div className="flex flex-col gap-3.5">
                  <div>
                    <label className={LBL}><TitreChamp>Niche & positionnement</TitreChamp></label>
                    <input value={cur.positionnement} onChange={(e) => set({ positionnement: e.target.value })} placeholder="Ex : Fitness premium, esthétique épurée" className={CHAMP} />
                  </div>
                  <div>
                    <label className={LBL}><TitreChamp>Tonalité / ton de voix</TitreChamp></label>
                    <input value={cur.tonalite} onChange={(e) => set({ tonalite: e.target.value })} placeholder="Ex : Bienveillant, direct, expert accessible" className={CHAMP} />
                  </div>
                </div>
              )}

              {s === 1 && (
                <div>
                  <label className={LBL}>Piliers de contenu</label>
                  <div className="flex flex-col gap-2">
                    {cur.piliers.map((pil, i) => (
                      <div key={i} className="flex items-center gap-1.5">
                        <input
                          value={pil}
                          onChange={(e) => set({ piliers: cur.piliers.map((x, j) => (j === i ? e.target.value : x)) })}
                          placeholder={`Pilier ${i + 1} (ex : routine sport, coulisses…)`}
                          className={CHAMP}
                        />
                        <button type="button" onClick={() => set({ piliers: cur.piliers.filter((_, j) => j !== i) })} title="Retirer ce pilier" aria-label={`Retirer le pilier ${i + 1}`} className={BTN_SUPPR}>
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <button type="button" onClick={() => set({ piliers: [...cur.piliers, ""] })} className={cn(BTN_CLAIR, "mt-2.5")}>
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
                        <button key={pl} type="button" aria-pressed={on} onClick={() => togglePlat(pl)} className={cn("inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition-colors", on ? "bg-primary text-primary-foreground" : "border border-input text-foreground hover:bg-rowhover")}>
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
                    <label className={LBL}><TitreChamp>Objectifs 90 jours</TitreChamp></label>
                    <textarea value={cur.objectifs90} onChange={(e) => set({ objectifs90: e.target.value })} rows={3} placeholder="Ex : passer de 45K à 60K abonnés" className={cn(CHAMP, "resize-y leading-relaxed")} />
                  </div>
                  <div>
                    <div className="mb-1 flex items-baseline justify-between gap-3">
                      <label className={LBL + " mb-0"}>Cadence recommandée / mois</label>
                      <span className="text-[12px] tabular-nums text-muted-foreground">{recoTotal} contenus/mois</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 @md:grid-cols-5">
                      {CADENCE_FIELDS.map((f) => (
                        <label key={f.key} className="flex min-w-0 flex-col gap-1">
                          <span className="truncate text-[12px] text-muted-foreground"><TitreChamp>{f.label}</TitreChamp></span>
                          <input type="number" min={0} value={cur.cadenceReco[f.key]} onChange={(e) => setCad(f.key, parseInt(e.target.value, 10) || 0)} className={NOMBRE} />
                        </label>
                      ))}
                    </div>
                    <p className="mt-2 text-[12px] leading-snug text-muted-foreground">Sert de référence : le suivi mensuel compare le réel à cette cadence (et déclenche l'alerte sous-performance).</p>
                  </div>
                </div>
              )}

              {s === 4 && (
                <div className="flex flex-col gap-4">
                  <div>
                    <label className={LBL}><TitreChamp>Date d'entrée dans l'agence</TitreChamp></label>
                    <DateInput value={cur.dateEntree} onChange={(v) => set({ dateEntree: v })} className={CHAMP} />
                  </div>
                  <div>
                    <label className={LBL}><TitreChamp>Conformité (loi 2023-451)</TitreChamp></label>
                    <input value={cur.conformite} onChange={(e) => set({ conformite: e.target.value })} placeholder="Ex : OK / à vérifier, mentions « Publicité » systématiques ?" className={CHAMP} />
                    <p className="mt-2 text-[12px] leading-snug text-muted-foreground">Écris « OK » quand c'est à jour ; tout autre texte lève une alerte de conformité.</p>
                  </div>
                </div>
              )}
            </div>

            {/* Précédent, étape, Suivant (ou Enregistrer à la dernière) */}
            <div className="mt-5 flex items-center justify-between gap-3 border-t border-border pt-4">
              <button type="button" onClick={() => setStep((x) => Math.max(0, x - 1))} disabled={s === 0} className={BTN_CLAIR}>
                <ChevronLeft className="h-4 w-4" /> Précédent
              </button>
              <span className="text-[12px] tabular-nums text-muted-foreground">Étape {s + 1} / {STEPS.length}</span>
              {s < lastStep ? (
                <button type="button" onClick={() => setStep((x) => Math.min(lastStep, x + 1))} className={BTN_BLEU}>
                  Suivant <ChevronRight className="h-4 w-4" />
                </button>
              ) : (
                <button type="button" onClick={save} disabled={saving || loading || loadedKey !== key} className={BTN_BLEU}>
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
  // Le mois, sa pastille « 28 / 46 contenus » (verte quand la cadence recommandée est tenue), la dérive.
  const enTete = (m: MonthEntry) => {
    const realTotal = cadenceTotal(m.cadence);
    const ratio = recoTotal > 0 ? realTotal / recoTotal : 1;
    const badge = recoTotal === 0 ? "bg-field text-muted-foreground" : ratio >= 1 ? "bg-pill-ok text-white" : "bg-pill-wait text-white";
    return (
      <>
        <h3 className="text-[14px] font-medium text-foreground">{monthLabel(m.month)}</h3>
        <span className={cn(PUCE, "tabular-nums", badge)}>{realTotal}{recoTotal > 0 ? ` / ${recoTotal}` : ""} contenus</span>
        {m.derive && <span className={cn(PUCE, "bg-pill-wait text-white")}><AlertTriangle className="h-3.5 w-3.5" /> Dérive</span>}
      </>
    );
  };
  // Ce que le créateur a déclaré lui-même ce mois-là (rappel, en petit).
  const declare = (month: string) =>
    CADENCE_FIELDS.map((f) => <span key={f.key} className="tabular-nums">{f.short} <span className="font-medium text-foreground">{selfCad[month][f.key]}</span></span>);

  return (
    <section className={CARTE}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className={TITRE}>Suivi mensuel</h2>
        {mode === "view" ? (
          <EditBtn onClick={() => setMode("edit")} />
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {sorted.length > 0 && (
              <button type="button" onClick={cancel} className={BTN_CLAIR}>
                <X className="h-3.5 w-3.5" /> Annuler
              </button>
            )}
            <button type="button" onClick={addMonth} className={BTN_CLAIR}>
              <Plus className="h-3.5 w-3.5" /> Ajouter le mois
            </button>
            <button type="button" onClick={save} disabled={saving || loading || loadedKey !== key} className={BTN_BLEU}>
              <Save className="h-3.5 w-3.5" /> {saving ? "…" : "Enregistrer"}
            </button>
          </div>
        )}
      </div>

      {/* ─────────── LECTURE ─────────── */}
      {mode === "view" && (
        sorted.length === 0 ? (
          <div className={VIDE}>
            Aucun mois noté. <button type="button" onClick={() => setMode("edit")} className={LIEN}>Ajouter un mois</button>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {sorted.map((m) => (
              <div key={m.month} className={ENTREE}>
                <div className="mb-3 flex flex-wrap items-center gap-2">{enTete(m)}</div>
                <CadenceTiles cadence={m.cadence} reco={reco} />
                {selfCad[m.month] && (
                  <p className="mt-2.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-muted-foreground">
                    <span>Déclaré par le créateur</span>
                    {declare(m.month)}
                  </p>
                )}
                {(m.erInsta || m.erTiktok || m.vuesMoy) && (
                  <dl className="mt-3.5 grid grid-cols-3 gap-x-4">
                    {[{ l: "Engagement Instagram", v: m.erInsta }, { l: "Engagement TikTok", v: m.erTiktok }, { l: "Vues moyennes", v: m.vuesMoy }].map((x) => (
                      <div key={x.l} className="min-w-0">
                        <dt className="text-[12px] leading-snug text-muted-foreground">{x.l}</dt>
                        <dd className="mt-0.5 text-[15px] font-medium tabular-nums text-foreground">{x.v || "—"}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {m.faits && <TexteRepliable className="mt-3.5 text-[14px] leading-relaxed text-foreground">{m.faits}</TexteRepliable>}
                {m.derive && m.deriveNote && (
                  <div className="mt-3 flex items-start gap-2 rounded-[12px] bg-wait-soft px-3 py-2.5 text-[13px] leading-relaxed text-wait">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{m.deriveNote}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        )
      )}

      {/* ─────────── ÉDITION ─────────── */}
      {mode === "edit" && (sorted.length === 0 ? (
        <div className={VIDE}>
          Aucun mois noté pour l'instant.
        </div>
      ) : (
        <div className="divide-y divide-border">
          {sorted.map((m) => (
            <div key={m.month} className={ENTREE}>
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2">{enTete(m)}</div>
                <button type="button" onClick={() => setLocal((l) => (l ?? []).filter((x) => x.month !== m.month))} title="Supprimer ce mois" aria-label={`Supprimer ${monthLabel(m.month)}`} className={BTN_SUPPR}>
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              {/* Cadence réelle vs recommandée */}
              <div className="grid grid-cols-3 gap-2 @md:grid-cols-5">
                {CADENCE_FIELDS.map((f) => (
                  <label key={f.key} className="flex min-w-0 flex-col gap-1">
                    <span className="truncate text-[12px] text-muted-foreground">
                      {f.short} / {reco[f.key]}
                    </span>
                    <input type="number" min={0} value={m.cadence[f.key]} onChange={(e) => editCad(m.month, f.key, parseInt(e.target.value, 10) || 0)} className={NOMBRE} />
                  </label>
                ))}
              </div>

              {/* Cadence auto-déclarée par le créateur : un clic la reprend dans l'évaluation */}
              {selfCad[m.month] && (
                <button
                  type="button"
                  onClick={() => editMonth(m.month, { cadence: { ...selfCad[m.month] } })}
                  title="Cliquer pour reprendre ces chiffres dans ton évaluation"
                  className="mt-2.5 flex w-full flex-wrap items-center gap-x-3 gap-y-0.5 rounded-[12px] bg-field px-3 py-2 text-left text-[12px] text-muted-foreground transition-colors hover:bg-rowhover"
                >
                  <span>Déclaré par le créateur</span>
                  {declare(m.month)}
                  <span className="ml-auto font-medium text-primary">Reprendre</span>
                </button>
              )}

              {/* Engagement + vues */}
              <div className="mt-3 grid grid-cols-3 gap-2">
                <Field label="Engagement Instagram"><input value={m.erInsta} onChange={(e) => editMonth(m.month, { erInsta: e.target.value })} placeholder="3,5 %" className={CHAMP} /></Field>
                <Field label="Engagement TikTok"><input value={m.erTiktok} onChange={(e) => editMonth(m.month, { erTiktok: e.target.value })} placeholder="6 %" className={CHAMP} /></Field>
                <Field label="Vues moyennes"><input value={m.vuesMoy} onChange={(e) => editMonth(m.month, { vuesMoy: e.target.value })} placeholder="45 K" className={CHAMP} /></Field>
              </div>

              {/* Faits marquants */}
              <div className="mt-3">
                <label className={LBL}><TitreChamp>Faits marquants du mois</TitreChamp></label>
                <textarea value={m.faits} onChange={(e) => editMonth(m.month, { faits: e.target.value })} rows={2} placeholder="Ex : un Reel à 300K, une collab signée" className={cn(CHAMP, "resize-y leading-relaxed")} />
              </div>

              {/* Dérive éditoriale */}
              <div className="mt-3 flex flex-col gap-2 @md:flex-row @md:items-center">
                <button type="button" aria-pressed={m.derive} onClick={() => editMonth(m.month, { derive: !m.derive })} className={cn(BTN_CLAIR, "justify-start", m.derive && "border-primary text-primary")}>
                  <span className={cn("grid h-4 w-4 place-items-center rounded-[5px] border", m.derive ? "border-primary bg-primary text-primary-foreground" : "border-input")}>{m.derive && <Check className="h-3 w-3" />}</span>
                  Dérive éditoriale
                </button>
                {m.derive && (
                  <input value={m.deriveNote} onChange={(e) => editMonth(m.month, { deriveNote: e.target.value })} placeholder="Décris l'écart à la ligne éditoriale…" className={CHAMP} />
                )}
              </div>
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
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
  const apres = useRef<unknown>(null); // lecture d'avant l'enregistrement : elle ne remplace pas ce qu'on vient d'écrire
  // N'initialise que sur de VRAIES données lues (map !== null) : sur un échec de
  // lecture, partir d'un journal vide puis enregistrer effacerait l'historique.
  useEffect(() => {
    if (map !== null && loadedKey !== key) {
      const arr = (map[key] ?? []).slice();
      savedJ.current = arr;
      setLocal(arr);
      setLoadedKey(key);
      setMode(arr.length === 0 ? "edit" : "view");
    } else if (map !== null && mode === "view" && apres.current !== map) {
      // Alfred a noté un point pendant que la fiche est ouverte : elle le montre, sauf en pleine saisie.
      const arr = (map[key] ?? []).slice();
      if (JSON.stringify(arr) !== JSON.stringify(savedJ.current)) {
        savedJ.current = arr;
        setLocal(arr);
      }
    }
  }, [map, key, loadedKey, mode]);

  const list = local ?? [];
  const sorted = [...list].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const edit = (id: string, patch: Partial<JournalEntry>) => setLocal((l) => (l ?? []).map((e) => (e.id === id ? { ...e, ...patch } : e)));
  const add = () => setLocal((l) => [{ id: jid(), date: todayISO(), type: "appel", resume: "", decisions: "", actions: "", prochainPoint: "" }, ...(l ?? [])]);

  const save = async () => {
    if (saving) return;
    if (loadedKey !== key) return toast("Journal pas encore chargé, patiente ou recharge");
    setSaving(true);
    try {
      // N'envoie QUE le journal de ce créateur (fusion côté base), puis fait relire la fiche : le
      // bloc « Où on en est » et la phrase d'alerte, juste au-dessus, lisent ce journal.
      const ecrit = await enregistrerJournal(key, list, savedJ.current);
      if (ecrit) {
        savedJ.current = ecrit;
        apres.current = map;
        setLocal(ecrit);
        setMode("view");
      }
      toast(ecrit ? "Journal enregistré ✓" : "Erreur, réessaie");
    } catch {
      // Relecture du blob impossible (repli sans fonction SQL, réseau) : rien n'a été écrit.
      toast("Lecture impossible : rien n'a été enregistré, réessaie");
    } finally {
      setSaving(false);
    }
  };
  const cancel = () => { setLocal(savedJ.current.slice()); setMode("view"); };

  return (
    <section className={CARTE}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className={TITRE}>Journal d'accompagnement</h2>
        {mode === "view" ? (
          <EditBtn onClick={() => setMode("edit")} />
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {sorted.length > 0 && (
              <button type="button" onClick={cancel} className={BTN_CLAIR}>
                <X className="h-3.5 w-3.5" /> Annuler
              </button>
            )}
            <button type="button" onClick={add} className={BTN_CLAIR}>
              <Plus className="h-3.5 w-3.5" /> Échange
            </button>
            <button type="button" onClick={save} disabled={saving || loading || loadedKey !== key} className={BTN_BLEU}>
              <Save className="h-3.5 w-3.5" /> {saving ? "…" : "Enregistrer"}
            </button>
          </div>
        )}
      </div>

      {/* ─────────── LECTURE ─────────── */}
      {mode === "view" && (
        sorted.length === 0 ? (
          <div className={VIDE}>
            Aucun échange noté. <button type="button" onClick={() => setMode("edit")} className={LIEN}>Ajouter un échange</button> (appel, message, réunion).
          </div>
        ) : (
          <div className="divide-y divide-border">
            {sorted.map((e) => {
              const Icon = EXCHANGE_ICON[e.type];
              return (
                <div key={e.id} className={ENTREE}>
                  <div className="mb-2 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span className={cn(PUCE, "bg-field text-foreground")}>
                      <Icon className="h-3.5 w-3.5" /> {EXCHANGE_META[e.type].label}
                    </span>
                    <span className="text-[13px] tabular-nums text-muted-foreground">{frDMY(e.date)}</span>
                    {e.prochainPoint && <span className="ml-auto text-[12px] text-muted-foreground">Prochain point : <span className="font-medium tabular-nums text-foreground">{frDMY(e.prochainPoint)}</span></span>}
                  </div>
                  {e.resume && <TexteRepliable className="text-[14px] leading-relaxed text-foreground">{e.resume}</TexteRepliable>}
                  {(e.decisions || e.actions) && (
                    <div className="mt-3 grid grid-cols-1 gap-x-5 gap-y-3 @md:grid-cols-2">
                      {e.decisions && <div className="min-w-0"><div className={LBL}>Décisions</div><TexteRepliable className="text-[13px] leading-relaxed text-foreground">{e.decisions}</TexteRepliable></div>}
                      {e.actions && <div className="min-w-0"><div className={LBL}>Actions à suivre</div><TexteRepliable className="text-[13px] leading-relaxed text-foreground">{e.actions}</TexteRepliable></div>}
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
        <div className={VIDE}>
          Aucun échange noté. « Échange » ajoute un point (appel, message, réunion).
        </div>
      ) : (
        <div className="divide-y divide-border">
          {sorted.map((e) => (
            <div key={e.id} className={ENTREE}>
              <div className="mb-3 flex items-center gap-2">
                <DateInput value={e.date} onChange={(v) => edit(e.id, { date: v })} clearable={false} className="h-9 min-w-0 rounded-[12px] border border-input bg-surface px-2.5 text-[13px] outline-none focus:border-primary" />
                <Picker size="sm" ariaLabel="Type d'échange" className="min-w-[108px] @md:min-w-[140px]" value={e.type} onChange={(v) => edit(e.id, { type: v as ExchangeType })}
                  options={(Object.keys(EXCHANGE_META) as ExchangeType[]).map((t) => ({ value: t, label: EXCHANGE_META[t].label }))} />
                <button type="button" onClick={() => setLocal((l) => (l ?? []).filter((x) => x.id !== e.id))} title="Supprimer cet échange" aria-label="Supprimer cet échange" className={cn(BTN_SUPPR, "ml-auto")}>
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 @md:grid-cols-2">
                <Field label="Résumé de l'échange"><textarea value={e.resume} onChange={(ev) => edit(e.id, { resume: ev.target.value })} rows={2} placeholder="Ce qui s'est dit…" className={cn(CHAMP, "resize-y")} /></Field>
                <Field label="Décisions prises"><textarea value={e.decisions} onChange={(ev) => edit(e.id, { decisions: ev.target.value })} rows={2} placeholder="Ce qui a été décidé…" className={cn(CHAMP, "resize-y")} /></Field>
                <Field label="Actions à suivre"><textarea value={e.actions} onChange={(ev) => edit(e.id, { actions: ev.target.value })} rows={2} placeholder="Qui fait quoi…" className={cn(CHAMP, "resize-y")} /></Field>
                <Field label="Prochain point prévu"><DateInput value={e.prochainPoint} onChange={(v) => edit(e.id, { prochainPoint: v })} className={CHAMP} /></Field>
              </div>
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}

// ───────────────────────── alertes + roster trajectoire ─────────────────────

const frShort = (iso: string | null): string => {
  if (!iso) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
};

/** Bandeau d'alertes d'un créateur (haut de sa fiche) : `alerts` vient de `useSuiviFiche`. */
export function CreatorAlerts({ alerts }: { alerts: Alert[] }) {
  const traj = trajectoryOf(alerts);
  const meta = TRAJECTORY_META[traj];
  // Une phrase à deux tons posée sur le fond, sans carte : l'état en clair, puis ce qui l'explique.
  return (
    <p className="flex items-baseline gap-2.5 px-1 text-[15px] leading-snug text-muted-foreground md:text-[17px]">
      <span aria-hidden className={cn("size-2.5 shrink-0 translate-y-[-1px] rounded-full", meta.dot)} />
      <span className="min-w-0 text-pretty">
        <span className="font-medium text-foreground">{meta.label}</span>
        {alerts.map((a, i) => (
          <span key={i}> · {a.label}</span>
        ))}
      </span>
    </p>
  );
}

/** Tableau de bord ROSTER : trajectoire, dernier contact, prochain point, alertes. */
export function RosterTracking({ onOpen }: { onOpen?: (name: string) => void }) {
  const creators = useCreators();
  const t = useSuiviBlobs();
  // Collabs et, pour les fondateurs, reversements : les alertes « aucune collab » et « reversement en attente ».
  const signaux = useSuiviSignals();
  const today = todayISO();
  const rows = creators
    .map((c) => {
      const k = norm(c.name);
      const alerts = alertesCreateur(c.name, t, signaux, today);
      // Un point prévu et dépassé, pas encore noté au journal : sa date reste affichée, en rouge.
      // Pas pour un créateur sorti du roster : on ne l'attend plus (comme ses alertes).
      const attente = signaux.inactifs.has(k) ? null : pointEnAttente(t.journal[k], today);
      return { name: c.name, traj: trajectoryOf(alerts), alerts, last: lastContact(t.journal[k]), next: nextPoint(t.journal[k]), manque: attente && attente.retard > 0 ? attente.date : null };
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
          <EmptyState icon={Users} title="Aucun créateur au roster" />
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
                Dernier contact {fmtDay(r.last) || EMPTY} <span className="text-faint">·</span> Prochain point{" "}
                {r.manque ? <span className="text-late">{fmtDay(r.manque)}<span className="sr-only"> (en retard)</span></span> : fmtDay(r.next) || EMPTY}
              </div>
              {r.alerts.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {r.alerts.map((a, i) => (
                    <span key={i} className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", a.level === "danger" ? "bg-pill-wait text-white" : "bg-muted text-muted-foreground")}>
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
                  <td className="px-5 py-3.5 text-[13px] tabular-nums text-muted-foreground">
                    {r.manque ? <span className="text-late" title="Prévu, pas encore noté au journal">{frShort(r.manque)}<span className="sr-only"> (en retard)</span></span> : frShort(r.next)}
                  </td>
                  <td className="px-5 py-3.5">
                    {r.alerts.length === 0 ? (
                      <span className="text-[13px] text-faint">—</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {r.alerts.map((a, i) => (
                          <span key={i} className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", a.level === "danger" ? "bg-pill-wait text-white" : "bg-muted text-muted-foreground")}>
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
  const telephone = useIsPhone();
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
      <EmptyState
        className="border border-border shadow-card"
        title={t("Chargement impossible")}
        text={t("Ta feuille de route n'a pas pu être récupérée.")}
        action={{ label: t("Réessayer"), onClick: () => setRetry((n) => n + 1) }}
      />
    );

  const recoTot = cadenceTotal(rm.cadenceReco);
  const draftTot = cadenceTotal(draft);

  // Libellés complets des formats (pas d'abréviations côté créatrice).
  const FMT_LABEL: Record<keyof Cadence, string> = { reels: "Reels", carrousels: t("Carrousels"), stories: "Stories", tiktoks: "TikTok", youtube: "YouTube" };
  const chip = "inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-[12px] font-medium text-foreground";
  const propre = (p: string) => p.replace(/\(\s+/g, "(").replace(/\s+\)/g, ")");
  const strategie = [
    ...(rm.positionnement ? [{ cle: "niche", icone: Compass, titre: t("Niche & positionnement"), contenu: rm.positionnement }] : []),
    ...(rm.tonalite ? [{ cle: "ton", icone: Mic, titre: t("Ton de voix"), contenu: rm.tonalite }] : []),
    ...(rm.piliers.length ? [{ cle: "piliers", icone: Target, titre: t("Piliers de contenu"), droite: String(rm.piliers.length), contenu: <ul className="flex list-disc flex-col gap-1.5 pl-4">{rm.piliers.map((p, i) => <li key={i}>{propre(p)}</li>)}</ul> }] : []),
    ...(rm.plateformes.length ? [{ cle: "plateformes", icone: MonitorPlay, titre: t("Plateformes prioritaires"), droite: <span className="flex gap-1.5">{rm.plateformes.map((pl) => <PlatformIcon key={pl} platform={pl} className="h-[18px] w-[18px]" />)}</span>, contenu: rm.plateformes.map((pl) => platPrioLabel[pl]).join(", ") }] : []),
  ];

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      {/* Téléphone : le cap et le rythme dans une carte de verre, la stratégie en lignes à ouvrir. */}
      {telephone && hasRoadmap && rm.objectifs90 && (
        <section data-cote="long" className="tuile-verre tuile-mate rounded-[24px] p-4">
          {/* Le nombre à publier est déjà sur chaque ligne de « Mes publications ». */}
          <p className="text-[13px] leading-[1.35] text-muted-foreground">{t("Objectifs 90 jours")}</p>
          <TexteRepliable className="mt-1 text-[17px] font-medium leading-snug text-foreground">{rm.objectifs90}</TexteRepliable>
        </section>
      )}
      {telephone && hasRoadmap && strategie.length > 0 && (
        <section>
          <h2 className="mb-2 px-1 text-[17px] font-medium leading-tight text-foreground">{t("Ma stratégie")}</h2>
          <Accordeon lignes={strategie} />
        </section>
      )}

      {telephone && !hasRoadmap && <EmptyState icon={Compass} title={t("Ta feuille de route n'est pas encore définie.")} text={t("Ton agence la partagera ici prochainement.")} />}

      {/* ── Ma stratégie (lecture seule, définie avec l'agence) ── */}
      {!telephone && <DashPanel className="rounded-[20px] border border-border p-5 shadow-card xl:col-span-7">
        <DashSectionTitle icon={Target} right={<span className="text-[12px] text-muted-foreground">{t("Définie avec ton agence")}</span>}>
          {t("Ma stratégie")}
        </DashSectionTitle>

        {!hasRoadmap ? (
          <EmptyState bare icon={Compass} title={t("Ta feuille de route n'est pas encore définie.")} text={t("Ton agence la partagera ici prochainement.")} />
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
                      <span className="h-1.5 w-1.5 rounded-full bg-foreground/40" /> {propre(p)}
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
                <TexteRepliable className="text-[14px] font-medium leading-relaxed text-foreground">{rm.objectifs90}</TexteRepliable>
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
      </DashPanel>}

      {/* ── Reporter ma cadence du mois ── */}
      {telephone && (
        <section>
          <div className="flex items-center justify-between gap-3 max-md:mb-2 iphone:mb-0">
            <h2 className="flex items-center gap-1 text-[17px] font-medium whitespace-nowrap text-foreground">{t("Mes publications")}<HelpTip title={t("Reporter ma cadence")}>{t("Ce que tu as réellement publié ce mois-ci, pour suivre ta régularité.")}</HelpTip></h2>
            <MonthPicker court value={month} onChange={setMonth} max={currentMonth()} />
          </div>
          <div className="lignes divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-surface iphone:[--retrait:16px]">
            {CADENCE_FIELDS.map((f) => {
              const reco = rm.cadenceReco[f.key];
              const n = draft[f.key];
              const mettre = (v: number) => setDraft({ ...draft, [f.key]: Math.max(0, Math.min(999, v)) });
              return (
                <div key={f.key} className="flex min-h-[60px] items-center gap-3 px-4 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-[15px] leading-snug text-foreground">{FMT_LABEL[f.key]}</div>
                    {reco > 0 && <div className={cn("text-[13px]", n >= reco ? "text-ok" : "text-muted-foreground")}>{n >= reco ? t("Objectif atteint") : t("objectif {n}", { n: reco })}</div>}
                  </div>
                  <div className="flex h-9 items-center rounded-full bg-field">
                    <button type="button" aria-label={t("Un de moins : {quoi}", { quoi: FMT_LABEL[f.key] })} disabled={n === 0} onClick={() => mettre(n - 1)} className="grid h-9 w-11 place-items-center py-0! text-foreground disabled:opacity-25"><Minus className="h-4 w-4" /></button>
                    <input type="text" inputMode="numeric" aria-label={FMT_LABEL[f.key]} value={n} onFocus={(e) => e.target.select()} onChange={(e) => mettre(parseInt(e.target.value, 10) || 0)} className="h-9! min-h-0! w-8 border-0! bg-transparent! p-0! text-center text-[15px]! shadow-none! font-medium tabular-nums text-foreground outline-none" />
                    <button type="button" aria-label={t("Un de plus : {quoi}", { quoi: FMT_LABEL[f.key] })} onClick={() => mettre(n + 1)} className="grid h-9 w-11 place-items-center py-0! text-foreground"><Plus className="h-4 w-4" /></button>
                  </div>
                </div>
              );
            })}
          </div>
          <button type="button" onClick={saveCadence} disabled={saving} className="mt-4 h-[50px] w-full rounded-full bg-primary px-6 text-[15px] text-primary-foreground transition-opacity active:opacity-80 disabled:opacity-60">
            {saving ? t("Envoi…") : t("Envoyer ma cadence")}
          </button>
        </section>
      )}
      {!telephone && <DashPanel className="flex flex-col rounded-[20px] border border-border p-5 shadow-card xl:col-span-5 xl:self-start">
        <DashSectionTitle
          icon={CalendarRange}
          right={
            <div className="max-md:hidden"><MonthPicker value={month} onChange={setMonth} max={currentMonth()} /></div>
          }
        >
          <span className="flex items-center gap-1">{t("Reporter ma cadence")}{telephone && <HelpTip title={t("Reporter ma cadence")}>{t("Ce que tu as réellement publié ce mois-ci, pour suivre ta régularité.")}</HelpTip>}</span>
        </DashSectionTitle>
        <p className="-mt-2 text-[12px] leading-relaxed text-muted-foreground max-md:hidden">{t("Ce que tu as réellement publié ce mois-ci, pour suivre ta régularité.")}</p>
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
                        <span className={cn("block h-full rounded-full transition-all", reached ? "bg-signal" : "bg-primary")} style={{ width: `${pct}%` }} />
                      </span>
                      <span className="flex items-center gap-1 text-[11px] text-muted-foreground max-md:text-[12px]">
                        {reached && <Check className="h-3 w-3 text-signaltext" />}{t("objectif {n}", { n: reco })}
                      </span>
                    </>
                  ) : !telephone && (
                    <span className="text-[11px] text-muted-foreground">{t("pas d'objectif")}</span>
                  )}
                </span>
                <input
                  type="number"
                  min={0}
                  value={draft[f.key]}
                  onChange={(e) => setDraft({ ...draft, [f.key]: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                  className="w-16 shrink-0 rounded-md border border-border bg-surface px-2 py-1.5 text-center text-[14px] font-medium tabular-nums text-foreground outline-none focus:border-primary"
                />
              </label>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[22px] font-medium leading-none tabular-nums text-foreground">{draftTot}</span>
            <span className="text-[12px] text-muted-foreground">
              {draftTot > 1 ? t("contenus") : t("contenu")}{recoTot > 0 ? t(" sur {n} recommandés", { n: recoTot }) : ""}
            </span>
          </div>
          <button type="button" onClick={saveCadence} disabled={saving} className={cn("flex items-center justify-center gap-1.5 rounded-full bg-primary px-4 text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50", telephone ? "h-[50px] w-full text-[15px]" : "py-2.5 text-[12px] font-medium")}>
            {!telephone && <Save className="h-3.5 w-3.5" />} {saving ? t("Envoi…") : t("Envoyer ma cadence")}
          </button>
        </div>
      </DashPanel>}
    </div>
  );
}

function BentoField({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[20px] bg-field p-4">
      <div className="mb-1.5 flex items-center gap-1.5 text-[12px] text-muted-foreground">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <TexteRepliable className="text-[15px] font-medium leading-snug text-foreground">{children}</TexteRepliable>
    </div>
  );
}
