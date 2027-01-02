import { beforeEach, describe, expect, it, vi } from "vitest";

// Le client Supabase se charge par adresse web : hors sujet ici, et introuvable sous Node.
vi.mock("../_shared/google.ts", () => ({ getServiceClient: () => ({}), getAccessToken: async () => "", triggerSync: () => {} }));
vi.stubGlobal("Deno", { env: { get: (k: string) => (k === "AGENCY_MAIL_DOMAIN" ? "agence.test" : undefined) } });
const gmail = vi.hoisted(() => ({ fil: vi.fn() }));
vi.mock("./gmail.ts", async () => ({
  parseMailBox: async (_s: unknown, b: string) => ({ box: b }), readThreadMessages: gmail.fil,
  listSendAs: vi.fn(), resolveSender: vi.fn(), sendDraft: vi.fn(), sendMail: vi.fn(), boxAddress: vi.fn(), searchThreads: vi.fn(), readThread: vi.fn(),
}));
const { DEAL_TOOLS } = await import("./deal.ts");

type L = Record<string, unknown>;
type Tables = Record<string, L[]>;
/** `.or()` de PostgREST : « colonne.eq.valeur » et « colonne.ilike."%bout%" », séparés par des virgules. */
const ou = (regle: string) => (l: L) => regle.split(",").some((r) => {
  const [, c, op, v] = r.match(/^(\w+)\.(eq|ilike)\.(.*)$/)!;
  return op === "eq" ? String(l[c]) === v : String(l[c] ?? "").toLowerCase().includes(JSON.parse(v).slice(1, -1).toLowerCase());
});
/** Une petite base en mémoire : assez de PostgREST pour lire, filtrer, insérer et modifier. */
function base(t: Tables, blob: L = {}) {
  let n = 0;
  const table = (nom: string) => {
    t[nom] ??= [];
    const filtres: ((l: L) => boolean)[] = [];
    let patch: L | null = null;
    let neuve: L | null = null;
    const lignes = () => (neuve ? [neuve] : t[nom].filter((l) => filtres.every((f) => f(l))));
    const appliquer = () => { if (patch) lignes().forEach((l) => Object.assign(l, patch)); return lignes(); };
    const q: Record<string, unknown> = {};
    for (const m of ["select", "order", "limit", "range", "not", "gte", "lte"]) q[m] = () => q;
    Object.assign(q, {
      eq: (c: string, v: unknown) => (filtres.push((l) => l[c] === v), q),
      in: (c: string, v: unknown[]) => (filtres.push((l) => v.includes(l[c])), q),
      or: (r: string) => (filtres.push(ou(r)), q),
      ilike: (c: string, v: string) => (filtres.push((l) => String(l[c] ?? "").toLowerCase() === v.replace(/\\/g, "").toLowerCase()), q),
      update: (p: L) => ((patch = p), q),
      insert: (l: L) => { neuve = { id: `${nom}-${++n}`, ...l }; t[nom].push(neuve); return q; },
      single: async () => ({ data: appliquer()[0] ?? null, error: null }),
      maybeSingle: async () => ({ data: appliquer()[0] ?? null, error: null }),
      then: (f: (r: unknown) => unknown) => Promise.resolve({ data: appliquer(), error: null }).then(f),
    });
    return q;
  };
  const etat: L = { quotes: [], ...blob };
  t.module_rows = [{ module: "__app_state__", get a() { return JSON.stringify(etat); }, created_at: "2026-01-01" }];
  const sb = {
    from: table, schema: () => ({ from: (nom: string) => table(`agent.${nom}`) }),
    rpc: async (_n: string, a: { p_upsert: L[] }) => {
      for (const q of a.p_upsert) etat.quotes = [q, ...(etat.quotes as L[]).filter((x) => x.id !== q.id)];
      return { error: null };
    },
  };
  return { sb: sb as never, t, etat, devis: () => etat.quotes as L[] };
}
const outil = (n: string) => DEAL_TOOLS.find((x) => x.name === n)!;
const lancer = (sb: never, a: L) => outil("ouvrir_deal").run(sb, { founder: true, agent: true } as never, a);
const msg = (text: string, o: L = {}) => ({ id: "m", from: "Julie Martin <julie@nova.test>", to: "", cc: "", date: "", ts: 1, text, files: [], sent: false, auto: false, ...o });
const LEA = { name: "LÉA EXEMPLE", commission: "20 %", ig: { followers: 100_000 } };
const tables = (o: Tables = {}): Tables => ({ creators: [LEA, { name: "ZOÉ EXEMPLE" }], contacts: [{ id: "k1", brand: "Nova", person: "Julie", email: "julie@nova.test", tag: "Marque" }], prospects: [], ...o });
const EXCLU = { id: "e1", creator: "LÉA EXEMPLE", brand: "Rivale", scope: "", competitors: ["Nova"], points: [], start: "2026-01-01", end: "2099-01-01", createdAt: 1 };
const DEAL = { marque: "Nova", createur: "léa", fil: "f1", boite: "partnerships", contenus: { reel: 1, stories: 3 } };

