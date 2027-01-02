import { describe, expect, it } from "vitest";
import { ligneJournal } from "../_shared/mcpJournal.ts";
import { appelDejaLa, appelDuRdv, appelsAvec, appelsDeLaMarque, chercherAppels, compteActions, compteRendu, lireAppel, lireTexteRecu, OUTILS_APPELS, parolesDe, personnesDesAppels, quiEstCe, raconteUnAppel } from "../_shared/appels.ts";
import { TABLES } from "../_shared/mcpAdmin.ts";
import { APPELS_TOOLS } from "./appels.ts";

type L = Record<string, unknown>;
const ID = "aaaaaaaa-0000-4000-8000-000000000001";
const RDV = "eeeeeeee-0000-4000-8000-000000000001";
const MARC = { userId: "u-marc", founder: true, agent: true, nomAgent: null };
const T1 = "11111111-0000-4000-8000-000000000001", T2 = "22222222-0000-4000-8000-000000000002", C1 = "33333333-0000-4000-8000-000000000003";
const M1 = "44444444-0000-4000-8000-000000000004", I1 = "55555555-0000-4000-8000-000000000005";
const appel = { id: ID.toUpperCase(), contact: "ZZZ Nova", type: "marque", date: "2026-12-30", heure: "14:00", duree_min: 10, resume: "ZZZ garde la date de mars.", decide: [{ a: "02:10", texte: "La date" }], promesses: [{ a: "12:40", qui: "Marc", quoi: "Le brief", pour: "lundi", suite: T1 }], actions: [{ quoi: "tache_creee", id: T1 }], marque: "ZZZ Nova" };

function base(panne?: string) {
  const t: Record<string, L[]> = {
    appels_lecteurs: [{ user_id: "u-marc" }, { user_id: "u-gianni" }], appels_resumes: [], journal: [],
    creators: [{ id: "c1", name: "ZZZ ORION" }], contacts: [{ id: "k1", brand: "ZZZ Nova" }], events: [{ id: RDV, date: "2026-12-30", time: "14:00", title: "Visio ZZZ Nova", type: "call", deleted: false }],
    appels_textes: [], creator_pool: [], athlete_pool: [], module_rows: [],
    todos: [{ id: T1, due: "2027-01-04", done: false, visible_createur: false }, { id: T2, due: null, done: false, visible_createur: false }], actions: [{ id: C1 }], memoire_createurs: [{ id: M1 }], ideas: [{ id: I1 }],
  };
  const from = (nom: string) => {
    const f: ((l: L) => boolean)[] = [];
    let neuve: L | null = null, un = false, effacer = false, max = Infinity;
    const q: L = {};
    for (const m of ["select", "order", "range"]) q[m] = () => q;
    Object.assign(q, {
      limit: (n: number) => ((max = n), q), eq: (c: string, v: unknown) => (f.push((l) => l[c] === v), q), in: (c: string, v: unknown[]) => (f.push((l) => v.includes(l[c])), q),
      ilike: (c: string, v: string) => (f.push((l) => String(l[c] ?? "").toLowerCase() === v.replace(/\\/g, "").toLowerCase()), q),
      insert: (l: L) => ((neuve = l), q), upsert: (l: L) => ((t[nom] = t[nom].filter((x) => x.id !== l.id)), (neuve = l), q), delete: () => ((effacer = true), q), maybeSingle: () => ((un = true), q),
      then: (g: (r: unknown) => unknown, k?: (e: unknown) => unknown) => {
        if (panne && nom.startsWith("appels")) return Promise.resolve({ data: null, error: { code: panne } }).then(g, k);
        if (neuve) t[nom].push(neuve);
        const r = t[nom].filter((l) => f.every((x) => x(l))).slice(0, max);
        if (effacer) t[nom] = t[nom].filter((l) => !r.includes(l));
        return Promise.resolve({ data: un ? (r[0] ?? null) : r, error: null }).then(g, k);
      },
    });
    return q;
  };
  const rpc = async (nom: string, a: L) => {
    if (nom === "chercher_appels") return { data: t.appels_textes.map((x) => ({ id: x.id, extraits: x.extraits })), error: null };
    const etat = JSON.parse(String(t.module_rows[0]?.a ?? "{}"));
    t.module_rows = [{ module: "__app_state__", a: JSON.stringify({ ...etat, [String(a.p_key)]: { ...etat[String(a.p_key)], ...(a.p_set as L) } }) }];
    return { data: null, error: null };
  };
  /** Le journal d'accompagnement d'un créateur, tel que l'équipe le lit. */
  const suivi = (nom: string): L[] => JSON.parse(String(t.module_rows[0]?.a ?? "{}")).creatorJournal?.[nom] ?? [];
  return { t, suivi, lance: (nom: string, a: L = {}, ctx: L = MARC) => APPELS_TOOLS.find((x) => x.name === nom)!.run({ from, schema: () => ({ from }), rpc } as never, ctx as never, a) };
}

