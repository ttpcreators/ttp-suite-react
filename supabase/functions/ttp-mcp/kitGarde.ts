// ============================================================================
// ttp-mcp/kitGarde.ts : un media kit faux ne part pas en prospection.
// ----------------------------------------------------------------------------
// Demande de Marc (22 novembre 2026). Avant de préparer ou d'envoyer un mail de prospection
// (creer_brouillon_mail, envoyer_mail, envoyer_brouillon, envoyer_brouillons_valides), on
// retrouve les créateurs proposés (paramètre `createur`, alias `envoyer_en_tant_que`, adresse
// du créateur en copie, @ cité dans le mail, media kit joint ou cité) et on compare leur kit
// aux chiffres réels (_shared/mediakitControle.ts). Kit « à corriger » : refus, avec quoi
// corriger et comment (maj_chiffres_mediakit). PDF de kit hors de l'app : ses chiffres
// d'abonnés doivent être donnés (`chiffres_kit`) pour être comparés.
// Une réponse dans un fil existant, sans kit joint ni lien de kit, n'est pas de la prospection.
// Depuis le 23/12/2026, le même contrôle lit aussi les exclusivités (_shared/excluMail.ts) : un
// créateur sous exclusivité confirmée n'est ni proposé ni envoyé à une marque concurrente. Les
// relances de la file aussi ; une réponse hors de la file reçoit une remarque à sa préparation.
// Depuis le 27/12/2026, il lit aussi les copies (_shared/cciGarde.ts) : un créateur n'est jamais en
// Cc ou Cci d'un mail qui concerne un autre créateur, réponses comprises.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { readAppState } from "../_shared/appState.ts";
import { createursEnCopie, refusCopies } from "../_shared/cciGarde.ts";
import { controleExclusivites, createursCites, marquesDuMail, type FicheMarque } from "../_shared/excluMail.ts";
import { readExclusivites } from "../_shared/exclusivites.ts";
import { ilikeExact } from "../_shared/ilikeExact.ts";
import { jourParis } from "../_shared/memoireAgence.ts";
import type { BrouillonLu } from "./gmail.ts";
import {
  controlerKit, createursDuMail, kitDeclare, kitsEnLigne, lienKitMort, piecesKit, refusProspection, slugsCites,
  type Controle, type FicheRoster, type Mesure, type PieceKit,
} from "../_shared/mediakitControle.ts";

type Json = Record<string, unknown>;

/** En-tête posé sur un brouillon dont le media kit joint a été vérifié à sa création. */
export const ENTETE_KIT = "X-TTP-Kit";

export type MailAVerifier = {
  createur?: string;
  /** Hors prospection : le créateur dont parle le mail (paramètre `concerne`). */
  concerne?: string;
  alias?: string;
  /** Destinataires (À). */
  a: string[];
  /** Copies (Cc, Cci). */
  copies: string[];
  objet: string;
  texte: string;
  /** Réponse dans un fil existant. */
  reponse: boolean;
  /** Media kits joints. */
  pieces: PieceKit[];
  /** Chiffres d'abonnés lus dans un PDF de kit hors de l'app : [{ createur?, instagram?, tiktok?, youtube? }]. */
  chiffresKit?: unknown;
  /** À l'envoi d'un brouillon : son kit joint a déjà été vérifié (en-tête X-TTP-Kit). */
  kitVerifie?: boolean;
  /** À l'envoi d'un brouillon (les pièces ne sont connues que par leur nom). */
  envoiBrouillon?: boolean;
  /** Le mail part par la file de prospection : une réponse y est une relance. */
  enFile?: boolean;
};
/** `refus` : le mail ne doit être ni préparé ni envoyé (message pour Alfred) ; sinon null. */
export type Verdict = { refus: string | null; kitJoint: boolean; note: string };

const plie = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
const PASSE: Verdict = { refus: null, kitJoint: false, note: "" };
const refuse = (refus: string): Verdict => ({ refus, kitJoint: false, note: "" });

/** Ce que l'appelant a déjà lu pour ce mail (creer_brouillon_mail) : rien n'est relu. */
export type DejaLu = {
  createurs?: PromiseLike<{ data: unknown; error: { message: string } | null }>;
  reglages?: Promise<Json>;
};

