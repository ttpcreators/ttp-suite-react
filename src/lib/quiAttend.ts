/**
 * « Qui attend une réponse » (accueil, nouveauté du 18 décembre 2026) : les mails, DM Instagram
 * et WhatsApp dont le dernier message vient de l'autre, avec le temps d'attente.
 *
 * Logique pure (ni React ni Supabase) : les lectures sont dans src/components/qui-attend.tsx.
 *   • mails : fils de la boîte de réception (gmail-history) dont le dernier message est entrant,
 *     hors réponses auto, notifications, newsletters et expéditeurs « Pas à traiter » ;
 *   • DM : ig_threads dont le dernier message n'est pas de nous (last_from_me = false) ;
 *   • WhatsApp : liste envoyée par l'iMac au pouls d'Alfred (clé de blob `whatsappAttente`,
 *     nom de la discussion et heure seulement, jamais le texte ni le numéro).
 * Couleur du compteur (demande de Marc) : vert sous 2 h, orange sous 24 h, rouge au-delà.
 */

export type Canal = "mail" | "dm" | "whatsapp";
export type TonAttente = "ok" | "wait" | "late";

/** Au-delà, une conversation n'est plus « en attente » mais oubliée : elle sort du tableau. */
export const FENETRE_JOURS = 7;

export type MailAttente = {
  threadId: string;
  box: string;
  name: string;
  email: string;
  subject: string;
  ts: number;
  direction: "in" | "out";
  kind?: string;
  archived?: boolean;
};

export type DmAttente = { id: string; username: string | null; name: string | null; updated_at: string | null; last_from_me: boolean | null; hidden?: boolean | null };

export type WhatsAppAttente = { nom: string; depuis: string };

export type Attente = {
  /** Clé unique (canal:id). */
  id: string;
  canal: Canal;
  /** « Julie (Nova) » : la personne, puis la marque entre parenthèses quand on la connaît. */
  qui: string;
  /** Objet du mail ou rien. */
  sujet: string;
  depuis: number;
  /** Une réponse préparée par Alfred attend (brouillon de réponse ou proposition à valider). */
  prete: boolean;
  /** Pour ouvrir : fil Gmail (+ boîte), fil DM, ou rien (WhatsApp sans proposition). */
  ouvrir: { genre: "mail"; thread: string; box: string } | { genre: "dm"; id: string } | { genre: "agent" } | null;
};

const H = 3600_000;

/** Vert sous 2 h, orange sous 24 h, rouge au-delà. */
export function tonAttente(depuis: number, now: number): TonAttente {
  const d = now - depuis;
  if (d < 2 * H) return "ok";
  if (d < 24 * H) return "wait";
  return "late";
}

/** « 12 min », « 5 h », « 3 j » (règle des durées : `fmtAgoDays` au-delà d'un jour). */
export function dureeAttente(depuis: number, now: number): string {
  const ms = Math.max(0, now - depuis);
  if (ms < H) return `${Math.max(1, Math.floor(ms / 60_000))} min`;
  if (ms < 24 * H) return `${Math.floor(ms / H)} h`;
  const j = Math.floor(ms / (24 * H));
  if (j < 30) return `${j} j`;
  return `${Math.max(1, Math.round(j / 30))} mois`;
}

