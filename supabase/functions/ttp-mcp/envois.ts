// ============================================================================
// ttp-mcp/envois.ts : la file d'envoi des mails de prospection et la liste
// « ne plus contacter » (audit du 24 novembre 2026, points M16 à M20).
// ----------------------------------------------------------------------------
//   programmer_envoi : après le « oui » de Gianni pour une liste de brouillons, chacun reçoit
//      une heure d'envoi (heures de bureau, quelques minutes d'écart, plafond par jour) ;
//   file_envoi / annuler_envoi : voir et retirer ce qui est prévu ;
//   ne_plus_contacter : refus, demandes d'arrêt, rebonds (aucune mention dans les mails) ;
//   traiterFile : appelé chaque minute par pg_cron (route /file-envoi de index.ts, CRON_SECRET),
//      envoie au plus un mail par boîte, après les dernières vérifications ;
//   bloquant / journaliserEnvoi : aussi utilisés par envoyer_mail, envoyer_brouillon(s) et
//      creer_brouillon_mail (admin.ts, tools.ts).
// Depuis le 27/11 (enquête du 27/11 sur la file d'envoi) : les rebonds sont aussi lus dans le
// journal des mails reçus, pour les adresses sans fiche contact (coupe-circuit et contrôle d'avant
// envoi), et un brouillon programmé par un agent ne part que si sa validation tient encore
// (verrou.ts). Chaque ligne garde la connexion qui l'a programmée, relue avant l'envoi : cochée
// « agent autonome » depuis, une ligne sans validation ne part pas.
// Depuis le 28/11 : le journal des mails reçus est lu avec le verdict de la relève
// (email_activity.source, _shared/mailRecu.ts), et un rebond n'y compte que s'il suit un envoi
// réel de l'agence à l'adresse (_shared/ancreRebond.ts) ; « ne plus contacter » compare les adresses
// exactement (« * » refusé, retrait par id, envois prévus retirés adresse par adresse).
// Depuis le 29/11 (demande de Marc) : chaque destinataire sans fiche contact en reçoit une, à la
// programmation puis juste avant l'envoi (fichesPourLaFile, règle dans _shared/ficheFile.ts).
// Règles pures : _shared/fileEnvoi.ts. Tables : SQL 2026-11-25-file-envoi, puis
// 2026-11-27-verrou-connexions (envoi_file.proposition et grant_id).
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import type { AdminTool } from "./admin.ts";
import { lireEntetesBrouillon, parseMailBox, sendDraft, type BrouillonLu, type MailBox } from "./gmail.ts";
import { verifierBrouillon } from "./kitGarde.ts";
import { adressesInvalides, suiviApresEnvoi } from "./prospection.ts";
import { connexionDeLaFile, validationToujoursLa } from "./verrou.ts";
import { instantParis } from "../_shared/rdv.ts";
import { modifieApres, raisonConnexionFile } from "../_shared/verrouAgent.ts";
import { colonneAuteurAbsente, idDejaJournalise, lignesEnvoi, nomAuteur, sansAuteur, sansIdGmail, type Auteur } from "../_shared/auteurEnvoi.ts";
import { couper, str, texteSur } from "../_shared/texteSur.ts";
import { ilikeContient, ilikeExact, lignesExactes } from "../_shared/ilikeExact.ts";
import { envoisVers } from "../_shared/ancreRebond.ts";
import { refusChampVide } from "../_shared/champsVides.ts";
import { pieceManquante } from "../_shared/gardesMail.ts";
import { fichesAManquer, texteFiches, type Connu, type FicheFile } from "../_shared/ficheFile.ts";
import {
  ANCRE_REBOND_JOURS, MAX_PROGRAMMES, REGLES, parJourLe, adresses, cleSociete, dansLaFenetre, etatPalier, journalDesAdresses, jourParis, lignesCoupees, lignesVers, planifier, prevusParJour, quandCourt, raisonDeBloquer,
  rebondsAncres, rebondsDuJournal, rebondsQuiComptent, texteListe, type EnvoiRecent, type EtatPalier, type FicheVerifiee, type LigneFile, type MailRecu, type NePlusContacter,
} from "../_shared/fileEnvoi.ts";

type Json = Record<string, unknown>;
const ok = (text: string) => ({ text });
const fail = (text: string) => ({ text, isError: true });
const AGENCE = (Deno.env.get("AGENCY_MAIL_DOMAIN") ?? "ttpcreators.pro").toLowerCase();
const SQL_MANQUANT = "La file d'envoi n'est pas encore installée (SQL 2026-11-25-file-envoi à lancer).";

/** La table n'existe pas encore (SQL pas lancé). */
const tableAbsente = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|could not find the table/i.test(e.message ?? ""));

// Valeurs de filtre .or() : toujours entre guillemets (JSON.stringify), pour qu'une virgule ou
// une parenthèse dans une adresse ne casse pas le filtre ni n'y ajoute une condition.
const echappe = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/** La liste « ne plus contacter » ; [] si la table n'existe pas encore. Lève une erreur si la lecture échoue. */
async function lireListe(sb: SupabaseClient): Promise<NePlusContacter[]> {
  const { data, error } = await sb.from("ne_plus_contacter").select("email, domaine, raison").limit(5000);
  if (tableAbsente(error)) return [];
  if (error) throw new Error(`liste illisible : ${error.message}`);
  return (data as NePlusContacter[] | null) ?? [];
}

/**
 * Les fiches contact de ces adresses : celles marquées « en erreur », et la date de la dernière
 * vérification de chaque adresse (email_check.le). Lecture ratée : rien (comme avant).
 */
async function fichesDes(sb: SupabaseClient, emails: string[]): Promise<{ enErreur: string[]; verifiees: FicheVerifiee[] }> {
  if (!emails.length) return { enErreur: [], verifiees: [] };
  const { data, error } = await sb.from("contacts").select("email, email_check").or(emails.slice(0, 20).map((e) => `email.ilike.${JSON.stringify(echappe(e))}`).join(","));
  if (error) return { enErreur: [], verifiees: [] };
  const fiches = (data as Json[] | null) ?? [];
  return {
    enErreur: fiches.filter((c) => (c.email_check as Json | null)?.statut === "erreur").map((c) => String(c.email ?? "").toLowerCase()),
    verifiees: fiches.map((c) => ({ email: String(c.email ?? ""), le: typeof (c.email_check as Json | null)?.le === "string" ? String((c.email_check as Json).le) : null })),
  };
}

