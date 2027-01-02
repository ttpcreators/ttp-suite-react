// ============================================================================
// alfred-pont/index.ts : le pont entre l'iMac d'Alfred et TTP Suite (demande de Marc,
// 17 novembre 2026). L'iMac n'a pas les clés de la base : il passe par ici, avec son secret.
// ----------------------------------------------------------------------------
// POST, Authorization: Bearer ALFRED_PONT_SECRET, corps JSON :
//   { action: "pouls", commandes?: { texte, maj_le }, whatsapp?: { faits, suivis }, whatsapp_attente?: [{ nom, depuis }] }
//       (whatsapp_attente, 18 décembre 2026 : les discussions où la balle est chez Marc, rangées dans
//        le blob, clé whatsappAttente, pour « Qui attend une réponse » de l'accueil)
//       → { evenements, demandes, reglages, commandes, etait_hors_ligne, skills?, skills_version, whatsapp? }
//       (whatsapp, idée 9 du 13 décembre 2026 : les textes WhatsApp reliés à une proposition d'Alfred.
//        faits : [{ ref, statut }] ce que Marc en a fait sur Telegram, appliqué à la file de l'app ;
//        suivis : [ref] les autres. Réponse { faits_ok, etats : { ref: statut | "absente" } })
//       (evenements : chaque ligne de agent.evenements, silencieux compris : true = ne réveille pas Alfred)
//       (skills : les skills faites pour Marc, hors du dépôt public, table agent.skills_privees,
//        envoyées seulement quand leur version change : body.skills_version)
//       l'iMac est vu maintenant ; les nouvelles de l'app et les demandes en attente lui
//       sont remises (et marquées remises) ; il reçoit ses réglages et ses commandes.
//   { action: "vivant" }                  → signe de vie pendant un passage
//   { action: "passage", passage }        → fin d'un passage d'Alfred (point du matin…)
//   { action: "reponse", demandes, texte } → la réponse d'Alfred à des demandes de l'app
//   { action: "deposer", nom, contenu }   → un fichier de l'iMac (PDF d'un contrat, pièce reçue sur
//       Telegram) rangé dans le stockage « documents » sous alfred/, pour le joindre à un mail
//       (creer_brouillon_mail, pieces_jointes : { document }) ; 10 Mo au plus
//   { action: "piece_mail", boite, fil, liste: true } → tout ce qu'on peut sortir du fil : fichiers joints,
//       photos collées dans le texte, liens de transfert, images en ligne (31 décembre 2026) ;
//       avec message et piece (donnés par la liste) : le fichier, { data } comme Gmail l'envoie
//   { action: "piece_mail", boite, fil, nom } → une pièce jointe d'un mail des boîtes reliées à l'app
//       (partnerships, talent, boîte d'un créateur) : { nom, type, contenu } en base64, 25 Mo au plus,
//       pour qu'Alfred la lise sur l'iMac (PDF, vidéo, image) quand Marc le lui demande
//   { action: "capture", id }              → une capture de stats déposée par un créateur dans son
//       espace (documents, type stats) : { nom, type, contenu, createur } en base64, pour qu'Alfred
//       la lise (captures_stats, _shared/capturesStats.ts) ; aucun autre document ne sort par là
//   { action: "fichier", id }              → un fichier de l'agence (demande de Marc, 31 décembre 2026) : l'id
//       que rend l'outil `fichiers` (copie Drive), ou celui d'une fiche de la page Documents (un
//       fichier du jour) : { nom, type, contenu } en base64, 25 Mo au plus. PDF, image, Word, Excel ou
//       PowerPoint seulement. Lecture seule ; Alfred pouvait déjà en lire le texte par le connecteur
//   { action: "lien_depot", nom, taille }  → une adresse d'envoi signée (stockage « documents »,
//       25 Mo au plus) : l'iMac y envoie le fichier lui même, sans passer par cette fonction
//   { action: "lien_partage", path, nom }  → un lien de téléchargement valable 30 jours, à mettre
//       dans un mail (vidéo trop lourde pour une pièce jointe, demande de Marc du 29 novembre 2026)
//   { action: "media_page", nom, taille } → où envoyer une image ou une vidéo d'une page de vente ;
//   { action: "photo", nom, contenu, cible? } → une photo téléversée sur l'app (bucket public avatars),
//       rangée selon la cible (cibleDePhoto) : photo de profil d'un créateur ou photo de son media kit ;
//       renvoie { url, avant } (avant : l'ancienne adresse, pour le bouton Annuler) ; 10 Mo au plus ;
//       avec remettre (au lieu de contenu) : l'ancienne adresse remise, rien de téléversé
//   { action: "rappels", rappels }        → les rappels et délégations en cours (etat/rappels.md,
//       etat/delegations.md), remplacés en bloc dans agent.rappels (page Agents, lecture) ; envoyés
//       par l'iMac quand ils changent (lot 4 de docs/DONNEES-ET-ALFRED.md). Table absente (SQL
//       2026-12-06 pas lancé) : { ok: false, absente: true }, rien ne casse
//   { action: "rdv" }                     → les rendez-vous d'aujourd'hui où Marc est attendu
//       ({ jour, rdv: [{ heure, titre, lien?, fin? }] }), pour l'alarme de l'iMac 10 minutes avant (23
//       décembre 2026) ; le lien Meet, lu dans Google Agenda, seulement pour ceux qui approchent.
//       Dès qu'un appel du jour est fini et pas raconté : finies [{ id, jour, heure, titre }] ; vers 19 h,
//       en plus : aDebriefer, ceux à redemander à Marc (27 décembre 2026, _shared/apresVisio.ts)
//       En journée, en plus : aCaler, les dates proposées par mail ou repérées par Alfred
//       ({ reperees: [lignes de etat/dates-a-caler.txt] }) absentes de l'agenda (_shared/dateProposee.ts)
//   { action: "verifier_texte", pour, texte } → { erreur } : ce qui est faux sur un créateur dans un texte
//       WhatsApp (abonnés, compte, lien de connexion d'un autre, _shared/controleCreateur.ts), sinon null
//   { action: "ordre", texte, at, carte?, dernier?, whatsapp? } → un ordre de Marc, écrit ou dit (« envoie tous
//       les mails », « stop », 1er janvier 2027) : { fait, texte, important, reste, whatsapp }, voir ordre.ts.
//       fait false : ce n'en est pas un, ou rien de sûr ; le message va à Alfred
//   { action: "mail", fil, boite?, rang? } → le vrai mail, à montrer à Marc sous la réponse d'Alfred
//       (1er janvier 2027, mail.ts) : { de, ts, objet, texte, pieces, url }, lecture seule
//   { action: "candidatures", sansAttendre? } → les créateurs qui veulent nous rejoindre, à présenter à Marc
//       aujourd'hui (trois au plus), et ceux qu'Alfred doit d'abord lire ; { action: "candidature", geste, id
//       ou ids } → vue par Marc, ou sa réponse d'un toucher (1er janvier 2027, candidatures.ts)
//   { action: "visio", geste, id }        → « Pas eu lieu » ou « Rien à suivre » touché par Marc : noté tout de
//       suite, comme noter_visio (1er janvier 2027, visio.ts)
//   { action: "retour", depuis }          → Marc revient après plusieurs heures : ce qui a bougé sans lui et
//       la première chose à faire ; { neuf: false } : rien à dire (1er janvier 2027, retour.ts)
//   { action: "sauvegarde", etape }       → sa mémoire, chaque heure : deposer { paquet, vu, repris }, reprendre
//       { jour? }, archiver { nom, paquet }, etat (1er janvier 2027, sauvegarde.ts ; _shared/sauvegardeAgent.ts)
//   { action: "appel", id, texte?, debrief?, manque? } → le texte entier d'un appel de Marc (agents/alfred/duo.mjs, 1er
//       janvier 2027), rangé dans appels_textes une fois son résumé déposé, sinon { ok: false, absent: true } ;
//       { action: "appel", id, retirer: true } → Marc a supprimé l'appel : résumé et texte effacés.
//       Rien n'en ressort jamais par ici, et rien n'en est noté dans un journal
//   { action: "pannes" }                  → les outils du connecteur d'Alfred tombés en panne et pas revenus
//       ({ pannes: [{ cle, nom, depuis, fois }] }, _shared/pannesOutils.ts), rappelés chaque jour à Marc
//   { action: "noter_envoi", canal, … }   → un envoi fait hors du connecteur (WhatsApp parti par le
//       pont de l'iMac, brouillon fait par spark.mjs dans une boîte) noté dans mcp_log au nom de la
//       connexion d'Alfred, même format que le connecteur : l'anti-doublon d'équipe le voit
// AUTH : verify_jwt = false (config.toml) + secret ALFRED_PONT_SECRET (aussi dans config.env de l'iMac),
// ou, sans ce secret, « tg:<empreinte SHA-256 du jeton du bot d'Alfred> » : l'iMac a déjà ce jeton
// (ALFRED_BOT_TOKEN), le même est posé côté Supabase ; le jeton lui-même ne circule jamais.
// ============================================================================

