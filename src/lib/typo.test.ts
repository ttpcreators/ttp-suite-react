import { expect, it } from "vitest";
import { insecable } from "./typo";

it("garde la ponctuation et les nombres avec leur mot", () => {
  expect(insecable("Objectif dépassé : 12 000 € signés")).toBe("Objectif dépassé\u00a0: 12\u00a0000\u00a0€ signés");
  expect(insecable("Écris « Produit offert ».")).toBe("Écris «\u00a0Produit offert\u00a0».");
  expect(insecable("ton action, 5 avancent sans toi.")).toBe("ton action, 5\u00a0avancent sans toi.");
  expect(insecable("Rien à changer")).toBe("Rien à changer");
});