/** Le roster (petit) avec ce qu'il faut pour reconnaître un créateur et contrôler son kit. */
async function roster(sb: SupabaseClient, deja?: DejaLu): Promise<FicheRoster[] | null> {
  // « * » et non une liste de colonnes : une colonne absente en prod (youtube, 23 novembre 2026)
  // faisait échouer la lecture, donc refuser TOUS les mails de prospection.
  const { data, error } = await (deja?.createurs ?? sb.from("creators").select("*"));
  if (error) console.error("kitGarde roster", error.message);
  return error ? null : ((data as FicheRoster[] | null) ?? []);
}

const AGENCE = (Deno.env.get("AGENCY_MAIL_DOMAIN") ?? "ttpcreators.pro").toLowerCase();

/** Les fiches contact de ces adresses (marque et étiquette). Illisibles : le domaine suffira. */
async function fichesMarques(sb: SupabaseClient, emails: string[]): Promise<FicheMarque[]> {
  const motifs = [...new Set(emails.map((e) => ilikeExact((e.match(/[^\s<>",;]+@[^\s<>",;]+/)?.[0] ?? "").toLowerCase())).filter((x): x is string => !!x))].slice(0, 20);
  if (!motifs.length) return [];
  const { data, error } = await sb.from("contacts").select("email, brand, tag").or(motifs.map((x) => `email.ilike.${JSON.stringify(x)}`).join(",")).limit(100);
  if (error) console.warn("kitGarde exclusivités : carnet illisible, seul le domaine est comparé", error.message);
  return (data as FicheMarque[] | null) ?? [];
}

/** Les exclusivités que ce mail toucherait. `noms` : tout le roster (un prénom seul doit y être unique). */
async function exclusivitesDuMail(sb: SupabaseClient, m: MailAVerifier, registre: unknown, reconnus: string[], noms: string[], maintenant: Date, reponse = false) {
  const liste = readExclusivites(registre);
  const createurs = liste.length ? [...new Set([...reconnus, ...createursCites(liste, noms, `${m.objet}\n${m.texte}`)])] : [];
  if (!createurs.length) return { refus: null, remarque: "" };
  const dest = [...m.a, ...m.copies];
  const r = controleExclusivites({ createurs, marques: marquesDuMail(dest, await fichesMarques(sb, dest), AGENCE), liste, jour: jourParis(maintenant.getTime()), reponse });
  return m.envoiBrouillon && r.refus ? { ...r, refus: r.refus.replace("Rien n'est préparé ni envoyé", "Rien n'est envoyé") } : r;
}

type AliasCreateur = { creator?: string | null; alias?: string | null; aliases?: string[] | null };

/**
 * Un créateur en copie d'un mail qui ne le concerne pas : le message de refus, sinon null.
 * Sans copie, rien n'est lu. Lecture impossible : refus (ou nouvel essai plus tard dans la file),
 * jamais un envoi sans contrôle.
 */
export async function copiesInterdites(sb: SupabaseClient, m: MailAVerifier, deja?: DejaLu): Promise<string | null> {
  if (!m.copies.some((x) => x.includes("@"))) return null;
  const [fiches, reglages] = await Promise.all([roster(sb, deja), sb.from("creator_mail_settings").select("*")]);
  if (!fiches || reglages.error) {
    console.error("kitGarde copies : adresses des créateurs illisibles", reglages.error?.message ?? "roster");
    if (m.enFile) throw new Error("adresses des créateurs illisibles");
    return "Vérification des copies impossible (lecture des adresses des créateurs) : rien n'est parti. Réessaie dans quelques minutes.";
  }
  const alias = (reglages.data as AliasCreateur[] | null) ?? [];
  const annuaire = fiches.map((c) => ({
    nom: c.name,
    adresses: [c.email, c.email_pro, ...alias.filter((x) => plie(x.creator) === plie(c.name)).flatMap((x) => [x.alias, ...(x.aliases ?? [])])],
  }));
  const enCopie = createursEnCopie(m.copies, annuaire);
  if (!enCopie.length) return null;
  const noms = fiches.map((c) => c.name);
  const cites = (texte: string) => [...new Set([
    ...createursDuMail(fiches, { texte }).map((c) => c.name),
    ...createursCites(noms.map((creator) => ({ creator })), noms, texte),
  ])];
  const nommes = [
    ...[m.createur, m.concerne].filter((x): x is string => !!x).flatMap((x) => createursDuMail(fiches, { createur: x })),
    ...(m.alias ? createursDuMail(fiches, { alias: m.alias, aliases: alias }) : []),
  ].map((c) => c.name);
  return refusCopies({
    enCopie, nommes: [...new Set(nommes)], cites: cites(`${m.objet}\n${m.texte}\n${m.pieces.map((p) => p.site ? p.nom : "").join("\n")}`),
    citesObjet: cites(m.objet), reponse: m.reponse, envoi: !!m.envoiBrouillon,
  });
}