/** Nom lisible : prénom de l'expéditeur, sinon la partie avant l'@. */
function nomDe(name: string, email: string): string {
  const n = name.replace(/["<>]/g, "").trim();
  if (n && !n.includes("@")) return n;
  return email.split("@")[0] || email;
}

/** « Julie (Nova) », ou « Julie » si la marque est inconnue ou déjà dans le nom. */
export function quiAvecMarque(nom: string, marque: string | null | undefined): string {
  const m = (marque ?? "").trim();
  if (!m || nom.toLowerCase().includes(m.toLowerCase())) return nom;
  return `${nom} (${m})`;
}

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/^@/, "")
    .trim();

/** Une proposition d'Alfred vise-t-elle cette personne (cible « @compte », nom, marque) ? */
export function cibleVise(cible: string | null | undefined, ...noms: (string | null | undefined)[]): boolean {
  const c = norm(cible ?? "");
  if (!c) return false;
  return noms.some((n) => {
    const x = norm(n ?? "");
    return x.length >= 3 && (c === x || c.includes(x));
  });
}

export type Entrees = {
  now: number;
  mails: MailAttente[];
  /** L'expéditeur est-il marqué « Pas à traiter » (réglages des mails) ? */
  ignore?: (email: string) => boolean;
  /** Marque d'une adresse (fiches contact). */
  marqueDe?: (email: string) => string | null;
  /** Fils Gmail qui ont une réponse préparée par Claude (mail_reply_drafts non utilisée). */
  reponsesPretes?: ReadonlySet<string>;
  dms: DmAttente[];
  whatsapp: WhatsAppAttente[];
  /** Propositions d'Alfred encore à valider (type instagram / whatsapp), avec leur cible. */
  propositions?: { type: string; cible: string | null }[];
};

/** Tout ce qui attend une réponse, du plus ancien au plus récent (le rouge d'abord). */
export function quiAttend(e: Entrees): Attente[] {
  const limite = e.now - FENETRE_JOURS * 24 * H;
  const props = e.propositions ?? [];
  const out: Attente[] = [];

  for (const t of e.mails) {
    if (t.direction === "out" || t.kind || t.archived) continue;
    if (!Number.isFinite(t.ts) || t.ts < limite) continue;
    if (e.ignore?.(t.email)) continue;
    out.push({
      id: `mail:${t.box}:${t.threadId}`,
      canal: "mail",
      qui: quiAvecMarque(nomDe(t.name, t.email), e.marqueDe?.(t.email.toLowerCase())),
      sujet: t.subject.trim(),
      depuis: t.ts,
      prete: e.reponsesPretes?.has(t.threadId) ?? false,
      ouvrir: { genre: "mail", thread: t.threadId, box: t.box },
    });
  }

  for (const d of e.dms) {
    if (d.last_from_me !== false || d.hidden) continue;
    const ts = Date.parse(d.updated_at ?? "");
    if (!Number.isFinite(ts) || ts < limite) continue;
    const nom = (d.name ?? "").trim() || (d.username ? `@${d.username}` : "Instagram");
    out.push({
      id: `dm:${d.id}`,
      canal: "dm",
      qui: nom,
      sujet: d.username ? `@${d.username}` : "",
      depuis: ts,
      prete: props.some((p) => p.type === "instagram" && cibleVise(p.cible, d.username, d.name)),
      ouvrir: { genre: "dm", id: d.id },
    });
  }

  const vus = new Set<string>();
  for (const w of e.whatsapp) {
    const nom = (w.nom ?? "").trim();
    const ts = Date.parse(w.depuis ?? "");
    if (!nom || !Number.isFinite(ts) || ts < limite || vus.has(norm(nom))) continue;
    vus.add(norm(nom));
    const prete = props.some((p) => p.type === "whatsapp" && cibleVise(p.cible, nom));
    out.push({ id: `wa:${norm(nom)}`, canal: "whatsapp", qui: nom, sujet: "", depuis: ts, prete, ouvrir: prete ? { genre: "agent" } : null });
  }

  return out.sort((a, b) => a.depuis - b.depuis);
}

/** Lecture prudente de la clé de blob `whatsappAttente` ({ maj, discussions: [{ nom, depuis }] }). */
export function lireWhatsAppAttente(v: unknown): { maj: string | null; discussions: WhatsAppAttente[] } {
  const o = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const liste = Array.isArray(o.discussions) ? o.discussions : [];
  const discussions: WhatsAppAttente[] = [];
  for (const x of liste.slice(0, 100)) {
    const r = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
    const nom = typeof r.nom === "string" ? r.nom.trim().slice(0, 80) : "";
    const depuis = typeof r.depuis === "string" ? r.depuis : "";
    if (nom && Number.isFinite(Date.parse(depuis))) discussions.push({ nom, depuis });
  }
  return { maj: typeof o.maj === "string" ? o.maj : null, discussions };
}
