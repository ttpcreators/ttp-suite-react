/**
 * La fiche marque (docs/PARCOURS.md, lot 5) : tout ce que l'agence sait d'une marque, sur une
 * page. Une phrase, une seule action (la plus urgente), puis les listes. Logique PURE, testée par
 * ficheMarque.test.ts. Aucune règle nouvelle : facture en retard (relance.ts), devis à relancer
 * (devisPlus.ts), action d'une collab (collabAction.ts), même marque (brandRecord.ts).
 * L'action PRÉPARE : elle ouvre un mail à relire, un fil ou un document. Rien ne part d'ici.
 */
import { partyBrand, sameBrand, type BrandCollab, type BrandInvoice } from "./brandRecord";
import { actionCollab, type ActionCollab, type FaitsCollab } from "./collabAction";
import { cachetAmount, cachetCurrency, firstNameOf } from "./collabLinks";
import { isInProgress, stepDef } from "./collabs";
import type { ContractRow } from "./contractRegistry";
import { ETAPE_META } from "./contratCircuit";
import { fmtDay, toISODate } from "./dates";
import { dealKind } from "./dealKind";
import { relancesAFaire } from "./devisPlus";
import { invoiceTotals } from "./invoice";
import type { MarqueDevis, Morceau } from "./marquesDuJour";
import { formatEuro } from "./money";
import { QUOTE_STATUS_LABEL, quoteShownStatus } from "./quotes";
import { daysSinceDue, isOverdueInvoice, parseDueDate } from "./relance";

export type FicheCollab = BrandCollab & { deliverables?: string | null; brief_id?: string | null };
/** `commission` : facture de l'agence au créateur, jamais due par la marque. */
export type FicheFacture = BrandInvoice & { ref?: string | null; creator?: string | null; created_at?: string | null; commission?: boolean };
export type FicheMail = { threadId: string; box: string; subject: string; name: string; email: string; ts: number; direction: "in" | "out"; kind?: string };
export type FicheContact = { id: string; nom: string; role: string; email: string; aRelancer: boolean };
export type FicheDevis = MarqueDevis & { validUntil?: string | null };

export type Cible =
  | { genre: "collab" | "facture" | "contrat" | "contact"; id: string }
  | { genre: "devis"; ref: string }
  | { genre: "mail"; threadId: string; box: string };
export type LigneFiche = { id: string; titre: string; detail: string; montant?: string; note?: string; late?: boolean; cible: Cible };
export type ActionFiche = { titre: string; detail: string; bouton: string; cible: Cible; relance?: boolean };

/** Un mail de la marque attend une réponse pendant 30 jours ; après, ce n'est plus urgent. */
export const MAIL_ATTEND_JOURS = 30;

const joindre = (l: (string | null | undefined | false)[]) => l.filter(Boolean).join(" · ");
const parDate = (a: string | null | undefined, b: string | null | undefined) => String(b ?? "").localeCompare(String(a ?? ""));
const nb = (n: number, un: string, des = `${un}s`) => `${n} ${n > 1 ? des : un}`;
/** Montant en grand : espace insécable pleine, la fine se lit mal à cette taille. */
const euros = (n: number) => formatEuro(n).replace(/ /g, " ");
const jour = (ts: number) => fmtDay(new Date(ts));

/** « aujourd'hui », « hier », « il y a 5 jours ». */
export function ilYA(jours: number): string {
  return jours <= 0 ? "aujourd'hui" : jours === 1 ? "hier" : `il y a ${jours} jours`;
}

/** Factures de la marque : reliées à une de ses collabs, ou à son nom. La plus récente d'abord. */
export function facturesDeLaMarque<F extends BrandInvoice & { created_at?: string | null }>(brand: string, factures: readonly F[], collabs: readonly { id: string }[]): F[] {
  const ids = new Set(collabs.map((c) => c.id));
  return factures
    .filter((f) => (f.collab_id && ids.has(f.collab_id)) || sameBrand(partyBrand(f.party), brand))
    .sort((a, b) => parDate(a.created_at ?? toISODate(a.date), b.created_at ?? toISODate(b.date)));
}

