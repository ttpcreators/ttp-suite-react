import { describe, expect, it } from "vitest";
import { aReprendre, detailClos, detailRendu, ditReprise, ditSuivi, duJour, estSuivi, MARQUE_SUIVI, OUVERTE_OU_SUIVIE, parReprise, reprise } from "./suiviClaude.ts";

const NOTE = `${MARQUE_SUIVI} Sortie de la to-do le 2 janvier 2027. Pas encore faite : Claude la reprend à son échéance.`;
const suivi = { done: true, descr: `Mail envoyé à Julie le 4/12.\n${NOTE}`, due: "2027-01-12" };

describe("les suivis sortis de la to-do", () => {
  it("un suivi est une tâche cochée qui porte la marque, rien d'autre", () => {
    expect(estSuivi(suivi)).toBe(true);
    expect(estSuivi({ done: true, descr: "Mail envoyé." })).toBe(false);
    expect(estSuivi({ done: true, descr: null })).toBe(false);
    // Remise dans la to-do depuis l'app : elle est ouverte, ce n'est plus un suivi.
    expect(estSuivi({ ...suivi, done: false })).toBe(false);
    // Close : la marque a changé.
    expect(estSuivi({ ...suivi, descr: detailClos(suivi.descr) })).toBe(false);
  });

  it("dit qui s'en charge et quand, avec ou sans date", () => {
    expect(ditSuivi(suivi)).toBe("suivi par le Claude de Gianni, reprise le 12/01");
    expect(ditSuivi({ ...suivi, due: "—" })).toBe("suivi par le Claude de Gianni");
    expect([ditReprise(suivi), ditReprise({ ...suivi, due: "—" })]).toEqual(["reprise le 12/01", "en suivi"]);
    expect(reprise({ due: null })).toBe("");
  });

  it("les plus anciens d'abord, et le compte de ceux à reprendre", () => {
    const l = [{ ...suivi, id: "b" }, { ...suivi, id: "sans", due: "—" }, { ...suivi, id: "a", due: "2027-01-04" }];
    expect(parReprise(l).map((t) => t.id)).toEqual(["a", "b", "sans"]);
    expect(aReprendre(l, "2027-01-04")).toBe(1);
    expect(aReprendre(l, "2027-01-03")).toBe(0);
    expect(aReprendre(l, "2027-01-31")).toBe(2);
    expect(duJour(l, "2027-01-31").map((t) => t.id)).toEqual(["a", "b"]);
  });

  it("clore ou rendre garde tout le détail, seule la marque change", () => {
    expect(detailClos(suivi.descr)).toBe(suivi.descr.replace(MARQUE_SUIVI, "[SUIVI TERMINÉ]"));
    expect(detailRendu(suivi.descr)).toBe(suivi.descr.replace(MARQUE_SUIVI, "[REMISE DANS LA TO-DO]"));
    expect(detailClos(null)).toBe("");
  });

  it("le filtre de la base prend les tâches ouvertes et les suivis", () => {
    expect(OUVERTE_OU_SUIVIE).toBe('done.eq.false,descr.ilike."%[SUIVI CLAUDE]%"');
  });
});
