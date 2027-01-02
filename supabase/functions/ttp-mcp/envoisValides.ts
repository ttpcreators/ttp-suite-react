// ============================================================================
// ttp-mcp/envoisValides.ts : ce que Marc a validé se fait ici, tout de suite, sans attendre l'iMac
// (demande de Marc, 1er janvier 2027). Le pourquoi et les règles : _shared/envoisValides.ts.
// ----------------------------------------------------------------------------
// Appelé par :
//   • /envois-valides (index.ts), 20 secondes après un toucher dans le groupe TTP Validation
//     (validation-telegram) ;
//   • /file-envoi, chaque minute (pg_cron) : la page Agents de l'app, une panne, une coupure.
// Un mail : la validation, la connexion, la boîte et l'empreinte du brouillon sont relues, puis les
// mêmes contrôles qu'envoyer_brouillon (liste « ne plus contacter », champ vide, media kit). Une
// action : l'appel exact de la carte, par callTool, comme si Alfred le faisait (même verrou, même
// journal). Rien d'autre que ce qui porte une validation ne peut partir d'ici.
// Le message du groupe est remis à jour à la fin du passage : « ✅ 26 mails envoyés ».
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { CRON_SECRET, waitUntil } from "../_shared/google.ts";
import { adressesDe, suiviApresEnvoi } from "./prospection.ts";
import { journaliserEnvoi, verifierAvantEnvoi } from "./envois.ts";
import { parseMailBox, sendDraft, type MailBox } from "./gmail.ts";
import { ecritDepuis, lireBrouillonComplet } from "./brouillonVerrou.ts";
import { comptesAgence } from "./verrou.ts";
import { connexionParId, FN_URL } from "./oauth.ts";
import { callTool } from "./tools.ts";
import { mapPool } from "../_shared/gfetch.ts";
import { nomAuteur } from "../_shared/auteurEnvoi.ts";
import { ligneJournal } from "../_shared/mcpJournal.ts";
import { contextePerime, demandeReproposer } from "../_shared/cciLecture.ts";
import { brouillonDe, empreinteBrouillon, empreinteChangee, lireOutil, OUTIL_BROUILLON, VALIDATION_JOURS, type BrouillonComplet } from "../_shared/verrouAgent.ts";
import { BAIL_MS, contextePasParti, dejaTente, demandeActualiser, demandeCorriger, demandeRefaire, estMail, lireEchec, pourquoiAttendre, raisonDepasse, sansSuite, texteAccord, traceEssai, type Echec, type MailValide } from "../_shared/envoisValides.ts";
import { attendMarc, prenom } from "../_shared/connexionsClaude.ts";
import { nomCarte } from "../_shared/ordreMarc.ts";
import { annoncerProposition, envoyerAlerte, majMessageGroupe, rafraichirTout } from "../_shared/validationBot.ts";
import type { Proposition } from "../_shared/validationTelegram.ts";

type Ligne = MailValide & { cible: string | null; contexte: string | null; cree_le: string; telegram_message_id: number | null };
const COLONNES = "id, type, statut, cible, contexte, outil, cree_le, valide_par, valide_le, traite_le, reporte_jusqu, grant_id, telegram_message_id";

/** Par appel : au delà, un nouvel appel prend la suite (le temps de calcul d'une fonction est compté). */
const PAR_PASSAGE = 12;
/** Deux envois à la fois : Gmail compte ses appels par seconde et par boîte. */
const EN_PARALLELE = 2;
/** Le compte de Marc : ce qu'Alfred prépare part sur son « oui » à lui. */
const marc = () => Deno.env.get("VALIDATION_COMPTE_ID") ?? "";
const iso = (ms: number) => new Date(ms).toISOString();
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Ce qui est validé et peut partir à cet instant, du plus ancien au plus récent ; et ce qui n'est pas parti en 7 jours. */
async function aFaire(sb: SupabaseClient): Promise<Ligne[]> {
  const maintenant = Date.now();
  const { data, error } = await sb.schema("agent").from("actions").select(COLONNES)
    .eq("statut", "valide").not("grant_id", "is", null).not("outil", "is", null)
    .gte("valide_le", iso(maintenant - 2 * VALIDATION_JOURS * 86_400_000)).order("valide_le").limit(200);
  if (error) throw new Error(`validations illisibles : ${error.message.slice(0, 120)}`);
  return ((data as Ligne[] | null) ?? []).filter((a) => [null, "perimee"].includes(pourquoiAttendre(a, maintenant)));
}