/** Le dernier mail de la marque, s'il attend une réponse : ni réponse auto, ni suivi d'un envoi de notre part. */
export function mailSansReponse(mails: readonly FicheMail[], now: number): FicheMail | null {
  const recus = mails.filter((m) => m.direction === "in" && !m.kind && now - m.ts < MAIL_ATTEND_JOURS * 86_400_000).sort((a, b) => b.ts - a.ts);
  return recus.find((m) => !mails.some((o) => o.direction === "out" && o.ts > m.ts && o.email.toLowerCase() === m.email.toLowerCase())) ?? null;
}

const due = (f: FicheFacture) => !f.commission && !["payee", "annulee", "brouillon"].includes(f.status ?? "");
const enRetard = (f: FicheFacture, now: Date) => isOverdueInvoice({ status: f.status ?? "", date: f.date ?? null }, now);

function ligneFacture(f: FicheFacture, collabs: readonly FicheCollab[], now: Date): LigneFiche {
  const qui = firstNameOf(f.creator || collabs.find((c) => c.id === f.collab_id)?.creator);
  const ech = f.date ? fmtDay(f.date, undefined, now) : "";
  const late = enRetard(f, now);
  const [note, detail] =
    f.status === "payee" ? ["Payée", ""]
    : f.status === "annulee" ? ["Annulée", ""]
    : f.status === "brouillon" ? ["Brouillon", "Pas encore envoyée"]
    : late ? ["En retard", ech && `À payer depuis le ${ech}`]
    : ["En attente", ech && `À payer avant le ${ech}`];
  return { id: f.id, titre: joindre([f.commission ? "Commission" : "Facture", qui]), detail: joindre([f.ref, detail]), montant: f.ht ? formatEuro(f.ht) : note, note: f.ht ? note : undefined, late, cible: { genre: "facture", id: f.id } };
}

function ligneDevis(d: FicheDevis, today: string): LigneFiche {
  const statut = quoteShownStatus({ status: d.status ?? "", validUntil: d.validUntil ?? d.dueDate }, today);
  const ht = invoiceTotals(0, d, 0).ht;
  const envoye = d.status === "envoye" && (d.sentAt || d.createdAt) ? `Envoyé le ${fmtDay(d.sentAt || d.createdAt)}` : "";
  const note = statut === "envoye" ? "Sans réponse" : QUOTE_STATUS_LABEL[statut];
  return { id: `d:${d.id}`, titre: joindre(["Devis", firstNameOf(d.creator)]), detail: joindre([d.ref, envoye]), montant: ht ? formatEuro(ht) : note, note: ht ? note : undefined, cible: { genre: "devis", ref: d.ref ?? "" } };
}

function ligneCollab(c: FicheCollab, action: ActionCollab | null): LigneFiche {
  const fini = c.status === "perdue" ? "Perdue" : c.status === "archivee" ? "Archivée" : "Terminée";
  const ht = cachetCurrency(c.cachet) === "EUR" ? cachetAmount(c.cachet) : 0;
  const cadeau = dealKind(c.cachet) === "gifting";
  return {
    id: c.id,
    titre: joindre([firstNameOf(c.creator) || "Sans créateur", c.deliverables?.trim()]),
    detail: isInProgress(c.status, c.step) ? action?.ligne ?? stepDef(c.step).short : fini,
    ...(ht > 0 ? { montant: formatEuro(ht), note: "HT" } : cadeau ? { montant: "Gifting" } : {}),
    cible: { genre: "collab", id: c.id },
  };
}

export type FicheMarque = {
  resume: string;
  phrase: Morceau[];
  /** null : rien à faire, pas de bouton. */
  action: ActionFiche | null;
  collabs: LigneFiche[];
  /** Devis puis factures ; null : le profil ne voit pas l'argent. */
  argent: LigneFiche[] | null;
  contrats: LigneFiche[];
  mails: LigneFiche[];
};

