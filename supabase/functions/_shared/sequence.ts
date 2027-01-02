// ============================================================================
// _shared/sequence.ts : la séquence de prospection suivie sur chaque fiche contact
// (liste de Gianni « MCP TTP : ce qu'il manque pour automatiser la prospection », 20/11/2026,
// points 1, 2 et 7 ; étapes de la stratégie).
// ----------------------------------------------------------------------------
// Colonnes `contacts.sequence` et `contacts.email_check` (jsonb, SQL 2026-11-20-sequences-contacts).
//   Depuis le 25/11/2026 (décision de Gianni, après le premier lot) : 100 % mail,
//   J0 premier mail · J+5 relance (nouvel angle) · J+12 dernière relance. Chaque relance est
//   écrite à la main par Claude, personnalisée, dans le même fil. Pas d'étape LinkedIn,
//   Instagram ni WhatsApp (on n'automatise pas ces réseaux).
//   Les anciennes étapes (J+1, J+3, J+10, J+20) restent reconnues pour les séquences déjà en base.
// La première réponse arrête la séquence ; un rebond aussi.
// Règles PURES, testées par sequence.test.ts.
// ============================================================================

import { adresseDe, estRobot } from "./mailRecu.ts";
import { couper } from "./texteSur.ts";

export type SeqCanal = "email" | "linkedin" | "instagram" | "whatsapp";
export type EtapeDef = { etape: string; jour: number; canal: SeqCanal; quoi: string };

export const ETAPES: EtapeDef[] = [
  { etape: "J0", jour: 0, canal: "email", quoi: "mail : un créateur, une idée, une date, une preuve, une question" },
  { etape: "J+1", jour: 1, canal: "linkedin", quoi: "invitation LinkedIn sans pitch" },
  { etape: "J+3", jour: 3, canal: "instagram", quoi: "réaction à une story, puis DM court" },
  { etape: "J+5", jour: 5, canal: "email", quoi: "mail avec un nouvel angle (exemple de contenu ou résultat)" },
  { etape: "J+10", jour: 10, canal: "linkedin", quoi: "message court LinkedIn, ou WhatsApp (vocal) si on a le numéro" },
  { etape: "J+12", jour: 12, canal: "email", quoi: "dernière relance, courte et sympathique, sans insister" },
  { etape: "J+20", jour: 20, canal: "email", quoi: "mail de clôture, puis reprise au prochain temps fort" },
];

/** Les étapes suivies aujourd'hui : 100 % mail (décision de Gianni du 25/11/2026). */
export const ETAPES_MAIL = ["J0", "J+5", "J+12"];

export type Reponse = "aucune" | "a_repondu" | "positive" | "negative";
export type Sequence = {
  debut: string; // AAAA-MM-JJ du J0
  faites: string[]; // étapes faites (« J0 », « J+1 »…)
  etape: string | null; // prochaine étape à faire, null = finie ou arrêtée
  canal: SeqCanal | null;
  prochaine: string | null; // AAAA-MM-JJ
  reponse: Reponse;
  statut: "en_cours" | "arretee" | "finie";
  raison?: string;
  createur?: string;
  maj: string;
};

export type EmailCheck = { statut: "ok" | "erreur"; raison: string; le: string };
export type ContactCanaux = { linkedin?: unknown; instagram?: unknown; ig?: unknown; phone?: unknown };

function addDays(iso: string, n: number): string {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Les étapes de la séquence : 100 % mail, quels que soient les réseaux du contact. */
export function etapesPour(_c: ContactCanaux): EtapeDef[] {
  return ETAPES.filter((e) => ETAPES_MAIL.includes(e.etape));
}

/** Séquence lue en base (tolérante), ou null. */
export function lireSequence(v: unknown): Sequence | null {
  if (!v || typeof v !== "object") return null;
  const s = v as Record<string, unknown>;
  if (typeof s.debut !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s.debut)) return null;
  return {
    debut: s.debut,
    faites: Array.isArray(s.faites) ? s.faites.map(String) : [],
    etape: typeof s.etape === "string" ? s.etape : null,
    canal: (["email", "linkedin", "instagram", "whatsapp"].includes(String(s.canal)) ? s.canal : null) as SeqCanal | null,
    prochaine: typeof s.prochaine === "string" ? s.prochaine : null,
    reponse: (["aucune", "a_repondu", "positive", "negative"].includes(String(s.reponse)) ? s.reponse : "aucune") as Reponse,
    statut: (["en_cours", "arretee", "finie"].includes(String(s.statut)) ? s.statut : "en_cours") as Sequence["statut"],
    ...(typeof s.raison === "string" ? { raison: s.raison } : {}),
    ...(typeof s.createur === "string" && s.createur ? { createur: s.createur } : {}),
    maj: typeof s.maj === "string" ? s.maj : "",
  };
}