describe("les appels de Marc (connecteur)", () => {
  it("fermés au troisième fondateur, à un membre et au second agent ; ouverts à Gianni", async () => {
    const b = base();
    await b.lance("deposer_appel", appel);
    for (const ctx of [{ ...MARC, userId: "u-trois" }, { ...MARC, founder: false }, { ...MARC, nomAgent: "ZZZ Muse" }]) {
      expect(APPELS_TOOLS.map((x) => x.name).sort()).toEqual([...OUTILS_APPELS].sort());
      for (const [nom, a] of [["lire_appels", { mots: "mars" }], ["lire_texte_appel", { id: ID }], ["personne_appel", { nom: "ZZZ", type: "marque", date: "2026-12-30" }], ["deposer_appel", appel], ["retirer_appel", { id: ID }]] as const) {
        const r = await b.lance(nom, a, ctx);
        expect([r.isError, r.text]).toEqual([true, "Les appels sont réservés à Marc et Gianni."]);
      }
    }
    expect(b.t.appels_resumes).toHaveLength(1);
    expect((await b.lance("lire_appels", { nom: "nova" }, { userId: "u-gianni", founder: true, agent: false })).text).toContain("Décidé :\n- La date (2:10)");
  });
  it("dépose, remplace sans doublon, relie la fiche, et n'écrit rien de l'appel au journal", async () => {
    const b = base();
    await b.lance("deposer_appel", { ...appel, fiche: "ZZZ Nova", rdv: RDV, resultat: "a_suivre" });
    await b.lance("deposer_appel", { ...appel, resume: "ZZZ change d'avis.", fiche: "ZZZ Nova" });
    expect(b.t.appels_resumes).toHaveLength(1);
    expect(b.t.appels_resumes[0]).toMatchObject({ id: ID, resume: "ZZZ change d'avis.", contact_id: "k1", creator_id: null });
    expect(b.t.journal.map((l) => l.action).filter((x) => x === "Appel traité")).toHaveLength(1);
    expect(JSON.stringify(b.t.journal)).not.toMatch(/mars|brief|La date/);
    expect(b.t.journal).toHaveLength(2);
  });
  it("relie un créateur du roster, jamais un nom inconnu", async () => {
    const b = base();
    await b.lance("deposer_appel", { ...appel, type: "createur", contact: "ZZZ Orion", marque: "" });
    expect(b.t.appels_resumes[0].creator_id).toBe("c1");
    expect(b.t.appels_resumes[0].contact).toBe("ZZZ ORION");
    expect((await b.lance("deposer_appel", { ...appel, type: "createur", contact: "ZZZ Inconnu" })).text).toContain("Demande à Marc");
    expect((await b.lance("deposer_appel", { ...appel, type: "createur", createur: "ZZZ Inconnu" })).text).toContain("Pas relié");
    expect(b.t.appels_resumes[0].creator_id).toBeNull();
  });
  it("un appel avec un créateur compte comme un point avec lui : la date et la suivante, jamais ce qui s'est dit", async () => {
    const b = base();
    b.t.creators.push({ id: "c2", name: "ZZZ VEGA" });
    const lui = { ...appel, type: "createur", contact: "ZZZ Orion", marque: "" };
    expect((await b.lance("deposer_appel", { ...lui, prochain_point: "2099-01-05" })).text).toContain("Point noté chez lui, le prochain le 05/01");
    expect(b.suivi("zzz orion")).toEqual([{ id: `appel-${ID}`, date: "2026-12-30", type: "reunion", resume: "Point fait.", decisions: "", actions: "", prochainPoint: "2099-01-05" }]);
    // Complété plus tard, avec son rendez-vous : toujours une seule ligne, et la date donnée reste.
    await b.lance("deposer_appel", { ...lui, rdv: RDV, resultat: "point_createur" });
    expect(b.suivi("zzz orion")).toHaveLength(1);
    expect(b.suivi("zzz orion")[0].prochainPoint).toBe("2099-01-05");
    // Le nom est corrigé : le point change de créateur. Devenu interne ou avec une marque : il n'est plus chez personne.
    await b.lance("deposer_appel", { ...lui, contact: "ZZZ Vega" });
    expect([b.suivi("zzz orion").length, b.suivi("zzz vega").length]).toEqual([0, 1]);
    await b.lance("deposer_appel", { ...appel, type: "interne" });
    expect(b.suivi("zzz vega")).toEqual([]);
    expect((await b.lance("deposer_appel", { ...lui, prochain_point: "bientôt" })).isError).toBe(true);
  });
  it("un appel que Duo n'a pas enregistré : rangé une fois, à son rendez-vous ou à son heure, et jamais en double", async () => {
    const b = base();
    const { id: _, ...raconte } = { ...appel, rdv: RDV, resultat: "a_suivre" };
    expect((await b.lance("deposer_appel", { ...raconte, heure: "" })).text).toContain(`\`id\` ${RDV}`);
    expect(b.t.appels_resumes[0]).toMatchObject({ id: RDV, heure: "14:00" });
    expect((await b.lance("deposer_appel", { ...raconte, rdv: "x" })).text).toContain("pas un rendez-vous de ce jour là");
    expect((await b.lance("deposer_appel", { ...raconte, rdv: "", heure: "" })).text).toContain("donne `heure`");
    // Hors Planning : deux fois les mêmes mots, un seul compte rendu ; une autre personne à la même heure passe.
    for (let i = 0; i < 2; i++) await b.lance("deposer_appel", { ...raconte, rdv: "", contact: "ZZZ Lyra", marque: "ZZZ Lyra", heure: "16:10" });
    expect(b.t.appels_resumes).toHaveLength(2);
    const r = await b.lance("deposer_appel", { ...raconte, rdv: "", contact: "Lyra", heure: "16:40" });
    expect([r.isError, r.text]).toEqual([true, expect.stringContaining(`[appel ${b.t.appels_resumes[1].id}]`)]);
    // Duo l'a enregistré de son côté, à deux minutes près : c'est le même.
    b.t.appels_resumes = [{ id: ID, contact: "ZZZ Nova", jour: "2026-12-30", heure: "14:02" }];
    expect((await b.lance("deposer_appel", raconte)).text).toContain(`[appel ${ID}]`);
    expect(appelDejaLa([{ id: "a", contact: "Léa", heure: "09:00" }], { id: "b", heure: "15:00", contact: "Léa" })).toBe("");
  });
  it("des appels qui s'enchaînent : celui du rendez-vous par son nom, sinon le plus proche, jamais celui d'un autre", () => {
    const nova = { heure: "10:00", noms: ["Visio Nova"] }, kora = { heure: "10:30", noms: ["Point avec Kora"] };
    const q = (duJour: L[], heure = "10:00", noms: unknown[] = ["Visio Nova"], autres = [kora]) => appelDuRdv(duJour, { id: "r1", heure, noms }, autres);
    // Kora a été enregistré, Nova non : le compte rendu de Nova n'est pas « déjà là ».
    expect(q([{ id: "k", contact: "Kora", heure: "10:31" }])).toBeNull();
    expect(q([{ id: "k", contact: "Sami", heure: "10:31" }])).toBeNull();
    expect(q([{ id: "k", contact: "Kora", heure: "10:31" }, { id: "n", contact: "Julie", marque: "Nova", heure: "10:12" }])).toEqual({ id: "n", sur: true });
    expect(q([{ id: "k", contact: "Kora", heure: "10:31" }], "10:30", kora.noms, [nova])).toEqual({ id: "k", sur: true });
    // Un prénom que l'agenda ne dit pas : le même appel s'il a commencé à l'heure, un doute s'il a commencé bien après.
    expect(q([{ id: "j", contact: "Julie", heure: "10:04" }], "10:00", ["Visio Nova"], [])).toEqual({ id: "j", sur: true });
    expect(q([{ id: "j", contact: "Léa", heure: "10:40" }], "10:00", ["Visio Nova"], [])).toEqual({ id: "j", sur: false });
    // Commencé en retard sous le bon nom, ou l'invitation Google en double à la même heure : le même.
    expect(q([{ id: "n", contact: "Nova", heure: "10:40" }])).toEqual({ id: "n", sur: true });
    expect(q([{ id: "n", contact: "Nova", heure: "10:02" }], "10:00", ["Call"], [{ heure: "10:00", noms: ["Visio Nova"] }])).toEqual({ id: "n", sur: true });
    // « Visio avec Marc » et « Call Marc » : ces mots là ne nomment personne.
    expect(q([{ id: "m", contact: "Visio Marc", heure: "10:50" }], "10:00", ["Visio avec Marc"], [])).toEqual({ id: "m", sur: false });
  });
  it("range un appel interne, relié à aucune fiche, même si le nom en désigne une", async () => {
    const b = base();
    const r = await b.lance("deposer_appel", { ...appel, type: "interne", contact: "ZZZ Orion", createur: "ZZZ Orion", fiche: "ZZZ Nova" });
    expect([r.isError, r.text]).toEqual([undefined, expect.not.stringMatching(/relié|Demande à Marc/i)]);
    expect(b.t.appels_resumes[0]).toMatchObject({ type: "interne", contact: "ZZZ Orion", creator_id: null, contact_id: null });
    const a = lireAppel(b.t.appels_resumes[0]);
    expect(a.type).toBe("interne");
    expect(compteRendu(a)).toContain("ZZZ Orion (interne)");
    expect(appelsDeLaMarque([a], "ZZZ Nova", ["k1"])).toEqual([]);
  });
  it("refuse un appel pas nommé, futur ou sans résumé", async () => {
    const b = base();
    for (const mauvais of [{ contact: "" }, { type: "" }, { date: "2099-01-01" }, { resume: " " }, { id: "x" }, { heure: "25:00" }]) expect((await b.lance("deposer_appel", { ...appel, ...mauvais })).isError, JSON.stringify(mauvais)).toBe(true);
    expect(b.t.appels_resumes).toHaveLength(0);
  });
  it("une promesse sans suite, une action inventée, sans échéance ou visible du créateur : l'appel n'est pas terminé", async () => {
    const b = base();
    const p = (suite?: string) => [{ qui: "ZZZ", quoi: "Ses dates", pour: "", ...(suite ? { suite } : {}) }];
    const refuse = async (x: L, dit: string) => { const r = await b.lance("deposer_appel", { ...appel, ...x }); expect([r.isError, r.text]).toEqual([true, expect.stringContaining(dit)]); };
    await refuse({ promesses: p() }, "Appel pas terminé : 1 promesse");
    await refuse({ promesses: p(T2) }, "Appel pas terminé");
    await refuse({ promesses: p("a_verifier") }, "Appel pas terminé");
    await refuse({ actions: [{ quoi: "tache_creee", id: "T1" }] }, "Action illisible");
    await refuse({ actions: [{ quoi: "tache_creee", id: T1 }, { quoi: "carte", id: RDV }] }, "Rien n'existe");
    await refuse({ actions: [{ quoi: "tache_creee", id: T1 }, { quoi: "tache_creee", id: T2 }] }, "pas d'échéance");
    await refuse({ actions: [{ quoi: "tache_creee", id: T1 }, { quoi: "tache_cochee", id: T2 }] }, "n'est pas cochée");
    b.t.todos[0].visible_createur = true;
    await refuse({}, "visible par le créateur");
    expect(b.t.appels_resumes).toHaveLength(0);
    b.t.todos[0].visible_createur = false;
    const r = await b.lance("deposer_appel", { ...appel, promesses: [...appel.promesses, ...p("a_verifier")], a_verifier: [{ a: "18:05", texte: "Quel jour ?" }], actions: [...appel.actions, { quoi: "rendez_vous", id: RDV }, { quoi: "carte", id: C1 }], pistes: [{ marque: "ZZZ Vega", de: "createur" }, { marque: "ZZZ Lyra", de: "marc" }] });
    expect(r.text).toContain("Compte pour Marc : 1 tâche créée · 1 rendez-vous posé · 1 carte à valider.");
    expect(r.text).toContain(`view=appels&item=${ID}`);
    expect((await b.lance("lire_appels")).text).toMatch(/ZZZ Vega \(voulue par le créateur\)\n- ZZZ Lyra \(suggérée par Marc\)/);
    expect(compteActions([])).toBe("aucune action");
  });
  it("cherche dans les textes, lit le texte avec ce qui manque, et dit quand ce n'est pas dans l'appel", async () => {
    const b = base();
    await b.lance("deposer_appel", appel);
    b.t.appels_textes.push({ id: ID, texte: "[12:40] ZZZ Nova : le budget est validé", debrief: "ZZZ d'accord", manque: "la voix de ZZZ Nova manque à partir de 20:00", extraits: ["[12:40] ZZZ Nova : le budget est validé"] });
    expect((await b.lance("lire_appels", { nom: "nova", mots: "budget" })).text).toContain("> [12:40] ZZZ Nova : le budget");
    const t = (await b.lance("lire_texte_appel", { id: ID })).text;
    expect(t.indexOf("INCOMPLET")).toBeLessThan(t.indexOf("ZZZ d'accord"));
    expect(t.indexOf("ZZZ d'accord")).toBeLessThan(t.indexOf("[12:40]"));
    b.t.appels_textes = [];
    for (const x of [{ nom: "nova", mots: "salaire" }, { nom: "ZZZ Personne" }]) expect((await b.lance("lire_appels", x)).text).toContain("N'invente rien");
  });
  it("reconnaît la personne, et demande au moindre doute", async () => {
    const f = { createurs: [{ id: "1", nom: "Yoan Zzza" }, { id: "2", nom: "Yoan Zzzb" }, { id: "3", nom: "Léa Zzzc" }], scouting: [{ nom: "Lea Zzzd" }], contacts: [{ id: "k1", marque: "ZZZ Nova", personne: "Julie Zzz" }, { id: "k2", marque: "ZZZ Vega", personne: "Marie Zzz" }, { id: "k3", marque: "ZZZ Lyra", personne: "Marie Yyy" }], rdvs: [] as { id: string; titre: string }[] };
    expect(quiEstCe("Yoan", "createur", f)).toMatchObject({ sur: false, possibles: ["Yoan Zzza", "Yoan Zzzb"] });
    expect(quiEstCe("Yoan", "createur", { ...f, rdvs: [{ id: "r", titre: "Call TTP x Yoan Zzzb" }] })).toMatchObject({ sur: true, createur: { id: "2" }, rdv: { id: "r" } });
    expect(quiEstCe("yoan zzza", "createur", f)).toMatchObject({ sur: true, createur: { id: "1" } });
    expect(quiEstCe("Léa", "createur", f).sur).toBe(false); // une Lea est aussi au scouting
    expect(quiEstCe("Inconnu", "createur", f)).toMatchObject({ sur: false, possibles: [] });
    expect(quiEstCe("Julie", "marque", f)).toMatchObject({ sur: true, contact: { id: "k1" } });
    expect(quiEstCe("Marie", "marque", f).sur).toBe(false);
    expect(quiEstCe("Julie", "marque", { ...f, rdvs: [{ id: "r", titre: "Visio ZZZ Vega" }] }).sur).toBe(false);
    expect((await base().lance("personne_appel", { nom: "ZZZ Nova", type: "marque", date: "2026-12-30", heure: "14:05" })).text).toMatch(/SÛR : ZZZ Nova[\s\S]*rdv : eeeeeeee/);
    expect((await base().lance("personne_appel", { nom: "Personne", type: "createur", date: "2026-12-30" })).text).toContain("PAS SÛR");
  });
  it("le texte reçu de l'iMac, les paroles et le filtre par personne", () => {
    expect(lireTexteRecu({ id: ID.toUpperCase(), texte: " x ", debrief: "" })).toEqual({ id: ID, texte: "x", debrief: null, manque: null });
    for (const x of [{ id: ID }, { id: "x", texte: "a" }, { id: ID, texte: 3 }]) expect(lireTexteRecu(x)).toBeNull();
    expect(parolesDe("Appel : ZZZ\n\n[02:10] ZZZ Nova : à 14:00 : oui\n[1:02:03] Marc : ok")).toEqual([{ a: "2:10", qui: "ZZZ Nova", dit: "à 14:00 : oui" }, { a: "1:02:03", qui: "Marc", dit: "ok" }]);
    const l = ["ZZZ Léa", "ZZZ Nova", "zzz lea"].map((contact, i) => lireAppel({ id: `${i}`, contact, type: "marque", resume: "x" }));
    expect(personnesDesAppels(l)).toEqual([{ cle: "zzz lea", nom: "ZZZ Léa", nb: 2 }, { cle: "zzz nova", nom: "ZZZ Nova", nb: 1 }]);
    expect(appelsAvec(l, "zzz lea")).toHaveLength(2);
  });
  it("lire_donnees et les écritures libres ne connaissent pas ces tables", () => {
    expect(Object.keys(TABLES).filter((t) => t.startsWith("appels"))).toEqual([]);
  });
  it("le compte rendu se copie comme celui d'une réunion, sans partie vide", async () => {
    const b = base();
    const points = { presents: "Marc, Léa (ZZZ Nova)", a_savoir: [{ a: "21:00", texte: "Léa préfère les mails courts", suite: "ici" }], pas_tranche: [{ texte: "Les droits" }], ensuite: "Point avec Léa le mardi 12 janvier." };
    expect((await b.lance("deposer_appel", { ...appel, ...points })).text).toContain("1 point(s) sans moment");
    expect(compteRendu(lireAppel(b.t.appels_resumes[0]))).toBe([
      "COMPTE RENDU · ZZZ Nova (marque) · mercredi 30 décembre 2026, 14 h · 10 min\nPrésents : Marc, Léa (ZZZ Nova)",
      "L'ESSENTIEL\nZZZ garde la date de mars.", "DÉCIDÉ\n- La date (2:10)", "À FAIRE\n- Marc : Le brief · lundi (12:40)",
      "CE QU'IL FAUT SAVOIR\n- Léa préfère les mails courts (21:00)", "PAS ENCORE TRANCHÉ\n- Les droits", "LA SUITE\nPoint avec Léa le mardi 12 janvier.",
    ].join("\n\n"));
    expect(compteRendu(lireAppel({ ...appel, partiel: true }), "la voix de ZZZ manque")).toContain("INCOMPLET : la voix de ZZZ manque.");
    const long = await b.lance("deposer_appel", { ...appel, resume: "ZZZ parle. ".repeat(120) });
    expect([long.isError, long.text]).toEqual([true, expect.stringContaining("5 phrases au plus")]);
  });
  it("chaque information a sa place dans l'app, ou « ici » si elle ne doit pas sortir du compte rendu", async () => {
    const b = base();
    const depose = (suite: string | undefined, actions: L[] = []) => b.lance("deposer_appel", { ...appel, a_savoir: [{ a: "5:10", texte: "Pas libre du 12 au 16", ...(suite ? { suite } : {}) }], actions: [...appel.actions, ...actions] });
    for (const suite of [undefined, M1, "memoire"]) { const r = await depose(suite); expect([r.isError, r.text]).toEqual([true, expect.stringContaining("rangée(s) nulle part")]); }
    expect((await depose(C1, [{ quoi: "memoire", id: C1 }])).text).toContain("Rien n'existe");
    for (const [quoi, id, ou] of [["memoire", M1, "memoire"], ["idee", I1, "idees"], ["rendez_vous", RDV, "planning"], ["carte", C1, "carte"]]) {
      const r = await depose(id, [{ quoi, id }]);
      expect(r.isError, r.text).toBeFalsy();
      expect(lireAppel(b.t.appels_resumes[0]).a_savoir).toEqual([{ a: "5:10", texte: "Pas libre du 12 au 16", ou }]);
    }
    expect((await depose(M1, [{ quoi: "memoire", id: M1 }, { quoi: "idee", id: I1 }])).text).toContain("1 tâche créée · 2 infos rangées.");
    await depose("ici");
    expect(lireAppel(b.t.appels_resumes[0]).a_savoir).toEqual([{ a: "5:10", texte: "Pas libre du 12 au 16" }]);
  });
  it("retire, et le redit sans erreur", async () => {
    const b = base();
    await b.lance("deposer_appel", appel);
    expect((await b.lance("retirer_appel", { id: ID.toUpperCase() })).text).toContain("retiré");
    expect((await b.lance("retirer_appel", { id: ID })).isError).toBeFalsy();
    expect(b.t.appels_resumes).toHaveLength(0);
  });
  it("avant le SQL : une phrase claire, rien ne casse", async () => {
    expect((await base("42P01").lance("lire_appels")).text).toContain("pas encore ouverts");
  });
  it("la fiche d'une marque montre ses appels, et seulement les siens", () => {
    const l = [lireAppel({ ...appel, jour: "2026-12-30" }), lireAppel({ id: "2", contact: "ZZZ Lou", type: "marque", contact_id: "k9", resume: "x" }), lireAppel({ id: "3", contact: "ZZZ Nova", type: "createur", resume: "x" })];
    expect(appelsDeLaMarque(l, "zzz nova", []).map((a) => a.id)).toEqual([appel.id]);
    expect(appelsDeLaMarque(l, "", ["k9"]).map((a) => a.id)).toEqual(["2"]);
    expect(appelsDeLaMarque(l, null, [])).toEqual([]);
    expect(chercherAppels(l, "date MARS").map((a) => a.id)).toEqual([appel.id]);
  });
  it("le journal du connecteur ne garde que l'identifiant", () => {
    const l = (tool: string, args: unknown, res = {}) => ligneJournal({ userId: "u", grantId: "g", tool, args, res });
    expect(l("deposer_appel", appel).summary).toBe(JSON.stringify({ id: appel.id }));
    for (const t of OUTILS_APPELS) expect(l(t, { nom: "ZZZ Nova", mots: "ZZZ prix" }).summary).toBe("{}");
    expect(l("noter_visio", { rdv: RDV, resultat: "deal", resume: "ZZZ dit oui", suite: "ZZZ" }).summary).not.toContain("ZZZ");
    expect(l("noter_journal", { agent: "Alfred", action: "Appel · ZZZ Nova", detail: "ZZZ dit oui" }).summary).not.toContain("ZZZ");
    for (const t of ["Appel · ZZZ × ZZZ", "Débrief visio ZZZ", "Visio avec ZZZ", "Compte rendu de l'appel ZZZ", "Retour du rendez-vous ZZZ", "Appel à Julie", "Appel avec Julie de Nova : elle veut une collab en mars", "Visio ZZZ : bilan et campagne de juin", "Débrief de l'appel : la campagne ZZZ"]) expect(raconteUnAppel(t), t).toBe(true);
    for (const t of ["Appel traité", "Point du matin", "Appel d'offres ZZZ", "Débrief de campagne", "Débrief de la collab ZZZ", "Appel à projets ZZZ", "Rapport de la semaine", "Compte rendu de la crise"]) expect(raconteUnAppel(t), t).toBe(false);
    expect(l("deposer_appel", { id: "ZZZ Nova a dit" }, { isError: true, text: "ZZZ Nova" })).toMatchObject({ summary: "{}", ok: false });
    expect(l("deposer_appel", appel, { isError: true, text: "ZZZ Nova" }).error).not.toContain("ZZZ");
  });
});