/**
 * Coupe-circuit : tous les rebonds lus dans le journal des mails reçus depuis `depuis` (avis de
 * non-remise venu d'une adresse de robot, qui cite l'adresse refusée : rebondsDuJournal, le nom
 * affiché ne compte pas), surtout utiles pour les adresses sans fiche contact, que gmail-poll ne
 * peut pas marquer « en erreur ». [] si la lecture échoue, noté dans les journaux de la fonction
 * (le coupe-circuit garde alors les rebonds notés sur la file et les fiches en erreur).
 */
async function rebondsLus(sb: SupabaseClient, depuis: string): Promise<EnvoiRecent[]> {
  const robots = ["%mailer-daemon%", "%postmaster%"].map((m) => `contact_email.ilike.${JSON.stringify(m)}`);
  const { data, error } = await sb.from("email_activity").select("contact_email, contact_name, subject, snippet, created_at, source")
    .eq("direction", "in").gte("created_at", depuis).or(robots.join(",")).order("created_at", { ascending: false }).limit(300);
  if (error) {
    console.warn("ttp-mcp coupe-circuit : rebonds du journal illisibles", error.message);
    return [];
  }
  return rebondsDuJournal((data as MailRecu[] | null) ?? [], AGENCE);
}

/**
 * Contrôle d'avant envoi : ce que le journal des mails reçus dit de ces adresses depuis `depuis`,
 * leurs rebonds (avis de non-remise qui cite l'adresse, après un envoi réel de l'agence à cette
 * adresse dans les 7 jours avant l'avis) et les mails venus d'elles d'un expéditeur
 * authentifié (elle marche). La requête ne vise que ces adresses (20 au plus, motifs exacts de
 * _shared/ilikeExact.ts) : la limite ne coupe jamais un vieux rebond. Lecture ratée : rien, noté
 * dans les journaux de la fonction (le contrôle garde ses autres règles).
 */
async function journalDes(sb: SupabaseClient, emails: string[], depuis: string): Promise<{ rebonds: EnvoiRecent[]; recus: EnvoiRecent[] }> {
  const vises = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter((e) => ilikeExact(e) !== null))].slice(0, 20);
  if (!vises.length) return { rebonds: [], recus: [] };
  const filtres = vises.flatMap((e) => [`snippet.ilike.${JSON.stringify(ilikeContient(e))}`, `contact_email.ilike.${JSON.stringify(ilikeExact(e))}`]);
  const { data, error } = await sb.from("email_activity").select("contact_email, contact_name, subject, snippet, created_at, source")
    .eq("direction", "in").gte("created_at", depuis).or(filtres.join(",")).order("created_at", { ascending: false }).limit(300);
  if (error) {
    console.warn("ttp-mcp contrôle d'envoi : journal des mails illisible, rebonds non vérifiés", error.message);
    return { rebonds: [], recus: [] };
  }
  const lu = journalDesAdresses((data as MailRecu[] | null) ?? [], vises, AGENCE);
  if (!lu.rebonds.length) return lu;
  // Un rebond ne compte que s'il suit un envoi réel de l'agence à l'adresse (_shared/ancreRebond.ts).
  const plusTot = Math.min(...lu.rebonds.map((r) => Date.parse(r.at)).filter(Number.isFinite), Date.now());
  const envois = await envoisVers(sb, lu.rebonds.map((r) => r.email), new Date(plusTot - ANCRE_REBOND_JOURS * 86_400_000).toISOString());
  if (!envois) console.warn("ttp-mcp contrôle d'envoi : envois illisibles, rebonds du journal non comptés");
  return { rebonds: envois ? rebondsAncres(lu.rebonds, envois) : [], recus: lu.recus };
}

/** Premiers mails partis depuis `jours` jours vers les mêmes sociétés (journal des mails et file). */
async function envoisRecents(sb: SupabaseClient, emails: string[], jours: number): Promise<EnvoiRecent[]> {
  const depuis = new Date(Date.now() - jours * 86_400_000).toISOString();
  const filtres = [...new Set(emails.map(cleSociete))].slice(0, 10).map((k) => (k.includes("@") ? echappe(k) : `%@${echappe(k)}`));
  if (!filtres.length) return [];
  const [journal, file] = await Promise.all([
    sb.from("email_activity").select("contact_email, created_at").eq("direction", "out").gte("created_at", depuis).or(filtres.map((f) => `contact_email.ilike.${JSON.stringify(f)}`).join(",")).limit(200),
    sb.from("envoi_file").select("destinataires, envoye_at").eq("statut", "envoye").gte("envoye_at", depuis).or(filtres.map((f) => `destinataires.ilike.${JSON.stringify(`%${f.replace(/^%/, "")}%`)}`).join(",")).limit(200),
  ]);
  const out: EnvoiRecent[] = [];
  for (const r of (journal.data as Json[] | null) ?? []) for (const e of adresses(r.contact_email)) out.push({ email: e, at: String(r.created_at) });
  if (!tableAbsente(file.error)) for (const r of (file.data as Json[] | null) ?? []) for (const e of adresses(r.destinataires)) out.push({ email: e, at: String(r.envoye_at) });
  return out;
}

/**
 * Raison de ne pas écrire à ces adresses, ou null. `doublon` : appliquer aussi la règle
 * « pas de nouveau premier mail à la même société depuis 30 jours » (file de prospection
 * seulement : un envoi direct de Marc, une facture ou une réponse ne sont jamais bloqués par elle).
 * Une adresse qui a renvoyé un rebond ces 90 jours (journal des mails, si l'avis y cite l'adresse :
 * limite dans rebondsDuJournal) est bloquée comme une adresse en erreur, même sans fiche contact,
 * tant qu'elle n'a pas donné signe de vie depuis : un mail reçu d'elle, ou sa fiche revérifiée
 * (rebondsQuiComptent). Le refus dit comment en sortir.
 */
export async function bloquant(sb: SupabaseClient, destinataires: string[], reponse: boolean, doublon = false): Promise<string | null> {
  if (!destinataires.length) return null;
  const externes = destinataires.map((e) => e.toLowerCase()).filter((e) => e.split("@")[1] !== AGENCE);
  const [liste, fiches, recents, journal] = await Promise.all([
    lireListe(sb),
    fichesDes(sb, destinataires),
    doublon && !reponse ? envoisRecents(sb, destinataires, REGLES.doublonJours) : Promise.resolve([] as EnvoiRecent[]),
    externes.length ? journalDes(sb, externes, new Date(Date.now() - REGLES.rebondJours * 86_400_000).toISOString()) : Promise.resolve({ rebonds: [], recus: [] }),
  ]);
  const rebonds = rebondsQuiComptent(journal.rebonds, fiches.verifiees, journal.recus);
  return raisonDeBloquer({ destinataires, reponse, doublon, liste, enErreur: fiches.enErreur, rebonds, recents, maintenant: new Date(), agence: AGENCE });
}

