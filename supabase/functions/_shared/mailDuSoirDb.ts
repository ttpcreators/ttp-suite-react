// ============================================================================
// _shared/mailDuSoirDb.ts : le mail du soir aux créateurs sans notifications (lectures, envoi).
// ----------------------------------------------------------------------------
// Ce qu'il dit : _shared/mailDuSoir.ts. Ce qui l'alimente : _shared/nouvellesGardees.ts.
// Appelé par gmail-poll toutes les 5 minutes : de 18 h à 22 h à Paris, chaque créateur reçoit au
// plus UN mail, avec ce qui a été gardé avant 18 h et qu'il n'a pas vu en ouvrant son espace.
//
// Jamais deux mails le même jour ni deux fois la même nouvelle : le mail est noté d'abord
// (mails_du_soir, clé créateur + jour), ses nouvelles ensuite (mail_le), et il part en dernier.
// Refusé net par Gmail, ces deux notes s'effacent et le passage suivant réessaie ; si on ne sait
// pas s'il est parti, elles restent.
//
// Une nouvelle est relue juste avant : une tâche supprimée ou redevenue interne, un document
// donné à un autre créateur ne partent pas. Une lecture ratée arrête tout, rien ne part.
//
// Un contenu à rendre demain s'y ajoute (Marc, 29/12/2026), avec ou sans nouvelle : même règle que
// le rappel de 8 h, que ce créateur ne reçoit pas. Entre 18 h et 19 h seulement, jamais plus tard.
// ============================================================================

import { readAppState } from "./appState.ts";
import { titleCase } from "./controle.ts";
import { tacheFaiteMasquee } from "./controleCreateurs.ts";
import { createursAbonnes, lireLivraisons } from "./livraisonsDb.ts";
import { mailDuSoir, type LangueMail, type Nouvelle, type RenduDemain } from "./mailDuSoir.ts";
import { colonneAbsente, tableAbsente } from "./rappelsCreateursDb.ts";
import { adresseEnRebond } from "./sequence.ts";

// deno-lint-ignore no-explicit-any
type Sb = { from: (table: string) => any; auth: { admin: { getUserById: (id: string) => Promise<any> } } };
type DbError = { code?: string; message?: string } | null;
type Res<T> = { data: T[] | null; error: DbError };

/** « plus_tard » : rien n'est parti, réessayer. « inconnu » : peut-être parti, ne jamais recommencer. */
export type Envoi = "parti" | "refuse" | "plus_tard" | "inconnu";
export type MailCreateur = { a: string; sujet: string; html: string };
export type Envoyeur = (m: MailCreateur) => Promise<Envoi>;

const HEURE = 18;
const HEURE_FIN = 22;
/** Un soir manqué se rattrape le lendemain ; au-delà, la nouvelle est trop vieille. */
const JOURS_REPRISE = 3;
const JOURS_GARDES = 30;
/** Une adresse refusée par son serveur n'est plus essayée pendant ce temps (ou jusqu'à sa correction). */
const JOURS_REFUS = 30;
const PAR_PASSAGE = 15;
const DUREE_MAX = 40_000;
const JOUR = 86_400_000;

/** Réponse de Gmail → ce qu'on sait de l'envoi. Une erreur du serveur a pu partir quand même. */
export function resultatEnvoi(statut: number): Envoi {
  if (statut >= 200 && statut < 300) return "parti";
  if (statut === 401 || statut === 403 || statut === 429) return "plus_tard";
  return statut >= 500 ? "inconnu" : "refuse";
}

const HORLOGE = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const jourParis = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
/** Heure et minute à Paris, et l'instant de 18 h ce jour-là. */
function soir(now: Date): { heure: number; minute: number; dixHuit: Date } {
  const [h, m, s] = HORLOGE.format(now).split(":").map(Number);
  return { heure: h, minute: m, dixHuit: new Date(Math.floor(now.getTime() / 1000) * 1000 - ((h - HEURE) * 3600 + m * 60 + s) * 1000) };
}
export const estLeSoir = (now: Date): boolean => {
  const { heure } = soir(now);
  return heure >= HEURE && heure < HEURE_FIN;
};

