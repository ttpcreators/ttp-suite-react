import { describe, expect, it } from "vitest";
import { grouperRappels, rangerReportees, rappelsAbsents, type Rappel } from "./agentRappels";

const r = (o: Partial<Rappel>): Rappel => ({ id: o.texte ?? "x", genre: "rappel", quand: null, echeance: null, texte: "x", envoi_autorise: false, ordre: 0, maj_le: "2026-12-06T08:00:00Z", ...o });

describe("rappels et délégations d'Alfred dans la page Agents", () => {
  it("range les délégations dans l'ordre et les rappels par échéance", () => {
    const g = grouperRappels([
      r({ texte: "Sans date", ordre: 0 }),
      r({ texte: "Jeudi", echeance: "2026-12-10T14:00:00Z", ordre: 1 }),
      r({ genre: "delegation", texte: "Relances", ordre: 3, envoi_autorise: true }),
      r({ texte: "Lundi", echeance: "2026-12-07T08:00:00Z", ordre: 2, maj_le: "2026-12-06T09:00:00Z" }),
      r({ genre: "delegation", texte: "Prospection", ordre: 2 }),
    ]);
    expect(g.rappels.map((x) => x.texte)).toEqual(["Lundi", "Jeudi", "Sans date"]);
    expect(g.delegations.map((x) => x.texte)).toEqual(["Prospection", "Relances"]);
    expect(g.majLe).toBe("2026-12-06T09:00:00Z");
    expect(grouperRappels([]).majLe).toBeNull();
  });

  it("met à part les propositions remises à plus tard, la plus proche d'abord", () => {
    const rows = [
      { id: "a", statut: "a_valider", cree_le: "2026-12-01" },
      { id: "b", statut: "reporte", reporte_jusqu: "2026-12-08T08:00:00Z", cree_le: "2026-12-01" },
      { id: "c", statut: "reporte", reporte_jusqu: "2026-12-07T16:00:00Z", cree_le: "2026-12-02" },
      { id: "d", statut: "reporte", reporte_jusqu: null, cree_le: "2026-12-03" },
    ];
    expect(rangerReportees(rows).map((x) => x.id)).toEqual(["c", "b", "d"]);
  });

  it("reconnaît une table pas encore créée", () => {
    expect(rappelsAbsents({ code: "42P01", message: 'relation "agent.rappels" does not exist' })).toBe(true);
    expect(rappelsAbsents({ code: "PGRST205", message: "Could not find the table 'agent.rappels' in the schema cache" })).toBe(true);
    expect(rappelsAbsents({ code: "42501", message: "permission denied" })).toBe(false);
    expect(rappelsAbsents(null)).toBe(false);
  });
});
