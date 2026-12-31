import { RetourFiche } from "@/components/mobile/retour-fiche";
import { ActionsFiche } from "@/components/ui/actions-fiche";
import { GROUPE_LIGNES, LigneReglage } from "@/components/ui/ligne-reglage";
import { glisser } from "@/lib/glisser";
import { useIsPhone } from "@/lib/iosUi";
import type { Teinte } from "@/lib/teintes";
import { useEdgeSwipeBack } from "@/lib/useEdgeSwipeBack";
import { askConfirm } from "@/components/ui/action-menu";
import { useEffect, useRef, useState } from "react";
import { Plus, Trash2, Save, ExternalLink, Building2, CalendarHeart, FileText, BarChart3, Columns3, Languages, ChevronLeft, Palette, RefreshCw, type LucideIcon } from "@/components/icons";
import { supabase } from "@/lib/supabase";
import { keyboardProps } from "@/lib/inputKeyboard";
import { toast } from "@/components/ui/toast";
import { ImageField } from "@/components/ui/image-field";
import { PublishSiteButton, usePublierSite } from "@/components/publish-site-button";
import { MediakitThemePicker } from "@/components/ui/mediakit-theme-picker";
import { TitreChamp } from "@/components/ui/titre-champ";

/**
 * Éditeur du MEDIA KIT AGENCE (deck global ttpcreators.pro/mediakit/agence/).
 *
 * Onglet « Agence » : contenu de cadrage (intro, piliers, KPIs, contact, photo
 * d'agence) → table singleton `agency_mediakit` (id=1, blob `data`), exposée au site
 * par la vue anon `public_agency_mediakit`.
 * Onglet « Créatrices » : réutilise l'éditeur par créatrice (écrit dans
 * `creators.mediakit`) → met à jour À LA FOIS le deck agence ET la page perso de la
 * créatrice (même source de données). Éditer une fois = à jour partout.
 */

type Pillar = { title: string; text: string };
type Kpis = {
  universes: string;
  universesLabel: string;
  platforms: string;
  platformsLabel: string;
  creatorsOverride: string; // vide = nombre de créatrices calculé automatiquement
  followersOverride: string; // vide = followers cumulés calculés automatiquement
  universesLabelEn?: string; // libellés anglais (deck /en/) ; vide = traduction par défaut
  platformsLabelEn?: string;
};
/** Un événement / concept porté par une créatrice (ex. club running, soirées, ateliers). */
type Concept = {
  title: string;
  by: string; // @ de la créatrice qui porte le concept
  text: string;
  highlights: string[]; // chiffres / points forts, un par ligne
  brands: string; // « Déjà accompagné par … »
  photos: string[];
  // Version anglaise (deck /en/) ; vide = texte français repris tel quel.
  titleEn?: string;
  textEn?: string;
  highlightsEn?: string[];
};
/** Textes anglais du deck (/mediakit/agence/en/). Vides = traduction par défaut du site. */
type IntroEn = { title?: string; lead?: string };
type FullAgencyKit = {
  intro: { title: string; lead: string };
  pillars: Pillar[];
  kpis: Kpis;
  contact: { instagram: string; phone: string; email: string };
  photo: string | null;
  theme: string; // thème du deck (CREATOR_THEMES, direction Éditorial), « blanc » par défaut
  concepts: Concept[];
  introEn: IntroEn;
  pillarsEn: Pillar[]; // même position que `pillars`
};
// Forme partielle telle que stockée en base (tous les champs optionnels).
type AgencyKit = {
  intro?: Partial<FullAgencyKit["intro"]>;
  pillars?: Pillar[];
  kpis?: Partial<Kpis>;
  contact?: Partial<FullAgencyKit["contact"]>;
  photo?: string | null;
  theme?: string;
  concepts?: Concept[];
  introEn?: IntroEn;
  pillarsEn?: Pillar[];
};

const MAX_CONCEPT_PHOTOS = 4;

