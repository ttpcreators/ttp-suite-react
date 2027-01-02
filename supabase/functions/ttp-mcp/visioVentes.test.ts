import { describe, expect, it, vi } from "vitest";

vi.stubGlobal("Deno", { env: { get: (k: string) => (k === "AGENCY_MAIL_DOMAIN" ? "agence.test" : undefined) } });
const { outilsVisio } = await import("./visio.ts");
const { apresAccord, negosPerdues, prixDeLaCollab, VENTES_TOOLS } = await import("./ventes.ts");

type L = Record<string, unknown>;
/** `.or()` de PostgREST : « colonne.eq.valeur » et « colonne.ilike."%bout%" », séparés par des virgules. */
const ou = (regle: string) => (l: L) => regle.split(",").some((r) => {
  const [, c, op, v] = r.match(/^(\w+)\.(eq|ilike)\.(.*)$/)!;
  return op === "eq" ? String(l[c]) === v : String(l[c] ?? "").toLowerCase().includes(JSON.parse(v).slice(1, -1).toLowerCase());
});
/** Une petite base en mémoire : lire, filtrer, insérer, modifier. `panne` : la table qui ne répond pas. */
function base(t: Record<string, L[]>, panne = "") {
  let n = 0;
  const blob: L = {};
  const table = (nom: string) => {
    t[nom] ??= [];
    const f: ((l: L) => boolean)[] = [];
    let patch: L | null = null;
    let neuve: L | null = null;
    const faire = () => {
      if (nom === panne) return { data: null, error: { message: "panne" } };
      const r = neuve ? [neuve] : t[nom].filter((l) => f.every((g) => g(l)));
      if (patch) r.forEach((l) => Object.assign(l, patch));
      return { data: r, error: null };
    };
    const q: Record<string, unknown> = {};
    for (const m of ["select", "order", "limit", "range"]) q[m] = () => q;
    const cmp = (g: (a: string, b: string) => boolean) => (c: string, v: string) => (f.push((l) => g(String(l[c] ?? ""), v)), q);
    Object.assign(q, {
      eq: (c: string, v: unknown) => (f.push((l) => l[c] === v), q),
      in: (c: string, v: unknown[]) => (f.push((l) => v.includes(l[c])), q),
      or: (r: string) => (f.push(ou(r)), q),
      gte: cmp((a, b) => a >= b), lte: cmp((a, b) => a <= b),
      ilike: cmp((a, b) => { const m = b.replace(/\\/g, "").toLowerCase(); return m.startsWith("%") ? a.toLowerCase().includes(m.slice(1, -1)) : a.toLowerCase() === m; }),
      update: (p: L) => ((patch = p), q),
      insert: (l: L) => { neuve = { id: `${nom}-${++n}`, cree_le: new Date().toISOString(), ...l }; if (nom !== panne) t[nom].push(neuve); return q; },
      upsert: (l: L) => { t[nom] = [...t[nom].filter((x) => x.id !== l.id), l]; neuve = l; return q; },
      maybeSingle: async () => { const r = faire(); return { data: r.data?.[0] ?? null, error: r.error }; },
      then: (g: (r: unknown) => unknown) => Promise.resolve(faire()).then(g),
    });
    return q;
  };
  const sb = { from: table, schema: () => ({ from: (x: string) => table(`agent.${x}`) }), rpc: async (_n: string, a: { p_key: string; p_set: L }) => { blob[a.p_key] = { ...(blob[a.p_key] as L), ...a.p_set }; return { error: null }; } };
  return { sb: sb as never, t, blob };
}
const jour = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const il_y_a = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

