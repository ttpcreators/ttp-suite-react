import { fmtDay } from "./dates";
import type { StatusTone } from "./statusTone";
import { lienEnvoi, objetEnvoi, type TypeEnvoi, type Vers } from "../../supabase/functions/_shared/envoi.ts";

/*
 * La page « Envois » (Marc, 31 déc. 2026) : où en est chaque document envoyé par lien, et qui relancer.
 * L'app ne sait qu'une chose : la marque a touché « Ouvrir et confirmer », ou non. Sans confirmation, elle dit
 * « Envoyé », jamais « pas ouvert » : le PDF joint et « Ouvrir sans confirmer » ne laissent aucune trace.
 * Règles pures, testées par envois.test.ts. Lectures et écritures : envoisDb.ts. Voir docs/envois.md.
 */

export type Envoi = {
  id: string; jeton: string; type: TypeEnvoi; titre: string; ref: string | null; marque: string | null; createur: string | null; objet_id: string | null;
  vers: Vers; destinataire: string | null; nom_attendu: string | null; langue: "fr" | "en"; chemin: string;
  envoye_le: string | null; recu_le: string | null; recu_par: string | null; relance_le: string | null; ferme_le: string | null; expire_le: string;
};

export type EtatEnvoi = "relancer" | "envoye" | "recu" | "fini" | "ferme" | "expire";
export const ETATS_ENVOI: Record<EtatEnvoi, { label: string; tone: StatusTone }> = {
  relancer: { label: "À relancer", tone: "wait" },
  envoye: { label: "Envoyé", tone: "progress" },
  recu: { label: "Reçu", tone: "ok" },
  fini: { label: "Terminé", tone: "closed" },
  ferme: { label: "Lien fermé", tone: "closed" },
  expire: { label: "Lien expiré", tone: "closed" },
};
/** Jours sans confirmation, depuis l'envoi ou la dernière relance, avant de proposer une relance. */
export const RELANCER_JOURS = 3;

/** `fini` : la facture est payée, le contrat signé, le brief terminé. Il n'y a plus rien à demander. */
export function etatEnvoi(e: Envoi, maintenant: number, fini = false): EtatEnvoi {
  if (e.recu_le) return "recu";
  if (fini) return "fini";
  if (e.ferme_le) return "ferme";
  if (Date.parse(e.expire_le) <= maintenant) return "expire";
  const depuis = Date.parse(e.relance_le ?? e.envoye_le ?? "");
  return maintenant - depuis >= RELANCER_JOURS * 86_400_000 ? "relancer" : "envoye";
}

const cle = (e: Pick<Envoi, "id" | "type" | "objet_id" | "vers">) => `${e.type}:${e.objet_id ?? e.id}:${e.vers}`;
/** Un document renvoyé après une correction ne compte qu'une fois : sa dernière version, la plus récente d'abord. */
export function derniersEnvois(l: Envoi[]): Envoi[] {
  const vus = new Set<string>();
  return l.filter((e) => e.envoye_le).sort((a, b) => Date.parse(b.envoye_le!) - Date.parse(a.envoye_le!)).filter((e) => !vus.has(cle(e)) && vus.add(cle(e)));
}

const MOTS: Record<TypeEnvoi, string> = { brief: "Brief", bilan: "Bilan", facture: "Facture", avoir: "Avoir", devis: "Devis", contrat: "Contrat" };
/** « Facture 2026-014 », « Brief · Léna Essai » : ce qui est parti. */
export function titreEnvoi(e: Pick<Envoi, "type" | "ref" | "marque" | "createur" | "vers">): string {
  if (e.ref) return `${MOTS[e.type]} ${e.ref}`;
  const autre = e.vers === "createur" ? e.marque : e.createur;
  return autre ? `${MOTS[e.type]} · ${autre}` : MOTS[e.type];
}
/** Celui qui l'a reçu. */
export const pourQui = (e: Pick<Envoi, "marque" | "createur" | "vers" | "destinataire">): string => (e.vers === "createur" ? e.createur : e.marque) || e.destinataire || "";

