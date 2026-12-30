/**
 * Les marques sur « Aujourd'hui » (parcours agence, lot 1, 16 déc. 2026) : celles à relancer, le
 * chemin « du contact au paiement », et la phrase du haut de page. Aucune règle nouvelle, pour que
 * la page, le Pipeline, À contacter, les Devis et Alfred comptent pareil :
 *   - devis envoyé sans réponse (J+2, J+5, J+10) : `relancesAFaire` (lib/devisPlus.ts) ;
 *   - relance de prospection due : `sequencesDuJour` (lib/sequencesDuJour.ts) ;
 *   - marque contactée ou en négociation sans mouvement depuis 14 j : `joursImmobile`
 *     (lib/prospectMouvement.ts).
 * Une marque n'apparaît qu'une fois, avec la raison la plus proche de l'argent.
 * Logique PURE, testée par marquesDuJour.test.ts.
 */
import { MINUTES, isSnoozed, type TodayItem } from "./aujourdhui";
import { stageEnregistre } from "./collabTabs";
import { cachetAmount } from "./collabLinks";
import { isInProgress } from "./collabs";
import { relancesAFaire } from "./devisPlus";
import { invoiceTotals, type InvoiceDetailLike } from "./invoice";
import { formatEuro, parseAmount } from "./money";
import { cleMarque, joursImmobile, lireTouches, type ContactEchanges } from "./prospectMouvement";
import { etapeLabel, sequencesDuJour } from "./sequencesDuJour";
import { titleCase } from "./utils";

export type MarqueProspect = { id: string; brand: string; contact?: string | null; value: string | null; stage: string | null; creator?: string | null; contact_id?: string | null; updated_at?: string | null };
export type MarqueContact = ContactEchanges & { person?: string | null; email?: string | null };
export type MarqueSequence = { id: string; brand: string | null; person?: string | null; email?: string | null; sequence?: unknown; email_check?: unknown; touches?: unknown };
export type MarqueDevis = InvoiceDetailLike & { id: string; ref?: string; brand?: string; creator?: string; status?: string; sentAt?: string; createdAt?: string; dueDate?: string; relances?: string[] };
export type MarqueCollab = { step: number; status: string | null; cachet?: string | null };

export type MarqueLigne = {
  raison: "devis" | "sequence" | "immobile";
  brand: string;
  /** Étape du pipeline, en clair (« En négociation »). */
  etape: string;
  createur: string;
  personne: string;
  email: string;
  jours: number;
  /** Ligne du pipeline (pour « Classer »), et son étape enregistrée (pour « Annuler »). */
  prospectId?: string;
  stage?: string | null;
  /** Mails partis sans réponse depuis la dernière réponse de la marque (un par jour). */
  sansReponse?: number;
};

/** À partir de combien de mails sans réponse on propose de classer la marque plutôt que de relancer. */
export const SANS_REPONSE = 3;

/**
 * Mails envoyés à la marque depuis sa dernière réponse, comptés un par jour (le journal note
 * souvent le même mail deux fois : Gmail et la séquence). Fiche liée ou fiches du même nom.
 */
export function mailsSansReponse(p: Pick<MarqueProspect, "brand" | "contact_id">, contacts: readonly ContactEchanges[]): number {
  const k = cleMarque(p.brand);
  const touches = contacts.filter((c) => (p.contact_id && c.id === p.contact_id) || (k && cleMarque(c.brand) === k)).flatMap((c) => lireTouches(c.touches));
  const jour = (d: unknown) => String(d ?? "").slice(0, 10);
  const reponse = touches.filter((t) => t.kind === "reponse").reduce((m, t) => (jour(t.date) > m ? jour(t.date) : m), "");
  const jours = new Set(touches.filter((t) => t.canal === "email" && (t.kind === "contact" || t.kind === "relance") && /^\d{4}-\d{2}-\d{2}$/.test(jour(t.date)) && jour(t.date) > reponse).map((t) => jour(t.date)));
  return jours.size;
}

const ETAPE: Record<string, string> = { Contact: "Contactée", Négociation: "En négociation" };
const propre = (v: string | null | undefined) => {
  const s = (v ?? "").trim();
  return s === "—" ? "" : s;
};
const joindre = (l: (string | false)[]) => l.filter(Boolean).join(" · ");

/** Marques contactées ou en négociation : les seules qu'on peut relancer (une marque repérée n'a encore rien reçu). */
export function pistesARelancer(prospects: readonly MarqueProspect[]): MarqueProspect[] {
  return prospects.filter((p) => ETAPE[stageEnregistre(p.stage) ?? ""]);
}