/** Prend la ligne pour 5 minutes. Faux : un autre passage, Alfred ou « Annuler » l'a eue avant. */
async function prendre(sb: SupabaseClient, a: Ligne): Promise<boolean> {
  const q = sb.schema("agent").from("actions").update({ traite_le: iso(Date.now() + BAIL_MS) }).eq("id", a.id).eq("statut", "valide");
  const { data } = await (a.traite_le ? q.eq("traite_le", a.traite_le) : q.is("traite_le", null)).select("id");
  return !!(data as unknown[] | null)?.length;
}

type Parti = { etat: "parti"; to?: string; subject?: string; threadId?: string; messageId?: string };

/** Envoie le brouillon validé. Rien n'est écrit dans la base ici : le résultat dit quoi ranger. */
async function envoyer(sb: SupabaseClient, a: Ligne): Promise<Parti | Echec> {
  const b = brouillonDe({ type: a.type, outil: a.outil })!;
  let boite: MailBox | null = null;
  let lu: BrouillonComplet | null = null;
  let tente = false;
  try {
    // La connexion et la personne qui a validé, relues maintenant : coupée, ou plus dans l'agence,
    // rien ne part.
    const cx = await connexionParId(sb, a.grant_id!);
    if (!cx) return { etat: "refuse", raison: "la connexion qui l'a préparé a été coupée" };
    if (cx.valideur && cx.valideur !== a.valide_par) return { etat: "refuse", raison: "validé par un autre compte que celui choisi pour cette connexion" };
    if (!(await comptesAgence(sb, [a.valide_par!])).has(a.valide_par!)) return { etat: "refuse", raison: "validé par un compte qui n'est plus dans l'équipe" };
    if (attendMarc(a.valide_par, { ...cx, compte: cx.userId }, marc())) return { etat: "accord" };
    const pb = await parseMailBox(sb, b.boite);
    if ("error" in pb) return { etat: "refuse", raison: `la boîte ${b.boite} n'est pas connectée à l'app` };
    boite = pb.box;
    lu = await lireBrouillonComplet(sb, boite, b.brouillon);
    if (empreinteChangee(b.empreinte, await empreinteBrouillon(lu))) return { etat: "change" };
    // Validé des jours après, ou programmé pour demain : la personne a pu écrire entre temps.
    const depuis = await ecritDepuis(sb, boite, lu.fil, Date.parse(a.cree_le));
    if (depuis) return { etat: "depasse", ...depuis };
    // Le dernier contrôle passé, Gmail reçoit l'ordre d'envoyer.
    const controle = verifierAvantEnvoi(sb);
    const r = await sendDraft(sb, boite, b.brouillon, undefined, async (m) => {
      const refus = await controle(m);
      tente = !refus;
      return refus;
    }, lu.message);
    return { etat: "parti", to: r.to, subject: r.subject, threadId: r.threadId, messageId: r.id };
  } catch (e) {
    const echec = lireEchec((e as Error)?.message ?? String(e));
    // Le brouillon avait déjà été pris par un passage coupé en route, et il n'est plus là : il est parti.
    if (echec.etat === "absent" && (lu || dejaTente(a))) return { etat: "parti", to: lu?.to, subject: lu?.subject };
    if (echec.etat !== "reessai" || !lu || !boite) return echec;
    // Gmail n'a pas répondu à l'envoi : s'il a gardé le brouillon, rien n'est parti ; sinon, c'est parti.
    await pause(4000);
    try {
      await lireBrouillonComplet(sb, boite, b.brouillon);
      tente = false;
    } catch (e2) {
      if (/gmail_404/.test((e2 as Error)?.message ?? "")) return { etat: "parti", to: lu.to, subject: lu.subject };
    }
    return { ...echec, tente };
  }
}

const demander = (sb: SupabaseClient, a: Ligne, d: { texte: string; contexte: string }) =>
  sb.schema("agent").from("demandes").insert({ ...d, texte: d.texte.slice(0, 2000), auteur: "TTP Validation", auteur_id: a.valide_par }).then(() => {}, () => {});
const ecarter = (sb: SupabaseClient, a: Ligne, contexte: string) =>
  sb.schema("agent").from("actions").update({ statut: "ecarte", traite_le: iso(Date.now()), contexte }).eq("id", a.id).then(() => {}, () => {});

/** Validé par un autre que Marc : la carte attend de nouveau son « oui », et le passage le dit en une ligne. */
class AccordSeul extends Error {}
async function rendreAMarc(sb: SupabaseClient, a: Ligne): Promise<never> {
  await sb.schema("agent").from("actions").update({ statut: "a_valider", reporte_jusqu: null, traite_le: null }).eq("id", a.id).eq("statut", "valide");
  throw new AccordSeul();
}

