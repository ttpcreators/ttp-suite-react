import { fmtDay } from "./dates";
import type { ContractRow } from "./contractRegistry";
import { sourceSignee } from "./fichierSur";
import { manquesParties, type Coords } from "./partiesContrat";
import type { StatusTone } from "./statusTone";
import type { Agence } from "../../supabase/functions/_shared/contractSettings.ts";

/*
 * Le circuit d'un contrat, du brouillon au PDF signé par tous : signer, envoyer, attendre, classer.
 * Une étape = une action à faire. Elle se lit sur l'entrée de l'historique (`brandContractHistory`,
 * `contractHistory`) : son `status` d'origine, et les champs ci-dessous. Une entrée sans ces champs
 * (contrat fait avant le 30 décembre 2026, ou par une version plus ancienne de l'app) est « À signer ».
 * Fonctions pures, testées par contratCircuit.test.ts.
 */

export type EtapeContrat = "signer" | "envoyer" | "attente" | "modifs" | "signe";

/** Ce que le circuit note sur l'entrée du contrat, à côté de `status`. Heures en millisecondes. */
export type Circuit = {
  /** Signé par l'agence dans l'app, et la ligne de Documents du PDF signé. Sans heure, ce PDF ne vaut
   *  plus (contrat modifié depuis) : la prochaine signature prend sa place. */
  signeLe?: number;
  docSigne?: string;
  /** La signature de Paramètres était déjà imprimée dessus : une fois signé par l'autre, il est complet. */
  signeAuto?: boolean;
  envoyeLe?: number;
  relanceLe?: number;
  /** Le PDF signé par tout le monde. */
  docFinal?: string;
};

export const ETAPES: EtapeContrat[] = ["signer", "envoyer", "attente", "modifs", "signe"];

/** Orange : à nous de jouer. Bleu : chez l'autre. Vert : fini. */
export const ETAPE_META: Record<EtapeContrat, { label: string; tone: StatusTone; dot: string }> = {
  signer: { label: "À signer", tone: "wait", dot: "bg-pill-wait" },
  envoyer: { label: "À envoyer", tone: "wait", dot: "bg-pill-wait" },
  attente: { label: "Envoyé", tone: "progress", dot: "bg-pill-progress" },
  modifs: { label: "Modifs demandées", tone: "wait", dot: "bg-pill-wait" },
  signe: { label: "Signé", tone: "ok", dot: "bg-pill-ok" },
};

const heure = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

/** Les champs du circuit, relus d'une entrée quelconque. `docSigne` : seulement s'il vaut encore. */
export function lireCircuit(e: Record<string, unknown>): Required<Pick<Circuit, "signeLe" | "envoyeLe" | "relanceLe" | "signeAuto">> & { docSigne: string; docFinal: string } {
  const texte = (v: unknown) => (typeof v === "string" ? v : "");
  return {
    signeLe: heure(e.signeLe), envoyeLe: heure(e.envoyeLe), relanceLe: heure(e.relanceLe),
    signeAuto: e.signeAuto === true, docSigne: heure(e.signeLe) ? texte(e.docSigne) : "", docFinal: texte(e.docFinal),
  };
}

/** `status` : celui de l'historique, déjà normalisé (« signed », « pending », « changes »). */
export function etapeDe(status: string, e: { signeLe?: unknown; envoyeLe?: unknown }): EtapeContrat {
  if (status === "signed") return "signe";
  if (status === "changes") return "modifs";
  if (heure(e.envoyeLe)) return "attente";
  return heure(e.signeLe) ? "envoyer" : "signer";
}

/** Étape choisie à la main dans le menu de la pastille : ce qui change sur l'entrée. */
export function patchEtape(etape: EtapeContrat, e: { signeLe?: unknown; envoyeLe?: unknown }, now: number): Record<string, unknown> {
  if (etape === "signe") return { status: "signed" };
  if (etape === "modifs") return { status: "changes" };
  if (etape === "attente") return { status: "pending", envoyeLe: heure(e.envoyeLe) || now };
  if (etape === "envoyer") return { status: "pending", signeLe: heure(e.signeLe) || now, envoyeLe: undefined, relanceLe: undefined };
  return { status: "pending", signeLe: undefined, envoyeLe: undefined, relanceLe: undefined };
}

// ── Référence : « TTP-2026-014 », jamais deux fois la même ──