export function marquesDuJour(o: {
  /** null : pas encore lu, ou page fermée à ce profil. */
  prospects: readonly MarqueProspect[] | null;
  /** Fiches des marques du pipeline. null tant qu'elles ne sont pas lues : pas de faux « sans nouvelle ». */
  contacts: readonly MarqueContact[] | null;
  sequences: readonly MarqueSequence[] | null;
  devis: readonly MarqueDevis[] | null;
  snoozed: Record<string, string>;
  /** Aujourd'hui « AAAA-MM-JJ ». */
  today: string;
  now: number;
}): TodayItem[] {
  const vues = new Set<string>();
  const out: TodayItem[] = [];
  const ajoute = (id: string, l: MarqueLigne, sub: string, montant: number, verb = "Relancer") => {
    const cle = cleMarque(l.brand);
    // Reportée à demain : la marque ne revient pas par une autre raison.
    if (cle && vues.has(cle)) return;
    if (cle) vues.add(cle);
    if (isSnoozed(o.snoozed, id, o.today)) return;
    out.push({ id, kind: "marque", section: "marques", title: l.brand || l.personne || l.email || "Marque", sub, meta: montant > 0 ? formatEuro(montant) : "", tone: "wait", verb, minutes: MINUTES.marque, marque: l, ...(montant > 0 ? { amount: montant } : {}) });
  };

  const devis = o.devis ?? [];
  for (const r of relancesAFaire(devis.map((d) => ({ ...d, ref: d.ref ?? "" })), o.today)) {
    const d = devis.find((x) => x.id === r.id);
    const ht = d ? invoiceTotals(0, d, 0).ht : 0;
    ajoute(
      `mq:devis:${r.id}:${r.relance}`,
      { raison: "devis", brand: r.marque, etape: "Devis envoyé", createur: titleCase(r.createur), personne: "", email: r.email, jours: r.jours },
      joindre([`Devis envoyé il y a ${r.jours} j`, r.expire && "validité dépassée"]),
      ht,
    );
  }

  const pistes = pistesARelancer(o.prospects ?? []);
  const immobiles = (o.contacts ? pistes : [])
    .map((p) => ({ p, jours: joursImmobile(p, o.contacts ?? [], o.now), nego: stageEnregistre(p.stage) === "Négociation" }))
    .filter((x): x is typeof x & { jours: number } => x.jours !== null)
    .sort((a, b) => Number(b.nego) - Number(a.nego) || b.jours - a.jours);
  const ajouteImmobile = ({ p, jours }: (typeof immobiles)[number]) => {
    const k = cleMarque(p.brand);
    const fiches = (o.contacts ?? []).filter((c) => c.email && ((p.contact_id && c.id === p.contact_id) || cleMarque(c.brand) === k));
    const fiche = fiches.find((c) => c.id === p.contact_id) ?? fiches.find((c) => propre(c.person)) ?? fiches[0];
    const etape = ETAPE[stageEnregistre(p.stage) ?? ""] ?? "";
    const sansReponse = mailsSansReponse(p, o.contacts ?? []);
    const classer = sansReponse >= SANS_REPONSE;
    ajoute(
      `mq:nego:${p.id}`,
      { raison: "immobile", brand: p.brand, etape, createur: titleCase(p.creator ?? ""), personne: propre(fiche?.person) || propre(p.contact), email: fiche?.email ?? "", jours, prospectId: p.id, stage: p.stage, sansReponse },
      classer ? `${etape} · ${sansReponse} mails sans réponse` : `${etape} · rien depuis ${jours} j`,
      parseAmount(propre(p.value)),
      classer ? "Classer" : "Relancer",
    );
  };

  immobiles.filter((x) => x.nego).forEach(ajouteImmobile);
  // Une relance déjà partie attend juste le passage de la relève : rien à faire.
  for (const d of sequencesDuJour(o.sequences ?? [], o.today).filter((x) => !x.partie)) {
    const c = d.r;
    ajoute(
      `mq:seq:${c.id}:${d.seq.etape ?? ""}`,
      { raison: "sequence", brand: propre(c.brand), etape: etapeLabel(d.seq.etape), createur: titleCase(d.seq.createur ?? ""), personne: propre(c.person), email: c.email ?? "", jours: d.retard },
      joindre([etapeLabel(d.seq.etape), d.retard > 0 ? `${d.retard} j de retard` : "pour aujourd'hui"]),
      0,
    );
  }
  immobiles.filter((x) => !x.nego).forEach(ajouteImmobile);
  return out;
}

// ── Du contact au paiement ──────────────────────────────────────────────────
export type Palier = { id: "contactees" | "negociation" | "production" | "facturer" | "encaisser"; label: string; nombre: number; montant: number };