/** Quand part le prochain mail : ce qui arrive après 18 h attend le lendemain. */
export const prochainMail = (now: Date): "ce soir" | "demain soir" => (soir(now).heure < HEURE ? "ce soir" : "demain soir");

const groupes = <T extends { creator: string }>(lignes: T[]): Map<string, T[]> => {
  const m = new Map<string, T[]>();
  for (const l of lignes) m.set(l.creator, [...(m.get(l.creator) ?? []), l]);
  return m;
};
function lu<T>(r: Res<T>, quoi: string): T[] {
  if (r.error) throw new Error(`${quoi} (${r.error.message ?? "?"})`);
  return r.data ?? [];
}
/** Paramètres › Notifications. Lecture ratée = erreur, jamais « activé » : un réglage coupé reste coupé. */
const reglages = async (sb: Sb) => ((await readAppState(sb)).notifPrefs ?? {}) as Record<string, boolean | undefined>;
/** Ceux qui ont déjà leur mail ce jour-là. */
const dejaEcrits = async (sb: Sb, jour: string) =>
  new Set(lu((await sb.from("mails_du_soir").select("creator").eq("jour", jour)) as Res<{ creator: string }>, "journal illisible").map((x) => x.creator));

// ─── À qui ───────────────────────────────────────────────────────────────────
export type SansMail = "coupe" | "inactif" | "sans_compte" | "sans_adresse" | "adresse_refusee";
export type Destinataire = { lang: LangueMail; adresse: string } | { raison: SansMail };

/** Une adresse à lui : jamais une adresse de l'agence, où l'équipe lirait son mail. */
export function adressePerso(v: unknown, domaine: string): string {
  const a = String(v ?? "").trim().toLowerCase();
  return /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/.test(a) && !a.endsWith(`@${domaine}`) ? a : "";
}

/** Les adresses citées par un avis de non-remise récent (journal des mails reçus). */
async function adressesRefusees(sb: Sb, now: Date, domaine: string): Promise<Set<string>> {
  const r = (await sb.from("email_activity").select("contact_email,subject,snippet").eq("direction", "in")
    .gte("created_at", new Date(now.getTime() - JOURS_REFUS * JOUR).toISOString()).or("contact_email.ilike.%mailer-daemon%,contact_email.ilike.%postmaster%")
    .order("created_at", { ascending: false }).limit(500)) as Res<{ contact_email: string | null; subject: string | null; snippet: string | null }>;
  return new Set(lu(r, "journal des mails illisible").flatMap((m) => adresseEnRebond({ from: m.contact_email ?? "", subject: m.subject ?? "", snippet: m.snippet ?? "" }, domaine) ?? []));
}

/** Pour chaque créateur : son adresse et sa langue, ou pourquoi il ne reçoit pas ce mail. */
export async function destinataires(sb: Sb, noms: string[], domaine: string, now: Date): Promise<Map<string, Destinataire>> {
  type Fiche = { name: string; lang: string | null; status: string | null; email: string | null; mail_du_soir?: boolean | null };
  const COLS = "name,lang,status,email";
  let r = (await sb.from("creators").select(`${COLS},mail_du_soir`).in("name", noms)) as Res<Fiche>;
  if (colonneAbsente(r.error, "mail_du_soir")) r = (await sb.from("creators").select(COLS).in("name", noms)) as Res<Fiche>;
  const fiches = new Map(lu(r, "fiches illisibles").map((f) => [f.name, f]));
  const comptes = lu((await sb.from("profiles").select("user_id,creator_name").eq("role", "creator").in("creator_name", noms)) as Res<{ user_id: string; creator_name: string }>, "comptes illisibles");
  const refusees = await adressesRefusees(sb, now, domaine);
  const out = new Map<string, Destinataire>();
  for (const nom of noms) {
    const f = fiches.get(nom);
    const ids = comptes.filter((c) => c.creator_name === nom).map((c) => c.user_id);
    if (!f || !ids.length) out.set(nom, { raison: "sans_compte" });
    else if (String(f.status ?? "actif").toLowerCase() === "inactif") out.set(nom, { raison: "inactif" });
    else if (f.mail_du_soir === false) out.set(nom, { raison: "coupe" });
    else {
      // Son email perso, sinon celui de son compte.
      const essayees = [adressePerso(f.email, domaine)];
      const bonne = () => essayees.find((a) => a && !refusees.has(a));
      for (const id of ids) {
        if (bonne()) break;
        const u = await sb.auth.admin.getUserById(id);
        if (u.error) throw new Error(`adresse du compte illisible (${u.error.message ?? "?"})`);
        essayees.push(adressePerso(u.data?.user?.email, domaine));
      }
      const adresse = bonne();
      out.set(nom, adresse ? { lang: f.lang === "en" ? "en" : "fr", adresse } : { raison: essayees.some(Boolean) ? "adresse_refusee" : "sans_adresse" });
    }
  }
  return out;
}

