import { describe, expect, it } from "vitest";
import {
  DELAIS_REESSAI,
  TUS_MORCEAU,
  base64Utf8,
  doitReessayer,
  endpointResumable,
  envoyerParMorceaux,
  estDoublon,
  estDoublonErreur,
  lireOffset,
  metadonneesTus,
  peutRelancerSeul,
  RELANCE_PAUSE_MS,
  typeFichier,
  urlResumable,
  utiliserResumable,
  type ReponseTus,
  type TransportTus,
} from "./envoiResumable";

const MO = 1024 * 1024;
const ENDPOINT = "https://projet-test.supabase.co/storage/v1/upload/resumable";

/**
 * Faux serveur TUS : garde les envois créés et leur position. Comme Supabase (S3), un morceau
 * interrompu n'est pas compté : la position reste au début du morceau. Les pannes se programment
 * par demande (« le 2e PATCH coupe », « le 1er HEAD répond 404 »…).
 */
function fauxServeur(opts: { limite?: number } = {}) {
  const envois = new Map<string, { taille: number; offset: number; meta: string }>();
  const journal: string[] = [];
  const morceaux: number[] = [];
  const pannes: Record<string, ((n: number) => ReponseTus | null) | undefined> = {};
  const compte = { POST: 0, PATCH: 0, HEAD: 0 };
  let id = 0;
  const rep = (status: number, extra: Partial<ReponseTus> = {}): ReponseTus => ({ status, offset: null, location: null, corps: "", ...extra });
  const transport: TransportTus = {
    async creer(taille, meta) {
      compte.POST += 1;
      journal.push(`POST ${taille}`);
      const p = pannes.POST?.(compte.POST);
      if (p) return p;
      if (opts.limite && taille > opts.limite) return rep(413, { corps: "Maximum size exceeded\n" });
      id += 1;
      envois.set(`/storage/v1/upload/resumable/env-${id}`, { taille, offset: 0, meta });
      return rep(201, { location: `/storage/v1/upload/resumable/env-${id}` });
    },
    async envoyer(url, debut, fin, onOctets) {
      compte.PATCH += 1;
      journal.push(`PATCH ${debut}-${fin}`);
      const e = envois.get(new URL(url).pathname);
      const p = pannes.PATCH?.(compte.PATCH);
      if (p) {
        onOctets(Math.floor((fin - debut) / 2)); // la moitié part, puis ça coupe
        return p;
      }
      if (!e) return rep(404);
      if (e.offset !== debut) return rep(409);
      morceaux.push(fin - debut);
      onOctets(fin - debut);
      e.offset = fin;
      return rep(204, { offset: fin });
    },
    async position(url) {
      compte.HEAD += 1;
      journal.push("HEAD");
      const p = pannes.HEAD?.(compte.HEAD);
      if (p) return p;
      const e = envois.get(new URL(url).pathname);
      return e ? rep(200, { offset: e.offset }) : rep(404);
    },
  };
  return { transport, envois, journal, morceaux, pannes, compte, rep };
}

const sansAttente = { attendre: async () => {}, enLigne: () => true };

describe("utiliserResumable et endpointResumable", () => {
  it("garde l'envoi en une fois jusqu'à 6 Mo", () => {
    expect(TUS_MORCEAU).toBe(6 * MO);
    expect(utiliserResumable(5 * MO)).toBe(false);
    expect(utiliserResumable(6 * MO)).toBe(false);
    expect(utiliserResumable(6 * MO + 1)).toBe(true);
  });
  it("construit le point d'entrée du projet", () => {
    expect(endpointResumable("https://projet-test.supabase.co")).toBe(ENDPOINT);
    expect(endpointResumable("https://projet-test.supabase.co/")).toBe(ENDPOINT);
  });
});