/** Les paliers d'une marque, du premier contact à l'argent reçu. Une source absente (null) retire ses paliers. */
export function cheminPaiement(o: {
  prospects: readonly MarqueProspect[] | null;
  collabs: readonly MarqueCollab[] | null;
  /** null : le profil ne voit pas l'argent. */
  factures: readonly { status: string; amount: string | null }[] | null;
}): Palier[] {
  const out: Palier[] = [];
  if (o.prospects) {
    const a = (s: string) => (o.prospects ?? []).filter((p) => stageEnregistre(p.stage) === s);
    const somme = (l: MarqueProspect[]) => l.reduce((t, p) => t + parseAmount(propre(p.value)), 0);
    out.push({ id: "contactees", label: "Contactées", nombre: a("Contact").length, montant: 0 });
    out.push({ id: "negociation", label: "En négociation", nombre: a("Négociation").length, montant: somme(a("Négociation")) });
  }
  if (o.collabs) {
    const enCours = o.collabs.filter((c) => isInProgress(c.status, c.step));
    const aFacturer = enCours.filter((c) => c.step === 7);
    out.push({ id: "production", label: "En production", nombre: enCours.filter((c) => c.step < 7).length, montant: 0 });
    out.push({ id: "facturer", label: "À facturer", nombre: aFacturer.length, montant: o.factures ? aFacturer.reduce((t, c) => t + cachetAmount(c.cachet), 0) : 0 });
  }
  if (o.factures) {
    const dues = o.factures.filter((f) => !["payee", "annulee", "brouillon"].includes(f.status));
    out.push({ id: "encaisser", label: "À encaisser", nombre: dues.length, montant: dues.reduce((t, f) => t + parseAmount(f.amount), 0) });
  }
  return out;
}

// ── La phrase du haut ───────────────────────────────────────────────────────
/** Un morceau de phrase : `fort` = l'important (en noir), le reste en gris. */
export type Morceau = { texte: string; fort?: boolean };

/** Montant en grand : espace insécable pleine, la fine se lit mal à cette taille. */
const euros = (n: number) => formatEuro(n).replace(/\u202f/g, "\u00a0");
const dunSeulBloc = (t: string) => t.replace(/ /g, "\u00a0");
const nb = (n: number, un: string, des = `${un}s`) => `${n} ${n > 1 ? des : un}`;

/** « Tu as 6 choses à faire, dont 3 marques à relancer. Décembre : 3 400 € signés sur 8 000 € visés. » */
export function phraseDuJour(o: { choses: number; marques: number; retard: number; mois?: { nom: string; signe: number; cible: number } | null }): Morceau[] {
  const out: Morceau[] = [];
  const marques = Math.min(o.marques, o.choses);
  if (o.choses === 0) out.push({ texte: "Rien à faire", fort: true }, { texte: " pour l'instant." });
  else if (marques === o.choses) out.push({ texte: "Tu as " }, { texte: nb(marques, "marque"), fort: true }, { texte: " à relancer." });
  else {
    out.push({ texte: "Tu as " }, { texte: nb(o.choses, "chose"), fort: true }, { texte: " à faire" });
    if (marques) out.push({ texte: ", dont " }, { texte: nb(marques, "marque"), fort: true }, { texte: " à relancer." });
    else if (o.retard) out.push({ texte: ", dont " }, { texte: `${o.retard} en retard`, fort: true }, { texte: "." });
    else out.push({ texte: "." });
  }
  if (o.mois && o.mois.cible > 0) {
    const nom = o.mois.nom.charAt(0).toUpperCase() + o.mois.nom.slice(1);
    if (o.mois.signe >= o.mois.cible)
      out.push({ texte: ` Objectif de ${o.mois.nom} dépassé : ` }, { texte: `${euros(o.mois.signe)} signés`, fort: true }, { texte: ` pour ${euros(o.mois.cible)} visés.` });
    else out.push({ texte: ` ${nom} : ` }, { texte: `${euros(o.mois.signe)} signés`, fort: true }, { texte: ` sur ${euros(o.mois.cible)} visés.` });
  }
  return out;
}

/**
 * La même en court pour l'accueil de l'app iPhone, sur le modèle de celle de Collabs (Marc, 30 déc. 2026) :
 * l'important d'abord, en noir, la suite en gris. Rien sur le mois : la carte de l'objectif le dit dessous.
 */
export function phraseCourte(o: { choses: number; marques: number; retard: number; rdv: number }): Morceau[] {
  const marques = Math.min(o.marques, o.choses);
  if (o.choses === 0) return [{ texte: "Rien à faire", fort: true }, { texte: o.rdv ? `, ${nb(o.rdv, "rendez-vous", "rendez-vous")} dans la journée.` : " pour l'instant." }];
  if (marques === o.choses) return [{ texte: nb(marques, "marque"), fort: true }, { texte: ` attend${marques > 1 ? "ent" : ""} ta relance.` }];
  // La fin ne se coupe pas : si la phrase passe à la ligne, c'est après la virgule.
  const reste = marques ? `, ${dunSeulBloc(`dont ${nb(marques, "marque")} à relancer.`)}` : o.retard ? `, ${dunSeulBloc(`dont ${o.retard} en retard.`)}` : ".";
  return [{ texte: nb(o.choses, "chose"), fort: true }, { texte: ` attend${o.choses > 1 ? "ent" : ""} ton action${reste}` }];
}