// ─── Encore vrai ? ───────────────────────────────────────────────────────────
type Gardee = { id: string; creator: string; genre: string; titre: string; texte: string; url: string; nombre: number | null; qui: string | null; created_at: string };
// deno-lint-ignore no-explicit-any
type Objet = Record<string, any>;
type Relecture = { table: string; cols: string; nom: (o: Objet) => unknown; pour: (o: Objet, creator: string) => boolean };
const aLui = (o: Objet, c: string) => o.creator === c;
const COLLAB: Relecture = { table: "collabs", cols: "id,brand,creator", nom: (o) => o.brand, pour: aLui };
const DOCUMENT: Relecture = { table: "documents", cols: "id,name,creator", nom: (o) => o.name, pour: aLui };
/** Où relire l'objet d'une nouvelle, selon l'onglet qu'elle ouvre. Mêmes règles que la RLS. */
const RELECTURES: Record<string, Relecture[]> = {
  todo: [{
    table: "todos", cols: "id,text,creator,creators,source,visible_createur,done,done_at", nom: (o) => o.text,
    pour: (o, c) => (o.creator === c || (o.creators ?? []).includes(c)) && (o.source !== "agency" || o.visible_createur === true) && !tacheFaiteMasquee(o),
  }],
  ideas: [{ table: "ideas", cols: "id,text,creator", nom: (o) => o.text, pour: aLui }],
  missions: [{ table: "briefs", cols: "id,brand,creator", nom: (o) => o.brand, pour: aLui }, COLLAB],
  gains: [COLLAB],
  planning: [{
    table: "events", cols: "id,title,who,interne,deleted", nom: (o) => o.title,
    pour: (o, c) => !o.deleted && !o.interne && String(o.who ?? "").split(",").some((n) => n.trim() === c),
  }],
  documents: [DOCUMENT],
  mediakit: [DOCUMENT],
  gifting: [{ table: "gifting", cols: "id,brand,product,creator", nom: (o) => o.brand || o.product, pour: aLui }],
};
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** L'objet d'une nouvelle et où le relire ; null : rien à relire (un mot écrit pour lui, un mail, une page). */
function objetDe(n: Gardee): { id: string; ou: Relecture[] } | null {
  if (n.genre === "message") return null;
  const q = new URLSearchParams(n.url.split("?")[1] ?? "");
  const id = q.get("item") ?? "";
  const ou = RELECTURES[q.get("tab") ?? ""];
  return ou && UUID.test(id) ? { id, ou } : null;
}

