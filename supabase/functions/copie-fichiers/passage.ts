// ============================================================================
// copie-fichiers/passage.ts : un passage de la copie des fichiers dans Google Drive.
// ----------------------------------------------------------------------------
// 1. Les fichiers de l'app pas encore copiés (fonction SQL `fichiers_a_copier`).
// 2. Les PDF et les Word des mails reçus ET envoyés, sept jours à la fois : les factures, devis et
//    contrats partis par mail sont donc gardés tels que la marque les a reçus.
// Un passage s'arrête à temps (durée, poids) et le suivant reprend là où il s'est arrêté : tout ce
// qui est fait est écrit au fur et à mesure dans le registre `fichiers_copies`.
// Règles : _shared/copieFichiers.ts. Drive : _shared/drive.ts. Accès et état : index.ts.
// Testé avec un faux Google et une fausse base (passage.test.ts).
// ============================================================================

import {
  aCopier, type BoiteCopiee, createurDuMail, dossiersDe, type EtatCopie, ESSAIS_MAX, extension, fenetre, type FicheConnue, type Genre, genreDe, jourParis, nomDrive, nomLisible,
  OCTETS_MAX, octetsDeBase64, type Partie, piecesDuMail, RACINE_DRIVE, type Reperes, requeteMails, type Sens, texteRecherche,
} from "../_shared/copieFichiers.ts";
import { creerFichier, dossierMarque, DriveFail } from "../_shared/drive.ts";
import { gfetch, mapPool } from "../_shared/gfetch.ts";
import { addressesIn, creatorAddresses, type CreatorMailSetting } from "../_shared/mailNotif.ts";
import { brandFromEmail } from "../_shared/mailTasks.ts";
import { toutLire } from "../_shared/toutLire.ts";

// deno-lint-ignore no-explicit-any
type Requete = any;
export type Base = { from: (table: string) => Requete; rpc: (f: string, a?: Record<string, unknown>) => Requete; storage: { from: (seau: string) => Requete } };
export type Acces = {
  sb: Base;
  /** Jeton Google de l'agence, "" si Google n'est pas relié. */
  drive: string;
  /** De quoi lire chaque boîte ; lève une erreur si elle ne répond pas. */
  boites: Partial<Record<BoiteCopiee, () => Promise<string>>>;
  domaine: string;
  /** Factures, avoirs, contrats signés et exclusivités : chemin du fichier → ce que l'app en sait. */
  fiches?: ReadonlyMap<string, FicheConnue>;
  /** Un seul fichier de l'app, copié tout de suite : la facture émise, le contrat signé à l'instant. */
  seul?: string;
  maintenant?: Date;
  budgetMs?: number;
};

const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me";
const BUDGET_MS = 75_000;
const OCTETS_PAR_PASSAGE = 80 * 1024 * 1024;
/** Mémoire occupée par les fichiers en cours (la fonction en a 256 Mo) : un gros fichier passe seul. */
const EN_MEMOIRE = 60 * 1024 * 1024;
const LOT = 40;
const A_LA_FOIS = 3;
/** Trois échecs d'affilée : ce n'est plus un fichier abîmé, c'est une panne. On s'arrête sans user les essais des autres. */
const SUITE_D_ECHECS = 3;
const REESSAI_MS = 20 * 3_600_000;

const PARTIE = "filename,mimeType,body(attachmentId,size)";
const CHAMPS = `threadId,labelIds,internalDate,payload(headers(name,value),${Array.from({ length: 5 }).reduce<string>((p) => `${PARTIE},parts(${p})`, PARTIE)})`;

type LigneApp = { chemin: string; octets: number | null; mime: string | null; depose_le: string; createur: string | null; type: string | null; nom: string | null; marque: string | null; essais: number };
type Fichier = {
  cle: string; source: "app" | "mail"; sens: Sens; createur: string | null; marque: string | null; genre: Genre; nom: string; objet: string | null;
  jour: string; mime: string | null; octets: number | null; essais: number; chemin?: string; boite?: BoiteCopiee; message?: string; fil?: string;
  lire: () => Promise<Uint8Array>;
};
type Connu = { cle: string; etat: string; essais: number; maj_le: string };
type Message = { threadId?: string; labelIds?: string[]; internalDate?: string; payload?: Partie & { headers?: { name: string; value: string }[] } };

