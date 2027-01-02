// ============================================================================
// rdv/index.ts : la page publique « Réserver une visio avec Marc » (app.ttpcreators.pro/rdv/).
// ----------------------------------------------------------------------------
// GET  → { actif, duree, jours: [{ jour, label, heures[] }] } : créneaux libres de Marc
//        (ses heures réglées dans Planning › Créneaux de visio, moins ce qui est déjà dans Google
//        Agenda et ses moments bloqués). `regles: 2` : l'app sait que ces règles sont en ligne.
// POST { jour, heure, nom, email, marque, message?, langue?, site? (piège à robots) } →
//        rendez-vous Google Agenda avec lien Meet et invitation Google au contact (titre et
//        texte fixes : INVITATION_RDV, rien de ce que le visiteur a écrit), puis titre de
//        l'agenda changé sans nouveau mail pour dire qui c'est (titreRdv : @ du carnet ou du
//        scouting, sinon la marque, nettoyés), tâche
//        « Visio : marque » avec la fiche pour Marc, déjà terminée (la visio est dans l'agenda,
//        il n'y a rien à faire de plus), push générique à l'agence, message Telegram
//        à Marc (secrets ALFRED_BOT_TOKEN et TELEGRAM_CHAT_ID, comme agent-watchdog ; sans eux,
//        rien) et mail à la boîte partnerships@ (qui, quand, lien Meet, message du contact).
//        L'adresse saisie n'est pas confirmée par mail : une fiche du carnet qui a cette adresse
//        n'est jamais modifiée (ni séquence arrêtée, ni journal), une adresse inconnue devient
//        un nouveau contact « Lead site », et une tâche « Visio : marque » déjà ouverte n'est
//        jamais réécrite (la réservation fait sa propre tâche « Réservation : marque »).
// AUTH : verify_jwt = false (page publique). Garde-fous : CORS app seulement, piège à
// robots, créneau revérifié au moment de réserver, 10 réservations par heure au plus,
// aucun texte du visiteur dans la notification. Règles : _shared/rdv.ts.
// ============================================================================

import { APP_TIMEZONE, CALENDAR_ID, gcalFetch, getAccessToken, getServiceClient, triggerSync } from "../_shared/google.ts";
import { mimeMessage } from "../_shared/backup.ts";
import { envoyerMime } from "../_shared/gmailBox.ts";
import { readAppState } from "../_shared/appState.ts";
import { meetEventBody, meetLinkOf } from "../_shared/meetEvent.ts";
import { deepLinkUrl, makePayload, pushReady, sendTo } from "../_shared/push.ts";
import { lireSequence } from "../_shared/sequence.ts";
import { LEAD_TAG } from "../_shared/siteLead.ts";
import { envoyerAlerte } from "../_shared/validationBot.ts";
import { ilikeExact, lignesExactes } from "../_shared/ilikeExact.ts";
import {
  INVITATION_RDV, INVITATION_RDV_EN, RDV_ORIGINS, compteInsta, comptesPossibles, creneauOk, creneauxLibres, estEcheance, lireReservation, mailRdv, occupeDepuisApp, occupeDepuisEvenements, quandFr, reglageRdv, tacheRdv, texteTelegramRdv, titreRdv,
  type CarnetRdv, type EvenementAgenda, type Occupe, type RdvApp, type RdvConfig,
} from "../_shared/rdv.ts";
import { aEnvoyer } from "../_shared/synchroAgenda.ts";
import { couper } from "../_shared/texteSur.ts";

type Sb = ReturnType<typeof getServiceClient>;

const AGENCY_DOMAIN = (Deno.env.get("AGENCY_MAIL_DOMAIN") ?? "ttpcreators.pro").toLowerCase();

/** Message sur le Telegram de Marc : le groupe par TTP Validation, sinon le bot d'Alfred en privé. */
async function telegramMarc(text: string): Promise<void> {
  await envoyerAlerte(text);
}

/** Mail de la boîte partnerships@ à elle-même (connexion Google de l'app, comme monthly-backup). */
async function mailAgence(sb: Sb, m: { subject: string; html: string }): Promise<void> {
  const boite = `partnerships@${AGENCY_DOMAIN}`;
  const token = await getAccessToken(sb);
  const res = await envoyerMime(token, mimeMessage({ from: `TTP Suite <${boite}>`, to: [boite], subject: m.subject, html: m.html }), 8000);
  if (!res.ok) console.error("rdv mail agence", res.status);
}