// Avec des accolades : une fonction rendue par beforeEach serait rappelée après chaque test.
beforeEach(() => {
  gmail.fil.mockReset().mockResolvedValue({ subject: "Re: Léa", messages: [msg("On adore Léa, quels sont vos tarifs pour un Reel et 3 stories ?")] });
});

describe("ouvrir_deal : une réponse intéressée", () => {
  it("fait les trois d'un coup : pipeline, devis en brouillon, carnet", async () => {
    const b = base(tables());
    const r = await lancer(b.sb, DEAL);
    expect(r.isError).toBeFalsy();
    const [d] = b.devis();
    const ht = (d.items as { qty: number; unit: number }[]).reduce((s, l) => s + l.qty * l.unit, 0);
    expect(d).toMatchObject({ brand: "Nova", creator: "LÉA EXEMPLE", status: "brouillon", clientEmail: "julie@nova.test", clientName: "Nova" });
    expect(d).not.toHaveProperty("sentAt");
    expect(ht).toBeGreaterThan(500);
    expect(b.t.prospects).toHaveLength(1);
    expect(b.t.prospects[0]).toMatchObject({ brand: "Nova", creator: "LÉA EXEMPLE", stage: "Négociation", contact_id: "k1", contact: "Julie", deliverables: "Reel Instagram × 1 + Stories Instagram × 3", proposal: { target: ht, mode: "influence" } });
    expect(String(b.t.prospects[0].value)).toMatch(/€ HT$/);
    expect(String(b.t.prospects[0].deliverables)).not.toMatch(/€/); // le créateur le lit
    expect(b.t["agent.negociations"]).toEqual([expect.objectContaining({ marque: "Nova", createur: "LÉA EXEMPLE", issue: "en_cours", prix_demande: ht })]);
    expect(b.t["agent.journal"][0]).toMatchObject({ action: "deal_ouvert", detail: expect.stringContaining("fil f1") });
    expect(r.text).toMatch(/UNE seule carte/);
    expect(r.text).toMatch(new RegExp(`En jeu : .*devis ${d.ref} prêt \\| Prix conseillé : .*plancher`));
    expect(r.text).toMatch(/pouvez-vous me préciser la date de publication souhaitée et où vous voulez utiliser/);
    expect(r.text).not.toMatch(/enveloppe|budget/); // on ne demande jamais son budget
    expect(r.text).toMatch(/preparer_page_vente \(marque, créateurs, negociation \S+\)/);
  });

  it("relancé, ou dans un deal déjà ouvert : rien en double", async () => {
    const b = base(tables({ prospects: [{ id: "p1", brand: "NOVA", creator: null, stage: "Contactée", value: "0", sort_order: 4 }], "agent.negociations": [{ id: "n1", marque: "Nova", createur: "Léa Exemple", issue: "en_cours", prix_demande: 2000 }] }));
    await lancer(b.sb, DEAL);
    const r = await lancer(b.sb, { ...DEAL, budget_marque: 5000 });
    expect(b.t.prospects).toHaveLength(1);
    expect(b.t.prospects[0]).toMatchObject({ id: "p1", creator: "LÉA EXEMPLE", stage: "Négociation" });
    expect(b.devis()).toHaveLength(1);
    expect(b.t["agent.negociations"]).toHaveLength(1);
    expect(b.t["agent.negociations"][0].prix_demande).toBe(2000); // le premier prix demandé reste
    expect(r.text).toMatch(/Deal avancé/);
    expect(r.text).toMatch(/dépasse le devis/);
  });

  it("le montant d'un brouillon ne change qu'avec nouveau_prix", async () => {
    const b = base(tables());
    await lancer(b.sb, { ...DEAL, prix_ht: 1200 });
    const garde = await lancer(b.sb, { ...DEAL, prix_ht: 900 });
    expect(garde.text).toMatch(/déjà prêt à 1 200 € HT, gardé tel quel/);
    expect(b.t.prospects[0].value).toBe("1 200 € HT");
    await lancer(b.sb, { ...DEAL, prix_ht: 900, nouveau_prix: true });
    expect(b.devis()).toHaveLength(1);
    expect((b.devis()[0].items as L[])[0].unit).toBe(900);
    expect(b.t.prospects[0].value).toBe("900 € HT");
    // Une nouvelle info sans contenus ni prix : le devis prêt reste, et il est dit.
    const info = await lancer(b.sb, { marque: "Nova", createur: "Léa Exemple", fil: "f1", date: "mi-janvier" });
    expect(info.text).toMatch(/déjà prêt à 900 € HT, gardé tel quel\./);
    expect(b.devis()).toHaveLength(1);
    expect(b.t.prospects[0]).toMatchObject({ value: "900 € HT", stage: "Négociation" });
  });

  it("un devis déjà envoyé n'est jamais touché", async () => {
    const envoye = { id: "q1", ref: "D-2026-001", brand: "Nova", creator: "LÉA EXEMPLE", status: "envoye", sentAt: "2026-12-20", createdAt: "2026-12-19", items: [{ qty: 1, unit: 1000 }] };
    const b = base(tables(), { quotes: [envoye] });
    const r = await lancer(b.sb, { ...DEAL, prix_ht: 700, nouveau_prix: true });
    expect(b.devis()).toEqual([envoye]);
    expect(b.t.prospects[0].value).toBe("1 000 € HT");
    expect(r.text).toMatch(/déjà envoyé/);
  });

  it("il manque une info : la ligne avance, pas de devis, une question", async () => {
    const b = base(tables());
    const r = await lancer(b.sb, { marque: "Nova", fil: "f1" });
    expect(b.devis()).toHaveLength(0);
    expect(b.t.prospects[0]).toMatchObject({ stage: "Contact", value: "—" });
    expect(b.t.prospects[0]).not.toHaveProperty("creator");
    expect(r.text).toMatch(/Il manque le créateur/);
    expect(r.text).toMatch(/préciser les contenus que vous imaginez/);
    const sansGrille = await lancer(b.sb, { ...DEAL, createur: "Zoé Exemple" });
    expect(sansGrille.text).toMatch(/Pas de grille.*prix_ht/);
    expect(b.devis()).toHaveLength(0);
  });
});

