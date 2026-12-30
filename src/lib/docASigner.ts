import { estMiseEnPageIphone } from "./appNative";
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
  collabId?: string | null;
  /** Le mail d'où il vient : le document signé peut s'y joindre. */
  joindre?: (piece: OutAttachment) => void;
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

/** Ce que l'app sait signer : un PDF, une photo, un contrat fait dans l'app. */
export function signable(nom: string): boolean {
  return /\.(pdf|png|jpe?g|heic|html?)(\?|$)/i.test(nom);
}
