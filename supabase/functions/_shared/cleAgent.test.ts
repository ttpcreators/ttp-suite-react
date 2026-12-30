import { describe, expect, it } from "vitest";
import { autresAgents, CLE_JOURS, clientDeCle, consignesACote, idClientDeCle, lireJeton, nomDeCle, nomSigne, PREFIXE_CLE, prolongation } from "./cleAgent.ts";

const alfred = { id: "g-alfred", client_id: "ttpc_1", client_name: "Claude Code (ttp_alfred)" };
const muse = { id: "g-muse", client_id: idClientDeCle("abc"), client_name: "Muse" };

describe("la clé d'un second agent", () => {
  it("se lit collée seule, avec Bearer, ou avec Bearer deux fois", () => {
    const cle = `${PREFIXE_CLE}abc`;
    for (const v of [cle, `Bearer ${cle}`, `bearer ${cle} `, `Bearer Bearer ${cle}`]) expect(lireJeton(v)).toBe(cle);
    expect(lireJeton("Bearer ttp_at_x")).toBe("ttp_at_x");
    // Un jeton d'accès de Claude sans « Bearer », un autre schéma ou rien : refusés, comme avant.
    for (const v of ["ttp_at_x", "Basic abc", "", null]) expect(lireJeton(v)).toBe("");
  });

  it("ne prend jamais le nom d'Alfred, de Claude ou d'une personne", () => {
    expect(nomDeCle("  Muse ")).toBe("Muse");
    for (const v of ["Alfred", "alfred 2", "Claude", "Marc", "Gianni", "Zoé", "M", "<b>", "a\nb:c", "x".repeat(30), null]) expect(nomDeCle(v)).toBe("");
  });

  it("se prolonge quand elle sert, une fois par jour, et s'éteint oubliée", () => {
    const t = Date.parse("2026-12-30T10:00:00Z");
    const fin = (j: number) => new Date(t + j * 86400_000).toISOString();
    expect(prolongation(fin(CLE_JOURS), t)).toBeNull();
    expect(prolongation(fin(CLE_JOURS - 0.5), t)).toBeNull();
    expect(prolongation(fin(10), t)).toBe(fin(CLE_JOURS));
  });
});

describe("deux agents côte à côte", () => {
  it("chacun signe de son nom", () => {
    expect(nomSigne({ agent: true })).toBe("Alfred");
    expect(nomSigne({ agent: true, nomAgent: "Muse" })).toBe("Muse");
    expect(nomSigne({ agent: false, nomAgent: "Muse" })).toBe("Muse");
    expect(nomSigne({ agent: false })).toBe("Claude");
    expect([clientDeCle(muse.client_id), clientDeCle(alfred.client_id), clientDeCle(null)]).toEqual([true, false, false]);
  });

  it("chacun voit l'autre, jamais lui même ; le Claude de Marc ne voit que Muse", () => {
    const tous = [alfred, muse];
    expect([...autresAgents({ grantId: "g-alfred", agent: true }, tous)]).toEqual([["g-muse", "Muse"]]);
    expect([...autresAgents({ grantId: "g-muse", agent: true, nomAgent: "Muse" }, tous)]).toEqual([["g-alfred", "Alfred"]]);
    expect([...autresAgents({ grantId: "g-marc", agent: false }, tous)]).toEqual([["g-muse", "Muse"]]);
  });

  it("ses consignes disent qui il est et quoi lire d'abord", () => {
    const c = consignesACote("Muse");
    for (const mot of ["MUSE", "journal_agents", "a_valider", "noter_journal", "« Muse : … »"]) expect(c).toContain(mot);
  });
});