// Valeurs par défaut = contenu ACTUEL du deck (miroir de AG_DEFAULTS côté site,
// agence-editorial.js) → l'éditeur pré-remplit ce qui est en ligne, on ajuste, on enregistre.
const DEF = {
  intro: {
    title: "Talent management\nstratégique",
    lead: "TTP Creators accompagne une sélection de créateurs Sport & Lifestyle : stratégie de carrière, production de contenu et négociation, tout en interne. On construit des identités qui durent, pas des pics de vues.",
  },
  pillars: [
    { title: "Talent d'abord", text: "Un créateur n'est pas une audience : c'est une marque. On construit une identité qui dure, pas des pics de vues." },
    { title: "Studio intégré", text: "Stratégie, production, négociation : tout se passe en interne. Une seule équipe, aucune perte en ligne." },
    { title: "Résultats mesurés", text: "Pas de feeling : des KPIs clairs et un reporting précis, à chaque collaboration." },
  ] as Pillar[],
  kpis: { universes: "2", universesLabel: "Univers · Sport & Lifestyle", platforms: "5", platformsLabel: "Plateformes couvertes" },
  contact: { instagram: "ttp.creators", phone: "07 66 25 98 03", email: "partnerships@ttpcreators.pro" },
};

// Anciens textes PAR DÉFAUT (enregistrés tels quels) → nouvelle version (« créateurs », sans
// tiret long). Même table que LEGACY côté site ; un texte modifié par l'agence n'est jamais touché.
const norm = (s: string) => s.replace(/[\s\u00a0\u202f]+/g, " ").trim();
const LEGACY: Record<string, string> = {
  [norm("TTP Creators accompagne une sélection de créatrices Sport & Lifestyle : stratégie de carrière, production de contenu et négociation, tout en interne. On construit des identités qui durent — pas des pics de vues.")]: DEF.intro.lead,
  [norm("Une créatrice n'est pas une audience : c'est une marque. On construit une identité qui dure, pas des pics de vues.")]: DEF.pillars[0].text,
};
const upgrade = (s: string | undefined) => (s ? LEGACY[norm(s)] ?? s : s);

/** Pré-remplit les champs vides avec les valeurs par défaut (affichage). */
function withDefaults(blob: AgencyKit): FullAgencyKit {
  const intro = { ...DEF.intro, ...(blob.intro ?? {}) };
  return {
    intro: { ...intro, lead: upgrade(intro.lead) ?? "" },
    pillars: blob.pillars && blob.pillars.length ? blob.pillars.map((p) => ({ ...p, text: upgrade(p.text) ?? "" })) : DEF.pillars,
    kpis: { ...DEF.kpis, creatorsOverride: "", followersOverride: "", ...(blob.kpis ?? {}) },
    contact: { ...DEF.contact, ...(blob.contact ?? {}) },
    photo: blob.photo ?? null,
    theme: blob.theme ?? "blanc",
    concepts: blob.concepts ?? [],
    introEn: blob.introEn ?? {},
    pillarsEn: blob.pillarsEn ?? [],
  };
}

// Traductions anglaises par défaut (miroir de AG_EN dans agence-editorial.js) : affichées
// en gris dans les champs vides, c'est ce que le deck anglais montre tant qu'on n'écrit rien.
const EN_DEF = {
  title: "Strategic\ntalent management",
  lead: "TTP Creators represents a hand-picked roster of Sport & Lifestyle creators: career strategy, content production and negotiation, all in-house. We build identities that last, not spikes in views.",
  pillars: [
    { title: "Talent first", text: "A creator isn’t an audience: they’re a brand. We build an identity that lasts, not spikes in views." },
    { title: "In-house studio", text: "Strategy, production, negotiation: everything happens in-house. One team, nothing lost along the way." },
    { title: "Measured results", text: "No guesswork: clear KPIs and precise reporting, on every collaboration." },
  ] as Pillar[],
  universesLabel: "Worlds · Sport & Lifestyle",
  platformsLabel: "Platforms covered",
};

const IN = "w-full rounded-lg border border-border bg-surface px-3 py-2 text-[13px] outline-none placeholder:text-faint focus:border-primary focus:ring-2 focus:ring-primary/15";
const LBL = "mb-1 block text-[12px] font-medium text-muted-foreground";
const CARD = "rounded-[24px] bg-surface p-5";
// Titres de section façon Aperçu (icône grise + 14 px) et bouton d'ajout discret.
const H3 = "max-md:hidden flex items-center gap-2 text-[14px] font-semibold text-foreground";
const HINT = "max-md:hidden mt-1 max-w-xl text-[12px] leading-relaxed text-muted-foreground";
const ADD = "mt-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground";
const PUBLIC_URL = "https://ttpcreators.pro/mediakit/agence/";