/** Pose la prochaine étape après `faites`. */
function suite(base: Omit<Sequence, "etape" | "canal" | "prochaine" | "statut">, c: ContactCanaux, now: Date): Sequence {
  const reste = etapesPour(c).filter((e) => !base.faites.includes(e.etape));
  const n = reste[0];
  return n
    ? { ...base, etape: n.etape, canal: n.canal, prochaine: addDays(base.debut, n.jour), statut: "en_cours", maj: now.toISOString() }
    : { ...base, etape: null, canal: null, prochaine: null, statut: "finie", maj: now.toISOString() };
}

/** Démarre la séquence : le J0 (premier mail) est fait aujourd'hui. */
export function demarrerSequence(c: ContactCanaux, jour: string, now: Date, createur?: string): Sequence {
  return suite({ debut: jour, faites: ["J0"], reponse: "aucune", maj: "", ...(createur ? { createur } : {}) }, c, now);
}

/**
 * Une étape est faite. Sans `etape`, c'est la prochaine prévue. Une séquence arrêtée ou finie
 * ne bouge pas (null).
 */
export function etapeFaite(s: Sequence, c: ContactCanaux, now: Date, etape?: string): Sequence | null {
  if (s.statut !== "en_cours") return null;
  const e = etape || s.etape;
  if (!e || !ETAPES.some((x) => x.etape === e)) return null;
  const faites = s.faites.includes(e) ? s.faites : [...s.faites, e];
  return suite({ debut: s.debut, faites, reponse: s.reponse, maj: s.maj, ...(s.raison ? { raison: s.raison } : {}), ...(s.createur ? { createur: s.createur } : {}) }, c, now);
}

/** Envoi d'un mail à ce contact : avance si la prochaine étape est un mail. */
export function apresMail(s: Sequence, c: ContactCanaux, now: Date): Sequence | null {
  return s.statut === "en_cours" && s.canal === "email" ? etapeFaite(s, c, now) : null;
}

// ── Mail vu après coup (relève des mails envoyés : gmail-reconcile) ─────────

/** Une relance partie jusqu'à 2 jours avant sa date compte pour son étape (week-end, jour férié). */
export const AVANCE_JOURS = 2;
/** Séquence écrite moins de 10 minutes avant le mail : déjà à jour (écart d'horloge avec Gmail). */
export const MARGE_MAJ_MS = 10 * 60_000;
/**
 * Après une relance faite (J+5), un mail parti moins de 2 jours après (« PS : voici le media kit »,
 * autre sujet) n'est pas la relance suivante, même quand la J+5 est partie en retard et que la
 * date de la J+12 est proche ou passée.
 */
export const ECART_MIN_JOURS = 2;

/** Jour de Paris (AAAA-MM-JJ) d'un instant : les dates de la séquence sont des jours de Paris. */
export function jourParis(ms: number): string {
  return new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
}

/**
 * Un mail ENVOYÉ à ce contact, vu après coup (relève gmail-reconcile, ou mail noté au journal de
 * la fiche), compte-t-il pour la prochaine étape ? Oui seulement si :
 *   - la séquence est en cours et attend un mail ;
 *   - elle n'a pas été écrite depuis ce mail (`maj`) : sinon Alfred (suiviApresEnvoi de
 *     ttp-mcp/prospection.ts, qui écrit `maj` juste après l'envoi), la file d'envoi, le bouton
 *     « Fait » de l'app ou un passage précédent de la relève l'ont déjà fait avancer, et on ne
 *     double pas ;
 *   - le mail part au plus AVANCE_JOURS avant la date prévue : un mail plus ancien (le premier
 *     mail lui-même, un échange sans rapport) n'est pas la relance ;
 *   - quand la dernière étape faite est une relance par mail (pas le seul premier mail, que la
 *     date prévue suffit à écarter), le mail part au moins ECART_MIN_JOURS jours de Paris après
 *     le mail qui a fait cette relance (repereEcart, d'après `journal`, les mails du journal de
 *     la fiche donnés par mailsDuJournal ; sans journal, `maj`).
 */