describe("ouvrir_deal : ce qui n'ouvre rien", () => {
  const rien = (b: ReturnType<typeof base>) => { expect(b.t.prospects).toHaveLength(0); expect(b.devis()).toHaveLength(0); expect(b.t["agent.negociations"] ?? []).toHaveLength(0); };

  it("une exclusivité en cours", async () => {
    const b = base(tables(), { exclusivites: [EXCLU] });
    const r = await lancer(b.sb, { ...DEAL, confirme: true });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/exclusivité en cours/);
    rien(b);
    const doute = base(tables(), { exclusivites: [{ ...EXCLU, pending: true }] });
    expect((await lancer(doute.sb, DEAL)).text).toMatch(/Exclusivité : ⚠ à vérifier/);
    expect(doute.devis()).toHaveLength(1);
  });

  it("un refus ou un « plus tard », sauf relecture confirmée", async () => {
    const b = base(tables());
    gmail.fil.mockResolvedValue({ subject: "", messages: [msg("Merci mais cela ne nous intéresse pas.")] });
    expect((await lancer(b.sb, DEAL)).text).toMatch(/ressemble à un non/);
    gmail.fil.mockResolvedValue({ subject: "", messages: [msg("Pas pour le moment, revenez vers nous en mars.")] });
    expect((await lancer(b.sb, DEAL)).text).toMatch(/plus tard/);
    rien(b);
    expect((await lancer(b.sb, { ...DEAL, confirme: true })).isError).toBeFalsy();
    expect(b.devis()).toHaveLength(1);
  });

  it("un répondeur, ou un fil où la marque n'a rien écrit", async () => {
    const b = base(tables());
    gmail.fil.mockResolvedValue({ subject: "", messages: [msg("Absente", { auto: true })] });
    expect((await lancer(b.sb, DEAL)).text).toMatch(/automatique/);
    gmail.fil.mockResolvedValue({ subject: "", messages: [msg("Nos tarifs", { sent: true }), msg("Nos tarifs", { from: "gianni@agence.test" })] });
    expect((await lancer(b.sb, DEAL)).text).toMatch(/Aucune réponse de la marque/);
    rien(b);
  });

  it("une réponse pas claire : Alfred juge, le serveur ne bloque pas", async () => {
    const b = base(tables());
    gmail.fil.mockResolvedValue({ subject: "", messages: [msg("J'ajoute Agathe dans la boucle.")] });
    expect((await lancer(b.sb, { marque: "Nova", createur: "Léa Exemple", fil: "f1" })).isError).toBeFalsy();
    expect(b.t.prospects[0].stage).toBe("Contact");
    expect(b.devis()).toHaveLength(0);
  });

  it("une collab déjà en cours avec eux", async () => {
    const b = base(tables({ collabs: [{ id: "c1", brand: "Nova", creator: "Léa Exemple", step: 5, status: "active" }] }));
    expect((await lancer(b.sb, DEAL)).text).toMatch(/déjà en cours \(étape 5\/11\)/);
    rien(b);
  });

  it("sans preuve, avec un prix dans les livrables, ou un créateur inconnu", async () => {
    const b = base(tables());
    expect((await lancer(b.sb, { marque: "Nova" })).text).toMatch(/D'où vient l'intérêt/);
    expect((await lancer(b.sb, { ...DEAL, livrables: "1 Reel à 800 €" })).text).toMatch(/Retire le prix/);
    expect((await lancer(b.sb, { ...DEAL, createur: "Inconnue" })).isError).toBe(true);
    rien(b);
  });

  it("Gmail en panne : le deal s'ouvre quand même, et c'est dit", async () => {
    const b = base(tables());
    gmail.fil.mockRejectedValue(new Error("503"));
    const r = await lancer(b.sb, DEAL);
    expect(r.isError).toBeFalsy();
    expect(r.text).toMatch(/Fil non relu/);
  });

  it("pas un deal : la réponse sort de la liste, rien n'est ouvert", async () => {
    const b = base(tables());
    expect((await lancer(b.sb, { marque: "Nova", fil: "f1", pas_un_deal: "démarchage" })).text).toMatch(/écartée/);
    expect(b.t["agent.journal"][0]).toMatchObject({ action: "deal_ecarte", detail: "Nova · démarchage · fil f1" });
    rien(b);
  });
});