/** Un mail validé, du début à la fin. Renvoie la raison s'il n'est pas encore parti (nouvel essai). */
async function faireMail(sb: SupabaseClient, a: Ligne): Promise<string | null> {
  const r = await envoyer(sb, a);
  const b = brouillonDe({ type: a.type, outil: a.outil })!;
  if (r.etat === "accord") return await rendreAMarc(sb, a);
  if (r.etat === "reessai") {
    // La ligne reprend sa date, le passage suivant recommence. Une réponse perdue laisse sa trace : si le
    // brouillon disparaît d'ici là, c'est qu'il était parti.
    const traite_le = r.tente ? traceEssai(a, Date.now()) : r.tente === false ? a.valide_le : a.traite_le ?? a.valide_le;
    await sb.schema("agent").from("actions").update({ traite_le }).eq("id", a.id).eq("statut", "valide");
    return r.raison;
  }
  if (r.etat === "change") { await ecarter(sb, a, contextePerime(a.contexte, "change")); await demander(sb, a, demandeReproposer(a, b.brouillon, b.boite)); return null; }
  if (r.etat === "absent") { await ecarter(sb, a, contextePerime(a.contexte, "absent")); return null; }
  if (r.etat === "depasse") { await ecarter(sb, a, contextePasParti(a.contexte, raisonDepasse(r.qui, r.nous))); await demander(sb, a, demandeActualiser(a, r.qui, r.nous, b.brouillon, b.boite)); return null; }
  if (r.etat === "refuse") { await ecarter(sb, a, contextePasParti(a.contexte, r.raison)); await demander(sb, a, demandeCorriger(a, r.raison, b.brouillon, b.boite)); return null; }
  // Parti : l'état d'abord (un nouvel essai en cas de coupure), le suivi ensuite, qui ne bloque jamais.
  for (let i = 0; i < 2; i++) {
    const { error } = await sb.schema("agent").from("actions").update({ statut: "envoye", traite_le: iso(Date.now()) }).eq("id", a.id);
    if (!error) break;
    console.error("envois validés : statut non écrit", a.id.slice(0, 8), error.message.slice(0, 120));
    await pause(500);
  }
  if (r.to) {
    await journaliserEnvoi(sb, { box: b.boite, to: r.to, subject: r.subject ?? "", threadId: r.threadId, source: "claude", messageId: r.messageId, auteur: await nomAuteur(sb, a.valide_par) }).catch(() => {});
    await suiviApresEnvoi(sb, adressesDe(r.to), {}).catch(() => "");
  }
  // La même ligne de journal que l'outil : les bilans comptent l'envoi comme avant.
  const cx = await connexionParId(sb, a.grant_id!).catch(() => null);
  if (cx) await sb.from("mcp_log").insert(ligneJournal({ userId: cx.userId, grantId: cx.grantId, tool: OUTIL_BROUILLON, args: { boite: b.boite, brouillon: b.brouillon, par: "serveur" }, res: { text: "" } })).then(() => {}, () => {});
  return null;
}

/** Une action validée : l'appel exact de la carte, puis son résultat pour Alfred, qui fait la suite. */
async function faireAction(sb: SupabaseClient, a: Ligne): Promise<void> {
  const p = lireOutil(a.outil)!;
  const cx = await connexionParId(sb, a.grant_id!);
  if (cx && attendMarc(a.valide_par, { ...cx, compte: cx.userId }, marc())) return await rendreAMarc(sb, a);
  // Un agent : callTool consomme la validation avant l'outil (verrou.ts). Sans verrou, c'est fait ici.
  if (cx && !cx.agent) {
    const { data } = await sb.schema("agent").from("actions").update({ statut: "envoye", traite_le: iso(Date.now()) }).eq("id", a.id).eq("statut", "valide").select("id");
    if (!(data as unknown[] | null)?.length) return;
  }
  const r = cx ? await callTool(sb, { ...cx, parServeur: true }, p.nom, p.arguments) : { text: "la connexion qui l'a préparée a été coupée", isError: true };
  if (r.isError) {
    // Alfred l'a faite entre temps : sa validation ne valait plus, il n'y a rien à dire.
    if (/cette validation a déjà servi/.test(String(r.text))) return;
    const raison = String(r.text).replace(/\(Verrou agent : [^)]*\)/g, "").replace(/\s+/g, " ").trim().slice(0, 300) || "erreur inconnue";
    await ecarter(sb, a, contextePasParti(a.contexte, raison));
    await demander(sb, a, demandeRefaire(a, p.nom, raison));
    return;
  }
  await sb.schema("agent").from("evenements").insert({
    type: "action_faite", cible: a.cible, lien: "/?open=view&view=agent", auteur: "TTP Validation", silencieux: sansSuite(p.nom),
    detail: `${p.nom} : ${String(r.text).replace(/\s+/g, " ").trim().slice(0, 900)} [action ${a.id}]`,
  }).then(() => {}, () => {});
}

