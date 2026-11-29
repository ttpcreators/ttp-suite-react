import { describe, expect, it } from "vitest";
import {
  briefTermine, compteSortes, createursCites, difference, ditIndiscretions, elementsNommes, ideePubliee, indiscretionsTache, indiscretionsTexte, missionsFigees, nomCanonique, nomsSansCompte, pastillesMortes, pliAmbigu,
  tacheAgenceVisible, tacheFaiteMasquee, tachesIndiscretes, texteTache,
  type CcTodo,
} from "./controleCreateurs.ts";
import { controler, type ControleInput } from "./controle.ts";

// Données fictives uniquement (noms ZZZ, marques inventées).
const COMPTES = ["ZOÉ TEST", "Lina Exemple"];
const ROSTER = ["ZOÉ TEST", "Lina Exemple", "Nora Fictive"];
const tache = (o: Partial<CcTodo>): CcTodo => ({ id: "t1", text: "Tourner la vidéo", done: false, creator: "ZOÉ TEST", creators: ["ZOÉ TEST"], source: "agency", visible_createur: true, ...o });

describe("règle 1 : nom écrit qui ne correspond à aucun compte", () => {
  it("casse ou accent différents : signalé avec le nom du compte", () => {
    const el = elementsNommes({ idees: [{ id: "i1", text: "Idée A", creator: "Zoé Test" }], factures: [{ id: "f1", ref: "2026-1", creator: "ZOE TEST" }] });
    const out = nomsSansCompte(el, COMPTES);
    expect(out.map((g) => [g.ecrit, g.compte])).toEqual([["Zoé Test", "ZOÉ TEST"], ["ZOE TEST", "ZOÉ TEST"]]);
  });
  it("nom exact, ou sans aucun compte qui lui ressemble : rien", () => {
    const el = elementsNommes({ briefs: [{ id: "b1", creator: "ZOÉ TEST" }], collabs: [{ id: "c1", brand: "Marque", creator: "Personne Inconnue", step: 1, status: "active" }] });
    expect(nomsSansCompte(el, COMPTES)).toEqual([]);
  });
  it("tâche : un seul nom exact suffit pour que le créateur la voie", () => {
    const el = elementsNommes({ todos: [tache({ creator: "zoé test", creators: ["ZOÉ TEST"] })] });
    expect(nomsSansCompte(el, COMPTES)).toEqual([]);
    const el2 = elementsNommes({ todos: [tache({ creator: "zoé test", creators: ["zoé test"] })] });
    expect(nomsSansCompte(el2, COMPTES)).toHaveLength(1);
  });
  it("espace en trop : signalé", () => {
    const el = elementsNommes({ collabs: [{ id: "c1", brand: "Marque", creator: "Lina Exemple ", step: 2, status: "active" }] });
    const [g] = nomsSansCompte(el, COMPTES);
    expect(g.compte).toBe("Lina Exemple");
    expect(difference(g.ecrit, g.compte)).toBe("espaces");
  });
  it("plusieurs éléments avec la même écriture : un seul groupe", () => {
    const el = elementsNommes({ todos: [tache({ id: "a", creator: "ZOE TEST", creators: [] }), tache({ id: "b", creator: "ZOE TEST", creators: [] })], briefs: [{ id: "b1", creator: "ZOE TEST" }] });
    const out = nomsSansCompte(el, COMPTES);
    expect(out).toHaveLength(1);
    expect(compteSortes(out[0].elements)).toBe("1 brief, 2 tâches");
  });
  it("difference en mots simples", () => {
    expect(difference("ZOE TEST", "ZOÉ TEST")).toBe("accents");
    expect(difference("Zoé Test", "ZOÉ TEST")).toBe("majuscules");
    expect(difference("zoe test", "ZOÉ TEST")).toBe("majuscules et accents");
    expect(difference("Zoé Test", "Zoé Test")).toBe("accent codé autrement");
  });
});