export function mailCompte(s: Sequence, mailMs: number, journal: readonly number[] = []): boolean {
  if (s.statut !== "en_cours" || s.canal !== "email" || !s.prochaine || !Number.isFinite(mailMs)) return false;
  const jour = jourParis(mailMs);
  const maj = Date.parse(s.maj);
  if (Number.isFinite(maj)) {
    if (maj >= mailMs - MARGE_MAJ_MS) return false;
    const derniere = ETAPES.find((e) => e.etape === s.faites[s.faites.length - 1]);
    const relanceFaite = !!derniere && derniere.etape !== "J0" && derniere.canal === "email";
    if (relanceFaite && jour < addDays(jourParis(repereEcart(s, derniere, maj, journal)), ECART_MIN_JOURS)) return false;
  }
  return jour >= addDays(s.prochaine, -AVANCE_JOURS);
}

/**
 * D'où se mesure l'écart de ECART_MIN_JOURS : le mail qui a fait la dernière relance, pas
 * forcément `maj`. `maj` vaut l'heure de ce mail quand la relève avance (apresMailVu) ou juste
 * après l'envoi (Alfred), mais l'heure du CLIC quand sequence_contact etape_faite avance une
 * relance notée en retard (« Fait » de l'app, lui, la date du mail noté) : mesuré depuis le clic,
 * l'écart écarterait la vraie relance suivante (J+5 partie le 30/11, « Fait » le 1/12, J+12
 * le 2/12 : jamais comptée). Repère : le dernier mail du journal parti au plus tôt AVANCE_JOURS
 * avant la date prévue de cette relance et au plus tard à `maj` (marge d'horloge MARGE_MAJ_MS),
 * jamais après `maj` ; sans un tel mail, `maj` (règle d'avant).
 */
function repereEcart(s: Sequence, derniere: EtapeDef, maj: number, journal: readonly number[]): number {
  const depuis = addDays(addDays(s.debut, derniere.jour), -AVANCE_JOURS);
  let repere: number | null = null;
  for (const ms of journal) {
    if (ms <= maj + MARGE_MAJ_MS && jourParis(ms) >= depuis && (repere === null || ms > repere)) repere = ms;
  }
  return repere === null ? maj : Math.min(repere, maj);
}

/**
 * Avance la séquence pour un mail vu après coup, ou null (rien à faire). L'heure du mail devient
 * `maj` : relire le même mail (rejeu de la relève) ne fait plus rien. `journal` : mailCompte.
 */
export function apresMailVu(s: Sequence, c: ContactCanaux, mailMs: number, journal: readonly number[] = []): Sequence | null {
  return mailCompte(s, mailMs, journal) ? apresMail(s, c, new Date(mailMs)) : null;
}

/**
 * Instants (ms, du plus ancien au plus récent) des mails ENVOYÉS notés au journal d'une fiche
 * (`contacts.touches`) : canal email, pas une réponse reçue, contact en destinataire direct.
 * Toutes les sources comptent pareil : touche « gm<id> » de la relève ou de l'app à l'envoi,
 * échange noté à la main (fiche Contacts, outil noter_echange_contact), touche d'Alfred. Seule
 * exception : `cc: true`, posé par la relève quand le contact n'était qu'en copie.
 * C'est LA règle commune de la relève (avancerParJournal) et de l'app (« Envoyé » dans
 * Séquences du jour, src/lib/sequencesDuJour.ts) : un mail que l'app montre parti fait avancer
 * la séquence au passage suivant de la relève.
 */
export function mailsDuJournal(touches: unknown): number[] {
  if (!Array.isArray(touches)) return [];
  const out: number[] = [];
  for (const t of touches) {
    if (!t || typeof t !== "object") continue;
    const o = t as Record<string, unknown>;
    if (o.canal !== "email" || o.kind === "reponse" || o.cc === true || typeof o.date !== "string") continue;
    const ms = Date.parse(o.date);
    if (Number.isFinite(ms)) out.push(ms);
  }
  return out.sort((a, b) => a - b);
}

