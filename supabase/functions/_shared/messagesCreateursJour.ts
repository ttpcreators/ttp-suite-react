// ============================================================================
// _shared/messagesCreateursJour.ts : les messages WhatsApp à préparer aujourd'hui, créateur par
// créateur (demande de Marc, 9 décembre 2026, suite de la PR 440 « le talent management sur
// WhatsApp »). Alfred calculait lui même les J-2, J, J+2 et J+7 à partir de planning, collabs,
// factures et reversements, avec un risque d'erreur de date : ce module fait ce calcul une fois,
// à l'heure de Paris, et l'outil `messages_createurs_du_jour` de ttp-mcp le sert en un appel.
//   - rappels : publications prévues dans 2 jours (« rappel J-2 ») et aujourd'hui (« rappel J »),
//     lues dans le Planning (events) ;
//   - contenus à rendre (échéance du brief : J-3, J-1, J), rien de déposé, seulement pour un
//     créateur sans notifications : les autres ont déjà le rappel de l'app ;
//   - captures de stats : publications d'il y a 2 jours (« stats 48 h ») et 7 jours
//     (« stats 7 j »), lues dans le Planning et dans l'étape « Publication » des collabs ;
//   - argent : factures passées « payée » depuis le dernier passage (« argent marque », avec la
//     part du créateur calculée par _shared/reversements.ts) et versements notés depuis
//     (« argent virement ») ;
//   - collabs à l'étape « Publication » ou plus, sans bilan enregistré (« sans bilan »).
// Le module dit QUOI préparer ; ce qui est déjà préparé ou envoyé se vérifie toujours dans
// etat/suivi.md et la discussion WhatsApp (fiches/talents.md). Logique PURE, testée par
// messagesCreateursJour.test.ts. Aucune vraie donnée dans les tests (dépôt public).
// ============================================================================

import { datePublication } from "./publication.ts";

export type MType = "contenu à rendre" | "rappel J" | "rappel J-2" | "stats 48 h" | "stats 7 j" | "argent marque" | "argent virement" | "sans bilan";
/** Ordre d'urgence dans le message d'un créateur (le plus urgent d'abord). */
export const ORDRE: MType[] = ["contenu à rendre", "rappel J", "rappel J-2", "stats 48 h", "argent virement", "argent marque", "stats 7 j", "sans bilan"];

export type MEvent = { id?: unknown; date?: unknown; time?: unknown; title?: unknown; type?: unknown; who?: unknown; deleted?: unknown };
export type MCollab = { id?: unknown; brand?: unknown; creator?: unknown; step?: unknown; status?: unknown; publication_le?: unknown };
export type MEtape = { collab_id?: unknown; step?: unknown; reached_at?: unknown };
/** Une facture payée, avec la part du créateur (ligne de reversementRows). */
export type MPaiement = { creator: string; id: string; brand: string; ref: string; paidAt: unknown; part: number; collabId: string | null };
/** Un versement noté dans Reversements (blob creatorPayouts). */
export type MVersement = { creator: string; id?: unknown; date?: unknown; amount?: unknown; note?: unknown };
export type MBilan = { brand?: unknown; creator?: unknown };

export type MItem = { type: MType; texte: string; collabId: string | null; ref: string | null };
export type MCreateur = { createur: string; items: MItem[] };

const plie = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const str = (v: unknown) => String(v ?? "").trim();

/** Jour de Paris « AAAA-MM-JJ » d'un instant (horodatage ISO ou Date). Date seule : inchangée. */
export function jourParis(v: unknown): string | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : fmt(v);
  const s = String(v ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (!/^\d{4}-\d{2}-\d{2}T/.test(s)) {
    const m = /^(\d{4}-\d{2}-\d{2})/.exec(s);
    return m ? m[1] : null;
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : fmt(d);
}
const fmt = (d: Date) => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

/** « AAAA-MM-JJ » + n jours (calendrier, sans heure : pas de piège d'heure d'été). */
export function plusJours(jour: string, n: number): string {
  const [a, m, j] = jour.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, j + n)).toISOString().slice(0, 10);
}

const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
/** « jeudi 15 janv. » */
export function jourLong(jour: string): string {
  const [a, m, j] = jour.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1, j));
  return `${JOURS[d.getUTCDay()]} ${j} ${MOIS[m - 1]}`;
}

