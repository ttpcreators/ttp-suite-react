import { describe, expect, it } from "vitest";
import { collabsCitees, connexionsAlfred, ecarteesAvecRaison, faitsDuJour, minuitParis } from "./pageAlfred";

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