/** Les nouvelles toujours vraies, avec le nom actuel de leur objet. */
async function encoreVraies(sb: Sb, gardees: Gardee[]): Promise<(Gardee & { nom?: string })[]> {
  const parTable = new Map<string, { cols: string; ids: Set<string> }>();
  for (const n of gardees) {
    const o = objetDe(n);
    for (const r of o?.ou ?? []) {
      const t = parTable.get(r.table) ?? { cols: r.cols, ids: new Set<string>() };
      t.ids.add(o!.id);
      parTable.set(r.table, t);
    }
  }
  const objets = new Map<string, Objet>();
  for (const [table, { cols, ids }] of parTable) {
    const liste = [...ids];
    for (let i = 0; i < liste.length; i += 100) {
      for (const o of lu((await sb.from(table).select(cols).in("id", liste.slice(i, i + 100))) as Res<Objet>, `${table} illisible`)) objets.set(`${table}:${o.id}`, o);
    }
  }
  return gardees.flatMap((n) => {
    const o = objetDe(n);
    if (!o) return [n];
    for (const r of o.ou) {
      const objet = objets.get(`${r.table}:${o.id}`);
      if (objet) return r.pour(objet, n.creator) ? [{ ...n, nom: String(r.nom(objet) ?? "") }] : [];
    }
    return [];
  });
}

// ─── À rendre demain ─────────────────────────────────────────────────────────
/**
 * Les contenus à rendre demain des créateurs sans aucun appareil abonné : rien de déposé, rappels
 * pas coupés (creators.rappels_matin). `sauf` : ceux qui ont déjà leur mail. `seul` : un essai.
 */
async function rendusDemain(sb: Sb, now: Date, sauf: Set<string>, seul?: string): Promise<Map<string, RenduDemain[]>> {
  const abonnes = await createursAbonnes(sb);
  if (!abonnes) throw new Error("appareils illisibles");
  type Fiche = { name: string; rappels_matin?: boolean | null };
  const lire = (cols: string) => {
    const q = sb.from("creators").select(cols).limit(2000);
    return (seul === undefined ? q : q.eq("name", seul)) as Promise<Res<Fiche>>;
  };
  let r = await lire("name,rappels_matin");
  if (colonneAbsente(r.error, "rappels_matin")) r = await lire("name");
  const noms = lu(r, "fiches illisibles").filter((f) => f.rappels_matin !== false && !abonnes.has(f.name) && !sauf.has(f.name)).map((f) => f.name);
  const out = new Map<string, RenduDemain[]>();
  if (!noms.length) return out;
  const l = await lireLivraisons(sb, jourParis(now), now.getTime(), noms);
  if ("arret" in l) throw new Error(l.arret);
  for (const { creator, brief, collab, jours } of l.attendus) {
    if (jours !== 1) continue;
    const marque = [brief.brand, collab?.brand].map((b) => String(b ?? "").trim()).find(Boolean) ?? "";
    out.set(creator, [...(out.get(creator) ?? []), { marque: marque.slice(0, 40), brief: brief.id }]);
  }
  return out;
}

// ─── Le passage ──────────────────────────────────────────────────────────────
export type BilanSoir = {
  mails: number;
  /** Déjà un mail aujourd'hui. */
  deja: number;
  /** Rien ne part, et pourquoi. */
  sans: Partial<Record<SansMail, number>>;
  /** Refusés par Gmail (adresse), ou partis sans qu'on en soit sûr. */
  refuses: number;
  inconnus: number;
  arret?: string;
};

/** Ce que dira son mail. */
type Contenu = { nouvelles: (Gardee & { nom?: string })[]; demain: RenduDemain[] };
const vueDe = (n: Gardee & { nom?: string }): Nouvelle => ({ genre: n.genre, titre: n.titre, texte: n.texte, url: n.url, nombre: n.nombre, qui: n.qui, quand: n.created_at, nom: n.nom });
const mailPour = (creator: string, lang: LangueMail, c: Contenu) =>
  mailDuSoir({ prenom: titleCase(creator).split(" ")[0], lang, nouvelles: c.nouvelles.map(vueDe), demain: c.demain });

/** Gardées avant cet instant, ni vues ni envoyées ; null : la table n'existe pas encore. */
async function enAttente(sb: Sb, avant: Date, seul?: string): Promise<Gardee[] | null> {
  let q = sb.from("nouvelles_createurs").select("id,creator,genre,titre,texte,url,nombre,qui,created_at").is("mail_le", null).is("vu_le", null)
    .lt("created_at", avant.toISOString()).gte("created_at", new Date(avant.getTime() - JOURS_REPRISE * JOUR).toISOString());
  if (seul !== undefined) q = q.eq("creator", seul);
  const r = (await q.order("created_at", { ascending: false }).limit(2000)) as Res<Gardee>;
  return tableAbsente(r.error, "nouvelles_createurs") ? null : lu(r, "nouvelles illisibles");
}

