/**
 * Modèle de données du SUIVI CRÉATEURS (interne agence) — fiche éditoriale, suivi
 * mensuel, journal d'accompagnement, alertes. Tout vit dans le blob agence
 * (`app_state`, écriture atomique par clé), donc AUCUN SQL et cloisonné agence.
 * Clé = nom du créateur en minuscules (même convention que creatorExclusive / engagement).
 */

import { todayISO } from "./dates";

export const norm = (name: string): string => String(name ?? "").trim().toLowerCase();

// ─────────────────────────────── cadence ───────────────────────────────

export type Cadence = { reels: number; carrousels: number; stories: number; tiktoks: number; youtube: number };
export const emptyCadence = (): Cadence => ({ reels: 0, carrousels: 0, stories: 0, tiktoks: 0, youtube: 0 });
export const CADENCE_FIELDS: { key: keyof Cadence; label: string; short: string }[] = [
  { key: "reels", label: "Reels", short: "Reels" },
  { key: "carrousels", label: "Carrousels", short: "Carr." },
  { key: "stories", label: "Stories", short: "Stories" },
  { key: "tiktoks", label: "TikToks", short: "TikTok" },
  { key: "youtube", label: "Vidéos YouTube", short: "YT" },
];
export const cadenceTotal = (c: Cadence): number => CADENCE_FIELDS.reduce((s, f) => s + (Math.max(0, c[f.key] || 0)), 0);

// ─────────────────────────── fiche éditoriale ───────────────────────────

export const PLATFORMS_PRIO = ["instagram", "tiktok", "youtube"] as const;
export type PlatPrio = (typeof PLATFORMS_PRIO)[number];
export const platPrioLabel: Record<PlatPrio, string> = { instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube" };

export type EditorialProfile = {
  piliers: string[]; // piliers de contenu éditoriaux
  tonalite: string; // tonalité / ton de voix
  positionnement: string; // niche & positionnement (complément de la fiche)
  plateformes: PlatPrio[]; // plateformes prioritaires
  objectifs90: string; // objectifs fixés sur 90 jours (qualitatif)
  cadenceReco: Cadence; // cadence recommandée de référence (cible mesurable)
  dateEntree: string; // date d'entrée dans l'agence (ISO)
  conformite: string; // note de conformité loi 2023-451 (statut / rappel)
};
export const PROFILES_KEY = "creatorProfiles"; // Record<norm(name), EditorialProfile>

export const emptyProfile = (): EditorialProfile => ({
  piliers: [],
  tonalite: "",
  positionnement: "",
  plateformes: [],
  objectifs90: "",
  cadenceReco: emptyCadence(),
  dateEntree: "",
  conformite: "",
});

/** Forme garantie (un blob legacy/partiel ne casse pas le rendu). */
export function normProfile(p: Partial<EditorialProfile> | undefined): EditorialProfile {
  const e = emptyProfile();
  return {
    piliers: Array.isArray(p?.piliers) ? p!.piliers.filter(Boolean) : [],
    tonalite: p?.tonalite ?? "",
    positionnement: p?.positionnement ?? "",
    plateformes: Array.isArray(p?.plateformes) ? (p!.plateformes.filter((x) => (PLATFORMS_PRIO as readonly string[]).includes(x)) as PlatPrio[]) : [],
    objectifs90: p?.objectifs90 ?? "",
    cadenceReco: { ...e.cadenceReco, ...(p?.cadenceReco ?? {}) },
    dateEntree: p?.dateEntree ?? "",
    conformite: p?.conformite ?? "",
  };
}

// ───────────── feuille de route PARTAGÉE avec le créateur (table SQL) ─────────
// Le créateur ne peut pas lire le blob agence : le STRICT partageable de la fiche
// (SANS la conformité ni la date d'entrée internes) est recopié dans la table
// `creator_roadmap` (RLS : agence écrit, créateur lit). Le créateur y écrit en
// retour sa cadence RÉELLE auto-déclarée, mois par mois.
export const ROADMAP_TABLE = "creator_roadmap";
export type Roadmap = Pick<EditorialProfile, "piliers" | "positionnement" | "tonalite" | "plateformes" | "objectifs90" | "cadenceReco">;
export type SelfCadence = Record<string, Cadence>; // "AAAA-MM" → cadence déclarée

/** Sous-ensemble partageable d'une fiche éditoriale (ce que le créateur voit). */
export function roadmapFrom(p: EditorialProfile): Roadmap {
  return { piliers: p.piliers, positionnement: p.positionnement, tonalite: p.tonalite, plateformes: p.plateformes, objectifs90: p.objectifs90, cadenceReco: p.cadenceReco };
}
/** Forme garantie d'une feuille de route lue depuis la table (blob partiel toléré). */
export function normRoadmap(r: Partial<Roadmap> | null | undefined): Roadmap {
  const p = normProfile(r ?? undefined);
  return roadmapFrom(p);
}
/** Un blob self_cadence toléré → cadences propres par mois. */
export function normSelfCadence(s: SelfCadence | null | undefined): SelfCadence {
  const out: SelfCadence = {};
  if (s && typeof s === "object") for (const [m, c] of Object.entries(s)) out[m] = { ...emptyCadence(), ...(c ?? {}) };
  return out;
}

// ─────────────────────────────── suivi mensuel ───────────────────────────

export type MonthEntry = {
  month: string; // "AAAA-MM"
  cadence: Cadence; // cadence RÉELLE publiée
  erInsta: string;
  erTiktok: string;
  vuesMoy: string;
  faits: string; // faits marquants (texte libre)
  derive: boolean; // dérive éditoriale détectée ?
  deriveNote: string;
};
export const MONTHLY_KEY = "creatorMonthly"; // Record<norm(name), MonthEntry[]>
export const emptyMonth = (month: string): MonthEntry => ({ month, cadence: emptyCadence(), erInsta: "", erTiktok: "", vuesMoy: "", faits: "", derive: false, deriveNote: "" });
export const monthLabel = (m: string): string => {
  const [y, mo] = String(m).split("-").map(Number);
  if (!y || !mo) return m;
  const s = new Date(y, mo - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
export const currentMonth = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

// ───────────────────────── journal d'accompagnement ─────────────────────

export type ExchangeType = "appel" | "message" | "reunion";
export const EXCHANGE_META: Record<ExchangeType, { label: string }> = {
  appel: { label: "Appel" },
  message: { label: "Message" },
  reunion: { label: "Réunion" },
};
export type JournalEntry = {
  id: string;
  date: string; // ISO
  type: ExchangeType;
  resume: string;
  decisions: string;
  actions: string;
  prochainPoint: string; // ISO
};
export const JOURNAL_KEY = "creatorJournal"; // Record<norm(name), JournalEntry[]>

// ───────────────────────────────── alertes ───────────────────────────────

export type Trajectory = "bonne" | "surveiller" | "difficulte";
export const TRAJECTORY_META: Record<Trajectory, { label: string; dot: string }> = {
  bonne: { label: "Sur la bonne trajectoire", dot: "bg-ok" },
  surveiller: { label: "À surveiller", dot: "bg-wait" },
  difficulte: { label: "En difficulté", dot: "bg-wait" },
};

export type Alert = { kind: "sousperf" | "derive" | "renouvellement" | "conformite" | "silence" | "sanscollab" | "du"; label: string; level: "warn" | "danger" };

/**
 * Seuils des alertes de suivi (lot 1 « Suivi des créateurs », 23 déc. 2026). Proposés à Marc,
 * à changer ici : la fiche, le tableau du roster et la page Aujourd'hui lisent ces valeurs.
 */
export const SILENCE_JOURS = 30;
export const SANS_COLLAB_MOIS = 3;
export const DU_JOURS = 30;

/** Mois entiers écoulés entre deux jours AAAA-MM-JJ (du 10 août au 9 nov. : 2 ; au 10 nov. : 3). */
export function moisEntre(a: string | null | undefined, b: string | null | undefined): number | null {
  const lire = (s: string | null | undefined) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s ?? ""));
    return m ? { y: Number(m[1]), mo: Number(m[2]), d: Number(m[3]) } : null;
  };
  const da = lire(a);
  const db = lire(b);
  if (!da || !db) return null;
  return (db.y - da.y) * 12 + (db.mo - da.mo) - (db.d < da.d ? 1 : 0);
}