/**
 * La séquence avancée d'après le journal de la fiche (mailsDuJournal, du plus ancien au plus
 * récent, règle apresMailVu), ou null si rien ne change. Rejouable à chaque passage de la
 * relève : un mail déjà pris en compte est plus ancien que `maj` et ne compte plus. L'écart après
 * une relance se mesure depuis le mail qui l'a faite (repereEcart), même avancée par un clic.
 */
export function avancerParJournal(s: Sequence, touches: unknown): Sequence | null {
  const mails = mailsDuJournal(touches);
  let cur = s;
  for (const ms of mails) cur = apresMailVu(cur, {}, ms, mails) ?? cur;
  return cur === s ? null : cur;
}

/** Arrêt (réponse, rebond, demande de retrait, ou à la main). */
export function arreter(s: Sequence, raison: string, now: Date, reponse?: Reponse): Sequence {
  return { ...s, etape: null, canal: null, prochaine: null, statut: "arretee", raison, reponse: reponse ?? s.reponse, maj: now.toISOString() };
}

/** À relancer : séquence en cours, prochaine date passée ou aujourd'hui, filtres facultatifs. */
export function aRelancer<T extends { sequence?: unknown; email_check?: unknown }>(
  rows: readonly T[],
  jusqua: string,
  f: { canal?: string; etape?: string } = {},
): (T & { seq: Sequence })[] {
  return rows
    .map((r) => ({ ...r, seq: lireSequence(r.sequence) }))
    .filter((r): r is T & { seq: Sequence } => !!r.seq && r.seq.statut === "en_cours" && !!r.seq.prochaine && r.seq.prochaine <= jusqua)
    .filter((r) => !(f.canal && r.seq.canal !== f.canal) && !(f.etape && r.seq.etape !== f.etape))
    .filter((r) => !(r.seq.canal === "email" && lireEmailCheck(r.email_check)?.statut === "erreur"))
    .sort((a, b) => (a.seq.prochaine! < b.seq.prochaine! ? -1 : a.seq.prochaine! > b.seq.prochaine! ? 1 : 0));
}

export function lireEmailCheck(v: unknown): EmailCheck | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  return o.statut === "ok" || o.statut === "erreur" ? { statut: o.statut, raison: String(o.raison ?? ""), le: String(o.le ?? "") } : null;
}

// ── Mails reçus : réponse, réponse automatique, rebond ──────────────────────

/** Réponse automatique (absence, accusé de réception) : n'arrête pas la séquence. */
export function estReponseAuto(subject: string, from = "", snippet = ""): boolean {
  return /absence|absent|out of (the )?office|automatic reply|auto(matic)?[- ]?reply|r[ée]ponse automatique|accus[ée] de r[ée]ception|autoreply|en cong[ée]s?/i.test(subject) ||
    // Les répondeurs d'ailleurs (26 décembre 2026 : un « Automatisch antwoord » classé « intéressé »).
    /automatis(ch|che) (antwoord|antwort|reactie)|afwezig|abwesenheit|respuesta autom[áa]tica|risposta automatica|resposta autom[áa]tica|fuera de (la )?oficina|fuori (sede|ufficio)/i.test(subject) ||
    // Objet réécrit par un répondeur (« Merci pour votre message ! Re: … », Anatae le 25/11).
    /^\s*(merci pour (votre|ton) (message|mail|demande|e-?mail)|thank you for (your|contacting)|auto\s*:)|\booo\b/i.test(subject) ||
    // Les accusés de réception d'un service client (vus la semaine du 26 décembre 2026).
    /\bcurrently ooo\b|confirmons (la )?bonne r[ée]ception de votre|r[ée]ponse au-dessus de cette ligne|\bservice\b.{0,40} a bien re[çc]u votre (demande|message|mail|e-?mail)|votre (demande|message|mail|e-?mail)\b.{0,90} a (bien )?[ée]t[ée] (re[çc]ue?|rouverte?)\b|votre (demande|message|mail|e-?mail) a bien [ée]t[ée] transmise? au (service|d[ée]partement)/i.test(snippet) ||
    /nous avons bien (pris en compte|re[çc]u) votre (demande|message|mail|e-?mail)|we (have )?received your (message|email|request)|this is an automated|(message|mail|r[ée]ponse) (g[ée]n[ée]r[ée]e? automatiquement|automatique)|votre (demande|message|mail|e-?mail) a bien [ée]t[ée] (re[çc]ue?|prise? en compte|enregistr[ée]e?)|merci de ne pas r[ée]pondre/i.test(snippet) ||
    /no-?reply|do-?not-?reply/i.test(from);
}

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