describe("nom canonique (miroir de nom_createur_canonique en SQL)", () => {
  it("casse, accents, espaces et ponctuation : le nom exact du compte", () => {
    expect(nomCanonique("zoé test", COMPTES, ROSTER)).toBe("ZOÉ TEST");
    expect(nomCanonique("Zoe  Test ", COMPTES, ROSTER)).toBe("ZOÉ TEST");
    expect(nomCanonique("zoe-test", COMPTES, ROSTER)).toBe("ZOÉ TEST");
    expect(nomCanonique("LINA EXEMPLE", COMPTES, ROSTER)).toBe("Lina Exemple");
  });
  it("déjà exact, vide, ou sans compte qui lui ressemble : tel quel", () => {
    expect(nomCanonique("ZOÉ TEST", COMPTES, ROSTER)).toBe("ZOÉ TEST");
    expect(nomCanonique("", COMPTES, ROSTER)).toBe("");
    expect(nomCanonique("  ", COMPTES, ROSTER)).toBe("  ");
    expect(nomCanonique("nora fictive", COMPTES, ROSTER)).toBe("nora fictive");
    expect(nomCanonique("Personne Inconnue", COMPTES, ROSTER)).toBe("Personne Inconnue");
    expect(nomCanonique("???", COMPTES, ROSTER)).toBe("???");
  });
  it("deux comptes avec le même pli : rien ne change", () => {
    const comptes = ["Zoé Test", "ZOE TEST"];
    expect(nomCanonique("zoe test", comptes)).toBe("zoe test");
    expect(pliAmbigu("Zoé Test", comptes)).toBe(true);
  });
  it("une fiche du roster écrite autrement que le compte : rien ne change (peut-être une autre personne)", () => {
    expect(nomCanonique("zoe test", COMPTES, [...ROSTER, "Zoe Test"])).toBe("zoe test");
    expect(nomCanonique("Zoe Test", COMPTES, [...ROSTER, "Zoe Test"])).toBe("Zoe Test");
    expect(pliAmbigu("ZOÉ TEST", COMPTES, [...ROSTER, "Zoe Test"])).toBe(true);
    expect(pliAmbigu("ZOÉ TEST", COMPTES, ROSTER)).toBe(false);
  });
  it("facture émise marquée figée, brouillon non", () => {
    const el = elementsNommes({ factures: [{ id: "f1", ref: "2026-1", creator: "zoé test", status: "attente" }, { id: "f2", ref: "", creator: "zoé test", status: "brouillon" }] });
    expect(el.map((e) => [e.id, !!e.fige])).toEqual([["f1", true], ["f2", false]]);
  });
});

describe("règle 2 : tâche visible qui en dit trop", () => {
  it("seulement les tâches de l'agence cochées visibles", () => {
    expect(tacheAgenceVisible({ source: "agency", visible_createur: true })).toBe(true);
    expect(tacheAgenceVisible({ source: "agency", visible_createur: false })).toBe(false);
    expect(tacheAgenceVisible({ source: "creator", visible_createur: false })).toBe(false);
    expect(tacheAgenceVisible({})).toBe(false);
  });
  it("adresse mail, montant, taux de commission", () => {
    expect(indiscretionsTexte("Écrire à contact@marque.test")).toEqual(["email"]);
    expect(indiscretionsTexte("Réponds à partnerships@ttpcreators.pro")).toEqual([]);
    expect(indiscretionsTexte("Cachet 1 500 € HT")).toEqual(["montant"]);
    expect(indiscretionsTexte("Budget 2k€")).toEqual(["montant"]);
    expect(indiscretionsTexte("300 euros pour le reel")).toEqual(["montant"]);
    expect(indiscretionsTexte("Commission de l'agence : 20 %")).toEqual(["commission"]);
    expect(indiscretionsTexte("20 % de com pour l'agence")).toEqual(["commission"]);
    expect(indiscretionsTexte("Taux d'engagement de 5 %")).toEqual([]);
    expect(indiscretionsTexte("Tourner 3 stories le 12/12")).toEqual([]);
    expect(indiscretionsTexte("Réduction de 15 % pour ta communauté")).toEqual([]);
  });
  it("autre créateur du roster cité, nom entier, sans casse ni accents", () => {
    expect(createursCites("Faire comme nora FICTIVE la semaine dernière", ROSTER, ["ZOÉ TEST"])).toEqual(["Nora Fictive"]);
    expect(createursCites("Tournage avec Zoe Test", ROSTER, ["ZOÉ TEST"])).toEqual([]);
    expect(createursCites("Noraide", ROSTER, [])).toEqual([]);
  });
  it("texte lu : titre, description, points d'avancement, sous-tâches", () => {
    const t = tache({ descr: "desc", progress: "point", subtasks: [{ id: "s", text: "sous", done: false }, null] });
    expect(texteTache(t)).toBe("Tourner la vidéo\ndesc\npoint\nsous");
  });
  it("tâche partagée : ses deux créateurs ne sont pas « un autre créateur »", () => {
    const t = tache({ text: "Live avec Lina Exemple", creators: ["ZOÉ TEST", "Lina Exemple"] });
    expect(tachesIndiscretes([t], ROSTER, COMPTES)).toEqual([]);
  });
  it("signalée avec ses lecteurs et ce qu'elle contient, sans recopier la valeur", () => {
    const t = tache({ text: "Relancer Nora Fictive", descr: "Prix : 900 € · contact@marque.test" });
    const [x] = tachesIndiscretes([t], ROSTER, COMPTES);
    expect(x.lecteurs).toEqual(["ZOÉ TEST"]);
    expect(x.trouve).toEqual(["autre_createur", "email", "montant"]);
    const dit = ditIndiscretions(x, (s) => s);
    expect(dit).toBe("un autre créateur (Nora Fictive), une adresse mail, un montant");
    expect(dit).not.toContain("900");
  });
  it("aucun lecteur avec un compte : personne ne la voit, pas signalée", () => {
    const t = tache({ creator: "zoe test", creators: ["zoe test"], descr: "900 €" });
    expect(tachesIndiscretes([t], ROSTER, COMPTES)).toEqual([]);
    expect(tachesIndiscretes([t], ROSTER, null)).toHaveLength(1);
  });
  it("tâche interne ou écrite par le créateur : pas signalée", () => {
    expect(tachesIndiscretes([tache({ visible_createur: false, descr: "900 €" }), tache({ id: "t2", source: "creator", descr: "900 €" })], ROSTER, COMPTES)).toEqual([]);
  });
});