/** Éditeur du deck agence (onglet « Agence » de la page Media kit unifiée). */
type PartieAgence = "intro" | "chiffres" | "piliers" | "concepts" | "anglais" | "contact" | "couleurs";
const PARTIES: Record<PartieAgence, { titre: string; icon: LucideIcon; teinte: Teinte }> = {
  intro: { titre: "Présentation", icon: FileText, teinte: "bleu" },
  chiffres: { titre: "Chiffres clés", icon: BarChart3, teinte: "indigo" },
  piliers: { titre: "Piliers", icon: Columns3, teinte: "violet" },
  concepts: { titre: "Événements", icon: CalendarHeart, teinte: "rose" },
  anglais: { titre: "Version anglaise", icon: Languages, teinte: "cyan" },
  contact: { titre: "Contact et photo", icon: Building2, teinte: "vert" },
  couleurs: { titre: "Couleurs", icon: Palette, teinte: "orange" },
};

export function AgencyTab() {
  const [kit, setKit] = useState<FullAgencyKit>(() => withDefaults({}));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState(false);
  // Garde-fou anti-écrasement : on n'autorise l'enregistrement QUE si le blob a été
  // LU avec succès (sinon un échec de lecture laisserait « enregistrer » les défauts
  // par-dessus le contenu déjà en ligne).
  const [loaded, setLoaded] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  // `updated_at` de la ligne au chargement (ou au dernier enregistrement) : avant
  // d'écrire, on vérifie que personne n'a enregistré entre-temps.
  const [loadedAt, setLoadedAt] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setLoadError(false);
    setLoaded(false);
    supabase
      .from("agency_mediakit")
      .select("data, updated_at")
      .eq("id", 1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) {
          setLoadError(true);
          setLoading(false);
          return;
        }
        const blob = ((data?.data as AgencyKit | null) ?? {}) as AgencyKit;
        setKit(withDefaults(blob));
        setLoadedAt((data?.updated_at as string | null | undefined) ?? null);
        setLoaded(true);
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [reloadKey]);

  const patchIntro = (p: Partial<FullAgencyKit["intro"]>) => setKit((k) => ({ ...k, intro: { ...k.intro, ...p } }));
  const patchKpis = (p: Partial<Kpis>) => setKit((k) => ({ ...k, kpis: { ...k.kpis, ...p } }));
  const patchContact = (p: Partial<FullAgencyKit["contact"]>) => setKit((k) => ({ ...k, contact: { ...k.contact, ...p } }));
  const setPillars = (pillars: Pillar[]) => setKit((k) => ({ ...k, pillars }));
  const setPhoto = (photo: string | null) => setKit((k) => ({ ...k, photo }));
  const setConcepts = (concepts: Concept[]) => setKit((k) => ({ ...k, concepts }));
  const patchConcept = (i: number, p: Partial<Concept>) =>
    setKit((k) => ({ ...k, concepts: k.concepts.map((c, j) => (j === i ? { ...c, ...p } : c)) }));
  const patchIntroEn = (p: IntroEn) => setKit((k) => ({ ...k, introEn: { ...k.introEn, ...p } }));
  const patchPillarEn = (i: number, p: Partial<Pillar>) =>
    setKit((k) => {
      const next = [...k.pillarsEn];
      while (next.length <= i) next.push({ title: "", text: "" });
      next[i] = { ...next[i], ...p };
      return { ...k, pillarsEn: next };
    });

  const save = async () => {
    if (saving || loading || loadError || !loaded) return;
    setSaving(true);
    try {
      // Relit la ligne : si elle a changé depuis le chargement (autre poste), on
      // demande confirmation au lieu d'écraser silencieusement.
      const cur = await supabase.from("agency_mediakit").select("updated_at").eq("id", 1).maybeSingle();
      if (cur.error) {
        toast("Vérification impossible, réessaie");
        return;
      }
      const curAt = (cur.data?.updated_at as string | null | undefined) ?? null;
      const sameTime = (a: string | null, b: string | null) =>
        a === b || (!!a && !!b && new Date(a).getTime() === new Date(b).getTime());
      if (
        !sameTime(curAt, loadedAt) &&
        !(await askConfirm({
          title: "Modifié ailleurs entre-temps",
          message: "Le media kit agence a été modifié ailleurs depuis son ouverture. Enregistrer écrasera ces changements (Annuler puis recharger pour voir la version en ligne).",
          confirmLabel: "Écraser",
          danger: true,
        }))
      )
        return;
      const { data, error } = await supabase
        .from("agency_mediakit")
        .upsert({
          id: 1,
          data: {
            ...kit,
            concepts: kit.concepts.map((c) => ({
              ...c,
              highlights: c.highlights.map((h) => h.trim()).filter(Boolean),
              highlightsEn: (c.highlightsEn ?? []).map((h) => h.trim()).filter(Boolean),
            })),
            // Traductions alignées sur les piliers restants (un pilier supprimé emporte la sienne).
            pillarsEn: kit.pillars.map((_, i) => kit.pillarsEn[i] ?? { title: "", text: "" }),
          },
          updated_at: new Date().toISOString(),
        })
        .select("id, updated_at");
      if (error || !(data && data.length)) {
        toast("Enregistrement échoué, réessaie");
        return;
      }
      setLoadedAt(((data[0] as { updated_at?: string | null }).updated_at as string | null | undefined) ?? null);
      toast("Media kit agence enregistré, le deck se met à jour en ligne");
    } finally {
      setSaving(false);
    }
  };

  // ── Téléphone : une ligne par partie, chacune sur sa page. ──
  const phone = useIsPhone();
  const [partie, setPartie] = useState<PartieAgence | null>(null);
  const haut = useRef<HTMLDivElement>(null);
  const { publier, busy } = usePublierSite();
  useEdgeSwipeBack(haut, phone && partie ? () => setPartie(null) : null, phone);
  const vu = (p: PartieAgence) => !phone || partie === p;
  const enregistrer = (
    <button type="button" onClick={() => void save()} disabled={saving || !loaded} className="h-11 whitespace-nowrap px-4 text-[17px] font-medium text-primary disabled:opacity-50">
      {saving ? "Envoi…" : "Enregistrer"}
    </button>
  );
  const valeurs: Partial<Record<PartieAgence, string>> = { piliers: String(kit.pillars.length), concepts: kit.concepts.length ? String(kit.concepts.length) : "Aucun" };
  const ligne = (p: PartieAgence) => <LigneReglage key={p} {...PARTIES[p]} valeur={valeurs[p]} onClick={() => glisser("avant", () => setPartie(p))} />;

  return (
    <div ref={haut} className="space-y-4">
      <RetourFiche label="Media kit" ouvert={phone && !!partie} onClick={() => setPartie(null)} actions={partie ? enregistrer : undefined}>
        {phone && partie && (
          <div className="flex min-h-11 items-center justify-between gap-3">
            <button type="button" onClick={() => glisser("arriere", () => setPartie(null))} className="flex items-center gap-1 text-[15px] font-medium text-primary"><ChevronLeft className="h-4 w-4" /> Media kit</button>
            {enregistrer}
          </div>
        )}
      </RetourFiche>
      {phone && partie && <h1 className="page-title text-[28px] leading-tight tracking-title text-foreground">{PARTIES[partie].titre}</h1>}
      {phone && !partie && !loading && !loadError && (
        <div className="flex flex-col gap-3">
          <ActionsFiche
            actions={[
              { mot: "Voir", nom: "Voir le media kit de l'agence", icone: ExternalLink, onClick: () => window.open(PUBLIC_URL, "_blank", "noopener") },
              { mot: "Anglais", nom: "Voir la version anglaise", icone: Languages, onClick: () => window.open(`${PUBLIC_URL}en/`, "_blank", "noopener") },
              { mot: busy ? "En cours" : "Publier", nom: "Publier maintenant", icone: RefreshCw, onClick: () => void publier() },
            ]}
          />
          <div className={GROUPE_LIGNES}>{(["intro", "chiffres", "piliers", "concepts", "anglais", "contact", "couleurs"] as const).map(ligne)}</div>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 max-md:hidden">
        <p className="max-w-xl text-sm text-muted-foreground">
          Le contenu de cadrage du deck agence.{" "}
          <span className="text-faint">Les créateurs se gèrent dans l'onglet « Créateurs » ; la liste des marques partenaires est gérée sur le site.</span>
        </p>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <a
            href={PUBLIC_URL}
            target="_blank"
            rel="noreferrer"
            className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-surface px-3.5 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground"
          >
            <ExternalLink className="h-3.5 w-3.5" /> <span>Voir en ligne</span>
          </a>
          <a
            href={`${PUBLIC_URL}en/`}
            target="_blank"
            rel="noreferrer"
            title="Version anglaise, pour les marques étrangères"
            className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-surface px-3.5 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground"
          >
            <Languages className="h-3.5 w-3.5" /> <span>En anglais</span>
          </a>
          <PublishSiteButton
            disabled={saving}
            className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-surface px-3.5 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground disabled:opacity-50"
          />
          <button
            type="button"
            onClick={save}
            disabled={saving || loading || loadError || !loaded}
            className="ml-auto flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-primary px-4 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50 sm:ml-0"
          >
            <Save className="h-3.5 w-3.5" /> {saving ? "Enregistrement…" : "Enregistrer"}
          </button>
        </div>
      </div>

      {loading ? (
        <div className={`${CARD} text-sm text-muted-foreground`}>Chargement…</div>
      ) : loadError ? (
        <div className={`${CARD} text-sm`}>
          <div className="font-medium text-foreground">Impossible de charger le media kit agence.</div>
          <p className="mt-1 text-muted-foreground">
            Vérifie ta connexion. L'enregistrement est <strong>bloqué</strong> pour ne pas risquer d'écraser le contenu
            déjà en ligne.
          </p>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="mt-3 rounded-full bg-primary px-4 py-2 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90"
          >
            Réessayer
          </button>
        </div>
      ) : phone && !partie ? null : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {/* Couleurs du deck agence (web + PDF) */}
          {vu("couleurs") && (<section className={`${CARD} xl:col-span-2`}>
            <MediakitThemePicker value={kit.theme} onChange={(theme) => setKit((k) => ({ ...k, theme }))} previewBase="https://ttpcreators.pro/mediakit/agence/" />
          </section>)}

          {/* ---------------- INTRO ---------------- */}
          {vu("intro") && (<section className={CARD}>
            <h3 className={`${H3} mb-4`}><FileText className="h-4 w-4 text-muted-foreground" /> Présentation de l'agence</h3>
            <div className="space-y-3">
              <div>
                <label className={LBL}><TitreChamp>Titre</TitreChamp></label>
                <textarea
                  value={kit.intro.title}
                  onChange={(e) => patchIntro({ title: e.target.value })}
                  rows={2}
                  placeholder={"Talent management\nstratégique"}
                  className={`${IN} resize-y`}
                />
              </div>
              <div>
                <label className={LBL}><TitreChamp>Accroche</TitreChamp></label>
                <textarea
                  value={kit.intro.lead}
                  onChange={(e) => patchIntro({ lead: e.target.value })}
                  rows={8}
                  placeholder="TTP Creators accompagne une sélection de créateurs…"
                  className={`${IN} resize-y`}
                />
              </div>
            </div>
          </section>)}

          {/* ---------------- KPIs ---------------- */}
          {vu("chiffres") && (<section className={CARD}>
            <h3 className={H3}><BarChart3 className="h-4 w-4 text-muted-foreground" /> Chiffres clés</h3>
            <p className={`${HINT} mb-4`}>
              Nombre de créateurs et abonnés cumulés = calculés automatiquement (laisse vide), ou force une valeur.
            </p>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={LBL}><TitreChamp>Nombre de créateurs</TitreChamp></label>
                  <input
                    value={kit.kpis.creatorsOverride}
                    onChange={(e) => patchKpis({ creatorsOverride: e.target.value })}
                    placeholder="Automatique"
                    className={IN}
                  />
                </div>
                <div>
                  <label className={LBL}><TitreChamp>Abonnés cumulés</TitreChamp></label>
                  <input
                    value={kit.kpis.followersOverride}
                    onChange={(e) => patchKpis({ followersOverride: e.target.value })}
                    placeholder="Automatique"
                    className={IN}
                  />
                </div>
              </div>
              <div className="grid grid-cols-[5rem_1fr] items-center gap-2">
                <input
                  value={kit.kpis.universes}
                  onChange={(e) => patchKpis({ universes: e.target.value })}
                  placeholder="02"
                  className={`${IN} text-center`}
                />
                <input
                  value={kit.kpis.universesLabel}
                  onChange={(e) => patchKpis({ universesLabel: e.target.value })}
                  placeholder="Univers · Sport & Lifestyle"
                  className={IN}
                />
              </div>
              <div className="grid grid-cols-[5rem_1fr] items-center gap-2">
                <input
                  value={kit.kpis.platforms}
                  onChange={(e) => patchKpis({ platforms: e.target.value })}
                  placeholder="05"
                  className={`${IN} text-center`}
                />
                <input
                  value={kit.kpis.platformsLabel}
                  onChange={(e) => patchKpis({ platformsLabel: e.target.value })}
                  placeholder="Plateformes couvertes"
                  className={IN}
                />
              </div>
            </div>
          </section>)}

          {/* ---------------- PILIERS ---------------- */}
          {vu("piliers") && (<section className={`${CARD} xl:col-span-2`}>
            <h3 className={`${H3} mb-4`}><Columns3 className="h-4 w-4 text-muted-foreground" /> Piliers <span className="font-normal text-muted-foreground">({kit.pillars.length})</span></h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {kit.pillars.map((p, i) => (
                <div key={i} className="rounded-xl border border-border bg-card p-3">
                  <div className="mb-2 flex items-center gap-2">
                    <input
                      value={p.title}
                      onChange={(e) => setPillars(kit.pillars.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))}
                      placeholder="Titre du pilier"
                      className={`${IN} font-semibold`}
                    />
                    <button
                      type="button"
                      onClick={() => setPillars(kit.pillars.filter((_, j) => j !== i))}
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-destructive"
                      aria-label="Supprimer le pilier"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <textarea
                    value={p.text}
                    onChange={(e) => setPillars(kit.pillars.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
                    rows={3}
                    placeholder="Une phrase qui explique ce pilier."
                    className={`${IN} resize-y`}
                  />
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPillars([...kit.pillars, { title: "", text: "" }])}
              className={ADD}
            >
              <Plus className="h-3.5 w-3.5" /> Ajouter un pilier
            </button>
            <p className="mt-3 text-[12px] leading-relaxed text-muted-foreground">3 piliers conseillés (ils s'affichent sur une ligne dans le deck).</p>
          </section>)}

          {/* ---------------- ÉVÉNEMENTS & CONCEPTS ---------------- */}
          {vu("concepts") && (<section className={`${CARD} xl:col-span-2`}>
            <h3 className={H3}>
              <CalendarHeart className="h-4 w-4 text-muted-foreground" /> Événements &amp; concepts <span className="font-normal text-muted-foreground">({kit.concepts.length})</span>
            </h3>
            <p className={`${HINT} mb-4`}>
              Les formats portés par vos créateurs (club running, soirées, ateliers…). Une page par concept dans le deck,
              pour montrer aux marques qu'elles peuvent aller au-delà du placement de produit.
            </p>
            <div className="space-y-3">
              {kit.concepts.map((c, i) => (
                <div key={i} className="rounded-xl border border-border bg-card p-3">
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] md:items-end">
                    <div>
                      <label className={LBL}><TitreChamp>Nom du concept</TitreChamp></label>
                      <input value={c.title} onChange={(e) => patchConcept(i, { title: e.target.value })} placeholder="Run Club by…" className={`${IN} font-semibold`} />
                    </div>
                    <div>
                      <label className={LBL}><TitreChamp>Porté par (@)</TitreChamp></label>
                      <input value={c.by} onChange={(e) => patchConcept(i, { by: e.target.value.replace(/^@/, "") })} placeholder="pseudo" className={IN} />
                    </div>
                    <button
                      type="button"
                      onClick={() => setConcepts(kit.concepts.filter((_, j) => j !== i))}
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-destructive"
                      aria-label="Supprimer le concept"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div>
                      <label className={LBL}><TitreChamp>Présentation</TitreChamp></label>
                      <textarea value={c.text} onChange={(e) => patchConcept(i, { text: e.target.value })} rows={5} placeholder="L'idée, le déroulé, pourquoi ça marche…" className={`${IN} resize-y`} />
                    </div>
                    <div>
                      <label className={LBL}><TitreChamp>Chiffres & points forts (un par ligne)</TitreChamp></label>
                      <textarea
                        value={c.highlights.join("\n")}
                        onChange={(e) => patchConcept(i, { highlights: e.target.value.split("\n") })}
                        rows={5}
                        placeholder={"800K comptes touchés\n90 % femmes, 25–35 ans\nParis, Lyon, Genève"}
                        className={`${IN} resize-y`}
                      />
                    </div>
                  </div>
                  <div className="mt-3">
                    <label className={LBL}><TitreChamp>Déjà accompagné par</TitreChamp></label>
                    <input value={c.brands} onChange={(e) => patchConcept(i, { brands: e.target.value })} placeholder="Marque A, Marque B…" className={IN} />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-3">
                    {c.photos.map((u, j) => (
                      <ImageField
                        key={`${j}-${u}`}
                        label=""
                        slug="agence"
                        field={`concept-${i}-${j}`}
                        url={u}
                        onChange={(nu) =>
                          setKit((k) => ({
                            ...k,
                            concepts: k.concepts.map((cc, ci) => {
                              if (ci !== i) return cc;
                              const next = [...cc.photos];
                              if (nu) next[j] = nu;
                              else next.splice(j, 1);
                              return { ...cc, photos: next };
                            }),
                          }))
                        }
                        boxClass="h-28 w-28"
                      />
                    ))}
                    {c.photos.length < MAX_CONCEPT_PHOTOS && (
                      <ImageField
                        label=""
                        slug="agence"
                        field={`concept-${i}-${c.photos.length}`}
                        url={null}
                        onChange={(nu) => {
                          if (!nu) return;
                          setKit((k) => ({
                            ...k,
                            concepts: k.concepts.map((cc, ci) =>
                              ci === i ? { ...cc, photos: [...cc.photos, nu].slice(0, MAX_CONCEPT_PHOTOS) } : cc,
                            ),
                          }));
                        }}
                        boxClass="h-28 w-28"
                      />
                    )}
                  </div>
                  <p className="mt-3 text-[12px] leading-relaxed text-muted-foreground">Jusqu'à {MAX_CONCEPT_PHOTOS} photos de l'événement.</p>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setConcepts([...kit.concepts, { title: "", by: "", text: "", highlights: [], brands: "", photos: [] }])}
              className={ADD}
            >
              <Plus className="h-3.5 w-3.5" /> Ajouter un concept
            </button>
          </section>)}

          {/* ---------------- VERSION ANGLAISE ---------------- */}
          {vu("anglais") && (<section className={`${CARD} xl:col-span-2`}>
            <h3 className={H3}><Languages className="h-4 w-4 text-muted-foreground" /> Version anglaise du deck</h3>
            <p className={`${HINT} mb-4`}>
              Pour les marques étrangères : <span className="text-foreground">ttpcreators.pro/mediakit/agence/en/</span>. Le texte
              en gris est la traduction utilisée tant que le champ est vide ; si tu modifies un texte français, mets aussi
              sa version anglaise ici. Les chiffres, les titres de pages et le contact sont traduits automatiquement.
            </p>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="space-y-3">
                <div>
                  <label className={LBL}><TitreChamp>Titre</TitreChamp></label>
                  <textarea value={kit.introEn.title ?? ""} onChange={(e) => patchIntroEn({ title: e.target.value })} rows={2} lang="en" placeholder={EN_DEF.title} className={`${IN} resize-y`} />
                </div>
                <div>
                  <label className={LBL}><TitreChamp>Accroche</TitreChamp></label>
                  <textarea value={kit.introEn.lead ?? ""} onChange={(e) => patchIntroEn({ lead: e.target.value })} rows={4} lang="en" placeholder={EN_DEF.lead} className={`${IN} resize-y`} />
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label className={LBL}>Libellé « {kit.kpis.universes} univers »</label>
                    <input value={kit.kpis.universesLabelEn ?? ""} onChange={(e) => patchKpis({ universesLabelEn: e.target.value })} lang="en" placeholder={EN_DEF.universesLabel} className={IN} />
                  </div>
                  <div>
                    <label className={LBL}>Libellé « {kit.kpis.platforms} plateformes »</label>
                    <input value={kit.kpis.platformsLabelEn ?? ""} onChange={(e) => patchKpis({ platformsLabelEn: e.target.value })} lang="en" placeholder={EN_DEF.platformsLabel} className={IN} />
                  </div>
                </div>
              </div>
              <div className="space-y-3">
                {kit.pillars.map((p, i) => (
                  <div key={i} className="rounded-xl border border-border bg-card p-3">
                    <div className="mb-2 truncate text-[12px] text-muted-foreground">Pilier « {p.title || `n° ${i + 1}`} »</div>
                    <input
                      value={kit.pillarsEn[i]?.title ?? ""}
                      onChange={(e) => patchPillarEn(i, { title: e.target.value })}
                      lang="en"
                      placeholder={EN_DEF.pillars[i]?.title ?? "Pillar title"}
                      className={`${IN} mb-2 font-semibold`}
                    />
                    <textarea
                      value={kit.pillarsEn[i]?.text ?? ""}
                      onChange={(e) => patchPillarEn(i, { text: e.target.value })}
                      rows={2}
                      lang="en"
                      placeholder={EN_DEF.pillars[i]?.text ?? "One sentence explaining this pillar."}
                      className={`${IN} resize-y`}
                    />
                  </div>
                ))}
              </div>
            </div>
            {kit.concepts.length > 0 && (
              <div className="mt-4 space-y-3">
                {kit.concepts.map((c, i) => (
                  <div key={i} className="rounded-xl border border-border bg-card p-3">
                    <div className="mb-2 truncate text-[12px] text-muted-foreground">Concept « {c.title || `n° ${i + 1}`} »</div>
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                      <input value={c.titleEn ?? ""} onChange={(e) => patchConcept(i, { titleEn: e.target.value })} lang="en" placeholder={c.title || "Concept name"} className={`${IN} font-semibold md:col-span-2`} />
                      <textarea value={c.textEn ?? ""} onChange={(e) => patchConcept(i, { textEn: e.target.value })} rows={4} lang="en" placeholder="Presentation in English" className={`${IN} resize-y`} />
                      <textarea
                        value={(c.highlightsEn ?? []).join("\n")}
                        onChange={(e) => patchConcept(i, { highlightsEn: e.target.value.split("\n") })}
                        rows={4}
                        lang="en"
                        placeholder={"Key figures, one per line\n800K accounts reached"}
                        className={`${IN} resize-y`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>)}

          {/* ---------------- CONTACT + PHOTO ---------------- */}
          {vu("contact") && (<section className={`${CARD} xl:col-span-2`}>
            <h3 className={`${H3} mb-4`}>
              <Building2 className="h-4 w-4 text-muted-foreground" /> Contact &amp; photo
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className={LBL}><TitreChamp>Instagram (sans @)</TitreChamp></label>
                <input
                  value={kit.contact.instagram}
                  onChange={(e) => patchContact({ instagram: e.target.value.replace(/^@/, "") })}
                  placeholder="ttp.creators"
                  {...keyboardProps("handle")}
                  className={IN}
                />
              </div>
              <div>
                <label className={LBL}><TitreChamp>Téléphone</TitreChamp></label>
                <input
                  value={kit.contact.phone}
                  onChange={(e) => patchContact({ phone: e.target.value })}
                  {...keyboardProps("tel")}
                  placeholder="07 66 25 98 03"
                  className={IN}
                />
              </div>
              <div>
                <label className={LBL}><TitreChamp>Mail</TitreChamp></label>
                <input
                  value={kit.contact.email}
                  onChange={(e) => patchContact({ email: e.target.value })}
                  {...keyboardProps("email")}
                  placeholder="partnerships@ttpcreators.pro"
                  className={IN}
                />
              </div>
            </div>
            <div className="mt-4">
              <ImageField
                label="Photo d'agence (page contact du deck, sinon monogramme)"
                slug="agence"
                field="photo"
                url={kit.photo}
                onChange={setPhoto}
                boxClass="h-32 w-48"
              />
              <p className="mt-3 text-[12px] leading-relaxed text-muted-foreground">
                Photo d'équipe / studio conseillée (paysage). Sans photo, le deck garde le monogramme TTP. Pense à
                cliquer « Enregistrer » après avoir ajouté la photo.
              </p>
            </div>
          </section>)}
        </div>
      )}
    </div>
  );
}