/** « Reçue par Julie Martin · 30 déc. », accordé au document ; "" tant que rien n'est confirmé. */
export function phraseRecu(e: Pick<Envoi, "type" | "recu_le" | "recu_par">, quand: (v: string) => string = fmtDay): string {
  if (!e.recu_le) return "";
  return `Reçu${e.type === "facture" ? "e" : ""}${e.recu_par ? ` par ${e.recu_par}` : ""} · ${quand(e.recu_le)}`;
}

/** La ligne du mail qui porte le lien. */
export function ligneLien(e: Pick<Envoi, "type" | "ref" | "marque" | "createur" | "vers" | "langue" | "jeton">): string {
  const phrase = e.langue === "en"
    ? "To open it and let me know you received it:"
    : `Pour l'ouvrir et me confirmer que ${e.vers === "createur" ? "tu l'as" : "vous l'avez"} reçu${e.type === "facture" ? "e" : ""} :`;
  return `${phrase}\n${lienEnvoi(e, e.jeton)}`;
}

/** Le lien se place avant la formule de fin (« Merci, … »). */
export function avecLien(corps: string, ligne: string): string {
  const p = corps.trim().split(/\n{2,}/);
  return (p.length < 3 ? [...p, ligne] : [...p.slice(0, -1), ligne, p[p.length - 1]]).join("\n\n");
}

/** Les liens encore présents dans un mail qui part, sans ceux de l'échange cité en dessous. */
export function jetonsDuMail(html: string): string[] {
  const ecrit = html.split(/<div[^>]*class="gmail_quote"/i)[0];
  return [...new Set([...ecrit.matchAll(/\/recu\/\?(?:[a-z0-9-]{1,40}-)?([0-9a-f]{24})(?![0-9a-z])/g)].map((m) => m[1]))];
}

/** Le mail de relance d'un document qui n'a pas été confirmé. */
export function mailRelanceEnvoi(e: Envoi): { subject: string; body: string } {
  const prenom = e.nom_attendu?.trim().split(/\s+/)[0] ?? "";
  const quoi = objetEnvoi(e, e.langue === "en"), titre = titreEnvoi(e);
  if (e.langue === "en") return { subject: `Did you receive it? ${quoi[0].toUpperCase()}${quoi.slice(1)}`, body: avecLien(`${prenom ? `Hi ${prenom},` : "Hi,"}\n\nI just want to make sure ${quoi} reached you.\n\nThank you!`, ligneLien(e)) };
  const toi = e.vers === "createur";
  return {
    subject: `Bien reçu${e.type === "facture" ? "e" : ""} ? ${titre}`,
    body: avecLien(`${toi ? "Hello" : "Bonjour"}${prenom ? ` ${prenom}` : ""},\n\nJe voulais m'assurer que ${quoi} ${toi ? "t'" : "vous "}est bien arrivé${e.type === "facture" ? "e" : ""}.\n\n${toi ? "Merci !" : "Merci et à bientôt,"}`, ligneLien(e)),
  };
}

/** Le mail d'un brief : au créateur dans sa langue, ou à la marque. */
export function mailBrief(vers: Vers, marque: string, createur: string, anglais = false): { subject: string; body: string } {
  const prenom = createur.trim().split(/\s+/)[0] ?? "";
  if (vers === "createur" && anglais) return { subject: `Your brief for ${marque}`, body: `Hi ${prenom},\n\nHere is your brief for ${marque}: what they expect, what to avoid and when it is due.\n\nAny question? Just reply to this email.\n\nTalk soon,` };
  if (vers === "createur") return { subject: `Ton brief pour ${marque}`, body: `Hello ${prenom},\n\nVoici ton brief pour ${marque} : ce qu'on attend, ce qu'il faut éviter et quand le rendre.\n\nUne question ? Réponds à ce mail.\n\nÀ très vite,` };
  return { subject: `Brief ${marque}${createur ? ` × ${createur}` : ""}`, body: `Bonjour,\n\nVoici le brief de notre collaboration${createur ? ` avec ${createur}` : ""}.\n\nUn point à revoir ? Dites-le-moi, nous l'ajustons.\n\nMerci et à bientôt,` };
}