/**
 * Mention d'un simple retard propre à l'avis (« Delivery Status Notification (Delay) »,
 * « Delivery delayed », « Remise différée ») : le serveur réessaie encore, ce n'est pas un rebond.
 * Jamais testée seule sur tout l'objet : Outlook et Exchange recopient l'objet d'origine
 * (« Non remis : Retard de livraison », « Undeliverable: Sorry for the delay » sont de vrais rebonds).
 */
const RETARD = /\(delay\)|delivery (has been |is )?delayed|avis de retard|remise (diff[ée]r[ée]e|retard[ée]e)/i;
const ECHEC_NET = /undeliver|non remis|failure|[ée]chec/i;

/**
 * Adresse en échec d'un rebond (mailer-daemon, postmaster), ou null. `failed` : en-tête
 * X-Failed-Recipients ; sinon la première adresse du résumé qui n'est pas celle du robot
 * ni de l'agence. Un simple retard (RETARD, sans mot d'échec dans l'objet) n'est pas un rebond.
 * Le robot se reconnaît à l'adresse réelle de l'expéditeur (_shared/mailRecu.ts), jamais au nom
 * affiché. Le format de l'avis (vrai avis de non-remise) est vérifié avant, par la relève.
 */
export function adresseEnRebond(m: { from: string; subject: string; snippet: string; failed?: string }, domaineAgence: string): string | null {
  const robot = estRobot(adresseDe(m.from));
  const echec = /delivery status notification|undeliver|non remis|not delivered|delivery (has )?failed|address not found|adresse introuvable|could not be delivered|message bloqu|returned mail|échec de (la )?remise/i.test(m.subject);
  if (!robot || !echec || (RETARD.test(m.subject) && !ECHEC_NET.test(m.subject))) return null;
  const cands = [...(m.failed ?? "").matchAll(EMAIL_RE), ...m.snippet.matchAll(EMAIL_RE)].map((x) => x[0].toLowerCase());
  return cands.find((a) => !/mailer-daemon|postmaster|googlemail\.com$/.test(a) && !a.endsWith("@" + domaineAgence.toLowerCase())) ?? null;
}

/** Texte de la tâche « Visio » et de sa fiche, quand un contact en séquence répond. */
export function tacheVisio(c: { brand?: unknown; person?: unknown; email?: unknown; touches?: unknown }, s: Sequence, m: { subject: string; snippet: string }): { text: string; descr: string } {
  const marque = String(c.brand ?? "").trim() || String(c.email ?? "");
  const hist = (Array.isArray(c.touches) ? (c.touches as Record<string, unknown>[]) : [])
    .slice(0, 6)
    .map((t) => `- ${String(t.date ?? "").slice(0, 10)} · ${t.canal ?? ""} · ${t.kind ?? ""}${t.note ? ` · ${couper(String(t.note), 120)}` : ""}`);
  // Textes coupés sans casser d'emoji (couper) : la tâche serait refusée par la base.
  return {
    text: `Visio : ${couper(marque, 80)}`,
    descr: [
      `${marque} a répondu à la prospection (séquence commencée le ${s.debut}, étapes faites : ${s.faites.join(", ") || "—"}).`,
      `Contact : ${String(c.person ?? "").trim() || "—"} · ${String(c.email ?? "")}`,
      s.createur ? `Créateur proposé : ${s.createur}` : "",
      `Sa réponse : « ${couper(m.subject, 140)} » ${couper(m.snippet, 280)}`,
      hist.length ? `Historique :\n${hist.join("\n")}` : "",
      "Si c'est un non : noter la réponse négative (sequence_contact), puis supprimer cette tâche. Sinon : le deal (ouvrir_deal), puis sa page de vente. On ne lui demande pas son budget. Gifting ou affiliation seule : un pack payé ou de l'UGC, pas de visio.",
    ].filter(Boolean).join("\n"),
  };
}