// Un rendez-vous du Planning qui est une PUBLICATION (pas un tournage, un call ou une preview).
const PUBLI = /(?<![\p{L}\p{N}])(post(er|é|e)?|publi(er|cation|é|e)?|mise en ligne|en ligne|reel|reels|story|stories|tiktok|carrousel|carousel)(?![\p{L}\p{N}])/iu;
const PAS_PUBLI = /(?<![\p{L}\p{N}])(tournage|tourner|shoot(ing)?|call|appel|visio|r[ée]union|rdv|preview|brief|devis|facture|relance)(?![\p{L}\p{N}])/iu;
export const estPublication = (titre: unknown): boolean => {
  const t = String(titre ?? "");
  // Les rendez-vous « Tâche : … » sont les rappels internes des tâches, pas des publications.
  if (/^\s*t[âa]che\s*:/i.test(t)) return false;
  return PUBLI.test(t) && !PAS_PUBLI.test(t);
};

/** Les créateurs du roster cités par un rendez-vous : champ `who`, sinon le titre. */
export function createursDe(ev: MEvent, roster: string[]): string[] {
  const who = plie(ev.who);
  const titre = plie(ev.title);
  const parMot = (texte: string) => roster.filter((n) => {
    const k = plie(n);
    return k && new RegExp(`(^|[^\\p{L}\\p{N}])${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}\\p{N}])`, "u").test(texte);
  });
  if (who) {
    const trouves = parMot(who);
    if (trouves.length) return trouves;
    // Un `who` hors roster (ancien créateur, nom écrit autrement) garde son nom tel quel.
    return who.split(/\s*(?:,|&|\+|\bet\b)\s*/).map((x) => x.trim()).filter(Boolean).map(titreNom);
  }
  return parMot(titre);
}
const titreNom = (s: string) => s.replace(/(^|[\s-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());

const vivante = (c: MCollab) => !/perdu|annul|archiv/i.test(str(c.status));

/** La collab d'un créateur dont la marque est citée dans le titre (une seule, sinon null). */
function collabDuTitre(createur: string, titre: string, collabs: MCollab[]): MCollab | null {
  const t = plie(titre);
  const siennes = collabs.filter((c) => vivante(c) && plie(c.creator) === plie(createur) && plie(c.brand).length >= 2 && t.includes(plie(c.brand)));
  return siennes.length === 1 ? siennes[0] : null;
}

/** La date de publication notée sur la collab (`_shared/publication.ts`) ; "" : aucune. */
const dateDe = (c: MCollab): string => datePublication({ step: Number(c.step) || 1, status: str(c.status), publication_le: str(c.publication_le) });

/**
 * Les publications notées sur les collabs, moins celles qui ont déjà leur rendez-vous le même jour :
 * une publication n'est annoncée qu'une fois.
 */
export function publicationsSansRendezVous<C extends MCollab>(collabs: C[], events: MEvent[], roster: string[]): { collab: C; date: string }[] {
  return collabs
    .map((collab) => ({ collab, date: dateDe(collab) }))
    .filter(({ collab, date }) => date && vivante(collab) && !events.some((ev) =>
      ev.deleted !== true && estPublication(ev.title) && jourParis(ev.date) === date
      && plie(ev.title).includes(plie(collab.brand)) && createursDe(ev, roster).some((n) => plie(n) === plie(collab.creator))))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export type Entrees = {
  /** Jour de Paris du passage, « AAAA-MM-JJ ». */
  aujourdhui: string;
  /** Premier jour (inclus) des paiements et versements à dire : le dernier passage. */
  depuis: string;
  roster: string[];
  events: MEvent[];
  collabs: MCollab[];
  etapes: MEtape[];
  paiements: MPaiement[];
  versements: MVersement[];
  bilans: MBilan[];
  /** Contenus à rendre des créateurs sans notifications (_shared/livraisonsDb.ts). */
  livraisons?: { creator: string; brand: string; due: string; jours: number; briefId: string; collabId: string | null }[];
};

/** Étape « Publication » des collabs. */
export const ETAPE_PUBLICATION = 6;
/** Étape « Bilan » : la collab est close. */
export const ETAPE_BILAN = 11;

const eur = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/[  ]/g, " ")} €`;

export function messagesDuJour(e: Entrees): MCreateur[] {
  const j = e.aujourdhui;
  const jMoins2 = plusJours(j, -2), jMoins7 = plusJours(j, -7), jPlus2 = plusJours(j, 2);
  const parCreateur = new Map<string, MCreateur>();
  const vus = new Set<string>();
  const nomRoster = (n: string) => e.roster.find((r) => plie(r) === plie(n)) ?? titreNom(n.trim());
  const ajoute = (createur: string, item: MItem, cle: string) => {
    if (!plie(createur)) return;
    const k = `${item.type}|${plie(createur)}|${cle}`;
    if (vus.has(k)) return;
    vus.add(k);
    const nom = nomRoster(createur);
    let c = parCreateur.get(plie(nom));
    if (!c) parCreateur.set(plie(nom), (c = { createur: nom, items: [] }));
    c.items.push(item);
  };
  const collabParId = new Map(e.collabs.map((c) => [str(c.id), c]));

  // 0. Contenus à rendre, pour qui ne reçoit pas les rappels de l'app.
  for (const l of e.livraisons ?? []) {
    ajoute(l.creator, { type: "contenu à rendre", texte: `${l.brand || "marque à préciser"} · à rendre ${l.jours === 0 ? "aujourd'hui" : l.jours === 1 ? "demain" : jourLong(l.due)} · rien de déposé dans l'app`, collabId: l.collabId, ref: `brief ${l.briefId}` }, `b:${l.briefId}`);
  }

  // 1. Le Planning : rappels (J-2, J) et captures (48 h, 7 j).
  for (const ev of e.events) {
    if (ev.deleted === true || !estPublication(ev.title)) continue;
    const d = jourParis(ev.date);
    const type: MType | null = d === jPlus2 ? "rappel J-2" : d === j ? "rappel J" : d === jMoins2 ? "stats 48 h" : d === jMoins7 ? "stats 7 j" : null;
    if (!type || !d) continue;
    const heure = str(ev.time);
    for (const cr of createursDe(ev, e.roster)) {
      const col = collabDuTitre(cr, str(ev.title), e.collabs);
      const quand = type.startsWith("rappel") ? `${type === "rappel J" ? "aujourd'hui" : jourLong(d)}${heure ? ` à ${heure}` : ""}` : `publié le ${jourLong(d)}`;
      const quoi = col ? `${str(col.brand)}` : str(ev.title);
      const texte = `${quoi} · ${quand}${col ? ` · étape ${Number(col.step) || "?"}` : " · collab non reconnue (à relier)"}`;
      ajoute(cr, { type, texte, collabId: col ? str(col.id) : null, ref: ev.id ? `planning ${str(ev.id)}` : null }, col ? `c:${str(col.id)}` : `t:${plie(ev.title)}`);
    }
  }

  // 1 bis. La date de publication notée sur la collab, tant que rien n'est en ligne. Pas de captures
  // d'après cette date : elle dit ce qui est prévu, l'étape « Publication » dit ce qui est fait.
  for (const c of e.collabs) {
    const d = vivante(c) && (Number(c.step) || 1) < ETAPE_PUBLICATION ? dateDe(c) : "";
    const type: MType | null = d === jPlus2 ? "rappel J-2" : d === j ? "rappel J" : null;
    if (!type) continue;
    ajoute(str(c.creator), { type, texte: `${str(c.brand)} · ${type === "rappel J" ? "aujourd'hui" : jourLong(d)} · étape ${Number(c.step) || "?"}`, collabId: str(c.id), ref: null }, `c:${str(c.id)}`);
  }

  // 2. L'étape « Publication » des collabs : captures à 48 h et à 7 jours.
  const publieLe = new Map<string, string>();
  for (const s of e.etapes) {
    if (Number(s.step) !== ETAPE_PUBLICATION) continue;
    const d = jourParis(s.reached_at);
    const id = str(s.collab_id);
    if (!d || !id) continue;
    const avant = publieLe.get(id);
    if (!avant || d < avant) publieLe.set(id, d);
  }
  for (const [id, d] of publieLe) {
    const col = collabParId.get(id);
    if (!col || !vivante(col) || !str(col.creator)) continue;
    const type: MType | null = d === jMoins2 ? "stats 48 h" : d === jMoins7 ? "stats 7 j" : null;
    if (!type) continue;
    ajoute(str(col.creator), { type, texte: `${str(col.brand)} · publié le ${jourLong(d)} (étape Publication) · étape ${Number(col.step) || "?"}`, collabId: id, ref: null }, `c:${id}`);
  }

  // 3. L'argent : factures payées et versements notés depuis le dernier passage.
  for (const p of e.paiements) {
    const d = jourParis(p.paidAt);
    if (!d || d < e.depuis || d > j) continue;
    ajoute(p.creator, { type: "argent marque", texte: `${p.brand || "marque"} a payé le ${jourLong(d)} · sa part ${eur(p.part)}${p.ref ? ` · facture ${p.ref}` : ""}`, collabId: p.collabId, ref: p.ref ? `facture ${p.ref}` : null }, `f:${p.id}`);
  }
  for (const v of e.versements) {
    const d = jourParis(v.date);
    const montant = Number(v.amount);
    if (!d || d < e.depuis || d > j || !(montant > 0)) continue;
    ajoute(v.creator, { type: "argent virement", texte: `virement de ${eur(montant)} noté le ${jourLong(d)}${str(v.note) ? ` · ${str(v.note).slice(0, 80)}` : ""}`, collabId: null, ref: v.id ? `versement ${str(v.id)}` : null }, `v:${str(v.id) || `${d}:${montant}`}`);
  }

  // 4. Les collabs publiées (étape 6 à 10) sans bilan enregistré.
  const aBilan = (c: MCollab) => e.bilans.some((b) => plie(b.brand) && plie(b.brand) === plie(c.brand) && (!plie(b.creator) || plie(b.creator) === plie(c.creator)));
  for (const c of e.collabs) {
    const step = Number(c.step) || 0;
    if (step < ETAPE_PUBLICATION || step >= ETAPE_BILAN || !vivante(c) || !str(c.creator) || aBilan(c)) continue;
    const d = publieLe.get(str(c.id));
    const depuisPubli = d ? `publié le ${jourLong(d)}` : "date de publication inconnue";
    ajoute(str(c.creator), { type: "sans bilan", texte: `${str(c.brand)} · étape ${step} · ${depuisPubli}`, collabId: str(c.id), ref: null }, `c:${str(c.id)}`);
  }

  const rang = (t: MType) => ORDRE.indexOf(t);
  const out = [...parCreateur.values()];
  for (const c of out) c.items.sort((a, b) => rang(a.type) - rang(b.type));
  return out.sort((a, b) => rang(a.items[0].type) - rang(b.items[0].type) || a.createur.localeCompare(b.createur, "fr"));
}