it("reponses_a_transformer : la marque sans suite, puis plus rien une fois le deal ouvert", async () => {
  const recu = { id: "a1", direction: "in", source: "inbox-verifie", contact_email: "julie@nova.test", contact_name: "Julie", subject: "Re: Léa", snippet: "Quels sont vos tarifs ?", thread_id: "f1", box: "partnerships", created_at: new Date(Date.now() - 3_600_000).toISOString() };
  const b = base(tables({ email_activity: [recu] }));
  const lire = () => outil("reponses_a_transformer").run(b.sb, { founder: true } as never, {});
  expect((await lire()).text).toMatch(/Oubliées : intéressées, sans réponse de nous · 1\n- Nova · julie@nova\.test .*\[fil f1 · boîte partnerships\]/);
  await lancer(b.sb, DEAL);
  expect((await lire()).text).toMatch(/Rien en attente/);
});

describe("reponses_a_transformer : les vrais oublis seulement", () => {
  const hier = new Date(Date.now() - 86_400_000).toISOString();
  const loin = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  const recu = { id: "a1", direction: "in", source: "inbox-verifie", contact_email: "julie@nova.test", contact_name: "Julie", subject: "Re: Léa", snippet: "Quels sont vos tarifs ?", thread_id: "f1", box: "partnerships", created_at: hier };
  const lire = async (o: Tables = {}) => (await outil("reponses_a_transformer").run(base(tables({ email_activity: [recu], ...o })).sb, { founder: true } as never, {})).text;
  const nous = msg("Voici nos tarifs", { sent: true });

  it("on a répondu : plus un oubli, mais le deal manque au pipeline", async () => {
    gmail.fil.mockResolvedValue({ subject: "", messages: [msg("Vos tarifs ?"), nous] });
    const t = await lire();
    expect(t).not.toMatch(/Oubliées/);
    expect(t).toMatch(/le deal manque au pipeline.* · 1\n- Nova/);
  });
  it("on a répondu dans un autre fil : pareil, sans relire Gmail", async () => {
    gmail.fil.mockClear();
    const t = await lire({ email_activity: [recu, { id: "o1", direction: "out", contact_email: "julie@nova.test", created_at: new Date().toISOString() }] });
    expect(t).toMatch(/le deal manque au pipeline/);
    expect(gmail.fil).not.toHaveBeenCalled();
  });
  it("une visio ou une tâche datée : suivie, en une ligne", async () => {
    expect(await lire({ events: [{ id: "e1", deleted: false, type: "call", date: loin, title: "Visio Nova" }] })).toMatch(/Rien en attente[\s\S]*Nova \(visio le/);
    expect(await lire({ todos: [{ id: "t1", done: false, text: "Recontacter Nova en janvier", due: loin }] })).toMatch(/Rien en attente[\s\S]*Nova \(tâche du/);
  });
  it("sortie de la to-do et suivie par le Claude de Gianni : suivie aussi ; une tâche vraiment faite, non", async () => {
    const t = { id: "t1", done: true, text: "Recontacter Nova en janvier", due: loin };
    expect(await lire({ todos: [{ ...t, descr: "[SUIVI CLAUDE] Pas encore faite : Claude la reprend à son échéance." }] })).toMatch(/Rien en attente[\s\S]*Nova \(tâche du/);
    expect(await lire({ todos: [{ ...t, descr: "[SUIVI TERMINÉ] Recontactée." }] })).toMatch(/Oubliées/);
  });
  it("la tâche créée seule à chaque réponse ne compte pas, ni Gmail en panne", async () => {
    gmail.fil.mockRejectedValue(new Error("503"));
    expect(await lire({ todos: [{ id: "t1", done: false, text: "Visio : Nova", due: loin }] })).toMatch(/Oubliées/);
  });
});