/** Validé, et toujours pas parti après 7 jours (boîte coupée) : la carte le dit, au lieu de rester « en cours ». */
async function abandonner(sb: SupabaseClient, a: Ligne): Promise<void> {
  const raison = `toujours pas ${estMail(a) ? "parti" : "fait"} après ${VALIDATION_JOURS} jours`, b = brouillonDe({ type: a.type, outil: a.outil });
  await ecarter(sb, a, contextePasParti(a.contexte, raison));
  await demander(sb, a, b ? demandeCorriger(a, raison, b.brouillon, b.boite) : demandeRefaire(a, lireOutil(a.outil)?.nom ?? "", raison));
}

/** Un passage : ce qui est dû part, puis les messages du groupe se mettent à jour. */
export async function faireValides(sb: SupabaseClient): Promise<{ faits: number; restent: boolean }> {
  const dus = await aFaire(sb);
  const lot = dus.slice(0, PAR_PASSAGE);
  if (!lot.length) return { faits: 0, restent: false };
  const raisons = new Map<string, string>();
  const touches = new Set<number>(), rendues: Ligne[] = [];
  let faits = 0;
  await mapPool(lot, EN_PARALLELE, async (a) => {
    try {
      if (!(await prendre(sb, a))) return;
      if (a.telegram_message_id) touches.add(Number(a.telegram_message_id));
      const trop = pourquoiAttendre(a, Date.now()) === "perimee";
      const raison = trop ? (await abandonner(sb, a), null) : estMail(a) ? await faireMail(sb, a) : (await faireAction(sb, a), null);
      if (raison) raisons.set(a.id, raison);
      else faits++;
    } catch (e) {
      if (e instanceof AccordSeul) return void rendues.push(a);
      // La ligne reste prise 5 minutes, puis un autre passage recommence.
      console.error("envois validés", a.id.slice(0, 8), String((e as Error)?.message ?? e).slice(0, 200));
    }
  });
  for (const m of touches) await majMessageGroupe(sb, m, { raisons, complet: rendues.some((a) => Number(a.telegram_message_id) === m) });
  for (const par of new Set(rendues.map((a) => a.valide_par))) await envoyerAlerte(texteAccord(prenom((await nomAuteur(sb, par))?.nom), rendues.filter((a) => a.valide_par === par).map(nomCarte)));
  if (rendues.length) await rafraichirTout(sb);
  console.log(`envois validés : ${faits} faits sur ${lot.length}${raisons.size ? `, ${raisons.size} à refaire` : ""}${dus.length > lot.length ? `, ${dus.length - lot.length} ensuite` : ""}`);
  return { faits, restent: dus.length > lot.length && faits > 0 };
}

/**
 * Les cartes déposées qui ne sont jamais arrivées dans le groupe (Telegram en panne, ou trop de messages
 * dans la même minute) : reprises chaque minute pendant dix minutes, puis toutes les demi-heures, un jour.
 */
export async function posterManquees(sb: SupabaseClient): Promise<number> {
  const compte = marc();
  if (!compte) return 0;
  const maintenant = Date.now();
  const { data } = await sb.schema("agent").from("actions").select("id, type, cible, contexte, contenu, lien_spark, cree_le, grant_id")
    .eq("statut", "a_valider").eq("cree_par", compte).not("outil", "is", null).is("telegram_message_id", null)
    .gte("cree_le", iso(maintenant - 86_400_000)).lte("cree_le", iso(maintenant - 60_000)).order("cree_le").limit(50);
  const age = (r: { cree_le: string }) => Math.floor((maintenant - Date.parse(r.cree_le)) / 60_000);
  const rows = ((data as (Proposition & { cree_le: string; grant_id: string | null })[] | null) ?? []).filter((r) => age(r) <= 10 || age(r) % 30 === 0);
  if (!rows.length) return 0;
  const { data: gr } = await sb.from("mcp_grants").select("id").eq("agent", true).is("revoked_at", null).in("id", [...new Set(rows.map((r) => r.grant_id).filter((x): x is string => !!x))]);
  const agents = new Set(((gr as { id: string }[] | null) ?? []).map((g) => g.id));
  let n = 0;
  for (const r of rows.filter((x) => !!x.grant_id && agents.has(x.grant_id)).slice(0, 10)) {
    if (!(await annoncerProposition(sb, r))) break; // Telegram refuse encore : la minute suivante
    n++;
  }
  return n;
}

/** Le même passage en tâche de fond, et la suite par un nouvel appel quand la liste est longue. */
export function lancerValides(sb: SupabaseClient): void {
  waitUntil((async () => {
    const r = await faireValides(sb);
    if (r.restent) await fetch(`${FN_URL}/envois-valides`, { method: "POST", headers: { Authorization: `Bearer ${CRON_SECRET}` } }).catch(() => {});
  })());
}
