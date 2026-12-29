import { describe, expect, it } from "vitest";
import { contientMontant } from "./montant.ts";

describe("contientMontant", () => {
  it("reconnaît un montant, quelle que soit son écriture", () => {
    for (const t of ["Ta part : 500 €", "500€", "1 200€", "1 200 €", "1\u202f200\u00a0€", "2k€", "2 k €", "2k euros", "500 euros", "500 EUR", "1.500,50 €", "$300", "500$", "€500", "£80", "EUR 500", "usd 300", "300 dollars"]) {
      expect(contientMontant(t), t).toBe(true);
    }
  });

  it("laisse passer un nombre qui n'est pas de l'argent", () => {
    for (const t of ["", null, undefined, "Publie jeudi à 18 h", "Campagne Euro 2028", "Bravo pour les 10k abonnés", "Rends la vidéo en 4K", "3 stories et 1 Reel", "Eurosport", "12 mai", "A$AP"]) {
      expect(contientMontant(t), String(t)).toBe(false);
    }
  });
});
