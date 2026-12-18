import { contenuDejaEnvoye } from "./contenuEnvoye";
import type { NsDoc } from "./creatorNextStep";
import { isInProgress, stepDef } from "./collabs";
import { prochaineAction } from "./collabQui";
import { isOverdueInvoice } from "./relance";
import { fmtDay } from "./dates";
import { firstNameOf } from "./collabLinks";

/**
 * La vraie action d'une collab (docs/PARCOURS.md, lot 4) : à chaque étape, ce que fait le gros
 * bouton et chez qui est la collab. Logique PURE, testée par collabAction.test.ts.
 * Le bouton PRÉPARE (un brief à relire, un message, un mail, un brouillon de facture) : rien ne
 * part ni n'est émis ici. « C'est déjà fait » garde l'ancien geste (étape suivante).
 */

export type Chez = "toi" | "createur" | "marque" | "fondateur";
export const CHEZ_LABEL: Record<Chez, string> = {
  toi: "À toi",
  createur: "Chez le créateur",
  marque: "Chez la marque",
  fondateur: "Chez un fondateur",
};
export const CHEZ_ORDRE: Chez[] = ["toi", "fondateur", "createur", "marque"];

export type RelanceMotif = "concept" | "contenu" | "publication" | "stats" | "facturation";
export type Geste =
  | "choisir-createur"
  | "creer-brief" | "completer-brief" | "envoyer-brief" | "ouvrir-briefs"
  | "valider-concept"
  | "envoyer-contenu"
  | "creer-facture" | "ouvrir-facture" | "ouvrir-facture-createur" | "relancer-paiement"
  | "verser" | "bilan"
  | "passer";

export type ActionCollab = {
  chez: Chez;
  /** Ce qu'il y a à faire, en titre de la fiche. */
  titre: string;
  detail: string;
  /** Absent : rien à faire d'ici (on attend, ou c'est à un fondateur). */
  geste?: Geste | { relancer: RelanceMotif };
  /** Gros bouton de la fiche, et bouton court de la liste. */
  bouton?: string;
  court?: string;
  /** Ligne de la liste, quand « étape · depuis 3 j » ne suffit pas. */
  ligne?: string;
};

export type CollabPourAction = { id: string; brand: string; creator: string | null; deliverables: string | null; step: number; status: string };
export type BriefFaits = { id: string; consignes?: string | null; objectif?: string | null; resume?: unknown; pdf?: unknown; read_at?: string | null; concept?: string | null; concept_status?: string | null };
export type FactureFaits = { id: string; ref: string; status: string; date: string | null; created_at?: string | null };
export type FaitsCollab = {
  /** null : aucun brief ; undefined : pas lu (on ne devine pas). */
  brief: BriefFaits | null | undefined;
  /** Un contenu du créateur est arrivé. */
  contenu: boolean;
  facture: FactureFaits | null | undefined;
  /** Voit la facturation et les reversements. */
  fondateur: boolean;
  /** Produits offerts : ni facture ni versement. */
  gifting: boolean;
  /**
   * « Créateur encaisse » : la marque paie le créateur directement. Rien à lui verser ; la facture
   * de l'agence est sa commission, en brouillon jusqu'à ce que le créateur soit payé.
   */
  payeeAuCreateur: boolean;
  /** Sa facture à la marque (src/lib/factureCreateur.ts). undefined : pas lue, ou pas encore activée. */
  factureCreateur?: { ref: string; echeance: string; envoyee_at: string | null; payee_le: string | null } | null;
};

const plein = (s: unknown) => {
  const t = String(s ?? "").trim();
  return t !== "" && !/^[—–-]+$/.test(t);
};

/** Le brief dit-il quoi faire ? (celui créé avec la collab n'a que la marque et les livrables) */
export function briefPret(b: BriefFaits): boolean {
  const r = (b.resume ?? null) as Record<string, unknown> | null;
  const resume = !!r && Object.values(r).some((v) => Array.isArray(v) && v.length > 0);
  return plein(b.consignes) || plein(b.objectif) || resume || !!b.pdf;
}

