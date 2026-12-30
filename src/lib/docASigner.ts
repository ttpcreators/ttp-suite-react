import { estMiseEnPageIphone } from "./appNative";
import { sourceSignee } from "./fichierSur";
import type { OutAttachment } from "./mailSend";

/**
 * Un document reçu (glissé dans l'app, partagé depuis une autre app de l'iPhone, joint à un mail) ou
 * à signer. N'importe quelle page le confie d'ici à `components/documents-recus.tsx`, monté une fois
 * par espace, qui le range ou ouvre l'écran de signature.
 */
export type DocASigner = {
  nom: string;
  /** Lu seulement quand il le faut (lien signé, pièce d'un mail). */
  lire: () => Promise<Blob>;
  type?: string;
  createur?: string | null;
  /** Créateur à qui le proposer une fois signé (« Partager avec Léna »), sinon celui cité dans le nom. */
  pour?: string | null;
  collabId?: string | null;
  /** Sa ligne dans Documents : la copie signée s'en souvient (`sourceSignee`). */
  source?: string;
  /** Le mail d'où il vient : le document signé peut s'y joindre. */
  joindre?: (piece: OutAttachment) => void;
  /** Un contrat de l'app : signature, mention, date et paraphes se posent dès l'ouverture, il reste à vérifier. */
  pret?: boolean;
  /** Range le PDF signé à sa façon, au lieu d'ajouter une ligne dans Documents. */
  ranger?: (fichier: File) => Promise<{ id: string; path: string } | null>;
  /** Signé et rangé : la page qui l'a confié en prend note. */
  fini?: (d: { id: string; path: string; fichier: File }) => void;
  /** Proposé en premier une fois signé, à la place de « Envoyer par mail ». */
  suite?: { label: string; lancer: (d: { id: string; fichier: File }) => void };
};
export type Demande = { quoi: "ranger"; fichier: File; joindre?: DocASigner["joindre"]; createur?: string | null; /** « Enregistrer » déjà choisi : droit au formulaire. */ direct?: boolean } | { quoi: "signer"; doc: DocASigner } | { quoi: "choisir" };

let hote: ((d: Demande) => void) | null = null;
let attente: Demande | null = null;

export function demanderDocument(d: Demande): void {
  if (hote) hote(d);
  else attente = d;
}
/** L'espace ouvert sait ranger et signer : à monter une fois. Rend de quoi se retirer. */
export function accueillirDocuments(f: (d: Demande) => void): () => void {
  hote = f;
  if (attente) {
    const d = attente;
    attente = null;
    queueMicrotask(() => f(d));
  }
  return () => {
    if (hote === f) hote = null;
  };
}
/** Les menus « Enregistrer » et « Signer » ne se montrent que dans un espace qui sait le faire. */
export const documentsAccueillis = (): boolean => !!hote;

/** « + » › « Signer un document » : un PDF des Fichiers, ou la photo d'une feuille. */
export function choisirASigner(): void {
  // iPhone : une feuille du bas demande d'abord lequel, sinon le menu d'iOS s'ouvre en haut de l'écran, loin du doigt.
  if (hote && estMiseEnPageIphone()) hote({ quoi: "choisir" });
  else prendreASigner("application/pdf,image/*");
}
let champOuvert: HTMLInputElement | null = null;
export function prendreASigner(accepte: string): void {
  champOuvert?.remove();
  const champ = document.createElement("input");
  champ.type = "file";
  champ.accept = accepte;
  champ.hidden = true;
  const retirer = () => {
    champ.remove();
    if (champOuvert === champ) champOuvert = null;
  };
  champ.onchange = () => {
    const f = champ.files?.[0];
    retirer();
    if (f) demanderDocument({ quoi: "signer", doc: { nom: f.name, lire: async () => f } });
  };
  champ.oncancel = retirer;
  // Dans la page le temps du choix : l'iPhone oublie un champ qui n'y est pas, et le fichier choisi n'arrive jamais.
  document.body.append(champ);
  champOuvert = champ;
  champ.click();
}

const JOINDRE = "ttp:joindre-reponse";
/** Joint une pièce à la réponse ouverte (page Mails). */
export function joindreALaReponse(piece: OutAttachment): void {
  window.dispatchEvent(new CustomEvent<OutAttachment>(JOINDRE, { detail: piece }));
}
export function ecouterPieces(f: (p: OutAttachment) => void): () => void {
  const on = (e: Event) => f((e as CustomEvent<OutAttachment>).detail);
  window.addEventListener(JOINDRE, on);
  return () => window.removeEventListener(JOINDRE, on);
}

type Depose = { id?: string; name: string; path?: string | null; created_at?: string | null };
/** Heure du fichier : elle est dans son nom (« 1798656697595-contrat.pdf ») et change quand il est remplacé. */
const heureDuFichier = (d: Depose): number => Number(/(?:^|\D)(\d{13})(?!\d)/.exec(d.path?.split("/").pop() ?? "")?.[1]) || Date.parse(d.created_at ?? "") || 0;
/** Ce document a déjà sa version « (signé) », arrivée après lui. Un contrat modifié depuis est de nouveau à signer. */
export function dejaSigne(doc: Depose, docs: readonly Depose[]): boolean {
  const attendu = `${doc.name.trim().replace(/\.(pdf|html?|png|jpe?g|webp)$/i, "")} (signé)`.toLowerCase();
  return docs.some((d) => {
    if (heureDuFichier(d) <= heureDuFichier(doc)) return false;
    const source = sourceSignee(d.path);
    return source ? source === doc.id : d.name.trim().toLowerCase() === attendu;
  });
}

/** Ce que l'app sait signer : un PDF, une photo, un contrat fait dans l'app. */
export function signable(nom: string): boolean {
  return /\.(pdf|png|jpe?g|heic|html?)(\?|$)/i.test(nom);
}