/** Le contrôle d'un brouillon juste avant l'envoi : liste, adresse en erreur, champ vide, pièce annoncée, puis media kit. */
export function verifierAvantEnvoi(sb: SupabaseClient, createur?: string, doublon = false) {
  // `doublon` : l'appel vient de la file de prospection, où une réponse est une relance.
  const kit = verifierBrouillon(sb, createur, doublon);
  return async (b: BrouillonLu): Promise<string | null> => {
    const raison = await bloquant(sb, adresses(`${b.to}, ${b.cc}`), b.reponse, doublon);
    if (raison) return `Rien n'est parti : ${raison}.`;
    // Un champ du modèle resté vide (« [prénom] ») : le mail ne part pas (Gianni, 29 décembre 2026).
    const vide = refusChampVide(b.subject, b.text, b.reponse);
    if (vide) return `Rien n'est parti : ${vide}.`;
    if (pieceManquante(b.text, b.files.length)) return "Rien n'est parti : le mail annonce une pièce jointe, et rien n'est joint.";
    return await kit(b);
  };
}

/**
 * Journal des mails envoyés par Claude (email_activity, direction « out ») : une ligne par
 * destinataire. `messageId` (id Gmail du mail parti) et `auteur` (qui de l'équipe a lancé
 * l'envoi) servent à la mention « Envoyé par » de la page Mails (_shared/auteurEnvoi.ts).
 * Base pas encore migrée ou id déjà journalisé : on réessaie sans, le journal ne se perd pas.
 */
export async function journaliserEnvoi(sb: SupabaseClient, m: { box: string; to: string; subject: string; threadId?: string; source: string; messageId?: string; auteur?: Auteur | null }): Promise<void> {
  let lignes = lignesEnvoi(adresses(m.to), { subject: m.subject, snippet: "Mail envoyé par Claude", source: m.source, threadId: m.threadId, box: m.box, messageId: m.messageId, auteur: m.auteur });
  if (!lignes.length) return;
  for (let essai = 0; essai < 3; essai++) {
    const { error } = await sb.from("email_activity").insert(lignes);
    if (!error) return;
    if (colonneAuteurAbsente(error) && lignes.some((l) => "envoye_par" in l)) lignes = sansAuteur(lignes);
    else if (idDejaJournalise(error) && lignes.some((l) => "gmail_message_id" in l)) lignes = sansIdGmail(lignes);
    else return console.error("journal des envois", error.message);
  }
}

/** Filtre .or() « colonne vaut exactement une de ces adresses » (casse ignorée), motifs de _shared/ilikeExact.ts. */
const ouExact = (cols: string[], emails: string[]) =>
  emails.flatMap((e) => {
    const m = ilikeExact(e);
    return m === null ? [] : cols.map((c) => `${c}.ilike.${JSON.stringify(m)}`);
  }).join(",");

/**
 * Une fiche contact minimale pour chaque destinataire qui n'en a pas (demande de Marc du 29/11,
 * règle dans _shared/ficheFile.ts) : appelée par programmer_envoi, puis juste avant chaque envoi de
 * la file. Sans fiche, le suivi après envoi, les séquences, les réponses et les rebonds ne
 * s'appliquent pas. Comparaison exacte des adresses ; jamais pour l'agence, la boîte qui envoie,
 * un créateur du roster ni la liste « ne plus contacter ». Une lecture ratée : rien n'est créé
 * (jamais de doublon à l'aveugle), et l'envoi n'est jamais bloqué. Renvoie les fiches créées.
 */
export async function fichesPourLaFile(sb: SupabaseClient, champs: string[], box: string): Promise<FicheFile[]> {
  try {
    const vises = [...new Set(champs.flatMap((c) => adresses(c)))].filter((e) => e.split("@")[1] !== AGENCE && ilikeExact(e) !== null);
    if (!vises.length) return [];
    const existants: string[] = [];
    const exclues: string[] = box.includes("@") ? [box] : [];
    const connus = new Map<string, Connu>();
    // Par paquets de 20 adresses : la requête reste courte, et la limite ne coupe rien.
    for (let i = 0; i < vises.length; i += 20) {
      const paquet = vises.slice(i, i + 20);
      const [c, k, s] = await Promise.all([
        sb.from("contacts").select("email").or(ouExact(["email"], paquet)).limit(200),
        sb.from("creators").select("email, email_pro").or(ouExact(["email", "email_pro"], paquet)).limit(200),
        sb.from("creator_pool").select("email, name, handle").or(ouExact(["email"], paquet)).limit(200),
      ]);
      if (c.error || k.error) {
        console.warn("ttp-mcp fiches de la file : carnet ou roster illisible, aucune fiche créée", (c.error ?? k.error)?.message);
        return [];
      }
      const carnet = (c.data as Json[] | null) ?? [];
      const roster = (k.data as Json[] | null) ?? [];
      // Le scouting ne sert qu'à nommer la fiche : illisible, la fiche est créée sans.
      const scouting = s.error ? [] : ((s.data as Json[] | null) ?? []);
      for (const e of paquet) {
        if (lignesExactes(carnet, "email", e).length) existants.push(e);
        if (lignesExactes(roster, "email", e).length || lignesExactes(roster, "email_pro", e).length) exclues.push(e);
        const vu = lignesExactes(scouting, "email", e)[0];
        if (vu) connus.set(e, { nom: str(vu.name, 120) || null, handle: str(vu.handle, 60) || null });
      }
    }
    const liste = await lireListe(sb);
    const fiches = fichesAManquer({ champs, existants, liste, agence: AGENCE, exclues, connus });
    if (!fiches.length) return [];
    const { error } = await sb.from("contacts").insert(fiches);
    if (error) {
      console.warn("ttp-mcp fiches de la file : création refusée", error.message);
      return [];
    }
    return fiches;
  } catch (e) {
    console.warn("ttp-mcp fiches de la file : aucune fiche créée", (e as Error).message);
    return [];
  }
}

// ── Outils ──────────────────────────────────────────────────────────────────

