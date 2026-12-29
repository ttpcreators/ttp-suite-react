import { expect, it } from "vitest";
import { devinerRangement } from "./rangement";

it("devine le type et le créateur d'après le nom du fichier", () => {
  const l = ["NINA VALOIS", "Léo Marsan"];
  expect(devinerRangement("Contrat_Velta-Nina Valois.pdf", l)).toEqual({ type: "contract", createur: "NINA VALOIS" });
  expect(devinerRangement("facture-leo-marsan-2026.pdf", l)).toEqual({ type: "facture", createur: "Léo Marsan" });
  expect(devinerRangement("Media kit.pdf", l)).toEqual({ type: "mediakit", createur: "" });
  // Deux créateurs cités, ou un prénom seul : on ne choisit pas à leur place.
  expect(devinerRangement("Accord Nina Valois et Léo Marsan.pdf", l).createur).toBe("");
  expect(devinerRangement("scan nina.jpg", l)).toEqual({ type: "autre", createur: "" });
});
