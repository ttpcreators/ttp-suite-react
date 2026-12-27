// ============================================================================
// _shared/dealOuvert.ts : une réponse intéressée devient un deal (demande de Marc, 26 déc. 2026).
// ----------------------------------------------------------------------------
// Pourquoi : les prix partaient dans le texte des mails. Aucun devis n'existait, le pipeline restait
// à « Contact » et le carnet de négociation ne disait rien au pipeline : trois gestes séparés, donc
// oubliés. `ouvrir_deal` (ttp-mcp/deal.ts) les fait en un seul ; ce fichier porte ses règles :
//   • une marque × un créateur = UNE ligne ouverte : la même est avancée, jamais doublée ; une
//     ligne signée ou perdue reste dans l'historique et une nouvelle s'ouvre ;
//   • une étape ne recule jamais ;
//   • un devis en brouillon est mis à jour, un devis envoyé n'est jamais touché ;
//   • ce qui manque devient une question courte à la marque (3 points au plus) ;
//   • les réponses de marques restées sans suite se retrouvent (filet de chaque passage).
// Règles PURES, testées par dealOuvert.test.ts.
// ============================================================================

import { memeMarque, prospectOuvert } from "./collabAuto.ts";
import { foldName } from "./exclusivites.ts";
import { estRobot } from "./mailRecu.ts";
import { classerReponse, motsDuProspect } from "./reponseProspect.ts";
import { estReponseAuto } from "./sequence.ts";
import { FREE_MAIL } from "./signals.ts";
import { DEAL_MINIMUM_HT } from "./strategie.ts";
import { couper } from "./texteSur.ts";

/** « 1 500 € » (espaces simples : les montants se relisent partout pareil). */
export const euros = (n: number) => `${Math.round(n).toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, " ")} €`;

// ── Le pipeline ─────────────────────────────────────────────────────────────

export type LignePipeline = {
  id: string; brand: string | null; creator?: string | null; stage: string | null; value?: string | null;
  deliverables?: string | null; proposal?: unknown; contact?: string | null; contact_id?: string | null;
  collab_id?: string | null; updated_at?: string | null; created_at?: string | null;
};
export type Etape = "Prospection" | "Contact" | "Négociation" | "Signé" | "Perdu";
const ORDRE: Etape[] = ["Prospection", "Contact", "Négociation", "Signé"];

/** Étape enregistrée, qu'elle soit écrite en valeur ou en libellé (« Repérée », « En négociation »). */
export function etapeDe(stage: unknown): Etape | null {
  const s = foldName(String(stage ?? ""));
  if (/^(prospection|repere)/.test(s)) return "Prospection";
  if (/^contact/.test(s)) return "Contact";
  if (/^(en )?(negociation|discussion|proposition)/.test(s)) return "Négociation";
  if (/^sign/.test(s)) return "Signé";
  return /^perdu/.test(s) ? "Perdu" : null;
}

/** L'étape à écrire : jamais en arrière. */
export function avancerVers(actuelle: unknown, voulue: Etape): Etape {
  const a = etapeDe(actuelle);
  return a && ORDRE.indexOf(a) > ORDRE.indexOf(voulue) ? a : voulue;
}

/** « Nova » et « Nova France » : le même client (mots entiers seulement, « Nike » n'est pas « Nikecraft »). */
export function marqueProche(a: unknown, b: unknown): boolean {
  const [x, y] = [foldName(String(a ?? "")), foldName(String(b ?? ""))];
  return memeMarque(a, b) || (Math.min(x.length, y.length) >= 4 && (x.startsWith(`${y} `) || y.startsWith(`${x} `)));
}

const memeNom = (a: unknown, b: unknown) => foldName(String(a ?? "")) === foldName(String(b ?? ""));
const quand = (l: LignePipeline) => Date.parse(String(l.updated_at ?? l.created_at ?? "")) || 0;
const plusAvancee = (a: LignePipeline, b: LignePipeline) =>
  ORDRE.indexOf(etapeDe(b.stage) ?? "Prospection") - ORDRE.indexOf(etapeDe(a.stage) ?? "Prospection") || quand(b) - quand(a);