const programmerEnvoi: AdminTool = {
  name: "programmer_envoi",
  title: "Programmer l'envoi de brouillons validés",
  description:
    `Met dans la file d'envoi une liste de brouillons Gmail préparés par Claude (ids de creer_brouillon_mail), ${MAX_PROGRAMMES} au plus. À n'appeler qu'après le « oui » explicite de l'utilisateur pour CETTE liste d'ids. Rien ne part tout de suite : chaque mail reçoit une heure d'envoi, en semaine de 8 h 30 à 20 h 30 (heure de Paris), avec 3 à 7 minutes d'écart et ${parJourLe(jourParis(new Date()))} mails au plus par jour et par boîte (plafond qui peut monter par paliers datés). Juste avant chaque envoi, le mail est revérifié (liste « ne plus contacter », adresse en erreur, déjà un premier mail chez la même société depuis ${REGLES.doublonJours} jours, media kit) et annulé si besoin. Chaque destinataire sans fiche contact en reçoit une (étiquette « File d'envoi »), pour le suivi, les séquences, les réponses et les rebonds. Pour les mails de prospection ; une réponse urgente part avec envoyer_brouillon. Suivre avec file_envoi, retirer avec annuler_envoi.`,
  inputSchema: {
    type: "object",
    properties: {
      boite: { type: "string", description: "partnerships, talent, ou l'adresse d'une boîte de créateur connectée" },
      brouillons: { type: "array", items: { type: "string" }, maxItems: MAX_PROGRAMMES, description: "Ids des brouillons validés par l'utilisateur" },
      demarrer_sequence: { type: "boolean", description: "true : premiers mails de prospection, la séquence de chaque contact commence (J0) à l'envoi" },
      createur: { type: "string", description: "Facultatif : le créateur proposé, commun à toute la liste (media kit revérifié avant l'envoi)" },
      lot: { type: "string", description: "Nom court du lot (ex. « prospection 25/11 »), pour le retrouver ou l'annuler" },
    },
    required: ["boite", "brouillons"],
    additionalProperties: false,
  },
  write: true,
  founder: true,
  run: async (sb, ctx, a) => {
    const pb = await parseMailBox(sb, a.boite);
    if ("error" in pb) return fail(pb.error);
    const box: MailBox = pb.box;
    const ids = [...new Set((Array.isArray(a.brouillons) ? a.brouillons : []).map((x) => str(x, 64)).filter((x) => /^[A-Za-z0-9_-]+$/.test(x)))];
    if (!ids.length) return fail("Aucun id de brouillon valable.");
    if (ids.length > MAX_PROGRAMMES) return fail(`${MAX_PROGRAMMES} brouillons au plus par appel : coupe la liste.`);
    const probe = await sb.from("envoi_file").select("id").limit(1);
    if (tableAbsente(probe.error)) return fail(SQL_MANQUANT);
    if (probe.error) return fail(`File illisible : ${probe.error.message}`);
    const { data: dejaLa } = await sb.from("envoi_file").select("brouillon").eq("boite", String(box)).in("statut", ["en_attente", "en_cours"]).in("brouillon", ids);
    const enFile = new Set(((dejaLa as Json[] | null) ?? []).map((r) => String(r.brouillon)));

    const refus: string[] = [];
    const bons: { id: string; to: string; cc: string; subject: string; reponse: boolean }[] = [];
    const societes = new Set<string>();
    for (const id of ids) {
      if (enFile.has(id)) {
        refus.push(`- ${id} : déjà dans la file`);
        continue;
      }
      try {
        const b = await lireEntetesBrouillon(sb, box, id);
        if (!b.claude) {
          refus.push(`- ${id} : pas préparé par Claude, à envoyer depuis Gmail ou l'app`);
          continue;
        }
        const dest = adresses(`${b.to}, ${b.cc}`);
        if (!dest.length) {
          refus.push(`- ${id} : aucun destinataire`);
          continue;
        }
        const raison = await bloquant(sb, dest, b.reponse, true);
        if (raison) {
          refus.push(`- ${id} (${b.to}) : ${raison}`);
          continue;
        }
        // Deux premiers mails à la même société dans le même lot : seul le premier est gardé.
        const cles = b.reponse ? [] : dest.filter((e) => e.split("@")[1] !== AGENCE).map(cleSociete);
        const doublon = cles.find((k) => societes.has(k));
        if (doublon) {
          refus.push(`- ${id} (${b.to}) : un autre brouillon de ce lot écrit déjà à ${doublon}`);
          continue;
        }
        cles.forEach((k) => societes.add(k));
        bons.push({ id, to: b.to, cc: b.cc, subject: b.subject, reponse: b.reponse });
      } catch (e) {
        const m = (e as Error).message ?? "";
        refus.push(`- ${id} : ${/gmail_404/.test(m) ? "introuvable (déjà envoyé ou supprimé)" : /not_connected|invalid_grant/.test(m) ? "boîte non connectée" : m.slice(0, 120)}`);
      }
    }
    if (!bons.length) return fail(["Rien n'a été programmé :", ...refus].join("\n"));

    const maintenant = new Date();
    const { data: prevus } = await sb.from("envoi_file").select("prevu_a, envoye_at, statut").eq("boite", String(box))
      .or(`statut.in.(en_attente,en_cours),envoye_at.gte.${new Date(maintenant.getTime() - 3 * 86_400_000).toISOString()}`).limit(500);
    const deja = ((prevus as Json[] | null) ?? []).map((r) => new Date(String(r.statut === "envoye" ? r.envoye_at : r.prevu_a))).filter((d) => Number.isFinite(d.getTime()));
    const heures = planifier(bons.length, maintenant, deja);
    const lot = str(a.lot, 60) || `lot du ${new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" })}`;
    const lignes: Json[] = bons.map((b, i) => ({
      boite: String(box), brouillon: b.id, destinataires: couper(b.to, 500), objet: couper(b.subject, 300), reponse: b.reponse,
      createur: str(a.createur, 80) || null, demarrer_sequence: a.demarrer_sequence === true, lot, statut: "en_attente",
      prevu_a: heures[i].toISOString(), cree_par: ctx.userId,
      // La connexion qui programme, relue juste avant l'envoi (cochée « agent autonome » depuis :
      // une ligne sans validation ne part pas ; valideur choisi depuis : seule sa validation compte).
      grant_id: ctx.grantId,
      // Programmé par un agent (verrou.ts) : la date de validation et la proposition validée,
      // relues juste avant l'envoi (validation retirée ou écartée entre-temps : rien ne part).
      ...(ctx.agent && ctx.validations?.[b.id] ? { valide_le: ctx.validations[b.id] } : {}),
      ...(ctx.agent && ctx.propositions?.[b.id] ? { proposition: ctx.propositions[b.id] } : {}),
    }));
    let { error } = await sb.from("envoi_file").insert(lignes);
    // Avant le SQL 2026-11-27-verrou-connexions (colonnes proposition et grant_id absentes) : sans
    // elles, la file relira les propositions qui citent le brouillon, et la connexion ne sera pas relue.
    const NOUVELLES = ["proposition", "grant_id"];
    if (error && NOUVELLES.some((k) => (error?.message ?? "").includes(k)) && (error.code === "42703" || error.code === "PGRST204" || /column/i.test(error.message ?? ""))) {
      ({ error } = await sb.from("envoi_file").insert(lignes.map((l) => Object.fromEntries(Object.entries(l).filter(([k]) => !NOUVELLES.includes(k))))));
    }
    if (error) return fail(`Rien n'a été programmé : ${error.message}`);
    // Une fiche contact pour chaque destinataire qui n'en a pas (demande de Marc du 29/11) : le
    // suivi après envoi, les séquences, les réponses et les rebonds s'y appliquent ensuite.
    const fiches = await fichesPourLaFile(sb, bons.flatMap((b) => [b.to, b.cc]), String(box));
    return ok([
      `# ${bons.length} mail(s) programmé(s) · ${lot}`,
      `Premier envoi ${quandCourt(heures[0])}, dernier ${quandCourt(heures[heures.length - 1])}. Rien n'est encore parti.`,
      ...bons.map((b, i) => `- ${quandCourt(heures[i])} → ${b.to} · « ${b.subject} »`),
      refus.length ? `\nPas programmés (${refus.length}) :\n${refus.join("\n")}` : "",
      texteFiches(fiches),
      "Suivre : file_envoi. Retirer : annuler_envoi (un mail ou tout le lot).",
      // Un agent qui écarte la proposition (statut par défaut d'ecarter_proposition) annulerait
      // son propre envoi : la file relit la validation juste avant de l'envoyer.
      ctx.agent ? "Marque ensuite ces propositions envoye (ecarter_proposition, statut envoye) : ecarte annule l'envoi." : "",
    ].filter(Boolean).join("\n"));
  },
};