describe("peutRelancerSeul (reprise automatique d'un envoi en pause)", () => {
  it("relance un envoi arrêté quand le téléphone se croit en ligne, même sans événement « online »", () => {
    expect(RELANCE_PAUSE_MS).toBeGreaterThanOrEqual(20_000);
    expect(RELANCE_PAUSE_MS).toBeLessThanOrEqual(30_000);
    expect(peutRelancerSeul({ enCours: false, enLigne: true })).toBe(true);
    // Navigateur sans navigator.onLine : on tente quand même.
    expect(peutRelancerSeul({ enCours: false })).toBe(true);
  });
  it("ne relance ni un envoi qui tourne déjà, ni un téléphone hors ligne", () => {
    expect(peutRelancerSeul({ enCours: true, enLigne: true })).toBe(false);
    expect(peutRelancerSeul({ enCours: false, enLigne: false })).toBe(false);
  });
});

describe("metadonneesTus", () => {
  it("encode chaque valeur en base64, séparée par des virgules", () => {
    expect(metadonneesTus({ bucketName: "documents", cacheControl: "3600" })).toBe("bucketName ZG9jdW1lbnRz,cacheControl MzYwMA==");
  });
  it("encode l'UTF-8 (accents)", () => {
    expect(base64Utf8("é")).toBe("w6k=");
  });
});

describe("urlResumable", () => {
  it("résout un Location relatif au point d'entrée", () => {
    expect(urlResumable("/storage/v1/upload/resumable/abc", ENDPOINT)).toBe("https://projet-test.supabase.co/storage/v1/upload/resumable/abc");
  });
  it("garde un Location absolu et passe le même hôte en https", () => {
    expect(urlResumable("http://projet-test.supabase.co/storage/v1/upload/resumable/abc", ENDPOINT)).toBe("https://projet-test.supabase.co/storage/v1/upload/resumable/abc");
    expect(urlResumable("https://autre.example/x", ENDPOINT)).toBe("https://autre.example/x");
  });
  it("refuse un Location vide ou d'un autre protocole", () => {
    expect(urlResumable(null, ENDPOINT)).toBeNull();
    expect(urlResumable("  ", ENDPOINT)).toBeNull();
    expect(urlResumable("javascript:alert(1)", ENDPOINT)).toBeNull();
  });
});

describe("lireOffset, doitReessayer, estDoublon, typeFichier", () => {
  it("lit un offset entier", () => {
    expect(lireOffset("6291456")).toBe(6291456);
    expect(lireOffset("0")).toBe(0);
    expect(lireOffset(null)).toBeNull();
    expect(lireOffset("-3")).toBeNull();
    expect(lireOffset("abc")).toBeNull();
  });
  it("réessaie sur le réseau, le serveur, un décalage ou un verrou, jamais sur un refus", () => {
    for (const s of [0, 500, 502, 503, 409, 423, 429]) expect(doitReessayer(s)).toBe(true);
    for (const s of [400, 401, 403, 404, 413, 415]) expect(doitReessayer(s)).toBe(false);
  });
  it("reconnaît un fichier déjà présent", () => {
    expect(estDoublon(409, "")).toBe(true);
    expect(estDoublon(400, JSON.stringify({ statusCode: "409", error: "Duplicate", message: "The resource already exists" }))).toBe(true);
    expect(estDoublon(400, "The resource already exists")).toBe(true);
    expect(estDoublon(400, JSON.stringify({ statusCode: "403", error: "Unauthorized" }))).toBe(false);
  });
  it("reconnaît un fichier déjà présent dans une erreur de la librairie", () => {
    const err = Object.assign(new Error("The resource already exists"), { status: 400, statusCode: "409" });
    expect(estDoublonErreur(err)).toBe(true);
    expect(estDoublonErreur({ message: "Duplicate" })).toBe(true);
    expect(estDoublonErreur(Object.assign(new Error("new row violates row-level security policy"), { status: 400, statusCode: "403" }))).toBe(false);
    expect(estDoublonErreur(null)).toBe(false);
  });
  it("donne un type à une vidéo sans type", () => {
    expect(typeFichier({ name: "IMG_0001.MOV", type: "" })).toBe("video/quicktime");
    expect(typeFichier({ name: "clip.mp4", type: null })).toBe("video/mp4");
    expect(typeFichier({ name: "x.mov", type: "video/quicktime" })).toBe("video/quicktime");
    expect(typeFichier({ name: "sans-extension", type: "" })).toBe("application/octet-stream");
  });
});

