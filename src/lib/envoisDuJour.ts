/**
 * « Envois du jour » (accueil, fondateurs ; nouveauté du 18 décembre 2026) : pour chaque mail
 * validé aujourd'hui (proposition brouillon_mail d'un agent, ou ligne de la file d'envoi), son
 * vrai état : « Parti à 12 h 03 » quand il est retrouvé dans Gmail, sinon « Validé, pas encore
 * parti » (rouge).
 *
 * L'id d'un brouillon change quand il part (constaté le 18/12 : ni l'id Gmail ni le Message-ID
 * du brouillon ne se retrouvent sur le mail envoyé). Le lien se fait donc par le journal des
 * envois (email_activity, écrit par ttp-mcp juste après Gmail) : même boîte, même destinataire,
 * dans les minutes qui suivent la validation. Puis l'app ouvre le fil dans Gmail (gmail-thread)
 * pour vérifier que ce message y est vraiment, et pas en brouillon.
 * Logique pure : les lectures sont dans src/components/envois-du-jour.tsx.
 */

export type ActionValidee = {
  id: string;
  statut: string;
  valide_le: string | null;
  traite_le: string | null;
  cible: string | null;
  contexte: string | null;
  outil: { arguments?: { boite?: unknown } } | null;
};

export type LigneFile = {
  id: string;
  statut: string;
  boite: string;
  destinataires: string[] | string | null;
  objet: string | null;
  prevu_a: string | null;
  envoye_at: string | null;
  valide_le?: string | null;
  erreur?: string | null;
};

export type EnvoiNote = {
  created_at: string;
  box: string | null;
  contact_email: string | null;
  gmail_message_id: string | null;
  thread_id: string | null;
  subject: string | null;
  source: string | null;
};

export type EtatEnvoi = "parti" | "pas_parti" | "programme" | "echec";

export type Envoi = {
  id: string;
  /** Destinataire (première adresse). */
  a: string;
  objet: string;
  box: string;
  etat: EtatEnvoi;
  /** Heure d'envoi notée (parti) ou prévue (programmé). */
  at: string | null;
  /** Ce qu'il faut ouvrir dans Gmail pour vérifier (parti seulement). */
  gmail: { thread: string; message: string } | null;
  erreur?: string | null;
};

const ADRESSE = /[^@\s<>"',;:]+@[^@\s<>"',;:]+\.[a-z]{2,}/gi;

/** Adresses citées (« À : a@x.fr, b@y.fr »), en minuscules. */
export function adressesDe(v: unknown): string[] {
  const txt = Array.isArray(v) ? v.join(",") : String(v ?? "");
  return [...new Set((txt.match(ADRESSE) ?? []).map((x) => x.toLowerCase()))];
}

/** Début du jour à Paris (UTC ISO), pour « aujourd'hui ». */
export function debutDuJourParis(now: Date): string {
  const jour = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(now);
  // Décalage de Paris à midi ce jour-là (heure d'hiver ou d'été).
  const midi = new Date(`${jour}T12:00:00Z`);
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hour12: false }).format(midi));
  const decalage = h - 12;
  return new Date(Date.parse(`${jour}T00:00:00Z`) - decalage * 3600_000).toISOString();
}

const MIN = 60_000;
/** Un mail noté parti jusqu'à 30 min après le traitement de la validation lui est rattaché. */
const APRES = 30 * MIN;

function rattacher(notes: EnvoiNote[], pris: Set<string>, box: string, a: string[], debut: number, fin: number, sources?: string[]): EnvoiNote | null {
  let mieux: EnvoiNote | null = null;
  for (const n of notes) {
    const id = n.gmail_message_id ?? "";
    if (!id || pris.has(id)) continue;
    if ((n.box ?? "").toLowerCase() !== box.toLowerCase()) continue;
    if (sources && !sources.includes(n.source ?? "")) continue;
    if (a.length && !a.includes((n.contact_email ?? "").toLowerCase())) continue;
    const t = Date.parse(n.created_at);
    if (!Number.isFinite(t) || t < debut || t > fin) continue;
    if (!mieux || Math.abs(t - debut) < Math.abs(Date.parse(mieux.created_at) - debut)) mieux = n;
  }
  if (mieux?.gmail_message_id) pris.add(mieux.gmail_message_id);
  return mieux;
}