/** Note le mail et ses nouvelles, l'envoie, et efface ces notes s'il n'est pas parti. `jour` null : essai, sans journal. */
async function envoyerUn(sb: Sb, creator: string, d: { lang: LangueMail; adresse: string }, c: Contenu, jour: string | null, now: Date, envoyer: Envoyeur): Promise<Envoi | "deja" | "vues"> {
  if (jour) {
    const { error } = (await sb.from("mails_du_soir").insert({ creator, jour, nouvelles: c.nouvelles.length })) as { error: DbError };
    if (error?.code === "23505") return "deja";
    if (error) throw new Error(`journal illisible (${error.message ?? "?"})`);
  }
  const effacer = async () => {
    if (jour) await sb.from("mails_du_soir").delete().eq("creator", creator).eq("jour", jour);
  };
  const ids = c.nouvelles.map((n) => n.id);
  const pris: Res<{ id: string }> = ids.length
    ? await sb.from("nouvelles_createurs").update({ mail_le: now.toISOString() }).in("id", ids).is("mail_le", null).is("vu_le", null).select("id")
    : { data: [], error: null };
  const prises = new Set((pris.data ?? []).map((x) => x.id));
  if (pris.error || !(prises.size || c.demain.length)) {
    await effacer();
    if (pris.error) throw new Error(`nouvelles pas réservées (${pris.error.message ?? "?"})`);
    return "vues"; // il a ouvert son espace à l'instant
  }
  const mail = mailPour(creator, d.lang, { ...c, nouvelles: c.nouvelles.filter((n) => prises.has(n.id)) })!;
  const etat = await envoyer({ a: d.adresse, ...mail }).catch((): Envoi => "inconnu");
  if (etat === "plus_tard") {
    if (prises.size) await sb.from("nouvelles_createurs").update({ mail_le: null }).in("id", [...prises]);
    await effacer();
  }
  return etat;
}

/**
 * Le passage du soir. null : ce n'est pas l'heure, rien à dire, ou le SQL n'est pas lancé.
 * Réponse sans aucun nom (journaux du cron). Ne lève jamais.
 */
export async function passageDuSoir(sb: Sb, o: { now: Date; domaine: string; envoyer: Envoyeur }): Promise<BilanSoir | { coupe: true } | null> {
  const { heure, minute, dixHuit } = soir(o.now);
  if (!estLeSoir(o.now)) return null;
  const bilan: BilanSoir = { mails: 0, deja: 0, sans: {}, refuses: 0, inconnus: 0 };
  try {
    const gardees = await enAttente(sb, dixHuit);
    if (!gardees) return null;
    if (heure === HEURE && minute < 5) {
      const vieux = new Date(o.now.getTime() - JOURS_GARDES * JOUR);
      await sb.from("nouvelles_createurs").delete().lt("created_at", vieux.toISOString());
      await sb.from("mails_du_soir").delete().lt("jour", jourParis(vieux));
    }
    const jour = jourParis(o.now);
    const deja = await dejaEcrits(sb, jour);
    const demain = heure === HEURE ? await rendusDemain(sb, o.now, deja) : new Map<string, RenduDemain[]>();
    if (!gardees.length && !demain.size) return null;
    const prefs = await reglages(sb);
    if (prefs.mailDuSoir === false) return { coupe: true };
    if (prefs.pushRappelsCreateurs === false) demain.clear();

    const createurs = [...new Set([...groupes(gardees).keys(), ...demain.keys()])];
    bilan.deja = createurs.filter((c) => deja.has(c)).length;
    const noms = createurs.filter((c) => !deja.has(c));
    if (!noms.length) return bilan;
    const a = await destinataires(sb, noms, o.domaine, o.now);
    const vraies = groupes(await encoreVraies(sb, gardees.filter((n) => "adresse" in (a.get(n.creator) ?? {}))));
    const debut = Date.now();
    let essais = 0;
    for (const nom of noms) {
      const d = a.get(nom)!;
      if ("raison" in d) {
        bilan.sans[d.raison] = (bilan.sans[d.raison] ?? 0) + 1;
        continue;
      }
      const contenu: Contenu = { nouvelles: vraies.get(nom) ?? [], demain: demain.get(nom) ?? [] };
      if (!(contenu.nouvelles.length || contenu.demain.length) || essais >= PAR_PASSAGE || Date.now() - debut > DUREE_MAX) continue;
      essais++;
      const etat = await envoyerUn(sb, nom, d, contenu, jour, o.now, o.envoyer);
      if (etat === "parti") bilan.mails++;
      else if (etat === "deja") bilan.deja++;
      else if (etat === "refuse") bilan.refuses++;
      else if (etat === "inconnu") bilan.inconnus++;
      else if (etat === "plus_tard") return { ...bilan, arret: "envoi indisponible" };
    }
    return bilan;
  } catch (e) {
    return { ...bilan, arret: e instanceof Error ? e.message : String(e) };
  }
}