/** Jours entre deux jours AAAA-MM-JJ (b moins a) ; null si l'un des deux est illisible. */
export function joursEntre(a: string | null | undefined, b: string | null | undefined): number | null {
  const lire = (s: string | null | undefined) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s ?? ""));
    return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  };
  const da = lire(a);
  const db = lire(b);
  return da == null || db == null ? null : Math.round((db - da) / 86_400_000);
}

/** Alertes calculées pour un créateur, à partir de son profil + son dernier mois + échéances. */
export function computeAlerts(opts: {
  profile: EditorialProfile;
  lastMonth?: MonthEntry;
  /** Jours jusqu'au dernier jour de son contrat (0 : c'est aujourd'hui ; négatif : terminé ; null : aucun contrat). */
  deadlineInDays?: number | null;
  /** Jour local AAAA-MM-JJ (défaut : aujourd'hui). */
  today?: string;
  /** Son journal d'accompagnement (alerte « aucun échange noté »). */
  journal?: JournalEntry[];
  /** Ses collabs : combien en cours, et le jour (AAAA-MM-JJ) de la dernière ; absent tant qu'elles ne sont pas lues. */
  collabs?: { enCours: number; derniere: string | null };
  /**
   * Jour (AAAA-MM-JJ) où la marque a payé la plus ancienne facture dont sa part n'est pas
   * encore versée ; null ou absent : rien en attente, ou montants réservés aux fondateurs.
   */
  duDepuis?: string | null;
}): Alert[] {
  const out: Alert[] = [];
  const { profile, lastMonth, deadlineInDays } = opts;
  const today = opts.today ?? todayISO();
  // Sous-performance : cadence réelle du dernier mois < 70 % de la cadence recommandée.
  if (lastMonth) {
    const reco = cadenceTotal(profile.cadenceReco);
    const real = cadenceTotal(lastMonth.cadence);
    if (reco > 0 && real < reco * 0.7) out.push({ kind: "sousperf", label: `${real} contenu${real > 1 ? "s" : ""} sur ${reco} prévu${reco > 1 ? "s" : ""}`, level: "danger" });
    if (lastMonth.derive) out.push({ kind: "derive", label: "Dérive éditoriale détectée", level: "warn" });
  }
  // Renouvellement de deal qui approche (≤ 30 jours).
  if (deadlineInDays != null && deadlineInDays <= 30) {
    const label = deadlineInDays < 0 ? "Contrat terminé" : deadlineInDays === 0 ? "Contrat : dernier jour aujourd'hui" : `Renouvellement dans ${deadlineInDays} j`;
    out.push({ kind: "renouvellement", label, level: deadlineInDays <= 7 ? "danger" : "warn" });
  }
  // Conformité loi 2023-451 : à vérifier tant que le champ n'est pas marqué « ok ».
  const conf = norm(profile.conformite);
  if (profile.conformite && conf !== "ok" && conf !== "conforme" && conf !== "à jour" && conf !== "a jour") {
    out.push({ kind: "conformite", label: "Mentions « Publicité » à vérifier", level: "warn" });
  }
  // Plus d'échange noté au journal depuis plus de SILENCE_JOURS jours, et aucun point à venir.
  // Un journal jamais rempli ne dit rien : l'app ne sait pas si on s'est parlé.
  const silence = joursEntre(lastContact(opts.journal), today);
  if (silence != null && silence > SILENCE_JOURS && !nextPoint(opts.journal, today)) {
    out.push({ kind: "silence", label: `Aucun échange noté depuis ${silence} j`, level: "warn" });
  }
  // Aucune collab en cours, et la dernière date de SANS_COLLAB_MOIS mois ou plus. Jamais eu de
  // collab : le délai compte depuis son entrée dans l'agence (inconnue : pas d'alerte).
  if (opts.collabs && opts.collabs.enCours === 0) {
    const mois = moisEntre(opts.collabs.derniere ?? profile.dateEntree, today);
    if (mois != null && mois >= SANS_COLLAB_MOIS) out.push({ kind: "sanscollab", label: `Aucune collab depuis ${mois} mois`, level: "warn" });
  }
  // La marque a payé depuis plus de DU_JOURS jours et sa part n'est toujours pas versée.
  const attente = joursEntre(opts.duDepuis, today);
  if (attente != null && attente > DU_JOURS) out.push({ kind: "du", label: `Reversement en attente depuis ${attente} j`, level: "warn" });
  return out;
}