describe("règle 3 : pastille « nouveau » sur un élément fermé", () => {
  const rep = (id: string, object_type: string, object_id: string) => ({ id, creator: "ZOÉ TEST", object_type, object_id });
  it("tâche faite, supprimée ou devenue interne ; idée publiée ; brief terminé", () => {
    const out = pastillesMortes(
      [rep("e1", "todo", "fait"), rep("e2", "todo", "absent"), rep("e3", "todo", "interne"), rep("e4", "todo", "ouverte"), rep("e5", "idea", "pub"), rep("e6", "brief", "fin"), rep("e7", "brief", "cours"), rep("e8", "mail", "fil")],
      {
        todos: [tache({ id: "fait", done: true }), tache({ id: "interne", visible_createur: false }), tache({ id: "ouverte" })],
        idees: [{ id: "pub", status: "Publiée" }],
        briefs: [{ id: "fin", status: "terminé" }, { id: "cours", status: "cours" }],
      },
    );
    expect(out.map((m) => [m.repere.id, m.cause])).toEqual([["e1", "fait"], ["e2", "supprime"], ["e3", "interne"], ["e5", "publiee"], ["e6", "termine"]]);
  });
  it("table pas lue : type sauté (jamais de fausse alerte)", () => {
    expect(pastillesMortes([rep("e1", "todo", "x"), rep("e2", "idea", "y")], { todos: null, idees: null })).toEqual([]);
  });
  it("statuts", () => {
    expect(briefTermine("Terminé")).toBe(true);
    expect(briefTermine("termine")).toBe(true);
    expect(briefTermine("valider")).toBe(false);
    expect(ideePubliee("Publiée")).toBe(true);
    expect(ideePubliee("En cours")).toBe(false);
  });
});