/**
 * Le Planning de l'app, pour deux choses que Google Agenda ne dit pas : quelles journées entières sont de
 * simples échéances, et les rendez-vous tout juste écrits que la synchro n'a pas encore envoyés.
 * Lecture ratée : on ne propose rien plutôt qu'une heure déjà prise.
 */
async function planningApp(sb: Sb, c: RdvConfig, now: Date): Promise<{ echeances: Set<string>; pasEncoreGoogle: Occupe[] }> {
  const jour = (n: number) => new Date(now.getTime() + n * 86_400_000).toISOString().slice(0, 10);
  const { data, error } = await sb.from("events").select("date,time,type,interne,source,who,title,google_event_id,sync_source,updated_at,last_synced_at")
    .gte("date", jour(-1)).lte("date", jour(c.horizonJours + 2)).or("deleted.is.null,deleted.eq.false").limit(1000);
  if (error) throw new Error(`planning_${error.code ?? "?"}`);
  const lignes = (data ?? []) as (RdvApp & { google_event_id: string | null; sync_source: string | null; updated_at: string; last_synced_at: string | null })[];
  return {
    echeances: new Set(lignes.filter((e) => e.google_event_id && estEcheance(e)).map((e) => e.google_event_id as string)),
    // Déplacé dans l'app depuis la dernière synchro : sa nouvelle heure est prise aussi.
    pasEncoreGoogle: occupeDepuisApp(lignes.filter((e) => !e.google_event_id || aEnvoyer(e))),
  };
}

async function occupe(sb: Sb, c: RdvConfig, now: Date): Promise<Occupe[]> {
  // La liste des évènements, pas freeBusy : la connexion Google de l'app a le droit
  // `calendar.events`, que freeBusy refuse (403 : la page n'affichait aucun créneau).
  // Les règles de freeBusy sont refaites dans occupeDepuisEvenements.
  const app = await planningApp(sb, c, now);
  const items: EvenementAgenda[] = [];
  let page = "";
  for (let i = 0; i < 6; i++) {
    const q = new URLSearchParams({
      timeMin: now.toISOString(),
      timeMax: new Date(now.getTime() + (c.horizonJours + 1) * 86_400_000).toISOString(),
      singleEvents: "true",
      maxResults: "250",
      fields: "nextPageToken,items(id,status,transparency,eventType,start,end,attendees(self,responseStatus))",
    });
    if (page) q.set("pageToken", page);
    const res = await gcalFetch(sb, `/calendars/${encodeURIComponent(CALENDAR_ID)}/events?${q.toString()}`, {}, { maxRetries: 2 });
    if (!res.ok) throw new Error(`agenda_${res.status}`);
    const j = await res.json() as { items?: EvenementAgenda[]; nextPageToken?: string };
    items.push(...(j.items ?? []));
    page = j.nextPageToken ?? "";
    if (!page) return [...occupeDepuisEvenements(items, app.echeances), ...app.pasEncoreGoogle];
  }
  // Agenda lu en partie seulement : mieux vaut ne rien proposer qu'un créneau déjà pris.
  throw new Error("agenda_trop_long");
}

/**
 * Le compte Instagram de la personne : sa fiche du carnet, sinon le scouting (même adresse, ou
 * compte qui correspond au nom saisi). Introuvable ou lecture ratée : "".
 */
