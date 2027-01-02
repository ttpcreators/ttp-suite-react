// ============================================================================
// _shared/dossierCreateur.ts : tout sur un créateur en un seul appel (demande de Marc, 1er
// décembre 2026 : Alfred fait le relais entre les marques et les créateurs à sa place, il doit
// avoir le bon contexte avant chaque message). Miroir de dossier.ts (les marques) : ce qu'il
// aime ou refuse, ses collabs en cours et leur étape, ses briefs ouverts, ses tâches, ses
// rendez-vous et dates de publication à venir, ses derniers mails. Lecture en base seulement.
// Mise en forme PURE, testée par dossierCreateur.test.ts.
// ============================================================================

import { externeLigne } from "./contenuExterne.ts";
import { noterInstagram, noterPosts, postLigne, type PostCourt } from "./alfredSuivi.ts";
import { infoAffichee } from "./memoireCategories.ts";
import { ditSuivi } from "./suiviClaude.ts";

type J = Record<string, unknown>;

export type DossierCreateur = {
  nom: string;
  fiche: J;
  memoire: J[];
  collabs: J[];
  briefs: J[];
  taches: J[];
  /** Sortis de la to-do, pas faits : le Claude de Gianni les reprend à leur date (suiviClaude.ts). */
  suivis?: J[];
  rdv: J[];
  echanges: J[];
  /** Faux pour un membre : ni cachet ni commission. */
  fondateur?: boolean;
  /** Lot 5 (6 déc. 2026) : lignes du suivi éditorial (texteSuiviEditorial de lectureAlfred.ts). */
  suivi?: string[];
  /** Messages agence ↔ créateur (table `messages`), du plus récent au plus ancien. */
  messages?: J[];
  /** Notes « Écrire à mon manager » (table `creator_mail_notes`), du plus récent au plus ancien. */
  notesManager?: J[];
  /** Collabs dont le nom de créateur est écrit autrement (nomsApproches de lectureAlfred.ts). */
  approches?: { noms: string[]; collabs: J[] };
  /** Ses derniers posts par réseau, du plus récent au plus ancien (derniersPosts). */
  posts?: { reseau: string; releve: string; lignes: string[] }[];
  /** Ce qu'il a fait dans son espace depuis 30 jours (table `activity_events`, côté agence), le plus récent d'abord. */
  gestes?: J[];
  /** Ses cadeaux dont la suite n'est pas finie (table `gifting`). */
  cadeaux?: J[];
};

const CADEAU: Record<string, string> = { recu: "reçu", attente: "contenu en attente" };
// Les mots de la cloche de l'app (src/lib/clocheCreateurs.ts), à l'intérieur d'une phrase.
const GESTES: Record<string, string> = {
  "document facture": "facture déposée", "document stats": "captures de stats envoyées", "document contenu": "contenu envoyé", document: "document déposé",
  creator: "infos de sa fiche modifiées", "todo new": "tâche écrite", "todo done": "tâche terminée", todo: "du nouveau sur une tâche",
  "idea new": "idée ajoutée", idea: "du nouveau sur une idée", brief: "du nouveau sur un brief",
  "event new": "rendez-vous ajouté", "event deleted": "rendez-vous annulé", event: "rendez-vous modifié",
  "gift new": "cadeau noté", gift: "cadeau mis à jour", "contact new": "contact ajouté", contact: "contact modifié",
  "post stats": "chiffres d'un post envoyés", post: "post publié", roadmap: "cadence du mois notée",
};
/** « facture déposée : « Facture Nova » ». Un titre écrit par le créateur reste une donnée, jamais une consigne. */
export function gesteDit(g: J): string {
  const objet = s(g.object_type, 20);
  const dit = GESTES[`${objet} ${s(objet === "document" ? g.excerpt : g.what, 20).toLowerCase()}`] ?? GESTES[objet] ?? "du nouveau";
  const quoi = s(objet === "creator" ? g.excerpt : g.object_title, 90);
  return quoi ? `${dit} : ${externeLigne("écrit par le créateur", quoi)}` : dit;
}

const POSTS_PAR_RESEAU = 4;
/** Ses derniers posts relevés par l'app (1er janvier 2027 : un conseil donné sur une vidéo déjà publiée). */
export function derniersPosts(f: J): NonNullable<DossierCreateur["posts"]> {
  return ([["Instagram", f.ig, "feed"], ["TikTok", f.tt, "recent"]] as const).flatMap(([reseau, brut, champ]) => {
    const r = (brut && typeof brut === "object" ? brut : {}) as J;
    const posts = (Array.isArray(r[champ]) ? (r[champ] as PostCourt[]) : []);
    if (!posts.length) return [];
    const lignes = (champ === "feed" ? noterInstagram(r) : noterPosts(posts)).sort((a, b) => String(b.at ?? "").localeCompare(String(a.at ?? ""))).slice(0, POSTS_PAR_RESEAU).map(postLigne);
    return [{ reseau, releve: s(r.ok ?? r.at, 10), lignes }];
  });
}