/** Début des références de l'année : « TTP-2026- », ou « TTP-AA-2026- » pour un apporteur d'affaires. */
export const teteRef = (serie: "TTP" | "TTP-AA", annee = new Date().getFullYear()): string => `${serie}-${annee}-`;

/** Le numéro qui suit : au-dessus de tous ceux déjà donnés, même à un contrat supprimé depuis (`compteur`). */
export function numeroSuivant(tete: string, refs: readonly string[], compteur: unknown): number {
  const vus = refs.map((r) => (r.startsWith(tete) && /^\d+$/.test(r.slice(tete.length)) ? Number(r.slice(tete.length)) : 0));
  return Math.max(heure(compteur), 0, ...vus) + 1;
}
export const refDe = (tete: string, n: number): string => `${tete}${String(n).padStart(3, "0")}`;

/** Le contrat que ce formulaire remplit. `modif` : ouvert par « Modifier », sa marque ou son nom peut être corrigé. */
export type Suivi = { id: string; ref: string; ctType: string; ctName: string; brand: string; modif: boolean };

/** Ce qu'on range est-il encore ce contrat-là ? Un autre créateur, ou une autre marque, en fait un nouveau. */
export function memeContrat(s: Suivi | null, n: { ctType: string; ctName: string; brand: string }): boolean {
  if (!s || s.ctType !== n.ctType) return false;
  if (n.ctType === "apporteur") return s.modif || simple(s.ctName) === simple(n.ctName);
  return simple(s.ctName) === simple(n.ctName) && (s.modif || simple(s.brand) === simple(n.brand));
}

export type Rangement = "garder" | "remplacer" | "nouveau";
/**
 * Ranger un contrat qu'on vient de remplir. `avant` : l'entrée qu'on modifie, s'il y en a une.
 *  - garder : même texte, ou un contrat déjà signé ou envoyé dont seule la date du jour change ;
 *  - remplacer : même contrat, même référence. Une signature déjà posée ne vaut plus : il est à signer de nouveau ;
 *  - nouveau : premier rangement, ou contrat signé par tous, auquel on ne touche plus.
 */
export function aRanger(avant: Record<string, unknown> | undefined, o: { memesReglages: boolean; memeTexte: boolean }): Rangement {
  if (!avant) return "nouveau";
  const signe = avant.status === "signed";
  if (o.memeTexte || (o.memesReglages && (signe || dejaParti(avant)))) return "garder";
  return signe ? "nouveau" : "remplacer";
}

/** Signé par l'agence ou envoyé, pas encore complet : le modifier oblige à le signer de nouveau. */
export const dejaParti = (e: Record<string, unknown>): boolean => e.status !== "signed" && (heure(e.signeLe) > 0 || heure(e.envoyeLe) > 0);

/** Au-dessus du document, dans un générateur : où en est le contrat ouvert (`change` : le formulaire n'est plus celui qui est rangé). */
export function phraseContrat(nom: string, e: Record<string, unknown>, change: boolean): string {
  const Nom = nom.charAt(0).toUpperCase() + nom.slice(1);
  if (e.status === "signed") return `${Nom} est signé : tes changements en font un nouveau.`;
  if (change) return dejaParti(e) ? `Tu modifies ${nom} : il sera à signer de nouveau.` : `Tu modifies ${nom}.`;
  return `${Nom} est ${heure(e.envoyeLe) ? "envoyé" : heure(e.signeLe) ? "signé par l'agence" : "enregistré"}.`;
}

/** Ce qu'un contrat modifié perd : il est à signer et à envoyer de nouveau. */
export const aRefaire = { status: "pending", signeLe: undefined, envoyeLe: undefined, relanceLe: undefined, docFinal: undefined } as const;

// ── Le document ──

/** La signature de Paramètres est imprimée dessus. */
export const aSignatureAuto = (html: string): boolean => /<img class="sig"/.test(html);

/** Le contrat sans la signature posée d'office : on va le signer pour de vrai. */
export const sansSignatureAuto = (html: string): string => html.replace(/<img class="sig"[^>]*>/g, "");