async function compteDe(sb: Sb, contact: Record<string, unknown> | undefined, mail: string, marque: string): Promise<string> {
  const connu = compteInsta(contact?.instagram);
  if (connu) return connu;
  const motif = ilikeExact(mail);
  const candidats = comptesPossibles(marque).flatMap((x) => [`@${x}`, x]);
  for (const table of ["creator_pool", "athlete_pool"]) {
    if (motif) {
      const { data } = await sb.from(table).select("handle, email").ilike("email", motif).limit(5);
      const vu = lignesExactes((data ?? []) as Record<string, unknown>[], "email", mail).map((l) => compteInsta(l.handle)).find(Boolean);
      if (vu) return vu;
    }
    if (candidats.length) {
      const { data } = await sb.from(table).select("handle").in("handle", candidats).limit(1);
      const vu = compteInsta((data as { handle?: string }[] | null)?.[0]?.handle);
      if (vu) return vu;
    }
  }
  return "";
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  const cors: Record<string, string> = {
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    Vary: "Origin",
    ...(origin && RDV_ORIGINS.includes(origin) ? { "Access-Control-Allow-Origin": origin } : {}),
  };
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (origin && !RDV_ORIGINS.includes(origin)) return json({ error: "origin" }, 403);

  const sb = getServiceClient();
  const now = new Date();
  let c: RdvConfig;
  try {
    c = reglageRdv(await readAppState(sb));
  } catch {
    return json({ error: "indisponible" }, 503);
  }
  if (!c.actif) return json({ actif: false });

  if (req.method === "GET") {
    try {
      const libres = creneauxLibres(c, now, await occupe(sb, c, now));
      const jours: { jour: string; label: string; heures: string[] }[] = [];
      for (const x of libres) {
        let j = jours.find((d) => d.jour === x.jour);
        if (!j) {
          j = { jour: x.jour, label: new Date(x.jour + "T12:00:00Z").toLocaleDateString("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }), heures: [] };
          jours.push(j);
        }
        j.heures.push(x.heure);
      }
      return json({ actif: true, duree: c.duree, regles: 2, jours });
    } catch (e) {
      console.error("rdv créneaux", (e as Error).message);
      return json({ error: "agenda" }, 503);
    }
  }
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const corps = await req.json().catch(() => null) as { langue?: unknown } | null;
  const lu = lireReservation(corps);
  if ("robot" in lu) return json({ ok: true });
  if ("erreur" in lu) return json({ error: lu.erreur }, 400);
  const r = lu.r;

  const { count } = await sb.from("todos").select("id", { count: "exact", head: true }).like("text", "Visio : %").gte("created_at", new Date(now.getTime() - 3_600_000).toISOString());
  if ((count ?? 0) >= 10) return json({ error: "trop" }, 429);
  // Le compte ci-dessus ne bouge pas quand une marque déjà en tâche réserve encore : le journal
  // des réservations (une ligne par visio, supabase/sql/2026-11-27-securite-14.sql) plafonne
  // aussi à 10 par heure en tout et 2 par jour et par adresse. Table absente : seul le compte
  // des tâches s'applique.
  const mail = r.email.toLowerCase();
  const [{ count: parHeure }, { count: parMail }] = await Promise.all([
    sb.from("rdv_journal").select("id", { count: "exact", head: true }).gte("cree_le", new Date(now.getTime() - 3_600_000).toISOString()),
    sb.from("rdv_journal").select("id", { count: "exact", head: true }).eq("email", mail).gte("cree_le", new Date(now.getTime() - 86_400_000).toISOString()),
  ]);
  if ((parHeure ?? 0) >= 10 || (parMail ?? 0) >= 2) return json({ error: "trop" }, 429);

  try {
    if (!creneauOk(c, now, await occupe(sb, c, now), r.jour, r.heure)) return json({ error: "pris" }, 409);
  } catch {
    return json({ error: "agenda" }, 503);
  }

  await sb.from("rdv_journal").insert({ email: mail }).then(() => {}, () => {});

  // Le rendez-vous, avec Meet et l'invitation Google au contact : titre et texte fixes
  // (INVITATION_RDV). Le nom, la marque et le message du visiteur restent dans la tâche interne.
  const invitation = corps?.langue === "en" ? INVITATION_RDV_EN : INVITATION_RDV;
  const cal = `/calendars/${encodeURIComponent(CALENDAR_ID)}/events`;
  const res = await gcalFetch(sb, `${cal}?conferenceDataVersion=1&sendUpdates=all`, {
    method: "POST",
    body: JSON.stringify(meetEventBody({ title: invitation.titre, date: r.jour, time: r.heure, duration: c.duree, guests: [r.email], meet: true, invite: true, note: invitation.texte, who: null }, APP_TIMEZONE, crypto.randomUUID())),
  }, { maxRetries: 2 }).catch(() => null);
  const ev = res ? await res.json().catch(() => ({})) as { id?: string; hangoutLink?: string; conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[] } } : {};
  if (!res?.ok || !ev.id) {
    console.error("rdv évènement", res?.status);
    return json({ error: "agenda" }, 503);
  }
  const meet = meetLinkOf(ev);

  // Carnet : l'adresse saisie n'est pas confirmée par mail. Une fiche qui a cette adresse exacte
  // n'est jamais modifiée (ni séquence arrêtée, ni journal : la tâche dit quoi vérifier) ; une
  // adresse inconnue devient un nouveau contact « Lead site ». Lecture ratée : rien n'est écrit.
  const motif = ilikeExact(mail);
  const lecture = motif
    ? await sb.from("contacts").select("*").ilike("email", motif).limit(5)
    : { data: null, error: { message: "adresse refusée" } };
  const contact = lignesExactes((lecture.data ?? []) as Record<string, unknown>[], "email", mail)[0];
  let carnet: CarnetRdv = { etat: "rate" };
  if (contact) {
    const touches = Array.isArray(contact.touches) ? (contact.touches as Record<string, unknown>[]) : [];
    carnet = {
      etat: "fiche",
      marque: String(contact.brand ?? ""),
      historique: touches.slice(0, 6).map((t) => `- ${String(t.date ?? "").slice(0, 10)} · ${t.canal ?? ""} · ${t.kind ?? ""}${t.note ? ` · ${couper(String(t.note), 120)}` : ""}`).join("\n"),
      sequenceEnCours: lireSequence(contact.sequence)?.statut === "en_cours",
    };
  } else if (lecture.error) {
    console.warn("rdv carnet illisible : contact non ajouté", lecture.error.message);
  } else {
    const touche = { id: `rdv${now.getTime().toString(36)}`, date: new Date().toISOString().slice(0, 10), canal: "email", kind: "reponse", note: `Visio réservée pour le ${quandFr(r.jour, r.heure)}` };
    const ajout = await sb.from("contacts").insert({ brand: r.marque, person: r.nom, email: r.email, tag: LEAD_TAG, touches: [touche] })
      .then((x) => x.error, () => ({ message: "écriture impossible" }));
    if (ajout) console.warn("rdv nouveau contact refusé", ajout.message);
    else carnet = { etat: "nouveau" };
  }

  // Le titre dans l'agenda dit qui c'est (Planning, alarme d'Alfred). sendUpdates=none : aucun
  // mail en plus. Raté : le rendez-vous garde son titre fixe.
  const titre = titreRdv({ nom: r.nom, marque: r.marque, compte: await compteDe(sb, contact, mail, r.marque).catch(() => "") });
  const renomme = await gcalFetch(sb, `${cal}/${encodeURIComponent(ev.id)}?sendUpdates=none`, { method: "PATCH", body: JSON.stringify({ summary: titre }) }, { maxRetries: 1 }).catch(() => null);
  if (!renomme?.ok) console.warn("rdv titre", renomme?.status);
  await renomme?.body?.cancel().catch(() => {});

  // Tâche « Visio : marque » avec la fiche avant l'appel. Une tâche de ce titre déjà ouverte n'est
  // jamais réécrite : la réservation fait alors sa propre tâche « Réservation : marque » (tacheRdv).
  const { data: deja } = await sb.from("todos").select("id").eq("text", `Visio : ${couper(r.marque, 80)}`).or("done.is.null,done.eq.false").limit(1);
  const t = tacheRdv({ r, duree: c.duree, meet: meet || undefined, carnet, visioOuverte: (deja ?? []).length > 0 });
  const tache = await sb.from("todos").insert({ text: t.text, descr: t.descr, priority: "haute", due: r.jour, done: true, status: "Fait", done_by: "Page de rendez-vous" }).select("id").maybeSingle<{ id: string }>().then((x) => x, () => null);
  if (tache?.error) console.warn("rdv tâche Visio refusée", tache.error.message);

  if (pushReady()) {
    await sendTo(sb, { agency: true }, makePayload({ kind: "team", title: "Visio réservée", body: "Un contact a réservé une visio. Sa fiche est dans la to-do, le rendez-vous dans le planning.", url: deepLinkUrl({ open: "view", view: "todo", ...(tache?.data ? { item: tache.data.id } : {}) }), tag: "ttp-rdv" })).catch(() => {});
  }
  // Deux traces en plus du push (qui n'arrive que sur un téléphone abonné), envoyées en même
  // temps. Le rendez-vous est déjà pris : un envoi raté ne fait jamais échouer la réservation.
  await Promise.allSettled([telegramMarc(texteTelegramRdv(r.jour, r.heure, c.duree)), mailAgence(sb, mailRdv({ ...r, duree: c.duree, meet: meet || undefined }))]);
  try {
    triggerSync("webhook");
  } catch {
    /* la synchro horaire l'amènera dans le Planning */
  }
  return json({ ok: true, quand: quandFr(r.jour, r.heure), duree: c.duree, meet });
});