describe("règle 4 : mission figée", () => {
  const c = (o: Record<string, unknown>) => ({ id: "c1", brand: "Marque Alpha", creator: "ZOÉ TEST", step: 4, status: "active", created_at: "2026-10-01T10:00:00Z", ...o });
  it("plus de 14 jours depuis la dernière étape : signalée", () => {
    const out = missionsFigees([c({})], [{ collab_id: "c1", step: 3, reached_at: "2026-11-01" }, { collab_id: "c1", step: 4, reached_at: "2026-11-10T09:00:00Z" }], "2026-11-29");
    expect(out.map((m) => [m.depuis, m.jours])).toEqual([["2026-11-10", 19]]);
  });
  it("14 jours pile, collab publiée, perdue ou sans date : rien", () => {
    expect(missionsFigees([c({})], [{ collab_id: "c1", step: 4, reached_at: "2026-11-15" }], "2026-11-29")).toEqual([]);
    expect(missionsFigees([c({ step: 6 }), c({ id: "c4", step: 11 }), c({ id: "c2", status: "perdue" }), c({ id: "c3", created_at: null })], [], "2026-11-29")).toEqual([]);
  });
  it("sans étape notée : date de création", () => {
    expect(missionsFigees([c({ status: "gagnee" })], [], "2026-11-29")[0].depuis).toBe("2026-10-01");
  });
});

describe("dans le contrôle", () => {
  const base = (o: Partial<ControleInput>): ControleInput => ({
    aujourdhui: "2026-11-29",
    collabs: [],
    collabSteps: [],
    invoices: [],
    creators: ROSTER.map((name) => ({ name, status: "pause" })),
    briefs: [],
    prospects: [],
    todos: [],
    contacts: [],
    payouts: {},
    cashModes: {},
    contractHistory: [],
    ...o,
  });
  it("les quatre règles sortent avec un titre court, sans tiret long, sans correction automatique", () => {
    const out = controler(base({
      comptes: COMPTES,
      idees: [{ id: "i1", text: "Idée", creator: "zoé test", status: "À faire" }],
      todos: [tache({ id: "t1", descr: "Commission 20 %" }), { ...tache({ id: "t2", done: true }), status: "Fait" }],
      reperes: [{ id: "e1", creator: "ZOÉ TEST", object_type: "todo", object_id: "t2", object_title: "Tourner la vidéo", updated_at: "2026-11-20T08:00:00Z" }],
      collabs: [{ id: "c1", brand: "Marque Alpha", creator: "ZOÉ TEST", step: 3, status: "active", cachet: "gifting", created_at: "2026-10-01" }],
    }));
    expect(out.map((p) => p.regle).sort()).toEqual(["mission_figee", "nom_sans_compte", "pastille_morte", "tache_indiscrete"]);
    for (const p of out) {
      expect(p.titre.length).toBeLessThanOrEqual(45);
      expect(/[—–]/.test(p.titre + p.detail)).toBe(false);
      expect(p.correction).toBeNull();
    }
    expect(out.find((p) => p.regle === "tache_indiscrete")?.gravite).toBe("haute");
  });
  it("nom mal écrit : le texte dit si la base corrige, si c'est ambigu, ou si la facture est émise", () => {
    const detail = (o: Partial<ControleInput>) => controler(base({ comptes: COMPTES, ...o })).find((p) => p.regle === "nom_sans_compte")?.detail ?? "";
    expect(detail({ idees: [{ id: "i1", text: "Idée", creator: "zoé test" }] })).toContain("La base remet ce nom comme le compte");
    expect(detail({ invoices: [{ id: "f1", ref: "2026-1", creator: "zoé test", status: "payee" }] })).toContain("Facture émise");
    expect(detail({ creators: [...ROSTER, "Zoe Test"].map((name) => ({ name })), idees: [{ id: "i1", text: "Idée", creator: "zoé test" }] })).toContain("Réécrire le nom comme le compte");
  });
  it("tâches faites : une seule ligne par créateur", () => {
    const fait = (id: string) => ({ ...tache({ id, descr: "contact@marque.test", done: true }), status: "Fait" });
    const out = controler(base({ comptes: COMPTES, todos: [fait("a"), fait("b"), tache({ id: "c", descr: "900 €" })] }));
    expect(out.map((p) => [p.id, p.gravite])).toEqual([["tache_indiscrete:c", "moyenne"], ["tache_indiscrete:faites:zoe-test", "basse"]]);
    expect(out[1].titre).toBe("2 tâches faites à relire : Zoé");
  });
  it("entrées absentes : règles sautées", () => {
    const out = controler(base({ todos: [tache({ descr: "900 €" })].map((t) => ({ ...t, source: undefined })), collabs: [{ id: "c1", brand: "M", creator: "ZOÉ TEST", step: 3, status: "active", cachet: "gifting" }] }));
    expect(out).toEqual([]);
  });
  it("id stable du nom mal écrit : dépend de l'écriture exacte", () => {
    const run = (ecrit: string) => controler(base({ comptes: COMPTES, briefs: [{ id: "b1", creator: ecrit }] }))[0].id;
    expect(run("zoé test")).toBe(run("zoé test"));
    expect(run("zoé test")).not.toBe(run("ZOE TEST"));
  });
});