/** Ce qui manque à un contrat au moment de le signer, par personne : « Maison Alba : adresse, mail ». */
export function manquesDuContrat(o: { r: Pick<ContractRow, "type" | "brand" | "creatorLabel">; raw: Record<string, unknown>; html: string; agence: Agence }): string[] {
  const { r, raw, html, agence } = o;
  const champs = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
  if (r.type === "marque" || r.type === "ugc") return manquesParties({ marque: r.brand, createur: r.creatorLabel, coords: champs(champs(raw.form).coords) as Coords, agence });
  const c = champs(r.type === "repr" ? raw.config : raw.form);
  const vide = (k: string) => !String(c[k] ?? "").trim();
  const liste: [string, string][] =
    r.type === "repr"
      ? [["talentDateNaissance", "date de naissance"], ["talentAdresse", "adresse"], ["talentSiret", "SIRET ou statut"], ["talentMail", "mail"], ["talentPays", "pays de résidence fiscale"]]
      : [...(c.apporteurStatut === "particulier" ? [] : [["apporteurSiret", "SIRET"] as [string, string]]), ["apporteurAdresse", "adresse"], ["apporteurEmail", "mail"]];
  const m = liste.filter(([k]) => vide(k)).map(([, nom]) => nom);
  // Le reste se lit dans le texte : notre propre fiche, ou un montant oublié.
  const fiche = /\[à compléter\], entrepreneur individuel|SIRET \[à compléter\]|domicilié \[à compléter\]/.test(html);
  return [
    ...(m.length ? [`${r.creatorLabel} : ${m.join(", ")}`] : []),
    ...(fiche ? [`${agence.nomCommercial} : fiche de l'agence (Contrats › Modèles)`] : []),
    ...(!m.length && !fiche && html.includes("[à compléter]") ? ["Le texte dit encore « [à compléter] »"] : []),
  ];
}

/** « Fait à Lyon, le ________ » : une date laissée vide devient celle du jour où l'agence signe. */
export const dateDeSignature = (html: string, jour: string): string => html.replace(/(Fait à [^<]{1,120}?, le )_{6,}/, (_, avant: string) => avant + jour);