export function texteMessages(liste: MCreateur[], o: { aujourdhui: string; depuis: string }): string {
  const urgents = liste.filter((c) => c.items.some((i) => i.type !== "sans bilan"));
  const out = [
    `# Messages aux créateurs du ${jourLong(o.aujourdhui)} (heure de Paris)`,
    `Rappels : publications du ${jourLong(o.aujourdhui)} (rappel J) et du ${jourLong(plusJours(o.aujourdhui, 2))} (rappel J-2). Captures : publiées le ${jourLong(plusJours(o.aujourdhui, -2))} (stats 48 h) et le ${jourLong(plusJours(o.aujourdhui, -7))} (stats 7 j). Argent : depuis le ${jourLong(o.depuis)}.`,
    "Avant chaque message : relis etat/suivi.md (même type, créateur et collab) et la discussion WhatsApp. Déjà préparé, envoyé ou dit par Marc : rien. Un seul message par créateur, dans l'ordre ci dessous.",
  ];
  if (!liste.length) return [...out, "\nAucun message à préparer aujourd'hui."].join("\n");
  if (!urgents.length) out.push("\nAucun rappel, demande de captures ni message d'argent aujourd'hui.");
  for (const c of liste) {
    out.push(`\n## ${c.createur}`);
    for (const i of c.items) out.push(`- [${i.type}] ${i.texte}${i.collabId ? ` [collab ${i.collabId}]` : ""}${i.ref && !i.ref.startsWith("facture") ? ` [${i.ref}]` : ""}`);
  }
  return out.join("\n");
}
