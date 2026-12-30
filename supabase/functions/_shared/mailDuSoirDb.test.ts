import { describe, expect, it } from "vitest";
import { adressePerso, apercuDuSoir, auraUnMail, essaiDuSoir, estLeSoir, passageDuSoir, prochainMail, resultatEnvoi, type Envoi, type MailCreateur } from "./mailDuSoirDb.ts";
import { garderNouvelles } from "./nouvellesGardees.ts";
import { creatorMailPayloads } from "./mailNotif.ts";
import { makePayload } from "./pushPayload.ts";

// Petite base en mémoire : filtres, insertions (clé créateur + jour comprise), mises à jour et
// suppressions sont vraiment appliqués. Données fictives uniquement.
type Ligne = Record<string, unknown>;
type Erreur = { code?: string; message: string };
const ABSENTE = (t: string): Erreur => ({ code: "PGRST205", message: `Could not find the table 'public.${t}' in the schema cache` });

function base(tables: Record<string, Ligne[]>, o: { pannes?: Record<string, Erreur>; sansColonne?: string; comptes?: Record<string, string>; horloge?: () => string } = {}) {
  let n = 0;
  const from = (table: string) => {
    const filtres: ((l: Ligne) => boolean)[] = [];
    let action: { type: "lire" | "ajouter" | "changer" | "retirer"; valeur?: Ligne | Ligne[] } = { type: "lire" };
    let cols = "";
    const q: Record<string, unknown> = {};
    const filtre = (f: (l: Ligne) => boolean) => (filtres.push(f), q);
    const texte = (v: unknown) => String(v ?? "");
    Object.assign(q, {
      select: (c = "") => ((cols = c), q),
      insert: (v: Ligne | Ligne[]) => ((action = { type: "ajouter", valeur: v }), q),
      update: (v: Ligne) => ((action = { type: "changer", valeur: v }), q),
      delete: () => ((action = { type: "retirer" }), q),
      eq: (c: string, v: unknown) => filtre((l) => l[c] === v),
      in: (c: string, v: unknown[]) => filtre((l) => v.includes(l[c])),
      is: (c: string) => filtre((l) => l[c] === null || l[c] === undefined),
      not: (c: string) => filtre((l) => l[c] !== null && l[c] !== undefined),
      lt: (c: string, v: string) => filtre((l) => texte(l[c]) < v),
      gte: (c: string, v: string) => filtre((l) => texte(l[c]) >= v),
      or: () => q,
      order: (c: string, x?: { ascending?: boolean }) => (((q as { tri?: unknown }).tri = [c, x?.ascending !== false]), q),
      limit: () => q,
      then: (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve().then(() => {
        const panne = o.pannes?.[table];
        if (panne) return { data: null, error: panne };
        if (o.sansColonne && cols.includes(o.sansColonne)) return { data: null, error: { code: "42703", message: `column ${table}.${o.sansColonne} does not exist` } };
        const lignes = (tables[table] ??= []);
        if (action.type === "ajouter") {
          const neuves = [action.valeur!].flat();
          if (table === "mails_du_soir" && neuves.some((x) => lignes.some((l) => l.creator === x.creator && l.jour === x.jour))) return { data: null, error: { code: "23505", message: "duplicate key" } };
          lignes.push(...neuves.map((x) => ({ id: `n${++n}`, created_at: o.horloge?.() ?? "", vu_le: null, mail_le: null, ...x })));
          return { data: null, error: null };
        }
        const vues = lignes.filter((l) => filtres.every((f) => f(l)));
        if (action.type === "changer") vues.forEach((l) => Object.assign(l, action.valeur));
        if (action.type === "retirer") tables[table] = lignes.filter((l) => !vues.includes(l));
        const tri = (q as { tri?: [string, boolean] }).tri;
        if (tri) vues.sort((a, b) => texte(a[tri[0]]).localeCompare(texte(b[tri[0]])) * (tri[1] ? 1 : -1));
        return { data: vues.map((l) => ({ ...l })), error: null };
      }).then(ok, ko),
    });
    return q;
  };
  const auth = { admin: { getUserById: async (id: string) => ({ data: { user: { email: o.comptes?.[id] ?? null } }, error: null }) } };
  return { from, auth };
}

// 29 décembre 2026, heure d'hiver : 18 h à Paris = 17 h UTC.
const A = (hhmm: string, jour = "2026-12-29") => new Date(`${jour}T${hhmm}:00Z`);
const T = "33333333-3333-4333-8333-333333333333";
const B = "44444444-4444-4444-8444-444444444444";
const onglet = (tab: string, item: string) => `/?open=cs-tab&tab=${tab}&item=${item}`;
let id = 0;
const gardee = (p: Ligne = {}): Ligne => ({
  id: `g${++id}`, creator: "ZZZ NINA", genre: "message", titre: "Un mot de l'agence", texte: "Pense à tes stats", url: "/?open=cs-tab&tab=accueil",
  nombre: 1, qui: null, created_at: "2026-12-29T10:00:00.000Z", vu_le: null, mail_le: null, ...p,
});
const donnees = (nouvelles: Ligne[], plus: Record<string, Ligne[]> = {}): Record<string, Ligne[]> => ({
  nouvelles_createurs: nouvelles,
  mails_du_soir: [],
  module_rows: [],
  creators: [
    { name: "ZZZ NINA", lang: "fr", status: "actif", email: "nina@exemple.com", mail_du_soir: true },
    { name: "ZZZ TOM", lang: "en", status: "actif", email: "tom@exemple.com", mail_du_soir: true },
  ],
  profiles: [{ user_id: "u1", role: "creator", creator_name: "ZZZ NINA" }, { user_id: "u2", role: "creator", creator_name: "ZZZ TOM" }],
  ...plus,
});
function boite(reponse: Envoi | (() => Envoi | Promise<Envoi>) = "parti") {
  const partis: MailCreateur[] = [];
  const envoyer = async (m: MailCreateur) => {
    partis.push(m);
    return typeof reponse === "function" ? await reponse() : reponse;
  };
  return { partis, envoyer };
}
const passer = (sb: ReturnType<typeof base>, envoyer: (m: MailCreateur) => Promise<Envoi>, now = A("17:02")) => passageDuSoir(sb, { now, domaine: "ttpcreators.pro", envoyer });

describe("garder une nouvelle que personne n'a reçue", () => {
  it("garde le texte d'une notification, mais d'un mail seulement combien et de qui", async () => {
    const tables: Record<string, Ligne[]> = {};
    const sb = base(tables);
    expect(await garderNouvelles(sb, " ZZZ NINA ", [makePayload({ kind: "agency-activity", title: "Nouveau brief", body: "Alba", url: onglet("missions", B), tag: "t" })], "brief")).toBe(1);
    const mail = { from: "Orizon <a@orizon.example>", subject: "Objet privé", snippet: "Texte privé", threadId: "a1", ts: 1 } as never;
    expect(await garderNouvelles(sb, "ZZZ NINA", creatorMailPayloads([mail], "fr", Infinity), "message")).toBe(1);
    expect(tables.nouvelles_createurs[0]).toMatchObject({ creator: "ZZZ NINA", genre: "brief", titre: "Nouveau brief", texte: "Alba" });
    expect(tables.nouvelles_createurs[1]).toMatchObject({ genre: "creator-mail", titre: "", texte: "", nombre: 1, qui: "Orizon" });
    expect(JSON.stringify(tables)).not.toMatch(/privé/);
  });

  it("ne gêne jamais l'envoi : avant le SQL, ou base en panne, rien n'est gardé", async () => {
    const charge = makePayload({ kind: "agency-activity", title: "A", body: "B", tag: "t" });
    expect(await garderNouvelles(base({}, { pannes: { nouvelles_createurs: ABSENTE("nouvelles_createurs") } }), "ZZZ NINA", [charge])).toBe(0);
    expect(await garderNouvelles({ from: () => { throw new Error("réseau"); } }, "ZZZ NINA", [charge])).toBe(0);
  });
});

describe("l'heure", () => {
  it("de 18 h à 22 h à Paris, été comme hiver", () => {
    expect([A("16:59"), A("17:00"), A("20:59"), A("21:00")].map(estLeSoir)).toEqual([false, true, true, false]);
    expect([A("15:59", "2026-07-10"), A("16:00", "2026-07-10")].map(estLeSoir)).toEqual([false, true]);
  });

  it("rien avant 18 h ; ce qui arrive après 18 h attend le lendemain", async () => {
    const tables = donnees([gardee(), gardee({ texte: "Trop tard", created_at: "2026-12-29T17:01:00.000Z" })]);
    const { partis, envoyer } = boite();
    expect(await passer(base(tables), envoyer, A("16:58"))).toBeNull();
    expect(partis).toEqual([]);
    expect(await passer(base(tables), envoyer)).toMatchObject({ mails: 1 });
    expect(partis[0].html).not.toContain("Trop tard");
    expect(await passer(base(tables), envoyer, A("17:02", "2026-12-30"))).toMatchObject({ mails: 1 });
    expect(partis[1].html).toContain("Trop tard");
  });
});

describe("à qui", () => {
  it("un seul mail par créateur, dans sa langue, à son adresse", async () => {
    const tables = donnees([gardee(), gardee({ texte: "Ton contrat est prêt" }), gardee({ creator: "ZZZ TOM", titre: "A note", texte: "Hello" })]);
    const { partis, envoyer } = boite();
    expect(await passer(base(tables), envoyer)).toMatchObject({ mails: 2, deja: 0 });
    expect(partis.map((m) => [m.a, m.sujet])).toEqual([["nina@exemple.com", "2 nouveautés dans ton espace TTP"], ["tom@exemple.com", "A note: Hello"]]);
    expect(tables.mails_du_soir.map((m) => [m.creator, m.jour, m.nouvelles])).toEqual([["ZZZ NINA", "2026-12-29", 2], ["ZZZ TOM", "2026-12-29", 1]]);
  });

  it("jamais une adresse de l'agence : celle de son compte à la place, sinon rien", async () => {
    const creators = [{ name: "ZZZ NINA", lang: "fr", status: "actif", email: "nina@ttpcreators.pro" }, { name: "ZZZ TOM", lang: "fr", status: "actif", email: null }];
    const { partis, envoyer } = boite();
    const sb = base(donnees([gardee(), gardee({ creator: "ZZZ TOM" })], { creators }), { comptes: { u1: "Nina.Perso@Exemple.com" } });
    expect(await passer(sb, envoyer)).toMatchObject({ mails: 1, sans: { sans_adresse: 1 } });
    expect(partis.map((m) => m.a)).toEqual(["nina.perso@exemple.com"]);
    expect(["a@b.fr\nBcc: x@y.fr", "a b@c.fr", "Nina <a@b.fr>", "a@b", "", null].map((v) => adressePerso(v, "ttpcreators.pro"))).toEqual(["", "", "", "", "", ""]);
  });

  it("une adresse refusée par son serveur n'est plus essayée : celle de son compte, sinon rien", async () => {
    const avis = (adresse: string, created_at: string) => ({
      direction: "in", contact_email: "mailer-daemon@googlemail.com", subject: "Delivery Status Notification (Failure)", created_at,
      snippet: `Address not found Your message wasn't delivered to ${adresse} because the address couldn't be found`,
    });
    const refus = { email_activity: [avis("nina@exemple.com", "2026-12-28T17:05:00.000Z"), avis("tom@exemple.com", "2026-12-28T17:05:00.000Z")] };
    const { partis, envoyer } = boite();
    const sb = base(donnees([gardee(), gardee({ creator: "ZZZ TOM" })], refus), { comptes: { u1: "nina.compte@exemple.com" } });
    expect(await passer(sb, envoyer)).toMatchObject({ mails: 1, sans: { adresse_refusee: 1 } });
    expect(partis.map((m) => m.a)).toEqual(["nina.compte@exemple.com"]);
    const vieux = { email_activity: [avis("nina@exemple.com", "2026-11-01T17:05:00.000Z")] };
    expect(await passer(base(donnees([gardee()], vieux)), envoyer)).toMatchObject({ mails: 1 });
    expect(partis[1].a).toBe("nina@exemple.com");
  });

  it("rien si le créateur l'a coupé, s'il est inactif ou s'il n'a pas d'espace", async () => {
    const creators = [
      { name: "ZZZ NINA", lang: "fr", status: "actif", email: "nina@exemple.com", mail_du_soir: false },
      { name: "ZZZ TOM", lang: "fr", status: "inactif", email: "tom@exemple.com", mail_du_soir: true },
      { name: "ZZZ LOU", lang: "fr", status: "actif", email: "lou@exemple.com", mail_du_soir: true },
    ];
    const { partis, envoyer } = boite();
    const sb = base(donnees([gardee(), gardee({ creator: "ZZZ TOM" }), gardee({ creator: "ZZZ LOU" })], { creators }));
    expect(await passer(sb, envoyer)).toMatchObject({ mails: 0, sans: { coupe: 1, inactif: 1, sans_compte: 1 } });
    expect(partis).toEqual([]);
  });

  it("rien si l'agence l'a coupé, et rien non plus si ce réglage ne se lit pas", async () => {
    const coupe = [{ module: "__app_state__", a: JSON.stringify({ notifPrefs: { mailDuSoir: false } }) }];
    const { partis, envoyer } = boite();
    expect(await passer(base(donnees([gardee()], { module_rows: coupe })), envoyer)).toEqual({ coupe: true });
    expect(await passer(base(donnees([gardee()]), { pannes: { module_rows: { message: "délai dépassé" } } }), envoyer)).toMatchObject({ mails: 0, arret: expect.stringContaining("délai") });
    expect(partis).toEqual([]);
  });

  it("rien s'il a ouvert son espace depuis", async () => {
    const { partis, envoyer } = boite();
    expect(await passer(base(donnees([gardee({ vu_le: "2026-12-29T12:00:00.000Z" })])), envoyer)).toBeNull();
    expect(partis).toEqual([]);
  });

  it("colonne du réglage pas encore créée : actif pour tout le monde", async () => {
    const { envoyer } = boite();
    expect(await passer(base(donnees([gardee()]), { sansColonne: "mail_du_soir" }), envoyer)).toMatchObject({ mails: 1 });
  });
});

describe("jamais deux fois", () => {
  it("un second passage le même soir ne renvoie rien, une nouvelle déjà partie ne revient pas le lendemain", async () => {
    const tables = donnees([gardee()]);
    const { partis, envoyer } = boite();
    await passer(base(tables), envoyer);
    expect(await passer(base(tables), envoyer, A("17:07"))).toBeNull();
    expect(await passer(base(tables), envoyer, A("17:02", "2026-12-30"))).toBeNull();
    expect(partis).toHaveLength(1);
  });

  it("deux passages en même temps : un seul mail", async () => {
    const tables = donnees([gardee(), gardee({ texte: "Ton contrat est prêt" })]);
    const { partis, envoyer } = boite();
    await Promise.all([passer(base(tables), envoyer), passer(base(tables), envoyer)]);
    expect(partis).toHaveLength(1);
  });

  it("Gmail indisponible : rien n'est noté, le passage suivant réessaie", async () => {
    const tables = donnees([gardee(), gardee({ creator: "ZZZ TOM" })]);
    const panne = boite("plus_tard");
    expect(await passer(base(tables), panne.envoyer)).toMatchObject({ mails: 0, arret: "envoi indisponible" });
    expect(panne.partis).toHaveLength(1);
    expect(tables.mails_du_soir).toEqual([]);
    const { partis, envoyer } = boite();
    expect(await passer(base(tables), envoyer, A("17:07"))).toMatchObject({ mails: 2 });
    expect(partis).toHaveLength(2);
  });

  it("envoi au résultat inconnu : ne recommence jamais", async () => {
    const tables = donnees([gardee()]);
    const { partis, envoyer } = boite(() => { throw new Error("délai dépassé"); });
    expect(await passer(base(tables), envoyer)).toMatchObject({ mails: 0, inconnus: 1 });
    expect(await passer(base(tables), envoyer, A("17:07"))).toBeNull();
    expect(partis).toHaveLength(1);
  });

  it("ce que Gmail répond", () => {
    expect([200, 400, 401, 403, 429, 500, 503].map(resultatEnvoi)).toEqual(["parti", "refuse", "plus_tard", "plus_tard", "plus_tard", "inconnu", "inconnu"]);
  });

  it("un soir manqué se rattrape le lendemain, mais une vieille nouvelle ne part plus", async () => {
    const { partis, envoyer } = boite();
    await passer(base(donnees([gardee({ texte: "Hier", created_at: "2026-12-28T10:00:00.000Z" }), gardee({ texte: "Vieille", created_at: "2026-12-20T10:00:00.000Z" })])), envoyer);
    expect(partis[0].html).toContain("Hier");
    expect(partis[0].html).not.toContain("Vieille");
  });
});

describe("encore vrai au moment d'envoyer", () => {
  const tache = (p: Ligne = {}) => ({ id: T, text: "Envoyer tes stats", creator: "ZZZ NINA", creators: [], source: "agency", visible_createur: true, done: false, done_at: null, ...p });
  const annonce = gardee({ genre: "task", titre: "Nouvelle tâche", texte: "Ancien titre", url: onglet("todo", T) });
  const html = async (todos: Ligne[]) => {
    const { partis, envoyer } = boite();
    await passer(base(donnees([{ ...annonce }], { todos })), envoyer);
    return partis[0]?.html ?? null;
  };

  it("une tâche dit son titre d'aujourd'hui", async () => {
    const h = await html([tache()]);
    expect(h).toContain("Envoyer tes stats");
    expect(h).not.toContain("Ancien titre");
  });

  it("une tâche supprimée, redevenue interne ou donnée à un autre ne part pas", async () => {
    expect(await html([])).toBeNull();
    expect(await html([tache({ visible_createur: false })])).toBeNull();
    expect(await html([tache({ creator: "ZZZ TOM" })])).toBeNull();
    expect(await html([tache({ creator: "ZZZ TOM", creators: ["ZZZ TOM", "ZZZ NINA"] })])).toContain("Envoyer tes stats");
  });

  it("un rendez-vous interne ou supprimé, un document retiré ne partent pas ; une collab se lit parmi les briefs et les collabs", async () => {
    const { partis, envoyer } = boite();
    await passer(base(donnees([
      gardee({ genre: "event", titre: "Nouvel évènement", texte: "Shooting secret", url: onglet("planning", T) }),
      gardee({ genre: "document", titre: "Nouveau document", texte: "mauvais-contrat.pdf", url: onglet("documents", T) }),
      gardee({ genre: "brief", titre: "Nouveau brief", texte: "Alba", url: onglet("missions", B) }),
    ], { events: [{ id: T, title: "Shooting secret", who: "ZZZ NINA", interne: true, deleted: false }], documents: [], collabs: [{ id: B, brand: "Alba", creator: "ZZZ NINA" }] })), envoyer);
    expect(partis[0].sujet).toBe("Nouveau brief : Alba");
    expect(partis[0].html).not.toMatch(/secret|mauvais/);
  });

  it("un mot écrit pour lui part toujours, même si la collab n'existe plus", async () => {
    const { partis, envoyer } = boite();
    await passer(base(donnees([gardee({ titre: "Alba", texte: "Le tournage est annulé", url: onglet("missions", B) })])), envoyer);
    expect(partis[0].sujet).toBe("Alba : Le tournage est annulé");
  });

  it("une lecture ratée arrête tout : rien ne part, tout repart au passage suivant", async () => {
    const tables = donnees([{ ...annonce }], { todos: [tache()] });
    const { partis, envoyer } = boite();
    expect(await passer(base(tables, { pannes: { todos: { message: "délai dépassé" } } }), envoyer)).toMatchObject({ mails: 0, arret: expect.stringContaining("todos") });
    expect(partis).toEqual([]);
    expect(await passer(base(tables), envoyer, A("17:07"))).toMatchObject({ mails: 1 });
  });
});

describe("à rendre demain", () => {
  // Le lendemain du 29 décembre, une collab en production, rien de déposé.
  const brief = (p: Ligne = {}): Ligne => ({ id: B, brand: "Maison Alba", due: "2026-12-30", status: "cours", creator: "ZZZ NINA", ...p });
  const collab = (p: Ligne = {}): Ligne => ({ id: T, brand: "Maison Alba", creator: "ZZZ NINA", step: 3, status: "active", brief_id: B, ...p });
  const rendu = (plus: Record<string, Ligne[]> = {}) => ({ briefs: [brief()], collabs: [collab()], ...plus });
  const SUJET = "À rendre demain : ton contenu Maison Alba";

  it("sans aucune nouveauté : un rappel seul, une seule fois", async () => {
    const tables = donnees([], rendu());
    const { partis, envoyer } = boite();
    expect(await passer(base(tables), envoyer)).toMatchObject({ mails: 1, sans: {} });
    expect(partis.map((m) => [m.a, m.sujet])).toEqual([["nina@exemple.com", SUJET]]);
    expect(partis[0].html).toContain("Un petit rappel pour demain.");
    expect(partis[0].html).toContain(`tab=missions&#38;item=${B}`);
    expect(tables.mails_du_soir.map((m) => [m.creator, m.jour, m.nouvelles])).toEqual([["ZZZ NINA", "2026-12-29", 0]]);
    expect(await passer(base(tables), envoyer, A("17:07"))).toBeNull();
    expect(partis).toHaveLength(1);
  });

  it("avec ses nouveautés : un seul mail, le rappel en tête", async () => {
    const { partis, envoyer } = boite();
    expect(await passer(base(donnees([gardee()], rendu())), envoyer)).toMatchObject({ mails: 1 });
    expect(partis.map((m) => m.sujet)).toEqual([SUJET]);
    const [rappel, mot] = ["Ton contenu Maison Alba", "Pense à tes stats"].map((x) => partis[0].html.lastIndexOf(x));
    expect(rappel).toBeGreaterThan(0);
    expect(mot).toBeGreaterThan(rappel);
  });

  it("jamais à qui a un appareil, navigateur ou iPhone : il a eu le rappel de 8 h", async () => {
    for (const endpoint of ["https://push.exemple/1", "apns:jeton"]) {
      const appareil = rendu({ push_subscriptions: [{ user_id: "u1", endpoint }, { user_id: null, endpoint: "ancien" }] });
      const { partis, envoyer } = boite();
      expect(await passer(base(donnees([], appareil)), envoyer)).toBeNull();
      expect(await passer(base(donnees([gardee()], appareil)), envoyer)).toMatchObject({ mails: 1 });
      expect(partis.map((m) => m.sujet)).toEqual(["Un mot de l'agence : Pense à tes stats"]);
    }
  });

  it("rien si le contenu est déposé, attendu un autre jour, ou si la collab est passée à la suite", async () => {
    const depot = { creator: "ZZZ NINA", type: "contenu", name: "Contenu Maison Alba · 29 déc.", path: "creator-uploads/u/a.mp4", created_at: "2026-12-29T09:00:00.000Z", collab_id: T };
    const { partis, envoyer } = boite();
    for (const cas of [
      { documents: [depot] }, { briefs: [brief({ due: "2026-12-29" })] }, { briefs: [brief({ due: "2026-12-31" })] },
      { briefs: [brief({ status: "terminé" })] }, { collabs: [collab({ step: 5 })] }, { collabs: [collab({ status: "archivee" })] },
    ]) expect(await passer(base(donnees([], rendu(cas))), envoyer), JSON.stringify(cas)).toBeNull();
    expect(partis).toEqual([]);
  });

  it("rien s'il a coupé ses rappels, ou si l'agence les a coupés : ses nouveautés partent quand même", async () => {
    const lui = rendu({ creators: [{ name: "ZZZ NINA", lang: "fr", status: "actif", email: "nina@exemple.com", mail_du_soir: true, rappels_matin: false }] });
    const agence = rendu({ module_rows: [{ module: "__app_state__", a: JSON.stringify({ notifPrefs: { pushRappelsCreateurs: false } }) }] });
    for (const coupe of [lui, agence]) {
      const { partis, envoyer } = boite();
      await passer(base(donnees([], coupe)), envoyer);
      expect(partis).toEqual([]);
      expect(await passer(base(donnees([gardee()], coupe)), envoyer)).toMatchObject({ mails: 1 });
      expect(partis[0].html).not.toContain("Maison Alba");
    }
  });

  it("rien non plus s'il a coupé le mail du soir ou n'a pas d'espace", async () => {
    const creators = [
      { name: "ZZZ NINA", lang: "fr", status: "actif", email: "nina@exemple.com", mail_du_soir: false },
      { name: "ZZZ LOU", lang: "fr", status: "actif", email: "lou@exemple.com", mail_du_soir: true },
    ];
    const lou = "55555555-5555-4555-8555-555555555555";
    const { partis, envoyer } = boite();
    const sb = base(donnees([], { creators, briefs: [brief(), brief({ id: lou, creator: "ZZZ LOU" })], collabs: [collab(), collab({ id: lou, creator: "ZZZ LOU", brief_id: lou })] }));
    expect(await passer(sb, envoyer)).toMatchObject({ mails: 0, sans: { coupe: 1, sans_compte: 1 } });
    expect(partis).toEqual([]);
  });

  it("s'il ouvre son espace juste avant l'envoi, le rappel part sans la nouveauté déjà vue", async () => {
    const tables = donnees([gardee()], rendu());
    const sb = base(tables);
    const { from } = sb;
    sb.from = (table: string) => {
      if (table === "email_activity") tables.nouvelles_createurs[0].vu_le = "2026-12-29T17:02:01.000Z";
      return from(table);
    };
    const { partis, envoyer } = boite();
    expect(await passer(sb, envoyer)).toMatchObject({ mails: 1 });
    expect(partis[0].html).toContain("Un petit rappel pour demain.");
    expect(partis[0].html).not.toContain("Pense à tes stats");
    expect(tables.nouvelles_createurs[0].mail_le).toBeNull();
  });

  it("Gmail indisponible : rien n'est noté, le rappel repart au passage suivant", async () => {
    const tables = donnees([], rendu());
    expect(await passer(base(tables), boite("plus_tard").envoyer)).toMatchObject({ mails: 0, arret: "envoi indisponible" });
    expect(tables.mails_du_soir).toEqual([]);
    expect(await passer(base(tables), boite().envoyer, A("17:07"))).toMatchObject({ mails: 1 });
  });

  it("de 18 h à 19 h seulement : plus tard, le mail part sans lui", async () => {
    const { partis, envoyer } = boite();
    expect(await passer(base(donnees([], rendu())), envoyer, A("16:58"))).toBeNull();
    expect(await passer(base(donnees([], rendu())), envoyer, A("18:02"))).toBeNull();
    expect(await passer(base(donnees([gardee()], rendu())), envoyer, A("18:02"))).toMatchObject({ mails: 1 });
    expect(partis.map((m) => m.sujet)).toEqual(["Un mot de l'agence : Pense à tes stats"]);
    expect(await passer(base(donnees([], rendu())), envoyer, A("17:57"))).toMatchObject({ mails: 1 });
  });

  it("une lecture ratée arrête tout, et tout repart au passage suivant", async () => {
    for (const table of ["push_subscriptions", "creators", "briefs", "collabs", "documents"]) {
      const tables = donnees([gardee()], rendu());
      const { partis, envoyer } = boite();
      expect(await passer(base(tables, { pannes: { [table]: { message: "délai dépassé" } } }), envoyer), table).toMatchObject({ mails: 0, arret: expect.any(String) });
      expect(partis).toEqual([]);
      expect(await passer(base(tables), envoyer, A("17:07"))).toMatchObject({ mails: 1 });
      expect(partis[0].sujet).toBe(SUJET);
    }
  });

  it("réglage des rappels pas encore en base : actif pour tout le monde", async () => {
    expect(await passer(base(donnees([], rendu()), { sansColonne: "rappels_matin" }), boite().envoyer)).toMatchObject({ mails: 1 });
  });

  it("l'aperçu et l'essai le montrent ; après le mail du jour, l'aperçu ne le redit pas", async () => {
    const tables = donnees([], rendu());
    const { partis, envoyer } = boite();
    expect(await apercuDuSoir(base(tables), A("11:00"), "ttpcreators.pro")).toEqual([{ createur: "ZZZ NINA", sujet: SUJET }]);
    expect(await essaiDuSoir(base(tables), "ZZZ NINA", { now: A("11:00"), domaine: "ttpcreators.pro", envoyer })).toEqual({ essai: "parti" });
    expect(await essaiDuSoir(base(tables), "ZZZ TOM", { now: A("11:00"), domaine: "ttpcreators.pro", envoyer })).toEqual({ essai: "plus_rien" });
    expect(partis.map((m) => [m.a, m.sujet])).toEqual([["nina@exemple.com", SUJET]]);
    expect(tables.mails_du_soir).toEqual([]);
    await passer(base(tables), envoyer);
    expect(await apercuDuSoir(base(tables), A("17:30"), "ttpcreators.pro")).toEqual([]);
  });
});

describe("avant le SQL, essais, réponse d'Alfred", () => {
  it("table absente : rien ne part, rien ne casse", async () => {
    const { envoyer } = boite();
    expect(await passer(base({}, { pannes: { nouvelles_createurs: ABSENTE("nouvelles_createurs") } }), envoyer)).toBeNull();
  });

  it("l'aperçu dit qui recevrait quoi, sans rien envoyer ni noter", async () => {
    const tables = donnees([gardee(), gardee({ creator: "ZZZ LOU" })]);
    expect(await apercuDuSoir(base(tables), A("11:00"), "ttpcreators.pro")).toEqual([
      { createur: "ZZZ NINA", sujet: "Un mot de l'agence : Pense à tes stats" },
      { createur: "ZZZ LOU", raison: "sans_compte" },
    ]);
    expect(tables.nouvelles_createurs.every((n) => n.mail_le === null)).toBe(true);
  });

  it("l'essai part tout de suite, pour un compte ZZZ seulement", async () => {
    const tables = donnees([gardee()]);
    const { partis, envoyer } = boite();
    const o = { now: A("11:00"), domaine: "ttpcreators.pro", envoyer };
    await expect(essaiDuSoir(base(tables), "NINA VALOIS", o)).rejects.toThrow("ZZZ");
    expect(await essaiDuSoir(base(tables), "ZZZ NINA", o)).toEqual({ essai: "parti" });
    expect(await essaiDuSoir(base(tables), "ZZZ NINA", o)).toEqual({ essai: "plus_rien" });
    expect(partis).toHaveLength(1);
    expect(tables.mails_du_soir).toEqual([]);
  });

  it("Alfred ne promet le mail que s'il partira", async () => {
    const now = A("11:00");
    expect(await auraUnMail(base(donnees([])), "ZZZ NINA", "ttpcreators.pro", now)).toBe(true);
    expect(await auraUnMail(base(donnees([])), "ZZZ LOU", "ttpcreators.pro", now)).toBe(false);
    expect(await auraUnMail(base(donnees([]), { pannes: { module_rows: { message: "?" } } }), "ZZZ NINA", "ttpcreators.pro", now)).toBeNull();
    expect([prochainMail(now), prochainMail(A("17:00"))]).toEqual(["ce soir", "demain soir"]);
  });
});