/** Nom du contrat, celui de son PDF : « Contrat TTP-2026-003 - Maison Alba x Léna ». */
export function titreDuContrat(html: string): string {
  const t = /<title>([^<]*)<\/title>/i.exec(html)?.[1] ?? "";
  return t.replace(/&(amp|lt|gt|quot|#39);/g, (_, c: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[c] ?? "").trim() || "Contrat";
}

const simple = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
export type DocSigne = { id: string; name: string; creator: string | null; created_at: string | null; path?: string | null };

/**
 * Le contrat que le créateur a signé dans son espace, arrivé après le nôtre : sa copie dit d'où elle
 * vient (`sourceSignee`), sinon elle porte son nom suivi de « (signé) ». Le plus récent d'abord.
 */
export function signeParCreateur(r: Pick<ContractRow, "id" | "creator" | "ts" | "signeLe" | "docSigne">, nom: string, docs: readonly DocSigne[]): DocSigne | null {
  if (!r.creator) return null;
  const attendu = simple(`${nom} (signé)`), qui = simple(r.creator), depuis = r.signeLe || r.ts;
  const siens = docs.filter((d) => {
    if (simple(d.creator ?? "") !== qui || !(Date.parse(d.created_at ?? "") > depuis)) return false;
    const source = sourceSignee(d.path);
    return source ? source === r.id || source === r.docSigne : simple(d.name) === attendu;
  });
  return siens.sort((a, b) => Date.parse(b.created_at ?? "") - Date.parse(a.created_at ?? ""))[0] ?? null;
}

// ── Les mails ──

export type MailContrat = { subject: string; body: string };
type Pour = Pick<ContractRow, "type" | "brand" | "creator" | "creatorLabel" | "ref" | "ts" | "signeLe" | "signeAuto" | "envoyeLe" | "etape">;

const nomDe = (r: Pour) => (r.type === "marque" || r.type === "ugc" ? `${r.brand || "Marque"} × ${r.creatorLabel}` : `TTP Creators × ${r.creatorLabel}`);
const jour = (ts: number) => (ts && fmtDay(ts)) || "";

/** Le mail qui accompagne le contrat : à signer, ou signé par tous (à garder). Le créateur est tutoyé. */
export function mailEnvoi(r: Pour, prenom = "", o: { anglais?: boolean } = {}): MailContrat {
  const qui = prenom.trim();
  const signe = !!(r.signeLe || r.signeAuto), fini = r.etape === "signe";
  if (r.type === "repr" && o.anglais) {
    const hi = qui ? `Hi ${qui},` : "Hi,";
    if (fini) return { subject: "Our representation agreement, signed", body: `${hi}\n\nHere is our representation agreement, signed by both of us. Keep this copy.\n\nTalk soon,` };
    return {
      subject: "Our representation agreement: your signature",
      body: `${hi}\n\nHere is our representation agreement${signe ? ", already signed on our side" : ""}.\n\n${r.creator ? "To sign it, open your TTP space, go to Documents, then tap Sign. You can also reply to this email with the signed PDF." : "Please sign it, then reply to this email with the signed PDF."}\n\nAny question? Just ask, we can go through it together.\n\nTalk soon,`,
    };
  }
  if (r.type === "repr") {
    const hello = qui ? `Hello ${qui},` : "Hello,";
    if (fini) return { subject: "Notre contrat de représentation signé", body: `${hello}\n\nVoici notre contrat de représentation, signé par nous deux. Garde bien cet exemplaire.\n\nÀ très vite,` };
    return {
      subject: "Notre contrat de représentation à signer",
      body: `${hello}\n\nVoici notre contrat de représentation${signe ? ", déjà signé de notre côté" : ""}.\n\n${r.creator ? "Pour le signer : ouvre ton espace TTP, page Documents, puis « Signer ». Tu peux aussi répondre à ce mail avec le PDF signé." : "Tu peux le signer, puis répondre à ce mail avec le PDF signé."}\n\nUn point te pose question ? Dis-le-moi, on le regarde ensemble.\n\nÀ très vite,`,
    };
  }
  const bonjour = qui ? `Bonjour ${qui},` : "Bonjour,";
  const ref = r.ref ? ` (réf. ${r.ref})` : "";
  const quoi = r.type === "apporteur" ? "notre contrat d'apporteur d'affaires" : `le contrat de la collaboration ${nomDe(r)}`;
  if (fini) return { subject: `Contrat ${nomDe(r)} signé${ref}`, body: `${bonjour}\n\nVoici ${quoi}, signé par tout le monde. Cet exemplaire est à conserver.\n\nMerci et à bientôt,` };
  return {
    subject: `Contrat ${nomDe(r)} à signer${ref}`,
    body: `${bonjour}\n\nVoici ${quoi}${signe ? ", déjà signé de notre côté" : ""}.\n\nIl manque votre signature${r.type === "apporteur" ? "" : `, dans le cadre « Pour ${r.brand || "la marque"} »`} : il suffit de signer le PDF et de répondre à ce mail en le joignant.\n\nUn point à revoir ? Dites-le-moi, nous l'ajustons.\n\nMerci et à bientôt,`,
  };
}

/** La relance d'un contrat envoyé et pas encore revenu signé. */
export function mailRelance(r: Pour, prenom = "", o: { anglais?: boolean } = {}): MailContrat {
  const qui = prenom.trim();
  const quand = r.envoyeLe ? `envoyé le ${jour(r.envoyeLe)}` : `préparé le ${jour(r.ts)}`;
  if (r.type === "repr" && o.anglais)
    return {
      subject: "Our representation agreement: signature pending",
      body: `${qui ? `Hi ${qui},` : "Hi,"}\n\nA quick reminder about our representation agreement: it is still waiting for your signature. I attach it again.\n\nIf anything is unclear, tell me and we will sort it out.\n\nThank you!`,
    };
  if (r.type === "repr")
    return {
      subject: "Contrat de représentation : signature en attente",
      body: `${qui ? `Hello ${qui},` : "Hello,"}\n\nPetit rappel pour notre contrat de représentation, ${quand} : il attend encore ta signature. Je te le remets en pièce jointe.\n\nSi un point te pose question, dis-le-moi, on l'ajuste.\n\nMerci !`,
    };
  const ref = r.ref ? ` (réf. ${r.ref})` : "";
  return {
    subject: `Contrat ${nomDe(r)} : signature en attente`,
    body: `${qui ? `Bonjour ${qui},` : "Bonjour,"}\n\nPetit rappel au sujet du contrat ${nomDe(r)}${ref}, ${quand} : il attend encore votre signature. Je vous le remets en pièce jointe.\n\nSi un point vous pose question, dites-le-moi, nous l'ajustons.\n\nMerci beaucoup,`,
  };
}