import { createurDuContact } from "../_shared/contexteAgent.ts";
import { ID_APPEL, lireTexteRecu } from "../_shared/appels.ts";
import { erreurCreateur } from "../_shared/controleCreateurDb.ts";
import type { FicheRoster } from "../_shared/mediakitControle.ts";
import { SANS_CLE } from "../_shared/cleAgent.ts";
import { CALENDAR_ID, gcalFetch, getServiceClient, timingSafeEqualStr } from "../_shared/google.ts";
import { meetLinkOf } from "../_shared/meetEvent.ts";
import { paris } from "../_shared/rdv.ts";
import { capturesDuKit, createurNomme, nouvellesCaptures, CLE_WHATSAPP_ATTENTE, LIEN_JOURS, STATUTS_OUVERTS, attenteWhatsApp, TYPES_A_COPIER, bucketDuChemin, cibleDePhoto, commandesGagnantes, depotLien, envoiHorsConnecteur, finPrevue, lienVisio, lireSuiviWhatsApp, minutesEntre, placeCapture, poserCapture, propositionDeRef, rappelsPropres, rdvDuJour, reglagesPropres, typeLien, typePhoto } from "../_shared/alfredPont.ts";
import { ACTION_VISIO, aRedemander, finiesDuJour, visiosSansSuite } from "../_shared/apresVisio.ts";
import { ACTION_DATE, datesACaler, datesDuJournal, datesReperees } from "../_shared/dateProposee.ts";
import { capturable } from "../_shared/capturesStats.ts";
import { PANNES_JOURS, TECHNIQUE_OR, pannesOutils, type AppelJournal } from "../_shared/pannesOutils.ts";
import { DriveFail } from "../_shared/drive.ts";
import { fichierAgence } from "./fichier.ts";
import { executerOrdre } from "./ordre.ts";
import { mailPourMarc } from "./mail.ts";
import { candidatureTouchee, candidaturesDuMoment } from "./candidatures.ts";
import { retourDeMarc } from "./retour.ts";
import { visioTouchee } from "./visio.ts";
import { sauvegarde } from "./sauvegarde.ts";
import { creerLien } from "../_shared/lienCourtDb.ts";
import { ligneJournal } from "../_shared/mcpJournal.ts";
import { attachmentFromThread, fichiersDuFil, ouvrirPiece } from "../ttp-mcp/gmail.ts";
import { enBase64, nomPropre, tailleBase64, typeAccepte, typeDuNom } from "../_shared/piecesJointes.ts";
import { couper, texteSur } from "../_shared/texteSur.ts";
import { actionDeLaNouvelle, nouvellesALivrer, type MailValide } from "../_shared/envoisValides.ts";
import { BUCKET_PAGES } from "../_shared/pageVente.ts";