const fileEnvoi: AdminTool = {
  name: "file_envoi",
  title: "File d'envoi des mails",
  description: "La file d'envoi des mails de prospection : ce qui est prévu, ce qui est parti, ce qui a été annulé et pourquoi, le nombre de mails partis aujourd'hui par boîte, et le coupe-circuit (contrôle des rebonds au 30e mail du jour puis tous les 10 mails, pause pour la journée au-delà de 5 %). Lecture seule.",
  inputSchema: {
    type: "object",
    properties: {
      lot: { type: "string", description: "Ne montrer qu'un lot" },
      jours: { type: "integer", minimum: 1, maximum: 30, description: "Jours d'historique (défaut 2)" },
    },
    additionalProperties: false,
  },
  founder: true,
  run: async (sb, _c, a) => {
    const jours = Math.max(1, Math.min(30, Number(a.jours) || 2));
    const depuis = new Date(Date.now() - jours * 86_400_000).toISOString();
    const lot = str(a.lot, 60);
    const aujourdhui = new Date(instantParis(jourParis(new Date()), "00:00")).toISOString();
    const COLS = "id, boite, destinataires, objet, statut, prevu_a, envoye_at, erreur, lot";
    // Trois lectures séparées (25 décembre 2026) : avec une seule, coupée à 300 lignes des plus
    // anciennes aux plus récentes, l'historique prenait toute la place et la file disait « 0 prévu »
    // alors que plus de 100 mails attendaient. Les totaux sont comptés par la base.
    let qp = sb.from("envoi_file").select(COLS, { count: "exact" }).in("statut", ["en_attente", "en_cours"]);
    let qh = sb.from("envoi_file").select(COLS, { count: "exact" }).not("statut", "in", "(en_attente,en_cours)").or(`prevu_a.gte.${depuis},envoye_at.gte.${depuis}`);
    if (lot) {
      qp = qp.eq("lot", lot);
      qh = qh.eq("lot", lot);
    }
    const [rp, rh, rj] = await Promise.all([
      qp.order("prevu_a", { ascending: true }).limit(1000),
      qh.order("prevu_a", { ascending: false }).limit(60),
      // Le compteur par boîte se compare au plafond du jour : tous les lots.
      sb.from("envoi_file").select("boite").eq("statut", "envoye").gte("envoye_at", aujourdhui).limit(1000),
    ]);
    const error = rp.error ?? rh.error ?? rj.error;
    if (tableAbsente(error)) return fail(SQL_MANQUANT);
    if (error) return fail(`File illisible : ${error.message}`);
    const prevus = (rp.data as LigneFile[] | null) ?? [];
    const autres = (rh.data as LigneFile[] | null) ?? [];
    const nPrevus = rp.count ?? prevus.length;
    const nAutres = rh.count ?? autres.length;
    const partisAuj = new Map<string, number>();
    for (const r of (rj.data as { boite: string }[] | null) ?? []) partisAuj.set(r.boite, (partisAuj.get(r.boite) ?? 0) + 1);
    const palier = await etatCoupeCircuit(sb);
    return ok([
      `# File d'envoi${lot ? ` · lot ${lot}` : ""} · ${nPrevus} prévu(s)`,
      prevus.length ? `Par jour : ${prevusParJour(prevus)}.` : "",
      palier.etat === "pause" ? `⛔ ${palier.message}` : palier.etat === "observation" ? `⏸️ ${palier.message}` : "",
      `Coupe-circuit : ${palier.envoyes} mail(s) parti(s) aujourd'hui, ${palier.rebonds} rebond(s). Contrôle au ${palier.prochain}e mail du jour (pause au-delà de 5 % de rebonds).`,
      [...partisAuj].length ? `Partis aujourd'hui : ${[...partisAuj].map(([b, n]) => `${b.includes("@") ? b : `${b}@`} ${n}/${parJourLe(jourParis(new Date()))}`).join(" · ")}.` : "Aucun mail parti aujourd'hui.",
      dansLaFenetre(new Date()) ? "" : "Hors des heures d'envoi (semaine, 8 h 30 à 20 h 30, jamais un jour férié) : la file reprendra au prochain créneau.",
      // Tout ce qui est prévu (1er janvier 2027 : 60 mails montrés sur 158, Alfred n'en voyait pas la suite).
      ...lignesCoupees(prevus, nPrevus, 300),
      autres.length ? `\nDerniers jours (${nAutres}), le plus récent d'abord :` : "",
      ...lignesCoupees(autres, nAutres),
    ].filter(Boolean).join("\n"));
  },
};