describe("envoyerParMorceaux", () => {
  const meta = metadonneesTus({ bucketName: "documents", objectName: "creator-uploads/u/contenu-1-0.mov" });

  it("envoie 20 Mo en morceaux de 6 Mo exactement (le dernier plus court)", async () => {
    const s = fauxServeur();
    const avance: number[] = [];
    const r = await envoyerParMorceaux({ taille: 20 * MO, metadonnees: meta, endpoint: ENDPOINT, transport: s.transport, onAvance: (n) => avance.push(n), ...sansAttente });
    expect(r.ok).toBe(true);
    expect(s.morceaux).toEqual([6 * MO, 6 * MO, 6 * MO, 2 * MO]);
    expect(s.compte).toEqual({ POST: 1, PATCH: 4, HEAD: 0 });
    expect(avance.at(-1)).toBe(20 * MO);
    // La barre ne dépasse jamais la taille du fichier.
    expect(Math.max(...avance)).toBe(20 * MO);
    expect([...s.envois.values()][0]?.meta).toBe(meta);
  });

  it("reprend après une coupure au milieu, sans renvoyer ce qui est arrivé", async () => {
    const s = fauxServeur();
    s.pannes.PATCH = (n) => (n === 2 ? s.rep(0) : null);
    const essais: Array<[number, number]> = [];
    const attentes: number[] = [];
    const r = await envoyerParMorceaux({
      taille: 14 * MO, metadonnees: meta, endpoint: ENDPOINT, transport: s.transport,
      attendre: async (ms) => void attentes.push(ms), enLigne: () => true,
      onReessai: (e, d) => essais.push([e, d]),
    });
    expect(r.ok).toBe(true);
    expect(s.journal).toEqual([`POST ${14 * MO}`, `PATCH 0-${6 * MO}`, `PATCH ${6 * MO}-${12 * MO}`, "HEAD", `PATCH ${6 * MO}-${12 * MO}`, `PATCH ${12 * MO}-${14 * MO}`]);
    expect(essais).toEqual([[1, DELAIS_REESSAI[0]]]);
    expect(attentes).toEqual([DELAIS_REESSAI[0]]);
  });

  it("hors ligne : s'arrête tout de suite et rend de quoi reprendre", async () => {
    const s = fauxServeur();
    s.pannes.PATCH = (n) => (n === 2 ? s.rep(0) : null);
    const r = await envoyerParMorceaux({ taille: 14 * MO, metadonnees: meta, endpoint: ENDPOINT, transport: s.transport, attendre: async () => {}, enLigne: () => false });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.status).toBe(0);
    expect(r.envoye).toBe(6 * MO);
    expect(r.url).toMatch(/\/env-1$/);
    expect(r.creation).toBe(false);
    expect(s.compte.HEAD).toBe(0);

    // Reprise plus tard avec l'adresse rendue : HEAD, puis seulement les morceaux manquants.
    s.pannes.PATCH = undefined;
    const avance: number[] = [];
    const r2 = await envoyerParMorceaux({ taille: 14 * MO, metadonnees: meta, endpoint: ENDPOINT, transport: s.transport, url: r.url, onAvance: (n) => avance.push(n), ...sansAttente });
    expect(r2.ok).toBe(true);
    expect(s.compte.POST).toBe(1);
    expect(s.journal.slice(-3)).toEqual(["HEAD", `PATCH ${6 * MO}-${12 * MO}`, `PATCH ${12 * MO}-${14 * MO}`]);
    expect(avance[0]).toBe(6 * MO);
  });

  it("abandonne après les essais prévus, avec l'adresse et ce qui est confirmé", async () => {
    const s = fauxServeur();
    s.pannes.PATCH = (n) => (n >= 2 ? s.rep(0) : null);
    const r = await envoyerParMorceaux({ taille: 14 * MO, metadonnees: meta, endpoint: ENDPOINT, transport: s.transport, delais: [10, 20, 30], ...sansAttente });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.status).toBe(0);
    expect(r.envoye).toBe(6 * MO);
    expect(r.url).not.toBeNull();
    expect(s.compte.PATCH).toBe(5); // 1 réussi + 1 coupé + 3 nouveaux essais coupés
    expect(s.compte.HEAD).toBe(3);
  });

  it("les essais repartent à zéro dès qu'un morceau passe", async () => {
    const s = fauxServeur();
    // Chaque morceau coupe une fois avant de passer.
    s.pannes.PATCH = (n) => (n % 2 === 1 ? s.rep(503) : null);
    const r = await envoyerParMorceaux({ taille: 20 * MO, metadonnees: meta, endpoint: ENDPOINT, transport: s.transport, delais: [5], ...sansAttente });
    expect(r.ok).toBe(true);
    expect(s.morceaux).toEqual([6 * MO, 6 * MO, 6 * MO, 2 * MO]);
  });

  it("trop gros pour le bucket : refus dès la création, sans nouvel essai", async () => {
    const s = fauxServeur({ limite: 25 * MO });
    const r = await envoyerParMorceaux({ taille: 30 * MO, metadonnees: meta, endpoint: ENDPOINT, transport: s.transport, ...sansAttente });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.status).toBe(413);
    expect(r.creation).toBe(true);
    expect(r.url).toBeNull();
    expect(s.compte).toEqual({ POST: 1, PATCH: 0, HEAD: 0 });
  });

  it("refus des droits (403) à la création : pas de nouvel essai, création signalée", async () => {
    const s = fauxServeur();
    s.pannes.POST = () => s.rep(403, { corps: JSON.stringify({ statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" }) });
    const r = await envoyerParMorceaux({ taille: 10 * MO, metadonnees: meta, endpoint: ENDPOINT, transport: s.transport, ...sansAttente });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.status).toBe(403);
    expect(r.creation).toBe(true);
    expect(s.compte.POST).toBe(1);
  });

  it("création sans Location : échec signalé comme création (l'app tente l'envoi classique)", async () => {
    const s = fauxServeur();
    s.pannes.POST = () => s.rep(201);
    const r = await envoyerParMorceaux({ taille: 10 * MO, metadonnees: meta, endpoint: ENDPOINT, transport: s.transport, ...sansAttente });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.creation).toBe(true);
  });

  it("envoi perdu par le serveur (HEAD 404) : recréé au même chemin, depuis le début", async () => {
    const s = fauxServeur();
    s.pannes.PATCH = (n) => (n === 2 ? s.rep(0) : null);
    s.pannes.HEAD = (n) => (n === 1 ? s.rep(404) : null);
    const r = await envoyerParMorceaux({ taille: 10 * MO, metadonnees: meta, endpoint: ENDPOINT, transport: s.transport, ...sansAttente });
    expect(r.ok).toBe(true);
    expect(s.compte.POST).toBe(2);
    expect(s.journal.slice(-3)).toEqual([`POST ${10 * MO}`, `PATCH 0-${6 * MO}`, `PATCH ${6 * MO}-${10 * MO}`]);
  });

  it("réponse perdue sur le dernier morceau puis « déjà présent » : l'envoi est fini", async () => {
    const s = fauxServeur();
    // Le dernier morceau arrive, mais la réponse se perd ; ensuite le serveur a rangé le fichier.
    s.pannes.PATCH = (n) => (n === 2 ? s.rep(0) : null);
    s.pannes.HEAD = () => s.rep(404);
    s.pannes.POST = (n) => (n === 2 ? s.rep(400, { corps: JSON.stringify({ statusCode: "409", error: "Duplicate", message: "The resource already exists" }) }) : null);
    const avance: number[] = [];
    const r = await envoyerParMorceaux({ taille: 10 * MO, metadonnees: meta, endpoint: ENDPOINT, transport: s.transport, onAvance: (n) => avance.push(n), ...sansAttente });
    expect(r.ok).toBe(true);
    expect(avance.at(-1)).toBe(10 * MO);
  });

  it("un doublon dès la première création reste un refus (ce n'est pas notre envoi)", async () => {
    const s = fauxServeur();
    s.pannes.POST = () => s.rep(400, { corps: JSON.stringify({ statusCode: "409", error: "Duplicate", message: "The resource already exists" }) });
    const r = await envoyerParMorceaux({ taille: 10 * MO, metadonnees: meta, endpoint: ENDPOINT, transport: s.transport, ...sansAttente });
    expect(r.ok).toBe(false);
  });

  it("décalage (409) sur un morceau : redemande la position et continue", async () => {
    const s = fauxServeur();
    s.pannes.PATCH = (n) => (n === 2 ? s.rep(409) : null);
    const r = await envoyerParMorceaux({ taille: 14 * MO, metadonnees: meta, endpoint: ENDPOINT, transport: s.transport, ...sansAttente });
    expect(r.ok).toBe(true);
    expect(s.compte.HEAD).toBe(1);
  });

  it("envoi verrouillé (423) puis libéré : réessaie", async () => {
    const s = fauxServeur();
    s.pannes.HEAD = (n) => (n === 1 ? s.rep(423) : null);
    s.pannes.PATCH = (n) => (n === 2 ? s.rep(0) : null);
    const r = await envoyerParMorceaux({ taille: 14 * MO, metadonnees: meta, endpoint: ENDPOINT, transport: s.transport, ...sansAttente });
    expect(r.ok).toBe(true);
    expect(s.compte.HEAD).toBe(2);
  });

  it("une réponse sans avancée ne boucle pas sans fin", async () => {
    const s = fauxServeur();
    s.transport.envoyer = async () => s.rep(204, { offset: 0 });
    const r = await envoyerParMorceaux({ taille: 10 * MO, metadonnees: meta, endpoint: ENDPOINT, transport: s.transport, delais: [1, 1], ...sansAttente });
    expect(r.ok).toBe(false);
  });
});