/**
 * La ligne ouverte de ce deal, ou null (une nouvelle s'ouvre). Celle du même créateur d'abord,
 * sinon une ligne sans créateur (on le lui donne). La ligne d'un AUTRE créateur est un autre deal.
 * Sans créateur demandé : la ligne ouverte la plus avancée de la marque.
 */
export function ligneDuDeal<T extends LignePipeline>(lignes: readonly T[], marque: string, createur: string): T | null {
  const vivantes = lignes.filter((l) => !l.collab_id && prospectOuvert(l.stage)).sort(plusAvancee);
  // Le nom exact d'abord, le nom proche ensuite.
  const ouvertes = [...vivantes.filter((l) => memeMarque(l.brand, marque)), ...vivantes.filter((l) => !memeMarque(l.brand, marque) && marqueProche(l.brand, marque))];
  if (!foldName(createur)) return ouvertes[0] ?? null;
  return ouvertes.find((l) => memeNom(l.creator, createur)) ?? ouvertes.find((l) => !foldName(l.creator)) ?? null;
}

// ── Le devis ────────────────────────────────────────────────────────────────

type Json = Record<string, unknown>;

/** Le devis encore vivant de ce deal : le brouillon à mettre à jour, sinon celui déjà envoyé. */
export function devisDuDeal(devis: readonly Json[], marque: string, createur: string): { brouillon: Json } | { envoye: Json } | null {
  const siens = devis.filter((q) => marqueProche(q.brand, marque) && memeNom(q.creator, createur));
  const recent = (statut: string) => siens.filter((q) => q.status === statut).sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")))[0];
  const brouillon = recent("brouillon");
  if (brouillon) return { brouillon };
  const envoye = recent("envoye");
  return envoye ? { envoye } : null;
}

/** Total HT des lignes d'un devis. */
export const totalDevis = (q: Json): number =>
  (Array.isArray(q.items) ? (q.items as Json[]) : []).reduce((t, l) => t + (Number(l.qty) || 0) * (Number(l.unit) || 0), 0);

/** Ce que Marc doit savoir du prix : sous le minimum, sous le plancher, budget de la marque. */
export function avisPrix(o: { prix: number | null; plancher?: number | null; budget?: number | null }): string[] {
  const out: string[] = [];
  const { prix, plancher, budget } = o;
  if (prix !== null && prix < DEAL_MINIMUM_HT) out.push(`⚠ ${euros(prix)} HT : sous le minimum de ${euros(DEAL_MINIMUM_HT)} HT. Propose un pack ou une option sur 3 mois.`);
  if (prix !== null && plancher && prix < plancher) out.push(`⚠ ${euros(prix)} HT : sous le plancher de négociation (${euros(plancher)}). Marc décide.`);
  const bas = plancher ?? prix;
  if (budget && bas && budget < bas) out.push(`⚠ Leur budget (${euros(budget)}) est trop bas : propose moins de contenus, pas un prix plus bas.`);
  else if (budget && prix !== null && budget > prix) out.push(`Leur budget (${euros(budget)}) dépasse le devis (${euros(prix)}) : propose une offre plus complète à leur niveau.`);
  return out;
}

// ── Ce qui manque ───────────────────────────────────────────────────────────

