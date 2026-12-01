import { describe, expect, it } from "vitest";
import { lienAbsolu, ligneFicheCreateur, ligneOuvrir, lignePage } from "./lienApp.ts";

const ID = "0b6a2f4e-1c3d-4e5f-8a9b-0c1d2e3f4a5b";

describe("liens d'Alfred vers l'app", () => {
  it("la fiche d'un créateur : son identifiant seul (même adresse que « Partager le lien », vérifié dans src/lib/pushPayload.test.ts)", () => {
    expect(ligneFicheCreateur(ID)).toBe(`Ouvrir dans l'app : https://app.ttpcreators.pro/?open=view&view=roster&item=${ID}`);
  });

  it("rien sans identifiant valable (jamais un nom dans l'adresse)", () => {
    expect(ligneFicheCreateur("Léna Exemple")).toBe("");
    expect(ligneFicheCreateur(null)).toBe("");
  });

  it("une page, sur l'objet quand il est donné", () => {
    expect(lignePage("todo", "abc")).toBe("Ouvrir dans l'app : https://app.ttpcreators.pro/?open=view&view=todo&item=abc");
    expect(lignePage("collabs")).toBe("Ouvrir dans l'app : https://app.ttpcreators.pro/?open=view&view=collabs");
  });

  it("jamais un lien externe", () => {
    expect(lienAbsolu("//autre.exemple/x")).toBe("https://app.ttpcreators.pro/");
    expect(ligneOuvrir("https://autre.exemple")).toBe("Ouvrir dans l'app : https://app.ttpcreators.pro/");
  });
});
