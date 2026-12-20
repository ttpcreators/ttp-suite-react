import { describe, expect, it } from "vitest";
import { collabsCitees, connexionsAlfred, ecarteesAvecRaison, faitsDuJour, minuitParis, regrouperEcartees } from "./pageAlfred";

const COLLAB = "11111111-2222-4333-8444-555555555555";

describe("minuitParis", () => {
  it("donne minuit heure de Paris, l'hiver (UTC+1) et l'été (UTC+2)", () => {
    expect(minuitParis(new Date("2026-12-13T15:00:00Z"))).toBe("2026-12-12T23:00:00.000Z");
    expect(minuitParis(new Date("2026-07-01T10:00:00Z"))).toBe("2026-06-30T22:00:00.000Z");
  });
  it("après 23 h UTC, c'est déjà le lendemain à Paris", () => {
    expect(minuitParis(new Date("2026-12-13T23:30:00Z"))).toBe("2026-12-13T23:00:00.000Z");
  });
});

describe("connexionsAlfred", () => {
  const connexions = [
    { id: "g-alfred", agent: true, coupeeLe: null },
    { id: "g-gianni", agent: true, coupeeLe: null },
    { id: "g-claude", agent: false, coupeeLe: null },
    { id: "g-vieille", agent: true, coupeeLe: "2026-12-01T10:00:00Z" },
  ];
  it("garde la connexion d'agent d'où viennent ses propositions, pas celle du Claude de Gianni", () => {
    const props = [{ agent_id: "alfred", grant_id: "g-alfred" }, { agent_id: null, grant_id: "g-gianni" }];
    expect(connexionsAlfred(props, connexions, "alfred")).toEqual(["g-alfred"]);
  });
  it("sans proposition reliée : toutes les connexions d'agent ouvertes", () => {
    expect(connexionsAlfred([], connexions, "alfred")).toEqual(["g-alfred", "g-gianni"]);
    expect(connexionsAlfred([{ agent_id: "alfred", grant_id: "g-vieille" }], connexions, "alfred")).toEqual(["g-alfred", "g-gianni"]);
  });
});

describe("faitsDuJour", () => {
  const lignes = [
    { tool: "creer_tache", summary: JSON.stringify({ titre: "Relancer la marque Fictive", createur: "Zoé Test" }), at: "2026-12-13T08:00:00Z" },
    { tool: "avancer_collab", summary: JSON.stringify({ collab: COLLAB, etape: 5 }), at: "2026-12-13T09:00:00Z" },
    { tool: "creer_brouillon_mail", summary: "{}", at: "2026-12-13T09:10:00Z" },
    { tool: "proposer_action", summary: "{}", at: "2026-12-13T09:20:00Z" },
    { tool: "proposer_action", summary: "{}", at: "2026-12-13T09:30:00Z" },
    { tool: "lire_mail", summary: "{}", at: "2026-12-13T09:40:00Z" },
  ];
  it("une ligne par changement, la plus récente d'abord, avec le nom de la collab et de l'étape", () => {
    const r = faitsDuJour(lignes, new Map([[COLLAB, "Marque Fictive × Zoé Test"]]));
    expect(r.faits.map((f) => f.libelle)).toEqual(["Collab avancée", "Tâche créée"]);
    expect(r.faits[0].detail).toBe("Marque Fictive × Zoé Test → Validation marque");
    expect(r.faits[1].detail).toContain("Relancer la marque Fictive");
    expect(r.brouillons).toBe(1);
    expect(r.propositions).toBe(2);
  });
  it("une collab inconnue ne montre pas son id", () => {
    const r = faitsDuJour([lignes[1]]);
    expect(r.faits[0].detail).toBe("une collab → Validation marque");
    const m = faitsDuJour([{ tool: "modifier_element", summary: JSON.stringify({ table: "collabs", id: COLLAB, champs: { step: 6 } }), at: "2026-12-13T10:00:00Z" }]);
    expect(m.faits[0].detail).not.toContain(COLLAB);
  });
  it("collabsCitees : les ids de collab des changements seulement", () => {
    expect(collabsCitees(lignes)).toEqual([COLLAB]);
  });
});

