import { describe, expect, it } from "vitest";
import { bilanSemaine, texteBilan } from "./bilanAlfred.ts";

describe("ce qu'Alfred fait gagner", () => {
  it("compte le temps et l'argent encaissé après ses relances", () => {
    const b = bilanSemaine(
      [
        { tool: "creer_brouillon_mail", summary: '{"objet":"Relance facture 2026-301","a":"compta@marque-exemple.fr","message":"Marque Exemple"}', at: "2026-11-25T09:00:00Z" },
        { tool: "creer_tache", at: "2026-11-26T09:00:00Z" },
        { tool: "lire_donnees", at: "2026-11-26T09:00:00Z" },
      ],
      [{ party: "Marque Exemple", amount: "1 200 €", paid_at: "2026-11-29", ref: "2026-301" }, { party: "Autre Marque", amount: 500, paid_at: "2026-11-29" }],
    );
    expect(b.minutes).toBe(10);
    expect(b.recuperes).toEqual([{ marque: "Marque Exemple", montant: 1200, ref: "2026-301" }]);
    expect(texteBilan(b)).toContain("encaissés après une relance");
  });
});
