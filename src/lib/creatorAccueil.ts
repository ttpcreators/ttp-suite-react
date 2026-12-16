import { DEVISE_SIGNE, lireCachet, type CachetDevise } from "../../supabase/functions/_shared/cachet.ts";
import { netShare } from "./creatorGains";
import { formatEuro } from "./money";
import { invoiceForCollab, type NextStep, type NsInvoice } from "./creatorNextStep";

/**
 * Accueil de l'espace créateur (logique PURE, testée) : la phrase du haut, une seule liste de
 * choses à faire, et « ta part » d'une collab avant sa facture. Voir docs/PARCOURS.md, lot 2.
 */

/** Une collab est signée une fois l'étape 1 (Signature) passée. */
const PREMIERE_ETAPE_SIGNEE = 2;

export type PartCollab = { montant: number; devise: CachetDevise };

/**
 * Ce que le créateur touchera pour une collab signée pas encore facturée (décision de Marc,
 * 16 déc. 2026) : le cachet moins la commission de sa fiche, même calcul que la page Gains.
 * null (rien n'est affiché) : pas encore signée, déjà facturée (le montant est alors dans
 * « Tes gains »), gifting, affiliation même avec un fixe, cachet vide ou illisible.
 */
export function partDeCollab(
  c: { id: string; brand: string; step: number; status: string | null; cachet?: string | null },
  invoices: readonly (NsInvoice & { status?: string | null })[],
  ratePct: number,
): PartCollab | null {
  if (c.step < PREMIERE_ETAPE_SIGNEE || c.status === "perdue" || c.status === "archivee") return null;
  if (invoices.some((i) => i.status !== "annulee" && invoiceForCollab(i, c))) return null;
  const l = lireCachet(c.cachet);
  if (!l.lisible || l.gifting || l.affiliation || !l.montant) return null;
  const montant = netShare(l.montant, ratePct);
  return montant > 0 ? { montant, devise: l.devise } : null;
}

/** « 640 € », « 400 $ » : même écriture que les gains, avec le signe de la devise du cachet. */
export function montantDevise(montant: number, devise: CachetDevise): string {
  return formatEuro(montant).replace("€", DEVISE_SIGNE[devise]);
}

/** Ce qui attend le créateur sans être déjà une étape : messages de marques, mot de l'agence, brief à lire. */
export type Attente =
  | { kind: "mail"; n: number }
  | { kind: "agence"; todoId: string; text: string }
  | { kind: "brief"; briefId: string; brand: string };

export type AFaire = { id: string } & ({ type: "etape"; etape: NextStep } | { type: "attente"; attente: Attente });

const cleAttente = (a: Attente) => (a.kind === "mail" ? "mail" : a.kind === "agence" ? `agence:${a.todoId}` : `brief:${a.briefId}`);

/**
 * Tout ce qu'il y a à faire, une seule fois : la prochaine étape d'abord, puis ce qui l'attend,
 * puis les étapes suivantes. Une attente déjà couverte par une étape (même tâche, même brief)
 * n'est pas répétée. Sans étape, la première attente devient la prochaine étape.
 */
export function listeAFaire(etapes: readonly NextStep[], attentes: readonly Attente[]): AFaire[] {
  const couverte = (a: Attente) =>
    etapes.some(({ target: g }) =>
      (a.kind === "agence" && g.tab === "todo" && g.todoId === a.todoId) ||
      (a.kind === "brief" && g.tab === "missions" && g.briefId === a.briefId));
  const e: AFaire[] = etapes.map((etape) => ({ id: etape.id, type: "etape", etape }));
  const w: AFaire[] = attentes.filter((a) => !couverte(a)).map((attente) => ({ id: cleAttente(attente), type: "attente", attente }));
  return [...e.slice(0, 1), ...w, ...e.slice(1)];
}

/** La phrase du haut : clé française ; {salut}, {name}, {a} (choses à faire) et {b} (collabs) sont remplis à l'affichage. */
export function phraseAccueil(choses: number, collabs: number): string {
  if (choses > 0) return collabs > 0 ? "{salut} {name}. {a} à faire, {b} en cours." : "{salut} {name}. {a} à faire.";
  return collabs > 0 ? "{salut} {name}. {a}, {b} en cours." : "{salut} {name}. {a}.";
}

/**
 * Un contenu à rendre s'envoie directement depuis la carte une fois le brief lu. Sinon (brief
 * jamais ouvert, ou étape « Lire le brief ») le bouton ouvre d'abord le brief.
 */
export function etapeEnvoieContenu(s: Pick<NextStep, "id" | "kind">, briefLu: boolean): boolean {
  return s.kind === "deliverable" && !s.id.startsWith("brief-read:") && briefLu;
}