async function empreinteDe(o: Uint8Array | string): Promise<string> {
  const b = await crypto.subtle.digest("SHA-256", (typeof o === "string" ? new TextEncoder().encode(o) : o) as BufferSource);
  return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
}
/** Marque invisible d'un fichier ou d'un dossier dans Drive (40 signes, la limite est de 124). */
const marqueDe = async (texte: string) => (await empreinteDe(texte)).slice(0, 40);
const lu = <T>(r: { data: T | null; error: { message: string } | null }, quoi: string): T => {
  if (r.error) throw new Error(`${quoi}: ${r.error.message}`);
  return r.data as T;
};

export async function passage(a: Acces, avant: Partial<EtatCopie> | null): Promise<EtatCopie> {
  const maintenant = a.maintenant ?? new Date();
  const debut = Date.now();
  let arret = a.drive ? "" : "google_non_connecte";
  let poidsLu = 0, echecsDeSuite = 0;
  const fini = () => !!arret || Date.now() - debut > (a.budgetMs ?? BUDGET_MS) || poidsLu > OCTETS_PAR_PASSAGE;

  // ── Drive : le dossier de l'app, puis un dossier par créateur et par type ──
  const dossiers = new Map<string, Promise<string>>();
  const dossier = (chemin: string, nom: string, parent: () => Promise<string | null>): Promise<string> => {
    let p = dossiers.get(chemin);
    if (!p) dossiers.set(chemin, (p = (async () => dossierMarque(a.drive, nom, await parent(), await marqueDe(`dossier|${chemin}`)))()));
    return p;
  };
  const racine = () => dossier("", RACINE_DRIVE, () => Promise.resolve(null));
  let lienDossier = avant?.dossier;
  if (!arret) {
    try {
      lienDossier = await racine();
    } catch (e) {
      arret = e instanceof DriveFail ? e.code : "drive_indisponible";
      console.error("copie-fichiers dossier", String(e).slice(0, 300));
    }
  }

  // ── Mémoire : les gros fichiers passent un par un ──
  let occupe = 0;
  const file: (() => void)[] = [];
  async function enMemoire(poids: number, f: () => Promise<void>): Promise<void> {
    while (occupe > 0 && occupe + poids > EN_MEMOIRE) await new Promise<void>((r) => file.push(r));
    occupe += poids;
    try {
      await f();
    } finally {
      occupe -= poids;
      for (const r of file.splice(0)) r();
    }
  }

  // ── Le registre ──
  async function noter(f: Fichier, champs: Record<string, unknown>): Promise<void> {
    lu(await a.sb.from("fichiers_copies").upsert({
      cle: f.cle, source: f.source, sens: f.sens, createur: f.createur, marque: f.marque, genre: f.genre, nom: f.nom.slice(0, 300), objet: f.objet?.slice(0, 300) ?? null,
      jour: f.jour, mime: f.mime, octets: f.octets, boite: f.boite ?? null, message: f.message ?? null, fil: f.fil ?? null, essais: f.essais, erreur: null,
      recherche: texteRecherche(f), maj_le: new Date().toISOString(), ...champs,
    }, { onConflict: "cle" }), "registre");
  }
  async function rater(f: Fichier, e: unknown, code: string): Promise<void> {
    console.error("copie-fichiers échec", f.source, String(e).slice(0, 200));
    if (++echecsDeSuite >= SUITE_D_ECHECS) arret = code;
    await noter(f, { etat: "echec", essais: f.essais + 1, erreur: String(e).slice(0, 200) });
  }
  const noms = new Map<string, Promise<Set<string>>>();
  /** Les noms déjà donnés dans un dossier : deux fichiers ne portent jamais le même. */
  const nomsPris = (chemin: string): Promise<Set<string>> => {
    let p = noms.get(chemin);
    if (!p) {
      noms.set(chemin, (p = (async () => {
        const r = await toutLire<{ nom: string }>((de, b) => a.sb.from("fichiers_copies").select("nom").eq("dossier", chemin).eq("etat", "copie").order("id").range(de, b));
        return new Set((r.error ? lu<{ nom: string }[]>({ data: null, error: r.error }, "registre") : r.data).map((x) => x.nom.toLowerCase()));
      })()));
    }
    return p;
  };

  // ── Copier un fichier ──
  const enCours = new Map<string, Promise<void>>();
  async function copier(f: Fichier): Promise<void> {
    if (fini()) return;
    const quoi = aCopier(f);
    if (quoi !== "oui") return noter(f, { etat: quoi });
    // Un mail occupe quatre fois son poids (texte encodé, puis octets), un fichier de l'app deux fois.
    await enMemoire((f.octets ?? 0) * (f.source === "mail" ? 4 : 2), async () => {
      if (fini()) return;
      let octets: Uint8Array;
      try {
        octets = await f.lire();
      } catch (e) {
        return rater(f, e, "lecture_impossible");
      }
      poidsLu += octets.length;
      if (!octets.length) return noter(f, { etat: "vide" });
      if (octets.length > OCTETS_MAX) return noter(f, { etat: "trop_lourd", octets: octets.length });
      const empreinte = await empreinteDe(octets);
      // Le même fichier deux fois dans ce passage (envoyé à deux boîtes) : le second attend le premier.
      const precedent = enCours.get(empreinte);
      const moi = (async () => {
        await precedent;
        await deposer(f, octets, empreinte);
      })();
      enCours.set(empreinte, moi.catch(() => {}));
      await moi;
    });
  }
  async function deposer(f: Fichier, octets: Uint8Array, empreinte: string): Promise<void> {
    if (fini()) return;
    const memes = lu<{ id: string; drive_id: string; createur: string | null; marque: string | null; recherche: string }[]>(
      await a.sb.from("fichiers_copies").select("id, drive_id, createur, marque, recherche").eq("empreinte", empreinte).eq("etat", "copie"), "registre");
    // Déjà copié chez ce créateur (ou ici sans créateur connu) : pas de second exemplaire, mais la
    // copie retient ce que celui-ci apprend (la marque d'un mail).
    const deja = memes.find((m) => !f.createur || m.createur === f.createur);
    if (deja) {
      const recherche = [...new Set(`${deja.recherche} ${texteRecherche(f)}`.split(" "))].join(" ").trim().slice(0, 1000);
      if (recherche !== deja.recherche) lu(await a.sb.from("fichiers_copies").update({ recherche, marque: deja.marque ?? f.marque }).eq("id", deja.id), "registre");
      return noter(f, { etat: "doublon", empreinte, drive_id: deja.drive_id, octets: octets.length });
    }
    const [chez, type] = dossiersDe(f);
    const chemin = `${chez}/${type}`;
    const pris = await nomsPris(chemin);
    const nom = nomDrive(f, pris);
    pris.add(nom.toLowerCase());
    let drive_id = "";
    try {
      const parent = await dossier(chemin, type, () => dossier(chez, chez, racine));
      drive_id = await creerFichier(a.drive, {
        dossier: parent, nom, mime: f.mime || "application/octet-stream", octets, cle: await marqueDe(`fichier|${empreinte}|${f.createur ?? ""}`),
      });
    } catch (e) {
      // Drive refuse tout (autorisation, panne) : on s'arrête sans compter d'essai à ce fichier.
      if (e instanceof DriveFail && (e.code !== "drive_indisponible" || e.statut === 429 || e.statut === 403)) {
        arret = e.code;
        console.error("copie-fichiers drive", String(e).slice(0, 300));
        return;
      }
      dossiers.delete(chemin);
      dossiers.delete(chez);
      return rater(f, e, "drive_indisponible");
    }
    echecsDeSuite = 0;
    // Hors du « try » : si la base coupe ici, ce n'est pas un échec du fichier. Il sera retrouvé par sa marque.
    await noter(f, { etat: "copie", empreinte, drive_id, dossier: chemin, nom, octets: octets.length });
  }

  // ── À qui est un mail ──
  let promesse: Promise<Reperes & { marques: ReadonlyMap<string, string> }> | null = null;
  const reperes = () => (promesse ??= (async () => {
    const [cr, reglages, fils, ct] = await Promise.all([
      a.sb.from("creators").select("name, email, email_pro"),
      a.sb.from("creator_mail_settings").select("*"),
      toutLire<{ fil: string; collabs: { creator: string | null; brand: string | null } | null }>((de, b) => a.sb.from("collab_mails").select("fil, collabs(creator, brand)").order("id").range(de, b)),
      toutLire<{ email: string; brand: string | null }>((de, b) => a.sb.from("contacts").select("email, brand").not("email", "is", null).order("id").range(de, b)),
    ]);
    if (fils.error || ct.error) throw new Error(`lecture: ${(fils.error ?? ct.error)!.message}`);
    const createurs = lu<{ name: string; email: string | null; email_pro: string | null }[]>(cr, "creators");
    const boites = new Map(lu<CreatorMailSetting[]>(reglages, "creator_mail_settings").map((s) => [s.creator, s]));
    const adresses = new Map<string, string>(), partagees = new Set<string>(), libelles = new Map<string, string>();
    for (const c of createurs) {
      const s = boites.get(c.name);
      if (s?.label_id) libelles.set(s.label_id, c.name);
      for (const ad of creatorAddresses({ creator: c.name, alias: s?.alias ?? null, aliases: [...(s?.aliases ?? []), c.email ?? "", c.email_pro ?? ""], enabled: true }, a.domaine)) {
        if (adresses.has(ad) && adresses.get(ad) !== c.name) partagees.add(ad);
        adresses.set(ad, c.name);
      }
    }
    for (const ad of partagees) adresses.delete(ad); // un manager commun à deux créateurs ne désigne personne
    return {
      adresses, libelles, noms: createurs.map((c) => c.name).filter(Boolean),
      fils: new Map(fils.data.map((x) => [x.fil, { createur: x.collabs?.creator ?? null, marque: x.collabs?.brand ?? null }])),
      marques: new Map(ct.data.filter((x) => x.brand).map((x) => [x.email.trim().toLowerCase(), x.brand!.trim()])),
    };
  })());

  // ── 1. Les fichiers de l'app ──
  async function depuisApp(l: LigneApp): Promise<Fichier> {
    const fiche = a.fiches?.get(l.chemin);
    const nomme = l.nom?.trim() || fiche?.nom || nomLisible(l.chemin);
    const nom = extension(nomme) ? nomme : `${nomme}${extension(l.chemin)}`;
    const createur = l.createur?.trim() || fiche?.createur || createurDuMail({ adresses: [], libelles: [], fil: "", texte: `${l.chemin} ${nom}` }, await reperes());
    return {
      cle: `app:${l.chemin}`, source: "app", sens: "depose", createur, marque: l.marque?.trim() || fiche?.marque || null, nom, objet: null, chemin: l.chemin,
      genre: genreDe({ type: l.type, chemin: l.chemin, nom }), jour: fiche?.jour || jourParis(new Date(l.depose_le)), mime: l.mime, octets: l.octets, essais: l.essais,
      lire: async () => {
        const { data, error } = await a.sb.storage.from("documents").download(l.chemin);
        if (error || !data) throw new Error(`stockage: ${error?.message ?? "vide"}`);
        return new Uint8Array(await (data as Blob).arrayBuffer());
      },
    };
  }
  const vus = new Set<string>();
  while (!fini()) {
    const lot = lu<LigneApp[]>(await a.sb.rpc("fichiers_a_copier", { p_max: LOT, ...(a.seul ? { p_chemin: a.seul } : {}) }), "fichiers_a_copier").filter((l) => !vus.has(l.chemin));
    if (!lot.length) break;
    for (const l of lot) vus.add(l.chemin);
    await mapPool(lot, A_LA_FOIS, async (l) => {
      if (!fini()) await copier(await depuisApp(l));
    });
  }

  // ── 2. Les mails ──
  async function gmail(jeton: string, chemin: string): Promise<Record<string, unknown> | null> {
    const r = await gfetch(`${GMAIL}${chemin}`, { headers: { Authorization: `Bearer ${jeton}` } }, { timeoutMs: 40_000 });
    if (r.status === 404) return null; // supprimé entre-temps
    if (!r.ok) throw new Error(`gmail ${r.status} ${(await r.text()).slice(0, 150)}`);
    return await r.json();
  }
  async function identifiants(jeton: string, q: string): Promise<string[]> {
    const ids: string[] = [];
    let page = "";
    // Sans « fields » exprès : filtrée sur la seule liste, une semaine sans aucun fichier revenait de Gmail sans texte
    // du tout. La lecture cassait, et aucun mail n'a été copié du 31 décembre 2026 au 2 janvier 2027.
    do {
      const d = await gmail(jeton, `/messages?${new URLSearchParams({ q, maxResults: "200", ...(page ? { pageToken: page } : {}) })}`);
      ids.push(...((d?.messages ?? []) as { id: string }[]).map((m) => m.id));
      page = String(d?.nextPageToken ?? "");
    } while (page && ids.length < 5000);
    return ids;
  }
  async function lireMails(boite: BoiteCopiee, jeton: string, ids: readonly string[]): Promise<void> {
    const connus = new Map<string, Connu>();
    for (let i = 0; i < ids.length; i += 100) {
      const l = lu<Connu[]>(await a.sb.from("fichiers_copies").select("cle, etat, essais, maj_le").eq("boite", boite).in("message", ids.slice(i, i + 100)), "registre");
      for (const c of l) connus.set(c.cle, c);
    }
    await mapPool([...ids], A_LA_FOIS, async (id) => {
      if (fini()) return;
      const m = (await gmail(jeton, `/messages/${encodeURIComponent(id)}?${new URLSearchParams({ format: "full", fields: CHAMPS })}`)) as Message | null;
      const pieces = m ? piecesDuMail(m.payload) : [];
      if (!m || !pieces.length) return;
      const r = await reperes();
      const entete = (n: string) => (m.payload?.headers ?? []).filter((h) => h.name.toLowerCase() === n).map((h) => h.value).join(", ");
      const objet = entete("subject"), fil = m.threadId ?? "", libelles = m.labelIds ?? [];
      const sens: Sens = libelles.includes("SENT") ? "envoye" : "recu";
      const de = addressesIn(entete("from")), vers = [...addressesIn(entete("to")), ...addressesIn(entete("cc"))];
      const dehors = (sens === "envoye" ? vers : de).filter((x) => !x.endsWith(`@${a.domaine}`) && !r.adresses.has(x));
      const marque = r.fils.get(fil)?.marque || dehors.map((x) => r.marques.get(x)).find(Boolean) || (dehors[0] ? brandFromEmail(dehors[0]) : null);
      const jour = jourParis(new Date(Number(m.internalDate) || maintenant.getTime()));
      for (const p of pieces) {
        const cle = `mail:${boite}:${id}:${p.rang}`;
        const deja = connus.get(cle);
        if (deja && (deja.etat !== "echec" || deja.essais >= ESSAIS_MAX || maintenant.getTime() - Date.parse(deja.maj_le) < REESSAI_MS)) continue;
        const genre = genreDe({ nom: p.nom, objet });
        if (genre === "autre" && libelles.includes("CATEGORY_PROMOTIONS")) continue; // le catalogue d'une newsletter
        await copier({
          cle, source: "mail", sens, marque, genre, nom: p.nom, objet, jour, mime: /\.pdf$/i.test(p.nom) ? "application/pdf" : p.mime, octets: p.octets, essais: deja?.essais ?? 0, boite, message: id, fil,
          createur: createurDuMail({ adresses: [...de, ...vers, ...addressesIn(entete("delivered-to")), ...addressesIn(entete("x-original-to"))], libelles, fil, texte: `${objet} ${p.nom}` }, r),
          lire: async () => {
            const d = await gmail(jeton, `/messages/${encodeURIComponent(id)}/attachments/${encodeURIComponent(p.attachmentId)}?fields=data`);
            if (typeof d?.data !== "string") throw new Error("pièce absente");
            return octetsDeBase64(d.data);
          },
        });
      }
    });
  }
  const mails: Partial<Record<BoiteCopiee, string>> = { ...avant?.mails };
  const boitesEnPanne: BoiteCopiee[] = [];
  let mailsAJour = true;
  for (const [nom, ouvrir] of Object.entries(a.boites) as [BoiteCopiee, () => Promise<string>][]) {
    try {
      if (fini()) {
        mailsAJour = false;
        break;
      }
      const jeton = await ouvrir();
      // Les pièces refusées une autre nuit, dans des mails que la lecture par jours ne revoit plus.
      const ratees = lu<{ message: string }[]>(await a.sb.from("fichiers_copies").select("message").eq("boite", nom).eq("etat", "echec").lt("essais", ESSAIS_MAX)
        .lt("maj_le", new Date(maintenant.getTime() - REESSAI_MS).toISOString()).limit(30), "registre");
      if (ratees.length) await lireMails(nom, jeton, [...new Set(ratees.map((x) => x.message))]);
      for (;;) {
        const f = fenetre(mails[nom], maintenant);
        await lireMails(nom, jeton, await identifiants(jeton, requeteMails(f)));
        if (fini()) {
          mailsAJour = false; // cette semaine n'est peut-être pas finie : elle sera relue
          break;
        }
        mails[nom] = f.suivant;
        if (f.derniere) break;
      }
    } catch (e) {
      boitesEnPanne.push(nom);
      console.error("copie-fichiers boîte", nom, String(e).slice(0, 300));
    }
  }

  // ── 3. L'état affiché dans Paramètres ──
  const b = lu<{ fichiers: number; videos: number; videosOctets: number; echecs: number; restants: number }>(await a.sb.rpc("copie_fichiers_bilan"), "copie_fichiers_bilan");
  const at = new Date().toISOString();
  const sansPanne = !arret && !boitesEnPanne.length;
  return {
    at, ok: !arret, drive: arret || "ok", fichiers: b.fichiers, videos: b.videos, videosOctets: b.videosOctets, echecs: b.echecs, restants: b.restants, mails,
    ...(lienDossier ? { dossier: lienDossier } : {}),
    ...(boitesEnPanne.length ? { boitesEnPanne } : {}),
    ...(sansPanne && mailsAJour && !b.restants ? { complet: at } : {}),
    ...(sansPanne ? { dernierOk: at } : avant?.dernierOk ? { dernierOk: avant.dernierOk } : {}),
    ...(avant?.alerte ? { alerte: avant.alerte } : {}),
  };
}