/** La facture qui compte pour la collab : en retard, puis attendue, puis brouillon, puis payée. Jamais une annulée. */
export function factureDeLaCollab<F extends FactureFaits>(factures: readonly F[], now: Date = new Date()): F | null {
  const rang = (f: F) => (isOverdueInvoice(f, now) ? 0 : f.status === "brouillon" ? 2 : f.status === "payee" ? 3 : 1);
  return factures
    .filter((f) => f.status !== "annulee")
    .sort((a, b) => rang(a) - rang(b) || String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")))[0] ?? null;
}

type Depot = NsDoc & { creator?: string | null };
/** Les contenus déposés par le créateur de CETTE collab (moins de 30 jours, même règle que son espace). */
export function contenusDeLaCollab<D extends Depot>(docs: readonly D[], c: Pick<CollabPourAction, "id" | "brand" | "creator">, now: Date = new Date()): D[] {
  const qui = String(c.creator ?? "").trim().toLowerCase();
  if (!qui) return [];
  return docs.filter((d) => String(d.creator ?? "").trim().toLowerCase() === qui && contenuDejaEnvoye([d], { brand: c.brand, collabId: c.id }, now));
}

/** Fin de phrase après une date : « 10 déc. » porte déjà son point. */
const point = (s: string) => (s.endsWith(".") ? s : `${s}.`);
const FONDATEUR = (titre: string): ActionCollab => ({ chez: "fondateur", titre, detail: "À faire par un fondateur." });

/** null : collab bouclée, perdue ou archivée. */
export function actionCollab(c: CollabPourAction, f: FaitsCollab, now: Date = new Date()): ActionCollab | null {
  if (!isInProgress(c.status, c.step)) return null;
  const prenom = firstNameOf(c.creator);
  const marque = c.brand.trim() || "La marque";
  const qui = prenom || "le créateur";
  if (c.step <= 6 && !prenom) {
    return { chez: "toi", titre: "Choisis le créateur", detail: "Cette collab n'a pas encore de créateur.", geste: "choisir-createur", bouton: "Choisir le créateur", court: "Choisir" };
  }
  const relancer = (motif: RelanceMotif, titre: string, detail: string): ActionCollab => ({
    chez: "createur", titre, detail, geste: { relancer: motif }, bouton: `Relancer ${prenom}`, court: "Relancer",
  });

  switch (c.step) {
    case 1:
      if (f.brief === undefined) return { chez: "toi", titre: "Envoie le brief", detail: "La collab est signée.", geste: "ouvrir-briefs", bouton: "Ouvrir les briefs", court: "Ouvrir" };
      if (f.brief === null) return { chez: "toi", titre: "Crée le brief", detail: "La collab est signée, elle n'a pas encore de brief.", geste: "creer-brief", bouton: "Créer le brief", court: "Créer" };
      if (!briefPret(f.brief)) return { chez: "toi", titre: "Complète le brief", detail: `Il ne dit pas encore à ${prenom} quoi faire.`, geste: "completer-brief", bouton: "Compléter le brief", court: "Compléter" };
      return { chez: "toi", titre: "Envoie le brief", detail: `La collab est signée et le brief est prêt pour ${prenom}.`, geste: "envoyer-brief", bouton: "Envoyer le brief", court: "Envoyer" };
    case 2:
      if (f.brief?.concept_status === "propose" && plein(f.brief.concept)) {
        return { chez: "toi", titre: "Valide le concept", detail: `${prenom} a proposé son idée.`, geste: "valider-concept", bouton: "Voir le concept", court: "Valider", ligne: "Concept proposé" };
      }
      return relancer("concept", "Concept attendu", f.brief?.read_at ? `${prenom} a lu le brief, son idée n'est pas encore arrivée.` : f.brief ? `${prenom} n'a pas encore marqué le brief comme lu.` : `${prenom} doit proposer son idée.`);
    case 3:
    case 4:
      if (f.contenu) return { chez: "toi", titre: "Envoie le contenu à la marque", detail: `${prenom} a envoyé son contenu. Le mail pour ${marque} est prêt.`, geste: "envoyer-contenu", bouton: "Préparer le mail", court: "Envoyer", ligne: "Contenu reçu" };
      return relancer("contenu", c.step === 3 ? "Tournage à faire" : "Contenu attendu", `${prenom} n'a pas encore envoyé son contenu.`);
    case 5:
      return relancer("publication", "Publication attendue", `Une fois le contenu validé par ${marque}, ${prenom} publie et ajoute son lien.`);
    case 6:
      return relancer("stats", "Stats attendues", `C'est publié. ${prenom} ajoute ses stats au bout de 7 jours.`);
    case 7:
      if (f.gifting) return { chez: "toi", titre: "Rien à facturer", detail: "Cette collab est en produits offerts.", geste: "passer", bouton: "Continuer", court: "Continuer" };
      if (!f.fondateur) return FONDATEUR("Facture à créer");
      if (f.payeeAuCreateur && f.factureCreateur === null && !f.facture) return { chez: "toi", titre: "Prépare les deux factures", detail: `Celle de ${qui} à ${marque}, et ta commission en brouillon.`, geste: "creer-facture", bouton: "Préparer les factures", court: "Facturer" };
      if (f.payeeAuCreateur && f.factureCreateur && !f.factureCreateur.envoyee_at && !f.factureCreateur.payee_le) return { chez: "toi", titre: "Envoie la facture à la marque", detail: `${f.factureCreateur.ref} est prête.`, geste: "ouvrir-facture-createur", bouton: "Ouvrir la facture", court: "Envoyer", ligne: "Facture à envoyer" };
      if (f.payeeAuCreateur && !f.facture) return { chez: "toi", titre: "Prépare ta commission", detail: `Elle reste en brouillon jusqu'à ce que ${marque} ait payé ${qui}.`, geste: "creer-facture", bouton: "Préparer la commission", court: "Préparer" };
      if (f.payeeAuCreateur && f.facture?.status === "brouillon") return { chez: "toi", titre: "Ta commission est prête", detail: `${f.facture.ref} reste en brouillon jusqu'à ce que ${marque} ait payé ${qui}.`, geste: "passer", bouton: "Continuer", court: "Continuer", ligne: "Commission en brouillon" };
      if (f.facture) return ouvrirFacture(f.facture);
      return { chez: "toi", titre: "Crée la facture", detail: "Le brouillon est prérempli. Tu le relis avant de l'envoyer.", geste: "creer-facture", bouton: "Créer la facture", court: "Facturer" };
    case 8: {
      if (f.gifting) return { chez: "toi", titre: "Rien à encaisser", detail: "Cette collab est en produits offerts.", geste: "passer", bouton: "Continuer", court: "Continuer" };
      if (!f.fondateur) return { ...FONDATEUR("Paiement attendu"), chez: "marque", detail: "Un fondateur suit le paiement." };
      const iv = f.facture;
      if (f.payeeAuCreateur && f.factureCreateur && (!iv || iv.status === "brouillon")) {
        const fc = f.factureCreateur;
        const le = fmtDay(fc.echeance);
        if (fc.payee_le) return { chez: "toi", titre: "La facture est payée", detail: `${marque} a payé ${qui}.`, geste: "passer", bouton: "Continuer", court: "Continuer", ligne: "Facture payée" };
        if (isOverdueInvoice({ date: fc.echeance, status: "attente" }, now)) return { chez: "toi", titre: "Relance le paiement", detail: `${fc.ref} devait être réglée à ${qui} le ${point(le)}`, geste: "ouvrir-facture-createur", bouton: "Ouvrir la facture", court: "Relancer", ligne: `À payer depuis le ${le}` };
        return { chez: "marque", titre: "Paiement attendu", detail: `${marque} paie ${qui} directement, avant le ${point(le)} Ta commission attend d'ici là.`, ligne: `À payer avant le ${le}` };
      }
      if (f.payeeAuCreateur && (!iv || iv.status === "brouillon")) return { chez: "marque", titre: "Paiement attendu", detail: `${marque} paie ${qui} directement.${iv ? " Ta commission reste en brouillon d'ici là." : ""}` };
      if (iv?.status === "brouillon") return ouvrirFacture(iv);
      if (iv?.status === "payee") return { chez: "toi", titre: "La facture est payée", detail: `${iv.ref} est réglée.`, geste: "passer", bouton: "Continuer", court: "Continuer", ligne: "Facture payée" };
      if (iv && isOverdueInvoice(iv, now)) {
        const le = iv.date ? fmtDay(iv.date) : "";
        return { chez: "toi", titre: "Relance le paiement", detail: `${iv.ref} devait être réglée${point(le ? ` le ${le}` : "")} Le mail est prêt.`, geste: "relancer-paiement", bouton: "Relancer le paiement", court: "Relancer", ligne: le ? `À payer depuis le ${le}` : "Paiement en retard" };
      }
      const le = iv?.date ? fmtDay(iv.date) : "";
      return { chez: f.payeeAuCreateur ? "createur" : "marque", titre: "Paiement attendu", detail: le ? `${iv?.ref} est à régler avant le ${point(le)}` : "La facture est partie, le paiement n'est pas encore noté.", ...(le ? { ligne: `À payer avant le ${le}` } : {}) };
    }
    case 9:
      if (f.gifting) return { chez: "toi", titre: "Rien à verser", detail: "Cette collab est en produits offerts.", geste: "passer", bouton: "Continuer", court: "Continuer" };
      if (f.payeeAuCreateur && f.fondateur) return commission(f.facture, qui, now);
      if (!f.fondateur) return FONDATEUR("Créateur à payer");
      return { chez: "toi", titre: prenom ? `Verse sa part à ${prenom}` : "Verse sa part au créateur", detail: "La marque a payé. Fais le virement, puis note-le dans Reversements.", geste: "verser", bouton: "Ouvrir Reversements", court: "Verser" };
    default:
      return { chez: "toi", titre: "Prépare le bilan", detail: `Les chiffres de la collab sont déjà remplis pour ${marque}.`, geste: "bilan", bouton: "Préparer le bilan", court: "Bilan" };
  }
}

/** « Créateur encaisse », une fois le créateur payé : c'est le moment d'envoyer la commission. */
function commission(iv: FactureFaits | null | undefined, qui: string, now: Date): ActionCollab {
  const paye = `La marque a payé ${qui}.`;
  if (iv === null) return { chez: "toi", titre: "Crée ta commission", detail: `${paye} Le brouillon est prérempli.`, geste: "creer-facture", bouton: "Créer la commission", court: "Facturer" };
  if (iv?.status === "brouillon") return { chez: "toi", titre: "Envoie ta commission", detail: `${paye} ${iv.ref} peut partir.`, geste: "ouvrir-facture", bouton: "Ouvrir la facture", court: "Ouvrir", ligne: "Commission à envoyer" };
  if (!iv || iv.status === "payee") return { chez: "toi", titre: "Rien à verser", detail: iv ? `${paye} Ta commission est réglée.` : paye, geste: "passer", bouton: "Continuer", court: "Continuer" };
  const le = iv.date ? fmtDay(iv.date) : "";
  if (isOverdueInvoice(iv, now)) return { chez: "toi", titre: "Relance ta commission", detail: `${iv.ref} devait être réglée${point(le ? ` le ${le}` : "")} Le mail est prêt.`, geste: "relancer-paiement", bouton: "Relancer le paiement", court: "Relancer", ligne: "Commission en retard" };
  return { chez: "createur", titre: "Commission attendue", detail: `${iv.ref} est à régler${point(le ? ` avant le ${le}` : "")}`, ligne: le ? `À payer avant le ${le}` : "Commission envoyée" };
}

function ouvrirFacture(iv: FactureFaits): ActionCollab {
  if (iv.status === "brouillon") return { chez: "toi", titre: "Envoie la facture", detail: `${iv.ref} est encore en brouillon.`, geste: "ouvrir-facture", bouton: "Ouvrir la facture", court: "Ouvrir", ligne: "Facture en brouillon" };
  return { chez: "toi", titre: "La facture existe déjà", detail: `${iv.ref} est reliée à cette collab. Vérifie qu'elle est partie.`, geste: "ouvrir-facture", bouton: "Ouvrir la facture", court: "Ouvrir", ligne: "Facture créée" };
}

/** « depuis 3 j », « hier », « aujourd'hui ». */
export function depuis(jours: number | null): string {
  if (jours === null) return "";
  return jours <= 0 ? "aujourd'hui" : jours === 1 ? "hier" : `depuis ${jours} j`;
}

export type LigneCollab<R> = { row: R; action: ActionCollab; jours: number | null; retard: boolean; texte: string };

/** Les collabs en cours rangées par « chez qui », les plus en retard d'abord. */
export function rangerCollabs<R extends CollabPourAction>(rows: readonly R[], action: (r: R) => ActionCollab | null, jours: (r: R) => number | null): { chez: Chez; lignes: LigneCollab<R>[] }[] {
  const lignes = rows.flatMap((row): LigneCollab<R>[] => {
    const a = action(row);
    if (!a) return [];
    const j = jours(row);
    const retard = prochaineAction(row.step, j)?.enRetard ?? false;
    return [{ row, action: a, jours: j, retard, texte: a.ligne ?? [stepDef(row.step).short, depuis(j)].filter(Boolean).join(" · ") }];
  });
  return CHEZ_ORDRE
    .map((chez) => ({
      chez,
      lignes: lignes.filter((l) => l.action.chez === chez).sort((a, b) => Number(b.retard) - Number(a.retard) || (b.jours ?? -1) - (a.jours ?? -1)),
    }))
    .filter((g) => g.lignes.length > 0);
}

/** La phrase du haut : l'important, puis le reste. */
export function phraseCollabs(aToi: number, ailleurs: number): { fort: string; suite: string } {
  const s = (n: number) => (n > 1 ? "s" : "");
  const reste = ailleurs > 0 ? `, ${ailleurs} avance${ailleurs > 1 ? "nt" : ""} sans toi.` : ".";
  if (aToi > 0) return { fort: `${aToi} collab${s(aToi)}`, suite: ` attend${aToi > 1 ? "ent" : ""} ton action${reste}` };
  if (ailleurs > 0) return { fort: "Rien à faire", suite: `, ${ailleurs} collab${s(ailleurs)} avance${ailleurs > 1 ? "nt" : ""} sans toi.` };
  return { fort: "Aucune collab", suite: " en cours." };
}

/** Message prêt pour le créateur, dans la langue de son espace. Relu et envoyé par l'agence. */
export function messageRelance(motif: RelanceMotif, c: Pick<CollabPourAction, "brand" | "creator">, lang: "fr" | "en" = "fr"): string {
  const p = firstNameOf(c.creator);
  const m = c.brand.trim();
  if (lang === "en") {
    const hi = `Hi${p ? ` ${p}` : ""}, `;
    return hi + {
      concept: `have you had a chance to look at the ${m} brief? Add your idea in your space and we'll get it approved.`,
      contenu: `how is the content for ${m} coming along? As soon as it's ready, send it from your space.`,
      publication: `when are you planning to post for ${m}? Once it's live, add the link in your space.`,
      stats: `could you add the stats for your ${m} post in your space? We need them for the brand.`,
      facturation: `to send your invoice to ${m}, I need your billing details. Open your space, then "My details", "Invoicing": it takes two minutes.`,
    }[motif];
  }
  const hello = `Hello${p ? ` ${p}` : ""}, `;
  return hello + {
    concept: `tu as pu regarder le brief ${m} ? Propose ton idée dans ton espace et on la fait valider.`,
    contenu: `tu en es où du contenu pour ${m} ? Dès qu'il est prêt, envoie-le depuis ton espace.`,
    publication: `tu penses publier quand pour ${m} ? Une fois en ligne, ajoute le lien dans ton espace.`,
    stats: `tu peux ajouter les stats de ton post ${m} dans ton espace ? On en a besoin pour la marque.`,
    facturation: `pour envoyer ta facture à ${m}, il me manque tes infos de facturation. Ouvre ton espace, puis « Mes informations », « Facturation » : ça prend deux minutes.`,
  }[motif];
}

/** Mail prêt pour la marque, avec les liens du contenu. Il ne part qu'avec « Envoyer ». */
export function mailContenu(c: Pick<CollabPourAction, "brand" | "creator">, liens: readonly string[], prenomContact?: string | null): { subject: string; body: string } {
  const qui = firstNameOf(c.creator);
  const bonjour = prenomContact?.trim() ? `Bonjour ${prenomContact.trim()},` : "Bonjour,";
  const contenu = liens.length ? `Voici le contenu de ${qui} pour ${c.brand.trim()} :\n${liens.join("\n")}` : `Voici en pièce jointe le contenu de ${qui} pour ${c.brand.trim()}.`;
  return {
    subject: `${c.brand.trim()} × ${qui} : contenu à valider`,
    body: `${bonjour}\n\n${contenu}\n\nVous pouvez me dire si c'est validé, ou ce qu'il faut ajuster ?\n\nMerci,\nTTP Creators`,
  };
}