describe("onUrl : l'adresse de l'envoi, gardée pour reprendre après une fermeture de l'app", () => {
  const meta = metadonneesTus({ bucketName: "documents", objectName: "creator-uploads/u1/contenu-1-0.mp4" });

  it("annoncée une fois à la création, pas à la reprise d'un envoi déjà créé", async () => {
    const s = fauxServeur();
    const urls: string[] = [];
    // L'app se ferme après le 1er morceau (ici : coupure, hors ligne, l'envoi s'arrête).
    s.pannes.PATCH = (n) => (n === 2 ? s.rep(0) : null);
    const r1 = await envoyerParMorceaux({ taille: 14 * MO, metadonnees: meta, endpoint: ENDPOINT, transport: s.transport, onUrl: (u) => urls.push(u), ...sansAttente, enLigne: () => false });
    expect(r1.ok).toBe(false);
    expect(urls).toEqual([`${new URL(ENDPOINT).origin}/storage/v1/upload/resumable/env-1`]);
    if (r1.ok) return;
    expect(r1.url).toBe(urls[0]);

    // App rouverte, même fichier : reprise avec l'adresse gardée, rien de nouveau à garder,
    // et le 1er morceau n'est pas renvoyé.
    s.pannes.PATCH = undefined;
    const autres: string[] = [];
    const r2 = await envoyerParMorceaux({ taille: 14 * MO, metadonnees: meta, endpoint: ENDPOINT, transport: s.transport, url: urls[0], onUrl: (u) => autres.push(u), ...sansAttente });
    expect(r2.ok).toBe(true);
    expect(autres).toEqual([]);
    expect(s.compte.POST).toBe(1);
    expect(s.morceaux).toEqual([6 * MO, 6 * MO, 2 * MO]);
  });

  it("annoncée de nouveau quand le serveur a perdu l'envoi (plus de 24 h) et qu'il est recréé", async () => {
    const s = fauxServeur();
    const urls: string[] = [];
    const r = await envoyerParMorceaux({
      taille: 14 * MO, metadonnees: meta, endpoint: ENDPOINT, transport: s.transport,
      url: `${new URL(ENDPOINT).origin}/storage/v1/upload/resumable/perdu`, onUrl: (u) => urls.push(u), ...sansAttente,
    });
    expect(r.ok).toBe(true);
    expect(s.journal[0]).toBe("HEAD");
    expect(urls).toEqual([`${new URL(ENDPOINT).origin}/storage/v1/upload/resumable/env-1`]);
  });
});