export type Manque = "contenus" | "budget" | "date" | "droits";
const DEMANDE: Record<Manque, string> = {
  contenus: "les contenus que vous imaginez (Reel, TikTok, stories, photo)",
  budget: "l'enveloppe prévue",
  date: "la date de publication souhaitée",
  droits: "si vous voulez réutiliser les contenus (vos réseaux, publicité) et combien de temps",
};
const enumerer = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} et ${l[l.length - 1]}`);

/** La question à poser à la marque, en une phrase (3 points au plus, les plus utiles), ou "". */
export function questionPourMarque(manques: readonly Manque[]): string {
  const l = (["contenus", "budget", "date", "droits"] as Manque[]).filter((m) => manques.includes(m)).slice(0, 3);
  return l.length ? `Pour vous faire la proposition la plus juste, pouvez-vous me préciser ${enumerer(l.map((m) => DEMANDE[m]))} ?` : "";
}

// ── Les réponses restées sans suite ─────────────────────────────────────────

export type MailVu = { contact_email: string | null; contact_name?: string | null; subject: string | null; snippet: string | null; thread_id: string | null; box?: string | null; created_at: string };
export type FicheVue = { email: string | null; brand: string | null; tag?: string | null };
export type ReponseVue = { marque: string; email: string; objet: string; extrait: string; fil: string; boite: string; le: string };

const MARQUES = new Set(["marque", "agence", "agence rp", "pme", "media", "lead site"]);
const PARLE_COLLAB = /collab|partenariat|partnership|influence|campagne|campaign|devis|tarif|sponsor|cr[ée]at(eur|rice)/i;
// Pas un message : une invitation d'agenda acceptée ou refusée, un simple cœur, le filtre anti-spam d'une marque.
const REPONSE_AGENDA = /^\s*(accept[ée]e?|refus[ée]e?|peut-[êe]tre|accepted|declined|tentative|invitation)\s*:/i;
const PAS_UN_MESSAGE = /prot[ée]g[ée] par protect de mailinblack|reacted to your message|a r[ée]agi [àa] votre message/i;

/**
 * Les réponses de marques (jamais des créateurs qu'on recrute, ni un répondeur, ni une newsletter)
 * qui n'ont encore ni ligne en négociation, ni devis, ni collab en cours, et qu'`ouvrir_deal` n'a pas
 * déjà traitées (`traites` : fil et date). Un fil dont le dernier mot est un non ou un « plus tard »
 * n'y est pas. Les plus anciennes d'abord : ce sont elles qui refroidissent.
 */
export function reponsesSansSuite(o: {
  mails: readonly MailVu[]; fiches: readonly FicheVue[]; createurs: readonly (string | null | undefined)[];
  lignes: readonly LignePipeline[]; devis: readonly Json[]; collabs: readonly { brand: string | null }[];
  traites: readonly { fil: string; le: string }[]; domaineAgence: string;
}): { interessees: ReponseVue[]; aLire: ReponseVue[] } {
  const bas = (s: unknown) => String(s ?? "").trim().toLowerCase();
  const fiches = new Map(o.fiches.map((f) => [bas(f.email), f]));
  const createurs = new Set(o.createurs.map(bas).filter(Boolean));
  const fils = new Map<string, MailVu[]>();
  for (const m of o.mails) {
    const email = bas(m.contact_email);
    if (!email || email.endsWith(`@${o.domaineAgence}`) || createurs.has(email) || estRobot(email) || estReponseAuto(m.subject ?? "", email, m.snippet ?? "")) continue;
    if (REPONSE_AGENDA.test(m.subject ?? "") || PAS_UN_MESSAGE.test(m.snippet ?? "")) continue;
    const f = fiches.get(email);
    const connue = !!f && MARQUES.has(foldName(f.tag));
    if (!connue && (FREE_MAIL.test(email) || bas(f?.tag) === "perso")) continue; // un particulier : un créateur, presque toujours
    // Newsletters et promos : ni une réponse, ni un mot de collab (dans l'objet, ou dans le mail d'une marque connue).
    if (!/^\s*re\s*:/i.test(m.subject ?? "") && !PARLE_COLLAB.test(`${m.subject ?? ""} ${f ? m.snippet ?? "" : ""}`)) continue;
    const cle = m.thread_id || email;
    fils.set(cle, [...(fils.get(cle) ?? []), m]);
  }
  const interessees: ReponseVue[] = [];
  const aLire: ReponseVue[] = [];
  for (const [cle, mails] of fils) {
    mails.sort((a, b) => b.created_at.localeCompare(a.created_at));
    const dernier = mails[0];
    const instant = Date.parse(dernier.created_at);
    if (o.traites.some((t) => t.fil === cle && Date.parse(t.le) >= instant)) continue;
    const email = bas(dernier.contact_email);
    const marque = String(fiches.get(email)?.brand ?? "").trim() || String(dernier.contact_name ?? "").trim() || email;
    if (o.collabs.some((c) => marqueProche(c.brand, marque))) continue;
    if (o.devis.some((q) => marqueProche(q.brand, marque) && String(q.createdAt ?? "").slice(0, 10) >= dernier.created_at.slice(0, 10))) continue;
    if (o.lignes.some((l) => marqueProche(l.brand, marque) && ["Négociation", "Signé"].includes(etapeDe(l.stage) ?? "") && quand(l) >= instant)) continue;
    const classe = classerReponse(dernier.subject ?? "", dernier.snippet ?? "");
    if (classe === "refus" || classe === "plus_tard") continue;
    const interet = mails.find((m) => classerReponse(m.subject ?? "", m.snippet ?? "") === "interesse");
    const montre = interet ?? dernier;
    (interet ? interessees : aLire).push({
      marque, email, objet: couper(montre.subject ?? "", 90), extrait: couper(motsDuProspect(montre.snippet ?? "").replace(/\s+/g, " "), 160),
      fil: dernier.thread_id ?? "", boite: dernier.box ?? "", le: dernier.created_at,
    });
  }
  const parAge = (a: ReponseVue, b: ReponseVue) => a.le.localeCompare(b.le);
  return { interessees: interessees.sort(parAge), aLire: aLire.sort(parAge) };
}

/** Qui a écrit le dernier dans ce fil (ou ailleurs, à la même adresse), et ce qui est déjà prévu avec la marque. */
export type EtatReponse = { dernier: "nous" | "eux" | null; suivi: string };

/**
 * Les vrais oublis, séparés du reste (demande de Marc, 27 décembre 2026 : la liste mélangeait les
 * marques oubliées et celles déjà suivies). Un rendez-vous ou une tâche datée : suivie. Sinon, le
 * dernier mot est à elles : personne n'a répondu. Le dernier mot est à nous et elles étaient
 * intéressées : il ne manque que le deal au pipeline. Dernier mot inconnu (Gmail en panne) : comptée
 * comme sans réponse, pour ne rien cacher.
 */
export function trierReponses(o: { interessees: readonly ReponseVue[]; aLire: readonly ReponseVue[] }, etatDe: (r: ReponseVue) => EtatReponse) {
  const out = { oubliees: [] as ReponseVue[], aLire: [] as ReponseVue[], aNoter: [] as ReponseVue[], suivies: [] as (ReponseVue & { suivi: string })[] };
  for (const [liste, sorte] of [[o.interessees, "oubliees"], [o.aLire, "aLire"]] as const) {
    for (const r of liste) {
      const e = etatDe(r);
      if (e.suivi) out.suivies.push({ ...r, suivi: e.suivi });
      else if (e.dernier !== "nous") out[sorte].push(r);
      else if (sorte === "oubliees") out.aNoter.push(r);
    }
  }
  return out;
}

/** Les devis prêts que Marc n'a pas envoyés depuis `jours` jours. */
export function devisQuiAttendent(devis: readonly Json[], aujourdhui: string, jours = 2): { ref: string; marque: string; createur: string; total: number; depuis: string }[] {
  const limite = new Date(Date.parse(`${aujourdhui}T12:00:00Z`) - jours * 86_400_000).toISOString().slice(0, 10);
  return devis.filter((q) => q.status === "brouillon" && !!q.createdAt && String(q.createdAt).slice(0, 10) <= limite)
    .map((q) => ({ ref: String(q.ref ?? ""), marque: String(q.brand ?? ""), createur: String(q.creator ?? ""), total: totalDevis(q), depuis: String(q.createdAt).slice(0, 10) }))
    .sort((a, b) => a.depuis.localeCompare(b.depuis));
}
