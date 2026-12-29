import { describe, expect, it } from "vitest";
import { createursPrevenus, etatPrevenu } from "./appareilsCreateurs";

describe("créateurs prévenus", () => {
  const comptes = [
    { user_id: "u1", creator_name: "NINA VALOIS" },
    { user_id: "u2", creator_name: "Théo Marchal" },
    { user_id: "u9", creator_name: null },
  ];
  const abonnements = [
    { user_id: "u1", ua: "TTP Suite iPhone" },
    { user_id: "u1", ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)" },
    { user_id: "u1", ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" },
    { user_id: null, ua: "Mozilla/5.0 (Linux; Android 15)" },
  ];
  it("ceux qui ne reçoivent rien d'abord, un appareil compté une fois", () => {
    const r = createursPrevenus(["Nina Valois", "Inès Coste", "Théo Marchal"], comptes, abonnements);
    expect(r.map((p) => [p.nom, etatPrevenu(p)])).toEqual([
      ["Théo Marchal", "Pas activées"],
      ["Inès Coste", "Pas d'espace"],
      ["Nina Valois", "Activées · iPhone, ordinateur"],
    ]);
  });
});
