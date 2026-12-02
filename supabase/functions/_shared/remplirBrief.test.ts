import { describe, expect, it } from "vitest";
import { briefDeCollab, echeanceBrief, planBrief, statutBrief } from "./remplirBrief.ts";

describe("remplir un brief", () => {
  it("lit les statuts dits par Marc", () => {
    expect(statutBrief("en cours")).toBe("cours");
    expect(statutBrief("À valider")).toBe("valider");
    expect(statutBrief("termine")).toBe("terminé");
    expect(statutBrief("en attente")).toBe("attente");
    expect(statutBrief("bof")).toBeNull();
  });

  it("met l'échéance au format du champ date", () => {
    expect(echeanceBrief("2026-12-5")).toEqual({ ok: "2026-12-05" });
    expect(echeanceBrief("15/12/26")).toEqual({ ok: "2026-12-15" });
    expect("erreur" in echeanceBrief("31/02/2026")).toBe(true);
    expect("erreur" in echeanceBrief("jeudi prochain")).toBe(true);
  });

  it("crée avec les valeurs par défaut de la page Briefs", () => {
    const r = planBrief(null, { livrables: "1 Reel + 3 stories", echeance: "2026-12-15" });
    expect("patch" in r && r.patch).toEqual({ deliverables: "1 Reel + 3 stories", due: "2026-12-15", budget: "—", objectif: "—", consignes: "", status: "attente" });
  });

  it("n'écrit que ce qui change sur un brief existant", () => {
    const r = planBrief({ deliverables: "1 Reel", due: "—", budget: "—", objectif: "—", consignes: "", status: "cours" }, { livrables: "1 Reel", echeance: "2026-12-20", statut: "cours", budget: "" });
    expect("patch" in r && r.patch).toEqual({ due: "2026-12-20" });
    expect("changements" in r && r.changements).toEqual([{ champ: "Échéance", avant: "vide", apres: "2026-12-20" }]);
  });

  it("refuse un statut ou une date inconnus sans rien écrire", () => {
    expect(planBrief(null, { statut: "plus tard" })).toHaveProperty("erreur");
    expect(planBrief(null, { echeance: "demain" })).toHaveProperty("erreur");
  });

  it("retrouve le brief d'une collab comme l'app", () => {
    const briefs = [{ id: "a", collab_id: "c1" }, { id: "b", collab_id: null }];
    expect(briefDeCollab({ id: "c1", brief_id: "b" }, briefs)?.id).toBe("b");
    expect(briefDeCollab({ id: "c1", brief_id: null }, briefs)?.id).toBe("a");
    expect(briefDeCollab({ id: "c2" }, briefs)).toBeNull();
  });
});