// ─── Essais à la main et réponse d'Alfred ────────────────────────────────────
/** Qui recevrait quoi au prochain mail, sans rien envoyer (agence seulement : il y a des noms). */
export async function apercuDuSoir(sb: Sb, now: Date, domaine: string): Promise<{ createur: string; sujet?: string; raison?: SansMail | "plus_rien" }[]> {
  const gardees = await enAttente(sb, now);
  if (!gardees) return []; // le SQL n'est pas lancé
  const demain = await rendusDemain(sb, now, await dejaEcrits(sb, jourParis(now)));
  if (demain.size && (await reglages(sb)).pushRappelsCreateurs === false) demain.clear();
  const noms = [...new Set([...groupes(gardees).keys(), ...demain.keys()])];
  if (!noms.length) return [];
  const a = await destinataires(sb, noms, domaine, now);
  const vraies = groupes(await encoreVraies(sb, gardees));
  return noms.map((createur) => {
    const d = a.get(createur)!;
    if ("raison" in d) return { createur, raison: d.raison };
    const mail = mailPour(createur, d.lang, { nouvelles: vraies.get(createur) ?? [], demain: demain.get(createur) ?? [] });
    return mail ? { createur, sujet: mail.sujet } : { createur, raison: "plus_rien" as const };
  });
}

/** Compte de test « ZZZ… » seulement : son mail tout de suite, sans attendre 18 h ni toucher au journal. */
export async function essaiDuSoir(sb: Sb, nom: string, o: { now: Date; domaine: string; envoyer: Envoyeur }): Promise<{ essai: Envoi | "deja" | "vues" | "plus_rien" | SansMail }> {
  if (!/^zzz/i.test(nom.trim())) throw new Error("essai réservé aux comptes de test ZZZ");
  const d = (await destinataires(sb, [nom], o.domaine, o.now)).get(nom)!;
  if ("raison" in d) return { essai: d.raison };
  const contenu: Contenu = {
    nouvelles: await encoreVraies(sb, (await enAttente(sb, o.now, nom)) ?? []),
    demain: (await rendusDemain(sb, o.now, new Set(), nom)).get(nom) ?? [],
  };
  return { essai: contenu.nouvelles.length || contenu.demain.length ? await envoyerUn(sb, nom, d, contenu, null, o.now, o.envoyer) : "plus_rien" };
}

/** Aura-t-il un mail pour ce qui vient d'être gardé ? null : on ne sait pas. */
export async function auraUnMail(sb: Sb, nom: string, domaine: string, now: Date): Promise<boolean | null> {
  try {
    return (await reglages(sb)).mailDuSoir !== false && "adresse" in (await destinataires(sb, [nom], domaine, now)).get(nom)!;
  } catch {
    return null;
  }
}