/** Vérifie les media kits d'un mail, et les exclusivités des créateurs qu'il propose. */
export async function verifierKitsDuMail(sb: SupabaseClient, m: MailAVerifier, maintenant = new Date(), deja?: DejaLu): Promise<Verdict> {
  // Avant tout le reste : la règle vaut aussi pour une simple réponse, qui sort juste après.
  const copies = await copiesInterdites(sb, m, deja);
  if (copies) return refuse(copies);
  const texte = `${m.objet}\n${m.texte}`;
  // Un lien de media kit qui mène à une page introuvable (« /ana/ » pour « /anaexemple/ », signalé par une
  // marque en décembre, revu le 1er janvier 2027). Liste illisible : le mail n'est pas retenu pour ça.
  if (slugsCites(texte).some((s) => s !== "agence")) {
    const { data } = await sb.from("public_mediakit").select("name, mediakit, sort_order").order("sort_order").limit(500);
    const mort = lienKitMort(texte, kitsEnLigne((data as { name: string | null; mediakit?: unknown }[] | null) ?? []));
    if (mort) return refuse(`${m.envoiBrouillon ? "Rien n'est envoyé" : "Rien n'est préparé"} : ${mort}.`);
  }
  const prospection = !m.reponse || m.pieces.length > 0 || slugsCites(texte).length > 0;
  // Un brouillon de réponse envoyé hors de la file : Marc vient de le valider, remarque déjà donnée.
  if (!prospection && m.envoiBrouillon && !m.enFile) return PASSE;
  const fiches = await roster(sb, deja);
  if (!fiches && !prospection && !m.enFile) return PASSE;
  if (!fiches) return refuse("Vérification du media kit impossible (lecture du roster) : rien n'est parti. Ne retire pas `createur` pour passer : signale le blocage à Marc en VIGILANCE.");
  let aliases: { creator?: string | null; alias?: string | null }[] = [];
  if (m.alias) {
    const { data } = await sb.from("creator_mail_settings").select("creator, alias");
    aliases = (data as typeof aliases | null) ?? [];
  }
  const createurs = createursDuMail(fiches, {
    createur: m.createur, alias: m.alias, aliases, a: m.a, copies: m.copies, texte,
    slugs: m.pieces.filter((p) => p.site && p.slug).map((p) => p.slug as string),
  });
  const registre = () => (deja?.reglages ?? readAppState(sb)).catch((e: unknown) => {
    console.error("kitGarde exclusivités : registre illisible", (e as Error).message);
    // Dans la file, une lecture ratée est passagère : l'envoi est retenté 15 minutes plus tard.
    if (m.enFile) throw new Error("registre des exclusivités illisible");
    return null;
  });
  const reconnus = createurs.map((c) => c.name);
  const noms = fiches.map((c) => c.name);
  if (!prospection) {
    const st = await registre();
    const r = st ? await exclusivitesDuMail(sb, m, st.exclusivites, reconnus, noms, maintenant, !m.enFile) : null;
    return r?.refus ? refuse(r.refus) : { ...PASSE, note: r?.remarque ?? "" };
  }
  // Brouillon préparé avant ce garde-fou (ou sans vérification) avec un media kit joint.
  if (m.envoiBrouillon && m.pieces.length && !m.kitVerifie) {
    return refuse(`Rien n'est envoyé : ce brouillon joint un media kit (${m.pieces.map((p) => p.nom).join(", ")}) qui n'a pas été vérifié à sa préparation. Refais le brouillon avec creer_brouillon_mail (même destinataire et même objet : il le remplace), le kit y sera comparé aux chiffres réels.`);
  }
  const horsApp = !m.envoiBrouillon && m.pieces.some((p) => !p.site);
  if (m.pieces.length && !m.kitVerifie && !createurs.length) {
    return refuse("Rien n'est préparé : un media kit est joint mais le créateur proposé n'est pas reconnu. Indique-le avec `createur` (nom du roster) pour que son kit soit comparé aux chiffres réels.");
  }
  const st = await registre();
  // Sans le registre, une exclusivité pourrait être cassée sans bruit : rien ne part, on réessaie.
  if (!st) return createurs.length ? refuse("Vérification des exclusivités impossible (lecture de l'app) : rien n'est parti. Réessaie dans quelques minutes. Si ça continue, signale le blocage à Marc en VIGILANCE.") : PASSE;
  const exclu = await exclusivitesDuMail(sb, m, st.exclusivites, reconnus, noms, maintenant);
  if (exclu.refus) return refuse(exclu.refus);
  if (!createurs.length) return { ...PASSE, note: exclu.remarque };
  const mesures: Mesure[] = Array.isArray(st.engagementHistory) ? (st.engagementHistory as Mesure[]) : [];
  const declares = (Array.isArray(m.chiffresKit) ? m.chiffresKit : m.chiffresKit && typeof m.chiffresKit === "object" ? [m.chiffresKit] : []) as Json[];
  const declarePour = (nom: string): Json | null => {
    const n = plie(nom);
    const exact = declares.find((d) => plie(d.createur) && (plie(d.createur) === n || n.includes(plie(d.createur))));
    if (exact) return exact;
    const sansNom = declares.filter((d) => !plie(d.createur));
    return createurs.length === 1 && sansNom.length === 1 ? sansNom[0] : null;
  };
  const items = createurs.map((fiche) => {
    const controle = controlerKit(fiche, mesures, maintenant);
    const d = horsApp ? declarePour(fiche.name) : null;
    const decl: Controle | null = d ? controlerKit({ ...fiche, mediakit: kitDeclare({ instagram: d.instagram, tiktok: d.tiktok, youtube: d.youtube }) }, mesures, maintenant) : null;
    return { fiche, controle, kitHorsApp: horsApp, declares: decl };
  });
  const refus = refusProspection(items);
  if (refus) return refuse(m.envoiBrouillon ? refus.replace("Rien n'est préparé ni envoyé", "Rien n'est envoyé") : refus);
  const notes = items
    .map(({ fiche, controle, declares: d }) => {
      const av = [...(d?.aVerifier ?? []), ...controle.aVerifier];
      return av.length ? `${fiche.name} : chiffres du kit à vérifier (pas de chiffre réel récent) : ${av.map((l) => l.texte).join(" · ")}` : "";
    })
    .filter(Boolean);
  return { refus: null, kitJoint: m.pieces.length > 0, note: `${notes.length ? `\nMedia kit : ${notes.join("\n")}` : ""}${exclu.remarque}` };
}

/** Adresses d'un en-tête « A <a@x>, b@y » → liste. */
const adresses = (v: string) => v.split(",").map((x) => x.trim()).filter(Boolean);

/** Le garde-fou pour sendDraft : relit le brouillon tel qu'il partira (message de refus ou null). */
export function verifierBrouillon(sb: SupabaseClient, createur?: string, enFile = false): (b: BrouillonLu) => Promise<string | null> {
  return async (b) => {
    const v = await verifierKitsDuMail(sb, {
      createur, alias: b.from, a: adresses(b.to), copies: [...adresses(b.cc), ...adresses(b.bcc)],
      objet: b.subject, texte: b.text, reponse: b.reponse,
      pieces: piecesKit(b.files.map((nom) => ({ nom }))),
      kitVerifie: b.kit.toLowerCase() === "verifie", envoiBrouillon: true, enFile,
    });
    return v.refus;
  };
}