const SECRET = Deno.env.get("ALFRED_PONT_SECRET") ?? "";
const BOT = Deno.env.get("ALFRED_BOT_TOKEN") ?? "";

async function empreinte(texte: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texte));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const bearer = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const parSecret = !!SECRET && timingSafeEqualStr(bearer, SECRET);
  const parBot = !!BOT && bearer.startsWith("tg:") && timingSafeEqualStr(bearer, `tg:${await empreinte(BOT)}`);
  if (!parSecret && !parBot) return json({ error: "unauthorized" }, 401);
  const body = await req.json().catch(() => ({})) as Record<string, any>;

  const db = getServiceClient().schema("agent");
  const { data: ag } = await db.from("agents").select("id, reglages, vu_le, hors_ligne_alerte_le").or("slug.eq.talent-manager,nom.ilike.Alfred").limit(1);
  const alfred = ((ag as Record<string, any>[] | null) ?? [])[0];
  if (!alfred) return json({ error: "agent_introuvable" }, 404);
  const maintenant = new Date().toISOString();

  // Signe de vie pendant un passage (l'écoute de l'iMac attend la fin d'Alfred).
  if (body.action === "vivant") {
    await db.from("agents").update({ vu_le: maintenant }).eq("id", alfred.id);
    return json({ ok: true });
  }

  if (body.action === "ordre") return json(await executerOrdre(getServiceClient(), body));

  // Le vrai mail, replié sous la réponse d'Alfred (1er janvier 2027).
  if (body.action === "mail") {
    const r = await mailPourMarc(getServiceClient(), body);
    return json(r, r.ok ? 200 : 404);
  }

  // Les candidatures, présentées par le programme jusqu'à la réponse de Marc (candidatures.ts), et son
  // toucher sous la question après un appel (visio.ts) ; son retour après une absence (retour.ts) ; la mémoire
  // d'Alfred, sauvegardée ou remise en place (sauvegarde.ts).
  const geste = body.action === "candidatures" ? candidaturesDuMoment : body.action === "candidature" ? candidatureTouchee : body.action === "visio" ? visioTouchee : body.action === "retour" ? retourDeMarc : body.action === "sauvegarde" ? sauvegarde : null;
  if (geste) {
    try {
      const r = await geste(getServiceClient(), body);
      return json(r, "error" in r ? 400 : 200);
    } catch (e) {
      console.warn("alfred-pont", body.action, (e as Error).message);
      return json({ error: (e as Error).message }, 500);
    }
  }

  if (body.action === "passage") {
    await db.from("agents").update({ vu_le: maintenant, passage: couper(String(body.passage ?? ""), 80), passage_le: maintenant }).eq("id", alfred.id);
    return json({ ok: true });
  }

  if (body.action === "reponse") {
    const ids = (Array.isArray(body.demandes) ? body.demandes : []).map(String).filter((x: string) => /^[0-9a-f-]{36}$/.test(x)).slice(0, 20);
    if (!ids.length) return json({ ok: true, n: 0 });
    // Réponse coupée sans séparer un emoji (_shared/texteSur.ts) : sinon la base refuse la mise
    // à jour, la demande reste « reçue » et la réponse n'apparaît jamais dans l'app.
    const { error } = await db.from("demandes").update({ statut: "repondue", reponse: couper(String(body.texte ?? ""), 8000) || "(réponse envoyée sur Telegram)", repondu_le: maintenant }).in("id", ids);
    return error ? json({ error: error.message }, 500) : json({ ok: true, n: ids.length });
  }

  if (body.action === "deposer") {
    const nom = nomPropre(String(body.nom ?? ""));
    const type = typeDuNom(nom);
    const contenu = String(body.contenu ?? "");
    if (!type || !typeAccepte(type)) return json({ error: "type" }, 400);
    if (!contenu || tailleBase64(contenu) > 10 * 1024 * 1024) return json({ error: "taille" }, 400);
    const octets = Uint8Array.from(atob(contenu), (c) => c.charCodeAt(0));
    const path = `alfred/${maintenant.slice(0, 10)}/${crypto.randomUUID().slice(0, 8)}-${nom.replace(/[^A-Za-z0-9._ -]/g, "_")}`;
    const { error } = await getServiceClient().storage.from("documents").upload(path, octets, { contentType: type, upsert: false });
    return error ? json({ error: error.message }, 500) : json({ ok: true, path, nom });
  }

  // Une pièce jointe d'un mail, lue sur l'iMac (demande de Marc, 24 novembre 2026).
  if (body.action === "piece_mail") {
    const boite = String(body.boite ?? "").trim().toLowerCase();
    const fil = String(body.fil ?? "").trim();
    const nom = String(body.nom ?? "").trim().slice(0, 200);
    const message = String(body.message ?? "").trim(), piece = String(body.piece ?? "").trim();
    const ouvrir = /^[A-Za-z0-9_-]{6,64}$/.test(message) && /^[A-Za-z0-9_-]{6,2000}$/.test(piece);
    if (!boite || !/^[A-Za-z0-9_-]{6,64}$/.test(fil) || !(nom || ouvrir || body.liste === true)) return json({ error: "boite, fil et nom attendus" }, 400);
    try {
      if (body.liste === true) return json({ ok: true, ...(await fichiersDuFil(getServiceClient(), boite, fil)) });
      if (ouvrir) {
        const r = await ouvrirPiece(getServiceClient(), boite, message, piece);
        return r.ok ? new Response(r.body, { headers: { "Content-Type": "application/json" } }) : json({ error: `Gmail n'a pas rendu ce fichier (${r.status}), relance la même commande` }, 400);
      }
      const p = await attachmentFromThread(getServiceClient(), boite, fil, nom);
      if (tailleBase64(p.base64) > 25 * 1024 * 1024) return json({ error: `${p.nom} dépasse 25 Mo` }, 400);
      return json({ ok: true, nom: p.nom, type: p.type, contenu: p.base64 });
    } catch (e) {
      return json({ error: String((e as Error)?.message ?? e).slice(0, 300) }, 400);
    }
  }

  // Une capture de stats déposée par un créateur dans son espace, lue sur l'iMac (27 décembre 2026).
  if (body.action === "capture") {
    const id = String(body.id ?? "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "id de la capture attendu (captures_stats)" }, 400);
    const sb = getServiceClient();
    const { data: d } = await sb.from("documents").select("creator, type, path").eq("id", id).maybeSingle();
    if (!d || d.type !== "stats" || !capturable(d.path)) return json({ error: "ce n'est pas une capture de stats déposée par un créateur" }, 404);
    const { data: f, error } = await sb.storage.from("documents").download(String(d.path));
    if (error || !f) return json({ error: "fichier introuvable dans le stockage" }, 404);
    if (f.size > 15 * 1024 * 1024) return json({ error: "capture de plus de 15 Mo" }, 400);
    return json({ ok: true, nom: String(d.path).split("/").pop(), type: f.type, createur: d.creator, contenu: enBase64(await f.arrayBuffer()) });
  }

  // Un fichier de l'agence, à lire ou à retravailler sur l'iMac (31 décembre 2026).
  if (body.action === "fichier") {
    const id = String(body.id ?? "").trim();
    if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id)) return json({ error: "id attendu : celui que rend fichiers, ou celui d'une fiche Documents" }, 400);
    try {
      const f = await fichierAgence(getServiceClient(), id);
      return "erreur" in f ? json({ error: f.erreur }, 404) : json({ ok: true, nom: f.nom, type: f.type, contenu: enBase64(f.octets) });
    } catch (e) {
      return json({ error: e instanceof DriveFail && e.code === "autorisation_manquante" ? "Drive n'est pas autorisé : reconnecter Google dans Planning" : "le fichier n'a pas pu être lu, réessaie dans un instant" }, 502);
    }
  }

  // Une photo téléversée sur l'app, sur demande de Marc (demande du 24 novembre 2026).
  if (body.action === "photo") {
    const nom = nomPropre(String(body.nom ?? ""));
    const type = typePhoto(nom);
    const contenu = String(body.contenu ?? "");
    const cible = cibleDePhoto(body.cible);
    // « remettre » (bouton Annuler) : l'ancienne adresse remise telle quelle, sans téléverser.
    const remettre = "remettre" in body;
    if (!cible) return json({ error: "cible illisible : createur:<prénom ou id> ou mediakit:<prénom ou id>:<emplacement> (hero la couverture, contact, instagram, tiktok, youtube, capture-1 à capture-6)" }, 400);
    if (remettre && cible.kind === "aucune") return json({ error: "remettre demande une cible" }, 400);
    // Un HEIC (iPhone) reste invisible dans Chrome : l'iMac le convertit avant l'envoi (photo.mjs).
    if (!remettre && cible.kind !== "aucune" && type === "image/heic") return json({ error: "photo HEIC : à convertir en JPEG avant (mets l'iMac à jour, /maj)" }, 400);
    if (!remettre && !type) return json({ error: "une photo seulement (jpg, png, webp, heic)" }, 400);
    if (!remettre && (!contenu || tailleBase64(contenu) > 10 * 1024 * 1024)) return json({ error: "photo vide ou de plus de 10 Mo" }, 400);
    const sb = getServiceClient();
    let createur: Record<string, any> | null = null;
    if (cible.kind !== "aucune") {
      if (cible.nom) {
        const { data: roster, error: er } = await sb.from("creators").select("id, name");
        if (er) return json({ error: er.message }, 500);
        const vu = createurNomme((roster ?? []) as { id: string; name: string }[], cible.nom);
        if ("erreur" in vu) return json({ error: vu.erreur }, 404);
        cible.id = vu.id;
      }
      const { data } = await sb.from("creators").select("id, name, photo_url, mediakit").eq("id", cible.id).maybeSingle();
      if (!data) return json({ error: "créateur introuvable" }, 404);
      createur = data as Record<string, any>;
    }
    let url: string | null;
    if (remettre) {
      url = body.remettre == null || body.remettre === "" ? null : String(body.remettre);
      if (url && !/^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/avatars\//.test(url)) return json({ error: "adresse à remettre refusée" }, 400);
    } else {
      const octets = Uint8Array.from(atob(contenu), (c) => c.charCodeAt(0));
      const dossier = cible.kind === "aucune" ? `alfred/${maintenant.slice(0, 10)}` : `${cible.kind === "mediakit" ? "mediakit/" : ""}${cible.id}`;
      const path = `${dossier}/${Date.now()}-${crypto.randomUUID().slice(0, 6)}-${nom.replace(/[^A-Za-z0-9._-]/g, "_")}`;
      const { error } = await sb.storage.from("avatars").upload(path, octets, { contentType: type!, upsert: false, cacheControl: "3600" });
      if (error) return json({ error: error.message }, 500);
      url = sb.storage.from("avatars").getPublicUrl(path).data.publicUrl;
    }
    let avant: string | null = null;
    if (cible.kind === "createur") {
      avant = createur!.photo_url ?? null;
      const { error: e } = await sb.from("creators").update({ photo_url: url }).eq("id", cible.id);
      if (e) return json({ error: e.message }, 500);
    } else if (cible.kind === "mediakit") {
      const mk = createur!.mediakit && typeof createur!.mediakit === "object" && !Array.isArray(createur!.mediakit) ? createur!.mediakit : {};
      const n = placeCapture(cible.cle);
      if (n !== null) {
        // Les captures affichées sur la page publique (« En capture ») : une place, 1 à 6.
        const r = poserCapture(mk.statsShots, n, url);
        const { error: e } = await sb.from("creators").update({ mediakit: { ...mk, statsShots: r.liste } }).eq("id", cible.id);
        return e ? json({ error: e.message }, 500) : json({ ok: true, url, avant: r.avant, createur: createur!.name ?? null, id: cible.id, slug: mk.slug ?? null });
      }
      const photos = mk.photos && typeof mk.photos === "object" ? mk.photos : {};
      avant = photos[cible.cle] ?? null;
      const nouvelles = { ...photos, [cible.cle]: url };
      if (url === null) delete nouvelles[cible.cle];
      const { error: e } = await sb.from("creators").update({ mediakit: { ...mk, photos: nouvelles } }).eq("id", cible.id);
      if (e) return json({ error: e.message }, 500);
    }
    return json({ ok: true, url, avant, createur: createur?.name ?? null, id: createur?.id ?? null, slug: createur?.mediakit?.slug ?? null });
  }

  // Les captures de stats de la page publique, lues ou remplacées d'un coup (27 décembre 2026). Les
  // images sont déjà téléversées par « photo », sans cible. Sans `liste` : lecture seule.
  if (body.action === "captures") {
    const cible = cibleDePhoto(`mediakit:${String(body.createur ?? "")}:capture-1`);
    if (!cible || cible.kind !== "mediakit") return json({ error: "créateur attendu : son prénom, son nom ou son id" }, 400);
    const sb = getServiceClient();
    const { data: roster, error: er } = await sb.from("creators").select("id, name");
    if (er) return json({ error: er.message }, 500);
    const tous = (roster ?? []) as { id: string; name: string }[];
    const vu = cible.nom ? createurNomme(tous, cible.nom) : (tous.find((x) => x.id === cible.id) ?? { erreur: "créateur introuvable" });
    if ("erreur" in vu) return json({ error: vu.erreur }, 404);
    const { data, error } = await sb.from("creators").select("mediakit").eq("id", vu.id).maybeSingle();
    if (error || !data) return json({ error: error?.message ?? "créateur introuvable" }, 500);
    const mk = data.mediakit && typeof data.mediakit === "object" && !Array.isArray(data.mediakit) ? data.mediakit : {};
    const actuelles = capturesDuKit(mk.statsShots);
    const infos = { ok: true, id: vu.id, createur: vu.name, slug: mk.slug ?? null };
    if (!("liste" in body)) return json({ ...infos, liste: actuelles });
    const r = nouvellesCaptures(actuelles, body.attendu, body.liste, Deno.env.get("SUPABASE_URL") ?? "");
    if ("erreur" in r) return json({ error: r.erreur }, 409);
    const { data: ecrit, error: e } = await sb.from("creators").update({ mediakit: { ...mk, statsShots: r.liste } }).eq("id", vu.id).select("id");
    if (e || !ecrit?.length) return json({ error: e?.message ?? "rien n'a été écrit" }, 500);
    return json({ ...infos, liste: r.liste, avant: actuelles });
  }

  // Un fichier trop lourd pour un mail : l'iMac le dépose lui même, puis demande le lien.
  if (body.action === "lien_depot") {
    const nom = nomPropre(String(body.nom ?? ""));
    const type = typeLien(nom);
    const taille = Number(body.taille) || 0;
    if (!type) return json({ error: "vidéo (mp4, mov), PDF, image ou zip seulement" }, 400);
    // Jusqu'à 25 Mo : « documents » ; au delà, « transferts » (5 Go), sans recompresser.
    const ou = depotLien(taille);
    if ("erreur" in ou) return json({ error: ou.erreur }, 400);
    const path = `${ou.prefixe}/${maintenant.slice(0, 10)}/${crypto.randomUUID().slice(0, 8)}-${nom.replace(/[^A-Za-z0-9._-]/g, "_")}`;
    const { data, error } = await getServiceClient().storage.from(ou.bucket).createSignedUploadUrl(path);
    if (error || !data) return json({ error: error?.message ?? "adresse d'envoi refusée" }, 500);
    return json({ ok: true, path, url: data.signedUrl, type });
  }
  // Une image ou une vidéo pour une page de vente (28 décembre 2026) : l'iMac l'envoie lui même dans
  // « pages-vente » (public, 50 Mo), puis modifier_page_vente la pose dans la page.
  if (body.action === "media_page") {
    const ext = /\.(jpg|mp4)$/.exec(String(body.nom ?? "").toLowerCase())?.[1];
    if (!ext) return json({ error: "une image JPEG ou une vidéo MP4 seulement" }, 400);
    if (!(Number(body.taille) > 0) || Number(body.taille) > 50 * 1024 * 1024) return json({ error: "50 Mo au plus" }, 400);
    const depot = getServiceClient().storage.from(BUCKET_PAGES);
    const path = `${maintenant.slice(0, 7)}/${crypto.randomUUID()}.${ext}`;
    const { data, error } = await depot.createSignedUploadUrl(path);
    if (error || !data) return json({ error: error?.message ?? "adresse d'envoi refusée" }, 500);
    return json({ ok: true, envoi: data.signedUrl, type: ext === "mp4" ? "video/mp4" : "image/jpeg", url: depot.getPublicUrl(path).data.publicUrl });
  }
  // Un texte WhatsApp avant qu'il arrive chez Marc : abonnés, compte ou lien de connexion faux (1er janvier 2027).
  if (body.action === "verifier_texte") {
    const sb = getServiceClient();
    const { data } = await sb.from("creators").select("*");
    const roster = (data as FicheRoster[] | null) ?? [];
    const lecteur = createurDuContact(String(body.pour ?? "").slice(0, 120), roster);
    return json({ erreur: await erreurCreateur(sb, { texte: String(body.texte ?? "").slice(0, 6000), roster, lecteurs: lecteur ? [lecteur] : [] }) });
  }
  if (body.action === "lien_partage") {
    const path = String(body.path ?? "");
    const bucket = bucketDuChemin(path);
    if (!bucket) return json({ error: "chemin refusé" }, 400);
    const nom = nomPropre(String(body.nom ?? path.split("/").pop()));
    const sb = getServiceClient();
    const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, LIEN_JOURS * 86400, { download: nom });
    if (error || !data?.signedUrl) return json({ error: error?.message ?? "lien refusé (fichier pas encore arrivé ?)" }, 400);
    return json({ ok: true, url: await creerLien(sb, { type: "fichier", titre: nom, cible: path, bucket, jours: LIEN_JOURS, secours: data.signedUrl }), jours: LIEN_JOURS });
  }

  // Rappels et délégations d'Alfred, visibles dans la page Agents (lot 4, 6 décembre 2026).
  if (body.action === "rappels") {
    const lignes = rappelsPropres(body.rappels);
    if (!lignes) return json({ error: "rappels : une liste attendue" }, 400);
    // Remplacés en bloc : l'iMac envoie toujours la liste complète.
    const { error: eDel } = await db.from("rappels").delete().not("id", "is", null);
    if (eDel) {
      const absente = eDel.code === "42P01" || eDel.code === "PGRST205" || /rappels/.test(eDel.message ?? "");
      if (!absente) console.warn("alfred-pont rappels refusés", eDel.message);
      return json({ ok: false, absente, error: eDel.message }, absente ? 200 : 500);
    }
    if (lignes.length) {
      const { error } = await db.from("rappels").insert(lignes.map((l) => ({ ...l, maj_le: maintenant })));
      if (error) return json({ error: error.message }, 500);
    }
    return json({ ok: true, n: lignes.length });
  }

  // Les rendez-vous du jour, pour l'alarme de l'iMac (lecture seule).
  if (body.action === "rdv") {
    const sb = getServiceClient();
    const { jour, heure } = paris(new Date());
    const { data, error } = await sb.from("events").select("id, date, time, title, type, google_event_id").eq("date", jour).eq("deleted", false).not("time", "is", null).limit(100);
    if (error) return json({ error: error.message }, 500);
    const rdv = await Promise.all(rdvDuJour((data as Record<string, unknown>[] | null) ?? []).map(async ({ heure: h, titre, googleId }) => {
      const dans = minutesEntre(heure, h);
      // Le lien ne sert qu'au moment de sonner, l'heure de fin jusqu'à la fin : Google n'est pas relu toute la journée.
      if (!googleId || dans < -180 || dans > 25) return { heure: h, titre };
      try {
        const res = await gcalFetch(sb, `/calendars/${encodeURIComponent(CALENDAR_ID)}/events/${encodeURIComponent(googleId)}`, {}, { maxRetries: 1 });
        const ev = res.ok ? await res.json() : null;
        const lien = ev ? lienVisio(meetLinkOf(ev), ev.location, ev.description) : "";
        const fin = finPrevue(ev);
        return { heure: h, titre, ...(lien ? { lien } : {}), ...(fin ? { fin } : {}) };
      } catch {
        return { heure: h, titre }; // sans lien : l'alarme sonne quand même
      }
    }));
    // Un appel fini aujourd'hui, ou la question de 19 h : le reste du temps, rien à lire de plus.
    let aDebriefer: ReturnType<typeof aRedemander> | undefined;
    let finies: ReturnType<typeof finiesDuJour> = [];
    const soir = heure >= "18:50" && heure < "20:00";
    if (soir || visiosSansSuite((data as Record<string, unknown>[] | null) ?? [], [], { jour, heure }).length) {
      const il_y_a = (jours: number) => new Date(Date.now() - jours * 86_400_000);
      const [passes, notes] = await Promise.all([
        sb.from("events").select("id, date, time, title, type, deleted").gte("date", paris(il_y_a(6)).jour).lte("date", jour).in("type", ["call", "reunion"]).eq("deleted", false).limit(300),
        db.from("journal").select("action, detail, cree_le").eq("action", ACTION_VISIO).gte("cree_le", il_y_a(7).toISOString()).limit(500),
      ]);
      // Une lecture ratée : rien à redemander, plutôt qu'une question sur une visio déjà racontée.
      if (!passes.error && !notes.error) {
        const visios = visiosSansSuite((passes.data as Record<string, unknown>[] | null) ?? [], (notes.data as Record<string, unknown>[] | null) ?? [], { jour, heure });
        finies = finiesDuJour(visios, jour);
        if (soir) aDebriefer = aRedemander(visios, jour);
      }
    }
    // Les dates proposées par mail (ou repérées par Alfred) qui ne sont pas à l'agenda : l'iMac le redit.
    let aCaler: ReturnType<typeof datesACaler> = [];
    if (heure >= "08:00" && heure < "21:00") {
      const [agenda, proposees] = await Promise.all([
        sb.from("events").select("date, time, title, type, who, description, deleted, created_at").gte("date", jour).eq("deleted", false).order("date").limit(1000),
        db.from("journal").select("action, detail, cree_le").eq("action", ACTION_DATE).gte("cree_le", new Date(Date.now() - 120 * 86_400_000).toISOString()).order("cree_le", { ascending: false }).limit(500),
      ]);
      // Agenda illisible : on se tait, plutôt que de réclamer un rendez-vous déjà noté.
      if (agenda.error || proposees.error) console.warn("alfred-pont dates à caler", agenda.error?.message ?? proposees.error?.message);
      else aCaler = datesACaler([...datesDuJournal((proposees.data as Record<string, unknown>[] | null) ?? []), ...datesReperees(body.reperees)], (agenda.data as Record<string, unknown>[] | null) ?? [], { jour, heure });
    }
    return json({ ok: true, jour, rdv, ...(finies.length ? { finies } : {}), ...(aDebriefer?.length ? { aDebriefer } : {}), ...(aCaler.length ? { aCaler } : {}) });
  }

  // Le texte entier d'un appel, envoyé par l'iMac (agents/alfred/duo.mjs). Seul l'état de l'envoi est rendu.
  if (body.action === "appel") {
    const sb = getServiceClient();
    if (body.retirer === true) {
      const id = String(body.id ?? "").toLowerCase();
      if (!ID_APPEL.test(id)) return json({ error: "identifiant" }, 400);
      const { error } = await sb.from("appels_resumes").delete().eq("id", id);
      return error ? json({ error: "base" }, 500) : json({ ok: true });
    }
    const t = lireTexteRecu(body);
    if (!t) return json({ error: "texte" }, 400);
    const { data, error } = await sb.from("appels_resumes").select("id").eq("id", t.id).maybeSingle();
    if (error) return json({ error: "base" }, 500);
    if (!data) return json({ ok: false, absent: true });
    // Ce qui manque dans l'envoi n'efface pas ce qui est déjà là (un Mac neuf n'a plus les mots du débrief).
    const neuf = { id: t.id, manque: t.manque, ...(t.texte ? { texte: t.texte } : {}), ...(t.debrief ? { debrief: t.debrief } : {}) };
    const { error: e } = await sb.from("appels_textes").upsert({ ...neuf, maj_le: maintenant });
    return e ? json({ error: "base" }, 500) : json({ ok: true });
  }

  // Les outils en panne (1er janvier 2027) : lus une fois par heure. D'abord les échecs de la base, presque
  // toujours aucun ; puis tous les appels de ces outils là, pour savoir s'ils sont revenus.
  if (body.action === "pannes") {
    const sb = getServiceClient();
    const { data: gr } = await sb.from("mcp_grants").select("id").eq("agent", true).is("revoked_at", null).or(SANS_CLE).limit(20);
    const ids = ((gr as { id: string }[] | null) ?? []).map((g) => g.id);
    if (!ids.length) return json({ error: "connexion d'Alfred introuvable" }, 500);
    const depuis = new Date(Date.now() - PANNES_JOURS * 86_400_000).toISOString();
    const { data: rates, error } = await sb.from("mcp_log").select("tool").in("grant_id", ids).eq("ok", false).gte("at", depuis).or(TECHNIQUE_OR).limit(200);
    if (error) return json({ error: error.message }, 500);
    const outils = [...new Set(((rates as { tool: string }[] | null) ?? []).map((r) => r.tool))];
    if (!outils.length) return json({ pannes: [] });
    const { data: appels, error: eAppels } = await sb.from("mcp_log").select("tool, summary, ok, error, at").in("grant_id", ids).in("tool", outils).gte("at", depuis).order("at", { ascending: false }).limit(1000);
    if (eAppels) return json({ error: eAppels.message }, 500);
    return json({ pannes: pannesOutils((appels as AppelJournal[] | null) ?? []) });
  }

  // Un envoi hors connecteur, noté dans mcp_log comme une ligne du connecteur d'Alfred (lot 4).
  if (body.action === "noter_envoi") {
    const e = envoiHorsConnecteur(body);
    if (!e) return json({ error: "envoi illisible" }, 400);
    const sb = getServiceClient();
    // La connexion « agent autonome » d'Alfred : son compte et son identifiant, comme ses appels du connecteur.
    const { data: gr, error: eGr } = await sb.from("mcp_grants").select("id, user_id").eq("agent", true).is("revoked_at", null).or(SANS_CLE).order("last_used_at", { ascending: false, nullsFirst: false }).limit(1);
    const g = ((gr as { id: string; user_id: string }[] | null) ?? [])[0];
    if (eGr || !g) return json({ ok: false, error: eGr?.message ?? "connexion d'Alfred introuvable" }, 200);
    const ligne = ligneJournal({ userId: g.user_id, grantId: g.id, tool: e.tool, args: e.args, res: { text: "", isError: false } });
    const { error } = await sb.from("mcp_log").insert(ligne);
    return error ? json({ error: error.message }, 500) : json({ ok: true, tool: e.tool });
  }

  if (body.action !== "pouls") return json({ error: "action" }, 400);

  // Revenu après une alerte « hors ligne » : l'iMac le dira à Marc.
  const etaitHorsLigne = !!alfred.hors_ligne_alerte_le && (!alfred.vu_le || Date.parse(alfred.hors_ligne_alerte_le) > Date.parse(alfred.vu_le));

  // Les commandes « / » : la plus récente des deux gagne, et l'app garde la dernière.
  // Réglages d'Alfred (colonne reglages, page Agents) : { heures, sonner, commandes: { texte, maj_le } }.
  const reglages = (alfred.reglages && typeof alfred.reglages === "object" && !Array.isArray(alfred.reglages) ? alfred.reglages : {}) as Record<string, any>;
  const cmd = commandesGagnantes(body.commandes, reglages.commandes);
  // Texte de l'iMac sans caractère nul ni moitié d'emoji seule (_shared/texteSur.ts), comparé une
  // fois nettoyé : sinon un texte à nettoyer serait réécrit à chaque pouls.
  const texteImac = texteSur(cmd.texte);
  const nouveaux = cmd.source === "imac" && texteImac !== reglages.commandes?.texte ? { ...reglages, commandes: { texte: texteImac, maj_le: cmd.maj_le } } : null;
  const { error: ePouls } = await db.from("agents").update({ vu_le: maintenant, ...(nouveaux ? { reglages: nouveaux } : {}) }).eq("id", alfred.id);
  if (ePouls) {
    console.warn("alfred-pont pouls refusé", ePouls.message);
    // Les réglages refusés n'empêchent pas de voir l'iMac : sinon fausse alerte « Alfred hors ligne ».
    if (nouveaux) await db.from("agents").update({ vu_le: maintenant }).eq("id", alfred.id);
  }

  // Les nouvelles de l'app et les demandes : remises une seule fois.
  // Une lecture refusée n'est plus jamais silencieuse (droits manquants découverts le 22/11) :
  // l'erreur part dans la réponse, l'iMac la note et la signale.
  const erreurs: string[] = [];
  // « * » : la colonne silencieux (nouvelle discrète, SQL 2026-12-06-alfred-evenements.sql) part
  // dès qu'elle existe, sans casser la lecture avant le SQL. L'iMac garde une nouvelle discrète
  // pour son passage suivant au lieu de se réveiller.
  const { data: ev, error: eEv } = await db.from("evenements").select("*").is("livre_le", null).order("cree_le").limit(200);
  if (eEv) erreurs.push(`evenements : ${eEv.message}`);
  // Ce que Marc valide, le serveur le fait lui même (1er janvier 2027, _shared/envoisValides.ts) :
  // Alfred n'apprend que le résultat, ou reprend la main si rien n'est fait après 5 minutes.
  const nouvelles = (ev as Record<string, any>[] | null) ?? [];
  const validees = nouvelles.filter((e) => e.type === "valide_dans_app").map((e) => actionDeLaNouvelle(e.detail)).filter((x): x is string => !!x);
  const { data: va } = validees.length ? await db.from("actions").select("id, type, statut, contexte, outil, valide_par, valide_le, traite_le, reporte_jusqu, grant_id").in("id", validees) : { data: [] };
  const { donner: evenements, livres } = nouvellesALivrer(nouvelles as { id: string; [k: string]: any }[], new Map(((va as MailValide[] | null) ?? []).map((a) => [a.id, a])), Date.now());
  if (livres.length) await db.from("evenements").update({ livre_le: maintenant }).in("id", livres);
  const { data: dm, error: eDm } = await db.from("demandes").select("id, texte, contexte, lien, auteur, cree_le").eq("statut", "nouvelle").order("cree_le").limit(10);
  if (eDm) erreurs.push(`demandes : ${eDm.message}`);
  const demandes = (dm as Record<string, any>[] | null) ?? [];
  if (demandes.length) await db.from("demandes").update({ statut: "recue", recue_le: maintenant }).in("id", demandes.map((d) => d.id));

  // Une seule file de validation (idée 9) : un texte WhatsApp envoyé (ou repris par Modifier) sur
  // Telegram quitte la file de l'app ; l'iMac apprend ce que l'app a fait des autres.
  const wa = lireSuiviWhatsApp(body.whatsapp);
  let whatsapp: { faits_ok: string[]; etats: Record<string, string> } | null = null;
  if (wa.faits.length || wa.suivis.length) {
    const { data: pr, error: ePr } = await db.from("actions").select("id, statut, cible, type").eq("agent_id", alfred.id).in("type", TYPES_A_COPIER)
      .gte("cree_le", new Date(Date.now() - 30 * 86_400_000).toISOString()).order("cree_le", { ascending: false }).limit(500);
    if (ePr) erreurs.push(`actions : ${ePr.message}`);
    else {
      const rows = (pr as { id: string; statut: string; cible: string | null; type: string }[] | null) ?? [];
      const faitsOk: string[] = [];
      for (const f of wa.faits) {
        const p = propositionDeRef(rows, f.ref);
        // Déjà traitée dans l'app, ou inconnue : rien à changer, l'iMac l'oublie.
        if (p && STATUTS_OUVERTS.includes(p.statut)) {
          const { error } = await db.from("actions").update({ statut: f.statut, traite_le: maintenant }).eq("id", p.id).in("statut", STATUTS_OUVERTS);
          if (error) {
            console.warn("alfred-pont whatsapp", error.message);
            continue;
          }
          p.statut = f.statut;
          await db.from("journal").insert({ action: f.statut === "envoye" ? "marc_envoye" : "marc_ecarte", detail: `${p.type} · ${p.cible ?? ""} (${f.statut === "envoye" ? "depuis Telegram" : "Modifier sur Telegram"})` }).then(() => {}, () => {});
        }
        faitsOk.push(f.ref);
      }
      whatsapp = { faits_ok: faitsOk, etats: Object.fromEntries(wa.suivis.map((ref) => [ref, propositionDeRef(rows, ref)?.statut ?? "absente"])) };
    }
  }

  // « Qui attend une réponse » (18/12) : la liste WhatsApp de l'iMac va dans le blob agence (l'iMac
  // ne l'envoie que quand elle change, ou une fois par heure). Une écriture ratée ne bloque rien.
  const attente = attenteWhatsApp(body.whatsapp_attente, maintenant);
  if (attente) {
    const { error: eAtt } = await getServiceClient().rpc("app_state_set", { p_key: CLE_WHATSAPP_ATTENTE, p_value: attente });
    if (eAtt) erreurs.push(`whatsappAttente : ${eAtt.message}`);
  }

  // Les skills privées (hooks-viraux, structure-script, conseil) : seulement si elles ont changé.
  const { data: sk, error: eSk } = await db.from("skills_privees").select("nom, fichiers, maj_le").order("nom");
  if (eSk) erreurs.push(`skills_privees : ${eSk.message}`);
  if (erreurs.length) console.error(`alfred-pont : ${erreurs.join(" ; ")}`);
  const skills = (sk as { nom: string; fichiers: Record<string, string>; maj_le: string }[] | null) ?? [];
  const skillsVersion = skills.map((x) => `${x.nom}@${x.maj_le}`).join(",");

  return json({
    ...(skills.length && skillsVersion !== String(body.skills_version ?? "") ? { skills: skills.map(({ nom, fichiers }) => ({ nom, fichiers })) } : {}),
    skills_version: skillsVersion,
    evenements,
    demandes,
    reglages: reglagesPropres(reglages),
    commandes: cmd.source === "app" ? cmd : null,
    etait_hors_ligne: etaitHorsLigne,
    ...(whatsapp ? { whatsapp } : {}),
    ...(erreurs.length ? { erreurs } : {}),
  });
});