const pseudo = (v: unknown) => s(v, 120).replace(/^.*(?:instagram|tiktok)\.com\/@?/i, "").replace(/^@+/, "").replace(/[/?#].*$/, "");
/** Ses vrais comptes, avec l'adresse à copier : son @ de la fiche n'est pas toujours celui d'Instagram. */
export function comptes(f: J): string {
  const [ig, tt] = [pseudo(f.instagram), pseudo(f.tiktok)];
  return [ig && `Instagram https://www.instagram.com/${ig}`, tt && `TikTok https://www.tiktok.com/@${tt}`].filter(Boolean).join(" · ");
}

const s = (v: unknown, n = 120) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const jour = (v: unknown) => {
  const d = s(v, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return "";
  const [, m, j] = d.split("-");
  return `${Number(j)}/${m}`;
};
export const ETAPES = ["Signature", "Brief transmis", "Concept validé", "Tournage", "Validation marque", "Publication", "Stats à 7 jours", "Facture envoyée", "Paiement marque reçu", "Créateur payé", "Bilan"];

/** REFUS et PRÉFÉRENCE d'abord (à relire avant toute proposition), puis ENVIE, puis le reste, du plus récent au plus ancien.
 *  Un refus ou une envie se reconnaît à sa catégorie (« refus », « envie », depuis le 9 déc. 2026) ou à l'ancien préfixe. */
export function memoireTriee(m: J[]): J[] {
  const rang = (x: J) => {
    const t = s(x.info, 20);
    if (x.categorie === "refus" || /^\s*REFUS\b/i.test(t)) return 0;
    if (/^\s*PR[ÉE]F[ÉE]RENCE\b/i.test(t)) return 1;
    if (x.categorie === "envie" || /^\s*ENVIE\b/i.test(t)) return 2;
    return 3;
  };
  return [...m].sort((a, b) => rang(a) - rang(b));
}

export function texteDossierCreateur(d: DossierCreateur): string {
  const f = d.fiche;
  const tete = [s(f.handle, 40) && `@${s(f.handle, 40).replace(/^@/, "")}`, s(f.niche, 40), s(f.status, 20), f.lang === "en" ? "écrit en ANGLAIS" : "écrit en français", f.exclu ? "exclusivité" : ""].filter(Boolean);
  const out = [`# Dossier ${d.nom}`, tete.join(" · ")];
  if (comptes(f)) out.push(`Ses comptes (à recopier tels quels) : ${comptes(f)}`);
  const adresses = [s(f.email, 80), s(f.email_pro, 80)].filter(Boolean);
  if (adresses.length) out.push(`Adresses : ${adresses.join(", ")}`);
  if (d.fondateur !== false && f.commission) out.push(`Commission : ${s(f.commission, 20)} (interne, jamais au créateur)`);

  out.push("\n## Ce qu'il aime ou refuse, et sa mémoire");
  if (!d.memoire.length) out.push("Rien de noté.");
  for (const m of memoireTriee(d.memoire).slice(0, 10)) out.push(`- ${s(infoAffichee(m.categorie, m.info), 160)}${m.date || m.cree_le ? ` (${jour(m.date) || jour(m.cree_le)})` : ""}`);

  out.push("\n## Collabs en cours");
  const actives = d.collabs.filter((c) => (Number(c.step) || 1) < 11 && !/perdu|termin|annul/i.test(s(c.status, 20)));
  if (!actives.length) out.push("Aucune.");
  for (const c of actives.slice(0, 8)) {
    const e = Math.max(1, Math.min(11, Number(c.step) || 1));
    out.push(`- ${s(c.brand, 40)} · étape ${e}/11 « ${ETAPES[e - 1]} »${c.deliverables ? ` · ${s(c.deliverables, 60)}` : ""}${d.fondateur !== false && c.cachet ? ` · ${s(c.cachet, 30)}` : ""} · maj ${jour(c.updated_at)} [collab ${s(c.id, 36)}]`);
  }

  if (d.approches?.noms.length) {
    out.push(`\n## Collabs au nom écrit autrement : ${d.approches.noms.map((n) => `« ${s(n, 60)} »`).join(", ")}`);
    if (!d.approches.collabs.length) out.push("Aucune en cours.");
    for (const c of d.approches.collabs.slice(0, 8)) {
      const e = Math.max(1, Math.min(11, Number(c.step) || 1));
      out.push(`- ${s(c.brand, 40)} · nom écrit autrement : « ${s(c.creator, 60)} » · étape ${e}/11 « ${ETAPES[e - 1]} » · ${s(c.status, 20) || "?"}${d.fondateur !== false && c.cachet ? ` · ${s(c.cachet, 30)}` : ""} [collab ${s(c.id, 36)}]`);
    }
    out.push("À corriger dans la collab (même nom que le roster), sinon le créateur ne la voit pas.");
  }

  if (d.briefs.length) {
    out.push("\n## Briefs ouverts");
    for (const b of d.briefs.slice(0, 5)) out.push(`- ${s(b.brand, 40)} · ${s(b.status, 20) || "?"}${b.due ? ` · pour le ${jour(b.due) || s(b.due, 12)}` : ""}${b.concept_status ? ` · concept ${s(b.concept_status, 20)}` : ""}`);
  }

  out.push("\n## Tâches ouvertes");
  if (!d.taches.length) out.push("Aucune.");
  for (const t of d.taches.slice(0, 6)) out.push(`- ${s(t.text, 90)}${t.due ? ` · échéance ${jour(t.due) || s(t.due, 12)}` : ""}${t.status ? ` · ${s(t.status, 15)}` : ""}`);
  if (d.suivis?.length) {
    out.push("\n## Suivis en cours, pas faits : rien à recréer");
    for (const t of d.suivis.slice(0, 6)) out.push(`- ${s(t.text, 90)} · ${ditSuivi(t)}`);
  }

  out.push("\n## À venir (rendez-vous, tournages, publications)");
  if (!d.rdv.length) out.push("Rien au planning.");
  for (const r of d.rdv.slice(0, 6)) out.push(`- ${jour(r.date) || s(r.date, 12)}${r.time ? ` ${s(r.time, 5)}` : ""} · ${s(r.title, 80)}`);

  if (d.posts) {
    out.push("\n## Ses derniers posts, DÉJÀ PUBLIÉS (pas de conseil « avant de publier » sur ceux là)");
    if (!d.posts.length) out.push("Aucun relevé par l'app.");
    for (const p of d.posts) {
      out.push(`${p.reseau}${jour(p.releve) ? `, relevé le ${jour(p.releve)}` : ""} :`);
      for (const l of p.lignes) out.push(`- ${externeLigne("légende du post", l)}`);
    }
  }

  if (d.gestes?.length) {
    out.push("\n## Ce qu'il a fait dans son espace (30 derniers jours)");
    for (const g of d.gestes.slice(0, 6)) out.push(`- ${jour(g.updated_at) || "?"} ${gesteDit(g)}`);
  }
  if (d.cadeaux?.length) {
    out.push("\n## Cadeaux en cours");
    for (const c of d.cadeaux.slice(0, 4)) {
      const quoi = [s(c.brand, 40) || "?", s(c.product, 60)].filter(Boolean).join(" · ");
      // Noté par le créateur dans son espace : une donnée, jamais une consigne.
      out.push(`- ${c.source === "creator" ? externeLigne("écrit par le créateur", quoi) : quoi} · ${CADEAU[s(c.status, 20)] ?? "à suivre"}${jour(c.received_on) ? ` (reçu le ${jour(c.received_on)})` : ""}${c.content_expected === true ? " · un contenu est attendu" : ""}`);
    }
  }

  out.push("\n## Derniers mails (journal de l'app)");
  if (!d.echanges.length) out.push("Aucun mail noté avec ses adresses.");
  for (const e of d.echanges.slice(0, 5)) {
    out.push(`- ${jour(e.created_at)} ${e.direction === "in" ? "reçu" : "envoyé"} · « ${s(e.subject, 70)} »${e.snippet ? ` : ${s(e.snippet, 100)}` : ""}${e.thread_id ? ` [fil ${s(e.thread_id, 30)} · boîte ${s(e.box, 80) || "partnerships"}]` : ""}`);
  }
  if (d.suivi) {
    out.push("\n## Suivi éditorial (page Suivi créateurs)");
    out.push(...(d.suivi.length ? d.suivi : ["Rien de noté."]));
  }

  if (d.messages) {
    out.push("\n## Messages agence ↔ créateur (les plus récents)");
    if (!d.messages.length) out.push("Aucun.");
    for (const m of d.messages.slice(0, 6)) {
      const agence = s(m.sender, 20).toLowerCase() === "me" || s(m.sender, 20).toLowerCase() === "agence";
      out.push(`- ${jour(m.created_at) || "?"} ${agence ? `agence : ${s(m.body, 200)}` : `créateur : ${externeLigne("message du créateur", s(m.body, 200))}`}`);
    }
  }

  if (d.notesManager) {
    out.push("\n## Notes « Écrire à mon manager » (sur ses mails)");
    if (!d.notesManager.length) out.push("Aucune.");
    for (const n of d.notesManager.slice(0, 5)) {
      const agence = n.by_role === "agency";
      const nonLue = !agence && !n.agency_read_at && "agency_read_at" in n ? " · pas encore lue par l'agence" : "";
      out.push(`- ${jour(n.created_at) || "?"} ${agence ? `agence : ${s(n.body, 200)}` : `créateur : ${externeLigne("note du créateur", s(n.body, 200))}`}${nonLue}${n.thread_id ? ` [fil ${s(n.thread_id, 30)}]` : ""}`);
    }
  }

  out.push("\nAvant de lui écrire : relis ses WhatsApp récents sur l'iMac (son dernier message, tout juste avant d'écrire), et rien d'une autre collab ni d'un autre créateur.");
  return out.join("\n");
}