describe("noter_visio", () => {
  const ID = "00000000-0000-4000-8000-000000000001";
  const rdv = { id: ID, date: jour(-2), time: "15:00", title: "Visio Nova", type: "call", deleted: false, description: "julie@nova.test" };
  const faux = (nom: string) => ({ name: nom, title: "", description: "", inputSchema: {}, run: vi.fn(async () => ({ text: "ok" })) });
  const monter = (t: Record<string, L[]> = {}, panne = "") => {
    const tache = faux("creer_tache");
    const echange = faux("noter_echange_contact");
    const b = base({ events: [{ ...rdv }], contacts: [{ id: "k1", brand: "Nova", person: "Julie", email: "julie@nova.test", tag: "Marque" }], prospects: [{ id: "p1", brand: "Nova", creator: "LÉA EXEMPLE", stage: "Contact" }], ...t }, panne);
    const [liste, noter] = outilsVisio(tache as never, echange as never);
    const ctx = { founder: true } as never;
    return { ...b, tache, echange, lister: () => liste.run(b.sb, ctx, {}), noter: (a: L) => noter.run(b.sb, ctx, { rdv: ID, ...a }), noterPar: (qui: L, a: L) => noter.run(b.sb, qui as never, { rdv: ID, ...a }) };
  };

  it("la visio est listée avec son contexte, puis sort de la liste une fois notée", async () => {
    const m = monter();
    expect((await m.lister()).text).toMatch(new RegExp(`15:00 · Visio Nova · contact : Nova \\(Julie\\), Marque \\[contact k1\\] · pipeline : Nova × .*Contact.*\\[rdv ${ID}\\]`));
    const r = await m.noter({ resultat: "a_suivre", resume: "Budget 2027 en janvier.", marque: "Nova", suite: "Rappeler Nova", date: jour(9), contact: "k1" });
    expect(r.isError).toBeFalsy();
    expect(m.tache.run).toHaveBeenCalledWith(m.sb, expect.anything(), expect.objectContaining({ titre: "Rappeler Nova", echeance: jour(9), visible_createur: false }));
    expect(m.echange.run).toHaveBeenCalledOnce();
    expect((await m.lister()).text).toMatch(/Rien en attente/);
  });
  it("un deal : l'étape suivante est dite, et il revient tant qu'il n'est pas ouvert", async () => {
    const m = monter();
    expect((await m.noter({ resultat: "deal", resume: "Ils veulent 2 Reels.", marque: "Nova" })).text).toMatch(/ouvrir_deal.*visio du/);
    expect(m.tache.run).not.toHaveBeenCalled();
    expect((await m.lister()).text).toMatch(/deal pas ouvert · 1/);
    m.t["agent.journal"].push({ action: "deal_ouvert", detail: "Nova · Contact · fil f1", cree_le: new Date().toISOString() });
    expect((await m.lister()).text).toMatch(/Rien en attente/);
  });
  it("ce qui s'est dit va dans la page Appels, plus au journal, ni sur la fiche, ni dans la tâche", async () => {
    const m = monter({ appels_lecteurs: [{ user_id: "u1" }], appels_resumes: [], creators: [] });
    const dit = (userId: string) => m.noterPar({ founder: true, userId, nomAgent: null }, { resultat: "a_suivre", resume: "ZZZ secret", marque: "Nova", suite: "Rappeler Nova", date: jour(9), contact: "k1" });
    await dit("u1");
    expect(m.t.appels_resumes).toEqual([expect.objectContaining({ id: ID, contact: "Nova", resume: "ZZZ secret" })]);
    expect(JSON.stringify([m.t["agent.journal"], m.tache.run.mock.calls.map((c) => (c as unknown[])[2]), m.echange.run.mock.calls.map((c) => (c as unknown[])[2])])).not.toContain("secret");
    // Le même rendez-vous, déjà enregistré par Duo Calls App : pas de second compte rendu.
    m.t.appels_resumes = [{ id: "duo", jour: rdv.date, heure: "15:04" }];
    await dit("u1");
    expect(m.t.appels_resumes).toHaveLength(1);
    // Un compte hors de la liste garde son fonctionnement, et n'écrit pas dans les appels.
    m.t.appels_resumes = [];
    await dit("u3");
    expect(m.t.appels_resumes).toEqual([]);
  });
  it("l'appel de quelqu'un d'autre à la suite ne prend pas sa place, et un compte rendu complet n'est pas remplacé", async () => {
    const m = monter({ appels_lecteurs: [{ user_id: "u1" }], creators: [], appels_resumes: [{ id: "k", jour: rdv.date, heure: "15:31", contact: "Kora" }] });
    m.t.events.push({ id: "e2", date: rdv.date, time: "15:30", title: "Visio Kora", type: "call", deleted: false });
    const dit = (a: L = {}) => m.noterPar({ founder: true, userId: "u1", nomAgent: null }, { resultat: "non", resume: "ZZZ secret", marque: "Nova", ...a });
    expect((await dit()).text).toMatch(/rangé dans la page Appels/);
    expect(m.t.appels_resumes.map((x) => x.contact)).toEqual(["Kora", "Nova"]);
    Object.assign(m.t.appels_resumes[1], { resume: "Le long compte rendu.", decide: [{ texte: "x" }] });
    expect((await dit({ resume: "ZZZ autre" })).text).toMatch(new RegExp(`complet est déjà[^\n]*${ID}`));
    expect(m.t.appels_resumes[1].resume).toBe("Le long compte rendu.");
  });
  it("un candidat, un prestataire ou un point entre nous : ses mots vont aussi dans la page Appels, nulle part ailleurs", async () => {
    for (const [a, attendu] of [
      [{ resultat: "recrutement", personne: "ZZZ Maé" }, { contact: "ZZZ Maé", type: "createur" }],
      [{ resultat: "recrutement" }, { contact: "Visio Nova", type: "createur" }],
      [{ resultat: "a_suivre", suite: "Rappeler", date: jour(3), contact: "k1" }, { contact: "Visio Nova", type: "marque", marque: null }],
      [{ resultat: "interne" }, { contact: "Visio Nova", type: "interne" }],
    ] as [L, L][]) {
      const m = monter({ appels_lecteurs: [{ user_id: "u1" }], appels_resumes: [], creators: [] });
      const r = await m.noterPar({ founder: true, userId: "u1", nomAgent: null }, { resume: "ZZZ secret", ...a });
      expect(r.isError, JSON.stringify(a)).toBeFalsy();
      expect(m.t.appels_resumes).toEqual([expect.objectContaining({ id: ID, resume: "ZZZ secret", ...attendu })]);
      expect(JSON.stringify([m.t["agent.journal"], m.tache.run.mock.calls.map((c) => (c as unknown[])[2]), m.echange.run.mock.calls.map((c) => (c as unknown[])[2])])).not.toContain("secret");
    }
  });
  it("la page Appels ne répond pas : rien n'est écrit, nulle part, et l'outil le dit", async () => {
    for (const panne of ["appels_lecteurs", "appels_resumes"]) {
      const m = monter({ appels_lecteurs: [{ user_id: "u1" }], appels_resumes: [], creators: [{ id: "c1", name: "LÉA EXEMPLE" }] }, panne);
      const r = await m.noterPar({ founder: true, userId: "u1", nomAgent: null }, { resultat: "point_createur", createur: "Léa", resume: "ZZZ secret", suite: "x", date: jour(3), contact: "k1" });
      expect([r.isError, r.text]).toEqual([true, expect.stringMatching(/Rien n'est noté/)]);
      expect([m.t["agent.journal"] ?? [], m.tache.run.mock.calls, m.echange.run.mock.calls, m.blob]).toEqual([[], [], [], {}]);
    }
    // Pas eu lieu : rien ne s'est dit, la raison se note comme avant.
    const m = monter({ appels_lecteurs: [{ user_id: "u1" }] }, "appels_resumes");
    await m.noterPar({ founder: true, userId: "u1", nomAgent: null }, { resultat: "pas_eu_lieu", resume: "Elle propose jeudi." });
    expect(m.t["agent.journal"][0].detail).toContain("Elle propose jeudi.");
  });
  it("un point avec un créateur : sa date et le prochain chez lui, une seule ligne, sans rien de ce qui s'est dit", async () => {
    const m = monter({ creators: [{ id: "c1", name: "LÉA EXEMPLE" }, { id: "c2", name: "ZOÉ TEST" }], appels_lecteurs: [{ user_id: "u1" }], appels_resumes: [] });
    expect((await m.noter({ resultat: "point_createur", resume: "x", createur: "Inconnue" })).isError).toBe(true);
    const marc = (a: L) => m.noterPar({ founder: true, userId: "u1", nomAgent: null }, { resultat: "point_createur", createur: "Léa", ...a });
    await marc({ resume: "ZZZ secret", suite: "Envoyer le brief", date: jour(4), prochain_point: jour(20) });
    // Le journal est relu dans la ligne de l'app, comme en vrai.
    m.t.module_rows = [{ module: "__app_state__", a: JSON.stringify(m.blob) }];
    const r = await marc({ resume: "ZZZ secret, plus de tournage avant." });
    expect(r.text).toMatch(/Point noté chez Léa Exemple, le prochain le[\s\S]*memoire_createur/);
    expect(m.t.appels_resumes).toEqual([expect.objectContaining({ id: ID, type: "createur", contact: "LÉA EXEMPLE", creator_id: "c1", resume: "ZZZ secret, plus de tournage avant." })]);
    expect((m.blob.creatorJournal as Record<string, L[]>)["léa exemple"]).toEqual([{ id: `rdv-${ID}`, date: jour(-2), type: "reunion", resume: "Point fait.", decisions: "", actions: expect.stringContaining("Envoyer le brief"), prochainPoint: jour(20) }]);
  });
  it("rien n'est deviné : sans résumé, sans date, sans marque ou pour une visio à venir, c'est refusé", async () => {
    const m = monter();
    for (const a of [{ resultat: "non" }, { resultat: "a_suivre", resume: "x", suite: "y" }, { resultat: "deal", resume: "x" }, { resultat: "bof", resume: "x" }, { resultat: "a_suivre", resume: "x", suite: "y", date: jour(-3) }]) expect((await m.noter(a)).isError).toBe(true);
    expect((await monter({ events: [{ ...rdv, date: jour(2) }] }).noter({ resultat: "pas_eu_lieu" })).text).toMatch(/pas encore eu lieu/);
    expect(m.t["agent.journal"] ?? []).toHaveLength(0);
    expect((await m.noter({ resultat: "pas_eu_lieu" })).text).toMatch(/recaler/);
  });
});

describe("les prix et le pipeline se tiennent à jour", () => {
  const nego = (o: L = {}) => ({ id: "n1", marque: "Nova", createur: "Léa Exemple", issue: "en_cours", prix_demande: 900, livrables: "1 Reel", collab_id: null, cree_le: il_y_a(10), maj_le: il_y_a(10), ...o });
  const collab = (o: L = {}) => ({ id: "c1", brand: "NOVA", creator: "LÉA EXEMPLE", cachet: "690 € HT", status: "active", created_at: il_y_a(3), ...o });
  const ligne = (o: L = {}) => ({ id: "p1", brand: "Muette", creator: "Léa Exemple", stage: "Contact", value: "0", created_at: il_y_a(60), updated_at: il_y_a(60), collab_id: null, sort_order: 4, ...o });
  const ranger = (sb: never) => VENTES_TOOLS[0].run(sb, {} as never, {});

  it("un accord ferme la négo au prix du cachet, une fois ; un cachet corrigé suit ; un deal perdu ferme aussi", async () => {
    const b = base({ "agent.negociations": [nego()], collabs: [collab()] });
    expect(await apresAccord(b.sb, "c1")).toMatch(/négo gagnée à 690 € HT \(900 € demandés\)/);
    expect(b.t["agent.negociations"][0]).toMatchObject({ issue: "gagnee", prix_obtenu: 690, collab_id: "c1" });
    expect(await apresAccord(b.sb, "c1")).toBe("");
    expect(await prixDeLaCollab(b.sb, "c1", "750 € HT")).toMatch(/750/);
    const p = base({ "agent.negociations": [nego(), nego({ id: "n2", createur: "Zoé" })] });
    expect(await negosPerdues(p.sb, "Nova", "LÉA EXEMPLE", "Prix")).toBe(1);
    expect(p.t["agent.negociations"].map((n) => n.issue)).toEqual(["perdue", "en_cours"]);
  });
  it("le passage range tout, puis n'a plus rien à dire", async () => {
    const b = base({ "agent.negociations": [nego(), nego({ id: "n2", marque: "Lune", prix_demande: 500 })], collabs: [collab()], prospects: [ligne()] });
    const r = await ranger(b.sb);
    expect(r.text).toMatch(/négo gagnée à 690/);
    expect(b.t.prospects.find((p) => p.brand === "Lune")).toMatchObject({ stage: "Négociation", value: "500 € HT", deliverables: "1 Reel", creator: "Léa Exemple", sort_order: 5 });
    expect(b.t.prospects[0].stage).toBe("Perdu");
    expect(b.blob.prospectPerte).toEqual({ p1: "Pas de réponse" });
    expect((await ranger(b.sb)).text).toMatch(/déjà à jour/);
  });
  it("un signe de vie garde la ligne : mail, échange, tâche ou rendez-vous ; une lecture en panne aussi", async () => {
    const signes: Record<string, L[]>[] = [
      { email_activity: [{ id: "m", contact_email: "a@muette.test", subject: "", created_at: il_y_a(5) }] },
      { contacts: [{ id: "k", brand: "Muette", email: "x@y.test", last_contacted: il_y_a(5) }] },
      { todos: [{ id: "t", done: false, text: "Relancer Muette" }] },
      { todos: [{ id: "t", done: true, text: "Relancer Muette", descr: "[SUIVI CLAUDE] Pas encore faite." }] },
      { events: [{ id: "e", deleted: false, date: jour(3), title: "Visio Muette" }] },
    ];
    for (const s of signes) {
      const b = base({ prospects: [ligne()], ...s });
      expect((await ranger(b.sb)).text).toMatch(/déjà à jour/);
      expect(b.t.prospects[0].stage).toBe("Contact");
    }
    // Une tâche vraiment faite n'est pas un signe de vie.
    const faite = base({ prospects: [ligne()], todos: [{ id: "t", done: true, text: "Relancer Muette", descr: "[SUIVI TERMINÉ]" }] });
    await ranger(faite.sb);
    expect(faite.t.prospects[0].stage).toBe("Perdu");
    for (const p of ["email_activity", "contacts", "todos"]) {
      const b = base({ prospects: [ligne()] }, p);
      await ranger(b.sb);
      expect(b.t.prospects[0].stage).toBe("Contact");
    }
    expect((await ranger(base({ prospects: [ligne()] }, "collabs").sb)).isError).toBe(true);
  });
});