describe("tâche de l'agence faite : masquée au créateur au bout de 7 jours", () => {
  const MAINTENANT = Date.parse("2026-11-29T12:00:00Z");
  const faite = (done_at: string | null, o: Partial<CcTodo> = {}) => tache({ done: true, done_at, ...o });
  it("faite depuis 7 jours ou plus, ou sans date : masquée", () => {
    expect(tacheFaiteMasquee(faite("2026-11-22T12:00:00Z"), MAINTENANT)).toBe(true);
    expect(tacheFaiteMasquee(faite("2026-10-01T08:00:00Z"), MAINTENANT)).toBe(true);
    expect(tacheFaiteMasquee(faite(null), MAINTENANT)).toBe(true);
    expect(tacheFaiteMasquee(faite("pas une date"), MAINTENANT)).toBe(true);
  });
  it("faite depuis moins de 7 jours, pas faite, à lui, ou date pas lue : visible", () => {
    expect(tacheFaiteMasquee(faite("2026-11-22T12:00:01Z"), MAINTENANT)).toBe(false);
    expect(tacheFaiteMasquee(tache({ done: false, done_at: null }), MAINTENANT)).toBe(false);
    expect(tacheFaiteMasquee(faite(null, { source: "creator" }), MAINTENANT)).toBe(false);
    expect(tacheFaiteMasquee(tache({ done: true }), MAINTENANT)).toBe(false);
  });
  it("contrôle : une tâche faite déjà masquée n'est plus comptée", () => {
    const todos = [faite("2026-11-01T10:00:00Z", { id: "vieille", descr: "900 €" }), faite("2026-11-27T10:00:00Z", { id: "recente", descr: "900 €" })];
    expect(tachesIndiscretes(todos, ROSTER, COMPTES, MAINTENANT).map((x) => x.todo.id)).toEqual(["recente"]);
  });
  it("pastille sur une tâche faite déjà masquée : sautée (la base ne la montre plus)", () => {
    const r = (id: string, object_id: string) => ({ id, creator: "ZOÉ TEST", object_type: "todo", object_id });
    const out = pastillesMortes([r("e1", "vieille"), r("e2", "recente")], { todos: [faite(null, { id: "vieille" }), faite("2026-11-28T10:00:00Z", { id: "recente" })] }, MAINTENANT);
    expect(out.map((m) => [m.repere.id, m.cause])).toEqual([["e2", "fait"]]);
  });
  it("dans le contrôle : la ligne des tâches faites ne compte que les visibles", () => {
    const out = controler({
      aujourdhui: "2026-11-29",
      maintenant: "2026-11-29T12:00:00Z",
      collabs: [], collabSteps: [], invoices: [], briefs: [], prospects: [], contacts: [], payouts: {}, cashModes: {}, contractHistory: [],
      creators: ROSTER.map((name) => ({ name, status: "pause" })),
      comptes: COMPTES,
      todos: [
        { ...faite("2026-11-01T10:00:00Z", { id: "a", descr: "contact@marque.test" }), status: "Fait" },
        { ...faite(null, { id: "b", descr: "contact@marque.test" }), status: "Fait" },
        { ...faite("2026-11-28T10:00:00Z", { id: "c", descr: "contact@marque.test" }), status: "Fait" },
      ],
    });
    expect(out.map((p) => p.titre)).toEqual(["1 tâche faite à relire : Zoé"]);
    expect(out[0].detail).toContain("7 jours");
  });
  it("indiscretionsTache : ses propres noms exclus, le reste trouvé", () => {
    expect(indiscretionsTache(tache({ text: "Live avec Nora Fictive", descr: "20 % de com" }), ROSTER)).toEqual({ trouve: ["autre_createur", "commission"], autres: ["Nora Fictive"] });
    expect(indiscretionsTache(tache({ text: "Tournage ZOÉ TEST" }), ROSTER)).toEqual({ trouve: [], autres: [] });
  });
});