const annulerEnvoi: AdminTool = {
  name: "annuler_envoi",
  title: "Annuler des envois prévus",
  description: "Retire de la file d'envoi des mails pas encore partis : par numéro (les 8 caractères entre crochets donnés par file_envoi), ou tout un lot. Le brouillon reste dans Gmail. Demander l'accord avant ; un agent autonome retire seul un mail qui ne doit plus partir (réponse reçue, erreur, exclusivité) et le dit.",
  inputSchema: {
    type: "object",
    properties: {
      envois: { type: "array", items: { type: "string" }, description: "Numéros des envois (8 caractères ou plus)" },
      lot: { type: "string", description: "Annuler tout ce lot" },
    },
    additionalProperties: false,
  },
  write: true,
  founder: true,
  run: async (sb, _c, a) => {
    const nums = (Array.isArray(a.envois) ? a.envois : []).map((x) => str(x, 40).toLowerCase()).filter((x) => /^[0-9a-f-]{8,36}$/.test(x));
    const lot = str(a.lot, 60);
    if (!nums.length && !lot) return fail("Donne des numéros d'envoi ou un lot.");
    const { data, error } = await sb.from("envoi_file").select("id, destinataires, objet, lot").eq("statut", "en_attente").limit(1000);
    if (tableAbsente(error)) return fail(SQL_MANQUANT);
    if (error) return fail(`File illisible : ${error.message}`);
    const cibles = ((data as Json[] | null) ?? []).filter((r) => (lot && r.lot === lot) || nums.some((n) => String(r.id).startsWith(n)));
    if (!cibles.length) return fail("Aucun envoi prévu ne correspond (déjà parti, déjà annulé, ou numéro inconnu).");
    const { error: e2 } = await sb.from("envoi_file").update({ statut: "annule", erreur: "annulé à la demande" }).in("id", cibles.map((r) => r.id)).eq("statut", "en_attente");
    if (e2) return fail(`Rien n'a été annulé : ${e2.message}`);
    return ok([`✓ ${cibles.length} envoi(s) retiré(s) de la file (les brouillons restent dans Gmail) :`, ...cibles.map((r) => `- ${r.destinataires} · « ${r.objet} »`)].join("\n"));
  },
};

const RAISONS = ["refus", "arret", "rebond", "autre"];
const nePlusContacter: AdminTool = {
  name: "ne_plus_contacter",
  title: "Liste « ne plus contacter »",
  // La phrase sur les réponses vient de REGLES (_shared/fileEnvoi.ts) : toujours d'accord avec le contrôle.
  description: `La liste interne des adresses et des sociétés à qui on n'écrit plus : refus, demande d'arrêt, rebond, autre. action = ajouter (email OU domaine, raison, note), retirer, ou lister. ${texteListe()} Rien n'est jamais écrit à la personne. Demander l'accord avant d'ajouter ou de retirer ; un agent autonome ajoute seul l'adresse de quelqu'un qui refuse, demande l'arrêt ou dont le mail rebondit (retirer, ou bloquer toute une société, se valide).`,
  inputSchema: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["ajouter", "retirer", "lister"] },
      email: { type: "string" },
      domaine: { type: "string", description: "Toute la société (ex. marque.fr)" },
      raison: { type: "string", enum: RAISONS, description: "refus, arret (demande d'arrêt), rebond, autre" },
      note: { type: "string" },
    },
    required: ["action"],
    additionalProperties: false,
  },
  write: true,
  run: async (sb, ctx, a) => {
    const action = str(a.action, 10);
    const email = str(a.email, 200).toLowerCase();
    const domaine = str(a.domaine, 200).toLowerCase().replace(/^@/, "").replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
    if (action === "lister") {
      const { data, error } = await sb.from("ne_plus_contacter").select("email, domaine, raison, note, created_at").order("created_at", { ascending: false }).limit(200);
      if (tableAbsente(error)) return fail(SQL_MANQUANT);
      if (error) return fail(`Liste illisible : ${error.message}`);
      const rows = (data as Json[] | null) ?? [];
      return ok([`# Ne plus contacter · ${rows.length}`, ...rows.map((r) => `- ${r.email || `@${r.domaine}`} · ${r.raison}${r.note ? ` · ${r.note}` : ""}`)].join("\n"));
    }
    // « * » refusé : dans un filtre ilike, PostgREST le lit comme un joker que rien n'échappe.
    if (email && !/^[^@\s<>,;"'*]+@[^@\s<>,;"'*]+\.[a-z]{2,}$/.test(email)) return fail("Adresse e-mail illisible.");
    if (domaine && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domaine)) return fail("Domaine illisible (ex. marque.fr).");
    if (!email === !domaine) return fail("Donne soit une adresse e-mail, soit un domaine.");
    if (domaine === AGENCE) return fail("Le domaine de l'agence ne peut pas être dans la liste.");
    const col = email ? "email" : "domaine";
    const val = email || domaine;
    const motif = ilikeExact(val);
    if (!motif) return fail(email ? "Adresse e-mail illisible." : "Domaine illisible (ex. marque.fr).");
    // Les lignes de cette valeur exacte (casse ignorée) : un retrait se fait ensuite par id.
    const { data: lus, error: e0 } = await sb.from("ne_plus_contacter").select(`id, ${col}`).ilike(col, motif).limit(50);
    if (tableAbsente(e0)) return fail(SQL_MANQUANT);
    if (e0) return fail(`Liste illisible : ${e0.message}`);
    const memes = lignesExactes((lus as Json[] | null) ?? [], col, val);
    if (action === "retirer") {
      if (!memes.length) return fail(`${val} n'est pas dans la liste.`);
      const { error } = await sb.from("ne_plus_contacter").delete().in("id", memes.map((r) => String(r.id)));
      return error ? fail(`Rien n'a été retiré : ${error.message}`) : ok(`✓ ${val} retiré de la liste « ne plus contacter ».`);
    }
    if (action !== "ajouter") return fail("action : ajouter, retirer ou lister.");
    if (memes.length) return ok(`${val} est déjà dans la liste.`);
    const raison = RAISONS.includes(str(a.raison, 10)) ? str(a.raison, 10) : "autre";
    const { error } = await sb.from("ne_plus_contacter").insert({ [col]: val, raison, note: str(a.note, 300) || null, source: "claude", cree_par: ctx.userId });
    if (error) return fail(`Rien n'a été ajouté : ${error.message}`);
    // Les envois prévus vers cette adresse ou ce domaine sont retirés de la file tout de suite :
    // lignes relues, comparées adresse par adresse (lignesVers), puis retirées par id.
    const contient = ilikeContient(email || `@${domaine}`);
    const { data: prevus } = contient
      ? await sb.from("envoi_file").select("id, destinataires").eq("statut", "en_attente").ilike("destinataires", contient).limit(500)
      : { data: null };
    const ids = lignesVers((prevus as Json[] | null) ?? [], email ? { email } : { domaine }).map((r) => String(r.id));
    const { data: retires } = ids.length
      ? await sb.from("envoi_file").update({ statut: "annule", erreur: `ne plus contacter (${raison})` }).in("id", ids).eq("statut", "en_attente").select("id")
      : { data: null };
    const n = ((retires as Json[] | null) ?? []).length;
    return ok(`✓ ${val} ajouté à la liste « ne plus contacter » (${raison}).${n ? ` ${n} envoi(s) prévu(s) retiré(s) de la file.` : ""}`);
  },
};