describe("ecarteesAvecRaison", () => {
  const actions = [
    { id: "aaaaaaaa-0000-4000-8000-000000000001", type: "brouillon_mail", cible: "Marque A", statut: "ecarte", cree_le: "2026-12-12T08:00:00Z", traite_le: "2026-12-13T10:00:00Z" },
    { id: "bbbbbbbb-0000-4000-8000-000000000002", type: "whatsapp", cible: "Zoé Test", statut: "ecarte", cree_le: "2026-12-12T08:00:00Z", traite_le: "2026-12-13T11:00:00Z" },
    { id: "cccccccc-0000-4000-8000-000000000003", type: "alerte", cible: "Marque C", statut: "ecarte", cree_le: "2026-12-01T08:00:00Z", traite_le: "2026-12-01T09:00:00Z" },
    { id: "dddddddd-0000-4000-8000-000000000004", type: "alerte", cible: "Marque D", statut: "a_valider", cree_le: "2026-12-13T08:00:00Z", traite_le: null },
  ];
  const appels = [
    { tool: "ecarter_proposition", summary: JSON.stringify({ proposition: "aaaaaaaa", raison: "deja_fait" }), at: "2026-12-13T10:00:00Z" },
    { tool: "ecarter_proposition", summary: JSON.stringify({ proposition: "dddddddd", statut: "reporte" }), at: "2026-12-13T10:00:00Z" },
  ];
  it("la raison donnée par Alfred (début d'id), sinon l'équipe ; rien d'avant la période ni d'encore ouvert", () => {
    const r = ecarteesAvecRaison(actions, appels, "2026-12-06T00:00:00Z");
    expect(r.map((e) => e.cible)).toEqual(["Zoé Test", "Marque A"]);
    expect(r[0]).toMatchObject({ raison: "Écartée par Marc ou Gianni", parAlfred: false });
    expect(r[1]).toMatchObject({ raison: "Déjà fait ailleurs", parAlfred: true });
  });
  it("un appel sans raison connue dit qu'elle manque", () => {
    const r = ecarteesAvecRaison([actions[0]], [{ tool: "ecarter_proposition", summary: JSON.stringify({ id: actions[0].id }), at: "x" }], "2026-12-06");
    expect(r[0].raison).toBe("Sans raison donnée");
  });
});

describe("faitsDuJour en français simple", () => {
  const CONTACT = "22222222-3333-4444-8555-666666666666";
  const TACHE = "33333333-4444-4555-8666-777777777777";
  const noms = new Map([[CONTACT, "Marque Fictive"], [TACHE, "Relancer la marque Fictive"]]);
  const un = (tool: string, args: unknown) => faitsDuJour([{ tool, summary: JSON.stringify(args), at: "2026-12-13T10:00:00Z" }], noms).faits[0];
  it("un échange noté dit qui et comment, sans « canal: email »", () => {
    const f = un("noter_echange_contact", { contact: CONTACT, canal: "email", type: "reponse", date: "2026-12-13" });
    expect(f).toEqual({ at: "2026-12-13T10:00:00Z", libelle: "Réponse reçue", detail: "Marque Fictive, par mail" });
  });
  it("un contact ajouté : la personne, la marque et d'où il vient", () => {
    expect(un("ajouter_contact", { marque: "Marque Fictive", personne: "Zoé Test", origine: "mail" }).detail).toBe("Zoé Test, Marque Fictive · vu dans un mail");
  });
  it("une tâche modifiée montre son titre, jamais le JSON", () => {
    const f = un("modifier_element", { table: "todos", id: TACHE, champs: { title: "Promis à Zoé : retour mardi", priorite: "haute" } });
    expect(f.libelle).toBe("Tâche mise à jour");
    expect(f.detail).toBe("« Promis à Zoé : retour mardi »");
    expect(un("modifier_element", { table: "collabs", id: "x", champs: { cachet: "1 500 € HT", step: 6 } }).detail).toBe("Changé : cachet, étape");
    expect(f.detail).not.toMatch(/[{}]/);
  });
  it("done seul : tâche cochée ou rouverte, avec son nom", () => {
    expect(un("modifier_element", { table: "todos", id: TACHE, champs: { done: true } })).toMatchObject({ libelle: "Tâche cochée", detail: "« Relancer la marque Fictive »" });
    expect(un("modifier_element", { table: "todos", id: TACHE, champs: { done: false } }).libelle).toBe("Tâche rouverte");
    expect(un("cocher_tache", { tache: TACHE }).detail).toBe("« Relancer la marque Fictive »");
    expect(un("cocher_tache", { tache: "44444444-4444-4444-8444-444444444444" }).detail).toBe("Une tâche de la to-do");
  });
  it("des champs coupés dans le journal restent lisibles", () => {
    const f = faitsDuJour([{ tool: "modifier_element", summary: '{"table":"todos","id":"x","champs":{"title":"Promis à Zoé : ret', at: "2026-12-13T10:00:00Z" }]).faits[0];
    expect(f.detail).toContain("Promis à Zoé");
    expect(f.detail).not.toContain("{");
  });
});

describe("regrouperEcartees", () => {
  const e = (id: string, cible: string, at: string, parAlfred = false) => ({ id, at, type: "brouillon_mail", cible, raison: parAlfred ? "Déjà proposée" : "Écartée par Marc ou Gianni", parAlfred });
  it("une ligne par destinataire, avec le nombre et la date la plus récente", () => {
    const g = regrouperEcartees([e("1", "À : a@b.fr", "2026-12-19T10:00:00Z"), e("2", "À : c@d.fr", "2026-12-18T10:00:00Z"), e("3", "À : A@b.fr", "2026-12-17T10:00:00Z", true)]);
    expect(g.map((x) => [x.cible, x.n])).toEqual([["a@b.fr", 2], ["c@d.fr", 1]]);
    expect(g[0].dernier).toBe("2026-12-19T10:00:00Z");
    expect(g[0].raisons).toEqual(["Déjà proposée"]);
    expect(g[0].parAlfred).toBe(1);
  });
});