export function ficheMarque(o: {
  brand: string;
  collabs: readonly FicheCollab[];
  /** Ce qu'on sait de chaque collab (brief, facture…) ; null tant que ce n'est pas lu : pas d'action de collab. */
  faits: ((c: FicheCollab) => FaitsCollab) | null;
  /** null : le profil ne voit pas l'argent. */
  factures: readonly FicheFacture[] | null;
  devis: readonly FicheDevis[] | null;
  contrats: readonly ContractRow[];
  /** null : pas encore lus, ou illisibles. */
  mails: readonly FicheMail[] | null;
  contacts: readonly FicheContact[];
  /** Aujourd'hui « AAAA-MM-JJ ». */
  today: string;
  now: Date;
}): FicheMarque {
  const { brand, now } = o;
  const siens = o.collabs.filter((c) => sameBrand(c.brand, brand));
  const encours = (c: FicheCollab) => isInProgress(c.status, c.step);
  const collabs = [...siens].sort((a, b) => Number(encours(b)) - Number(encours(a)) || parDate(a.created_at, b.created_at));
  const actions = new Map(collabs.map((c) => [c.id, o.faits ? actionCollab({ ...c, deliverables: c.deliverables ?? null }, o.faits(c), now) : null]));
  const factures = o.factures ? facturesDeLaMarque(brand, o.factures, collabs) : null;
  const devis = o.devis ? o.devis.filter((d) => sameBrand(d.brand, brand)).sort((a, b) => parDate(a.createdAt, b.createdAt)) : null;
  const contrats = o.contrats.filter((c) => c.type !== "repr" && c.type !== "apporteur" && sameBrand(c.brand, brand)).sort((a, b) => b.ts - a.ts);
  const mails = [...(o.mails ?? [])].sort((a, b) => b.ts - a.ts);

  const dues = (factures ?? []).filter(due);
  const du = dues.reduce((t, f) => t + (f.ht ?? 0), 0);
  const attente = mailSansReponse(mails, now.getTime());
  const devisEnvoyes = (devis ?? []).filter((d) => d.status === "envoye");
  const actives = collabs.filter(encours);

  // ── La phrase : le plus important en noir, puis une seule autre chose ──
  const faits: { seul: Morceau[]; suite: string }[] = [];
  if (du > 0) faits.push({ seul: [{ texte: `${brand} te doit ${euros(du)}`, fort: true }], suite: "" });
  if (attente) faits.push({ seul: [{ texte: `${brand} attend ta réponse`, fort: true }], suite: "attend ta réponse" });
  if (devisEnvoyes.length) {
    const s = devisEnvoyes.length > 1 ? `${devisEnvoyes.length} devis attendent` : "un devis attend";
    faits.push({ seul: [{ texte: s.charAt(0).toUpperCase() + s.slice(1), fort: true }, { texte: " sa réponse" }], suite: `${s} sa réponse` });
  }
  if (actives.length) {
    const n = actives.length;
    faits.push({ seul: [{ texte: `${nb(n, "collab")} en cours`, fort: true }, { texte: ` avec ${brand}` }], suite: `${nb(n, "collab")} ${n > 1 ? "sont" : "est"} en cours` });
  }
  const phrase: Morceau[] = faits.length
    ? [...faits[0].seul, { texte: faits[1] ? `${faits[1].suite === "attend ta réponse" ? " et " : ", et "}${faits[1].suite}.` : "." }]
    : collabs.length
      ? [{ texte: nb(collabs.length, "collab"), fort: true }, { texte: ` avec ${brand}, rien en cours.` }]
      : [{ texte: "Aucune collab", fort: true }, { texte: ` avec ${brand} pour l'instant.` }];

  // ── L'action : une seule, la plus proche de l'argent ──
  const action = ((): ActionFiche | null => {
    const retard = dues.filter((f) => enRetard(f, now)).sort((a, b) => toISODate(a.date).localeCompare(toISODate(b.date)))[0];
    if (retard) {
      const d = parseDueDate(retard.date ?? null);
      return { titre: "Relance la facture", detail: `${joindre([retard.ref, retard.ht ? `${formatEuro(retard.ht)} HT` : ""])}, à payer depuis ${d ? `${nb(Math.max(1, daysSinceDue(d, now)), "jour")}` : "un moment"}. Le mail est prêt, tu le relis avant de l'envoyer.`, bouton: "Relancer", cible: { genre: "facture", id: retard.id }, relance: true };
    }
    if (attente) {
      const contact = o.contacts.find((c) => c.email && c.email.toLowerCase() === attente.email.toLowerCase());
      const qui = firstNameOf(contact?.nom) || brand;
      const j = daysSinceDue(new Date(attente.ts), now);
      return { titre: `Réponds à ${qui}`, detail: `« ${attente.subject.trim() || "Sans objet"} », reçu ${ilYA(j)}.`, bouton: "Répondre", cible: { genre: "mail", threadId: attente.threadId, box: attente.box } };
    }
    const relance = relancesAFaire((devis ?? []).map((d) => ({ ...d, ref: d.ref ?? "" })), o.today)[0];
    if (relance) return { titre: "Relance le devis", detail: `${relance.ref}, envoyé ${ilYA(relance.jours)}, sans réponse.`, bouton: "Ouvrir le devis", cible: { genre: "devis", ref: relance.ref } };
    for (const c of actives) {
      const a = actions.get(c.id);
      if (a?.chez === "toi") return { titre: a.titre, detail: joindre([[firstNameOf(c.creator), c.deliverables?.trim()].filter(Boolean).join(", "), a.detail]), bouton: "Ouvrir la collab", cible: { genre: "collab", id: c.id } };
    }
    const contact = o.contacts.find((c) => c.aRelancer && c.email);
    if (contact) return { titre: `Relance ${firstNameOf(contact.nom) || brand}`, detail: "Plus d'échange depuis un moment. Le mail est prêt, tu le relis avant de l'envoyer.", bouton: "Relancer", cible: { genre: "contact", id: contact.id }, relance: true };
    return null;
  })();

  const encaisse = (factures ?? []).filter((f) => f.status === "payee" && !f.commission).reduce((t, f) => t + (f.ht ?? 0), 0);
  return {
    resume: collabs.length || encaisse > 0 ? joindre([collabs.length > 0 && nb(collabs.length, "collab"), encaisse > 0 && `${formatEuro(encaisse)} HT encaissés`]) : "Nouvelle marque",
    phrase,
    action,
    collabs: collabs.map((c) => ligneCollab(c, actions.get(c.id) ?? null)),
    argent: devis || factures ? [...(devis ?? []).map((d) => ligneDevis(d, o.today)), ...(factures ?? []).map((f) => ligneFacture(f, collabs, now))] : null,
    contrats: contrats.map((c) => ({ id: c.id, titre: c.creatorLabel, detail: joindre([c.ref, c.ts > 0 && jour(c.ts)]), montant: ETAPE_META[c.etape].label, cible: { genre: "contrat", id: c.id } })),
    mails: mails.map((m) => ({ id: `${m.box}:${m.threadId}`, titre: m.subject.trim() || "Sans objet", detail: joindre([m.direction === "out" ? "Toi" : m.name || m.email, jour(m.ts)]), cible: { genre: "mail", threadId: m.threadId, box: m.box } })),
  };
}

/**
 * Recherche Gmail des échanges avec ces adresses (200 caractères au plus côté serveur) : autant
 * d'adresses que possible, sans la corbeille ni les indésirables. Vide : aucune adresse valide.
 */
export function rechercheMails(emails: readonly string[], max = 200): string {
  const fin = " -in:trash -in:spam";
  const uniques = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter((e) => /^[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(e)))];
  let dedans = "";
  for (const e of uniques) {
    const plus = `${dedans ? `${dedans} ` : ""}from:${e} to:${e}`;
    if (plus.length + fin.length + 2 > max) break;
    dedans = plus;
  }
  return dedans ? `{${dedans}}${fin}` : "";
}