export const ENVOI_TOOLS: AdminTool[] = [programmerEnvoi, fileEnvoi, annulerEnvoi, nePlusContacter];

// ── Traitement de la file (pg_cron, chaque minute) ─────────────────────────────

/**
 * Coupe-circuit par paliers (décision de Gianni du 27/11, règle dans _shared/fileEnvoi.ts) :
 * mails partis par la file aujourd'hui (heure de Paris, les deux boîtes : même nom de domaine)
 * et rebonds reçus pour ces mails. Un rebond est noté sur la ligne de la file par gmail-poll
 * (erreur « rebond : … »), créateurs compris ; on garde aussi les adresses du carnet marquées
 * en erreur aujourd'hui, au cas où gmail-poll tourne encore dans son ancienne version, et les
 * rebonds lus aujourd'hui dans le journal des mails reçus (enquête du 27/11 : une bonne part des
 * destinataires de la file n'ont pas de fiche contact ; lecture seule, aucune fiche créée).
 */
async function etatCoupeCircuit(sb: SupabaseClient, now = new Date()): Promise<EtatPalier & { envoyes: number; rebonds: number }> {
  const debutJour = new Date(instantParis(jourParis(now), "00:00")).toISOString();
  const { data, error } = await sb.from("envoi_file").select("destinataires, envoye_at, erreur, statut")
    .or(`and(statut.eq.envoye,envoye_at.gte.${debutJour}),statut.eq.en_cours`).limit(500);
  const rows = error ? [] : ((data as Json[] | null) ?? []);
  const partis = rows.filter((r) => r.statut === "envoye");
  const emails = [...new Set(partis.flatMap((r) => adresses(r.destinataires)))];
  const enRebond = new Set<string>();
  for (const r of partis) if (/^rebond/i.test(String(r.erreur ?? ""))) for (const e of adresses(r.destinataires)) enRebond.add(e);
  if (emails.length) {
    const [{ data: err }, journal] = await Promise.all([
      sb.from("contacts").select("email").eq("email_check->>statut", "erreur").gte("email_check->>le", debutJour).limit(500),
      rebondsLus(sb, debutJour),
    ]);
    // Rebonds du journal : seulement ceux qui suivent un mail parti aujourd'hui vers l'adresse.
    const partisVers = partis.flatMap((r) => adresses(r.destinataires).map((e) => ({ email: e, at: String(r.envoye_at ?? "") })));
    const autres = [...((err as Json[] | null) ?? []).map((c) => String(c.email ?? "").trim().toLowerCase()), ...rebondsAncres(journal, partisVers).map((r) => r.email)];
    for (const e of autres) if (emails.includes(e)) enRebond.add(e);
  }
  const rebonds = partis.filter((r) => adresses(r.destinataires).some((e) => enRebond.has(e))).length;
  const dernier = partis.reduce((m, r) => Math.max(m, Date.parse(String(r.envoye_at ?? "")) || 0), 0);
  const minutes = dernier ? (now.getTime() - dernier) / 60_000 : Infinity;
  // Un envoi « en cours » compte déjà : il partira avant le contrôle.
  const envoyes = partis.length + rows.filter((r) => r.statut === "en_cours").length;
  return { ...etatPalier(envoyes, rebonds, minutes), envoyes, rebonds };
}

/**
 * Pause : la note « en pause le … » sur les mails en attente. Aucune alerte Telegram ni push
 * (décision de Gianni du 27/11) : la pause se voit dans file_envoi, et Claude la dit dans la
 * conversation.
 */
async function signalerPause(sb: SupabaseClient, message: string): Promise<void> {
  const jour = jourParis(new Date());
  const note = `en pause le ${jour} : ${message}`.slice(0, 300);
  await sb.from("envoi_file").update({ erreur: note }).eq("statut", "en_attente")
    .or(`erreur.is.null,erreur.not.ilike.en pause le ${jour}*`);
}

type Ligne = {
  id: string; boite: string; brouillon: string; destinataires: string; objet: string; createur: string | null; demarrer_sequence: boolean; essais: number; prevu_a: string;
  cree_par?: string | null; valide_le?: string | null; proposition?: string | null; grant_id?: string | null;
};

