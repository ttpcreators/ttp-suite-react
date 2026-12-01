import { describe, expect, it } from "vitest";
import { cheminSauvegarde, joursAEffacer, nomDepuisChemin } from "./sauvegardeAgent.ts";

describe("la sauvegarde de la mémoire d'Alfred", () => {
  it("n'accepte que les fichiers prévus", () => {
    expect(cheminSauvegarde("etat/memoire.md")).toBe("alfred/dernier/etat__memoire.md");
    expect(cheminSauvegarde("./etat/linkedin.md", "2026-12-01")).toBe("alfred/historique/2026-12-01/etat__linkedin.md");
    expect(cheminSauvegarde("etat/../.env")).toBeNull();
    expect(cheminSauvegarde("etat/suivi.md")).toBeNull();
  });
  it("retrouve le nom d'origine", () => {
    expect(nomDepuisChemin("etat__examen__pieges.md")).toBe("etat/examen/pieges.md");
  });
  it("efface les copies de plus de 30 jours", () => {
    expect(joursAEffacer(["2026-10-15", "2026-11-15", "2026-12-01", "x"], "2026-12-01")).toEqual(["2026-10-15"]);
  });
});