/** Statut de trajectoire global dérivé des alertes (le plus grave l'emporte). */
export function trajectoryOf(alerts: Alert[]): Trajectory {
  if (alerts.some((a) => a.level === "danger")) return "difficulte";
  if (alerts.length > 0) return "surveiller";
  return "bonne";
}

// ───────────────────── dérivés pour le tableau de bord ──────────────────

/** Dernier mois suivi (le plus récent). */
export function lastMonthOf(entries: MonthEntry[] | undefined): MonthEntry | undefined {
  if (!entries?.length) return undefined;
  return [...entries].sort((a, b) => b.month.localeCompare(a.month))[0];
}

/** Date du dernier échange noté (journal), ou null. */
export function lastContact(journal: JournalEntry[] | undefined): string | null {
  if (!journal?.length) return null;
  return [...journal].sort((a, b) => (b.date || "").localeCompare(a.date || ""))[0].date || null;
}

/**
 * Le point prévu au journal et pas encore tenu. Le point qui compte est celui fixé lors de
 * l'échange le plus récent qui en fixe un : un point déplacé ensuite ne relance plus sur son
 * ancienne date. Il est en attente quand sa date est aujourd'hui ou passée et qu'aucun échange
 * n'a été noté ce jour-là ou après. `retard` : jours écoulés depuis la date prévue (0 = c'est
 * aujourd'hui). Noter l'échange au journal, ou décaler la date, le fait disparaître.
 */
export function pointEnAttente(journal: JournalEntry[] | undefined, today: string = todayISO()): { date: string; retard: number } | null {
  const list = journal ?? [];
  const plan = list
    .filter((j) => /^\d{4}-\d{2}-\d{2}/.test(j.prochainPoint ?? ""))
    .sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.prochainPoint.localeCompare(a.prochainPoint))[0];
  const date = plan?.prochainPoint.slice(0, 10);
  if (!date || date > today) return null;
  if (list.some((j) => (j.date || "") >= date)) return null;
  return { date, retard: joursEntre(date, today) ?? 0 };
}

/** Prochaine date de « prochain point » à venir (>= aujourd'hui), ou null. */
export function nextPoint(journal: JournalEntry[] | undefined, today: string = todayISO()): string | null {
  // Jour LOCAL : en UTC, entre minuit et 2 h à Paris, le point d'hier passait pour « à venir ».
  const upcoming = (journal ?? []).map((j) => j.prochainPoint).filter((d) => d && d >= today).sort();
  return upcoming[0] ?? null;
}