/** Un envoi de la file : vérifications, envoi, suivi. Renvoie ce qui s'est passé. */
async function envoyerUne(sb: SupabaseClient, row: Ligne): Promise<string> {
  const fin = async (statut: string, patch: Json = {}) => {
    // Les messages d'erreur sont coupés avec slice plus bas : nettoyés ici une fois pour toutes.
    const p = typeof patch.erreur === "string" ? { ...patch, erreur: texteSur(patch.erreur) } : patch;
    const { error } = await sb.from("envoi_file").update({ statut, ...p }).eq("id", row.id);
    if (error) console.warn("ttp-mcp envoi_file : statut refusé", row.id.slice(0, 8), statut, error.message);
    return `${row.id.slice(0, 8)} ${statut}${p.erreur ? ` : ${p.erreur}` : ""}`;
  };
  const pb = await parseMailBox(sb, row.boite);
  if ("error" in pb) return await fin("annule", { erreur: pb.error.slice(0, 300) });
  const box = pb.box;
  try {
    // La connexion qui a programmé la ligne, relue maintenant (SQL 2026-11-27-verrou-connexions) :
    // cochée « agent autonome » depuis, une ligne sans validation ne part pas. Ligne sans connexion
    // notée (programmée avant ce SQL) : comme avant. Base illisible : erreur levée, nouvel essai.
    const cx = row.grant_id ? await connexionDeLaFile(sb, row.grant_id) : undefined;
    const parConnexion = raisonConnexionFile(row.valide_le, cx);
    if (parConnexion) return await fin("annule", { erreur: parConnexion });
    // Dernières vérifications : adresses du brouillon tel qu'il est maintenant (Gianni a pu le retoucher).
    const b = await lireEntetesBrouillon(sb, box, row.brouillon);
    if (!b.claude) return await fin("annule", { erreur: "le brouillon n'est plus marqué « préparé par Claude »" });
    // Programmé par un agent : la validation doit tenir encore (pas retirée ni écartée, toujours
    // d'un compte agence, et du valideur choisi aujourd'hui pour la connexion), et le brouillon ne
    // doit pas avoir changé depuis. Base illisible : erreur levée, nouvel essai dans 15 minutes
    // (jamais d'envoi à l'aveugle).
    let message: string | undefined;
    if (row.valide_le) {
      const v = await validationToujoursLa(sb, { brouillon: row.brouillon, proposition: row.proposition ?? null }, cx?.agent ? cx.valideur : null);
      if (!v.ok) return await fin("annule", { erreur: v.raison.slice(0, 300) });
      if (modifieApres(b.date, v.valideLe)) return await fin("annule", { erreur: "brouillon modifié après sa validation dans la page Agents" });
      message = v.message;
    }
    const dest = adresses(`${b.to}, ${b.cc}`);
    const raison = await bloquant(sb, dest, b.reponse, true);
    if (raison) return await fin("annule", { erreur: raison.slice(0, 300) });
    const invalide = await adressesInvalides(sb, dest);
    if (invalide) return await fin("annule", { erreur: invalide.slice(0, 300) });
    // Filet : un destinataire ajouté au brouillon depuis la programmation reçoit aussi sa fiche,
    // avant l'envoi, pour que le suivi d'après envoi (touche, séquence) la trouve. Jamais bloquant.
    await fichesPourLaFile(sb, [b.to, b.cc], String(box));
    const r = await sendDraft(sb, box, row.brouillon, undefined, verifierAvantEnvoi(sb, row.createur || undefined, true), message);
    // Le mail est parti : le statut « envoyé » doit être écrit, même si les textes relus chez
    // Gmail sont refusés (sinon la ligne finirait en « échec » et le mail pourrait repartir).
    const envoyeAt = new Date().toISOString();
    const { error: majErr } = await sb.from("envoi_file").update({ statut: "envoye", envoye_at: envoyeAt, destinataires: couper(r.to, 500), objet: couper(r.subject, 300), erreur: null }).eq("id", row.id);
    if (majErr) {
      console.warn("ttp-mcp envoi_file : ligne envoyée refusée", row.id.slice(0, 8), majErr.message);
      const { error: e2 } = await sb.from("envoi_file").update({ statut: "envoye", envoye_at: envoyeAt, erreur: null }).eq("id", row.id);
      if (e2) console.warn("ttp-mcp envoi_file : statut envoyé refusé", row.id.slice(0, 8), e2.message);
    }
    // Auteur : la personne qui a programmé l'envoi (après son « oui »).
    await journaliserEnvoi(sb, { box: String(box), to: r.to, subject: r.subject, threadId: r.threadId, source: "claude-file", messageId: r.id, auteur: await nomAuteur(sb, row.cree_par) });
    await suiviApresEnvoi(sb, adresses(r.to), { demarrer: row.demarrer_sequence, createur: row.createur || undefined }).catch(() => "");
    return `${row.id.slice(0, 8)} envoyé`;
  } catch (e) {
    const m = (e as Error).message ?? "";
    if (/gmail_404/.test(m)) return await fin("annule", { erreur: "brouillon introuvable (envoyé ou supprimé à la main)" });
    if (m === "not_claude") return await fin("annule", { erreur: "brouillon pas préparé par Claude" });
    if (m === "draft_changed") return await fin("annule", { erreur: "brouillon modifié entre le dernier contrôle et l'envoi" });
    if (m.startsWith("kit_refuse: ")) return await fin("annule", { erreur: m.slice(12).replace(/\n/g, " ").slice(0, 300) });
    // Erreur passagère (réseau, Gmail) : nouvel essai dans 15 minutes, 3 essais au plus.
    if (row.essais < 3) return await fin("en_attente", { erreur: `nouvel essai : ${m.slice(0, 200)}`, prevu_a: new Date(Date.now() + 15 * 60_000).toISOString() });
    return await fin("echec", { erreur: m.slice(0, 300) });
  }
}

/** Un passage de la file : au plus un mail par boîte, s'il est l'heure, sous le plafond, après l'écart. */
export async function traiterFile(sb: SupabaseClient): Promise<Json> {
  const now = new Date();
  // Un envoi resté « en cours » plus de 10 minutes (fonction coupée) : on ne le renvoie jamais
  // à l'aveugle, il a pu partir. À vérifier dans les Envoyés de Gmail.
  const { error: e0 } = await sb.from("envoi_file").update({ statut: "echec", erreur: "envoi interrompu : regarder dans les Envoyés de Gmail avant de le refaire" })
    .eq("statut", "en_cours").lt("essai_at", new Date(now.getTime() - 10 * 60_000).toISOString());
  if (tableAbsente(e0)) return { ok: false, raison: "sql_manquant" };
  if (!dansLaFenetre(now)) return { ok: true, fenetre: false };
  const palier = await etatCoupeCircuit(sb, now);
  if (palier.etat === "pause") {
    await signalerPause(sb, palier.message ?? "trop de rebonds aujourd'hui");
    return { ok: true, pause: palier.message };
  }
  if (palier.etat === "observation") return { ok: true, observation: palier.message };
  let restant = palier.restant;
  // « * » : la colonne valide_le n'existe qu'après le SQL 2026-11-27-securite-alfred, et
  // proposition et grant_id qu'après le SQL 2026-11-27-verrou-connexions.
  const { data, error } = await sb.from("envoi_file").select("*")
    .eq("statut", "en_attente").lte("prevu_a", now.toISOString()).order("prevu_a", { ascending: true }).limit(50);
  if (error) return { ok: false, raison: error.message };
  const dus = (data as Ligne[] | null) ?? [];
  if (!dus.length) return { ok: true, envoyes: 0 };
  const debutJour = new Date(instantParis(jourParis(now), "00:00")).toISOString();
  const faits: string[] = [];
  for (const boite of [...new Set(dus.map((r) => r.boite))]) {
    // Jamais au-delà du prochain palier contrôlé, même avec deux boîtes dans le même passage.
    if (restant <= 0) break;
    const { data: auj } = await sb.from("envoi_file").select("envoye_at").eq("boite", boite).eq("statut", "envoye").gte("envoye_at", debutJour).order("envoye_at", { ascending: false }).limit(parJourLe(jourParis(now)) + 1);
    const partis = (auj as Json[] | null) ?? [];
    if (partis.length >= parJourLe(jourParis(now))) continue;
    const dernier = partis[0] ? Date.parse(String(partis[0].envoye_at)) : 0;
    if (dernier && now.getTime() - dernier < REGLES.ecartMin * 60_000) continue;
    const row = dus.find((r) => r.boite === boite)!;
    // On prend la ligne : si un autre passage l'a déjà prise, on n'y touche pas.
    const { data: pris } = await sb.from("envoi_file").update({ statut: "en_cours", essais: row.essais + 1, essai_at: now.toISOString() })
      .eq("id", row.id).eq("statut", "en_attente").select("id");
    if (!(pris as Json[] | null)?.length) continue;
    restant--;
    faits.push(await envoyerUne(sb, { ...row, essais: row.essais + 1 }));
  }
  return { ok: true, faits };
}