export function envoisDuJour(e: { actions: ActionValidee[]; file: LigneFile[]; notes: EnvoiNote[]; now: number }): Envoi[] {
  const pris = new Set<string>();
  const out: Envoi[] = [];

  for (const x of e.actions) {
    const box = String(x.outil?.arguments?.boite ?? "").trim() || "partnerships";
    const a = adressesDe(x.cible);
    const valide = Date.parse(x.valide_le ?? "");
    const traite = Date.parse(x.traite_le ?? "");
    const debut = (Number.isFinite(valide) ? valide : Number.isFinite(traite) ? traite : e.now) - MIN;
    const fin = (Number.isFinite(traite) ? traite : e.now) + APRES;
    const n = rattacher(e.notes, pris, box, a, debut, fin, ["claude", "claude-file"]);
    out.push({
      id: `action:${x.id}`,
      a: a[0] ?? (x.cible ?? "").replace(/^À\s*:\s*/i, ""),
      objet: n?.subject ?? (x.contexte ?? "").slice(0, 80),
      box,
      etat: n ? "parti" : "pas_parti",
      at: n?.created_at ?? null,
      gmail: n?.thread_id && n.gmail_message_id ? { thread: n.thread_id, message: n.gmail_message_id } : null,
    });
  }

  for (const f of e.file) {
    if (f.statut === "annule") continue;
    const a = adressesDe(f.destinataires);
    const base = { id: `file:${f.id}`, a: a[0] ?? "", objet: (f.objet ?? "").trim(), box: f.boite };
    if (f.statut === "envoye") {
      const t = Date.parse(f.envoye_at ?? "");
      const n = Number.isFinite(t) ? rattacher(e.notes, pris, f.boite, a, t - 5 * MIN, t + 5 * MIN, ["claude-file"]) : null;
      out.push({ ...base, etat: n ? "parti" : "pas_parti", at: n?.created_at ?? f.envoye_at, gmail: n?.thread_id && n.gmail_message_id ? { thread: n.thread_id, message: n.gmail_message_id } : null });
    } else if (f.statut === "echec") {
      out.push({ ...base, etat: "echec", at: null, gmail: null, erreur: f.erreur ?? null });
    } else {
      const prevu = Date.parse(f.prevu_a ?? "");
      // Encore à venir : programmé ; l'heure prévue est passée depuis 15 min : pas parti.
      const enRetard = Number.isFinite(prevu) && prevu < e.now - 15 * MIN;
      out.push({ ...base, etat: enRetard ? "pas_parti" : "programme", at: f.prevu_a, gmail: null });
    }
  }

  const rang: Record<EtatEnvoi, number> = { pas_parti: 0, echec: 1, programme: 2, parti: 3 };
  return out.sort((x, y) => rang[x.etat] - rang[y.etat] || String(y.at ?? "").localeCompare(String(x.at ?? "")));
}

/** Gmail ne garde que les boîtes de l'agence ici (gmail-thread lit partnerships et talent). */
export const BOITES_VERIFIABLES = ["partnerships", "talent"];

/** Le message est-il dans le fil, envoyé (pas en brouillon) ? Renvoie son heure. */
export function retrouveDansFil(messages: { id?: string; ts?: number; draft?: boolean }[], message: string): number | null {
  const m = messages.find((x) => x.id === message && !x.draft);
  return m ? (typeof m.ts === "number" ? m.ts : 0) : null;
}

/** « 12 h 03 » (heure de Paris). */
export function heure(v: string | number | null): string {
  if (v == null) return "";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "";
  const [h, m] = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hour12: false }).format(d).split(":");
  return `${Number(h)} h ${m}`;
}
