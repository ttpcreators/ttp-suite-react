import { describe, expect, it } from "vitest";
import { aPrevenir, messagePrevenir, refusMessage } from "./prevenirCreateur";

const roster = ["Léa Martin", "Sam Exemple", "Léo"];

describe("aPrevenir", () => {
  it("« Contacter Nova pour Léa » : Léa, Nova", () => {
    expect(aPrevenir({ text: "Contacter Nova pour Léa" }, roster)).toEqual({ createur: "Léa Martin", cible: "Nova", verbe: "contacte" });
  });
  it("« Gianni : contacter Kiwi Sport (Sam) » avec le créateur relié", () => {
    expect(aPrevenir({ text: "Gianni : contacter Kiwi Sport (Sam)", creators: ["Sam Exemple"] }, roster)).toEqual({ createur: "Sam Exemple", cible: "Kiwi Sport", verbe: "contacte" });
  });
  it("relancer, créateur seulement relié à la tâche", () => {
    expect(aPrevenir({ text: "Relancer Atelier Verde", creator: "Léo" }, roster)).toEqual({ createur: "Léo", cible: "Atelier Verde", verbe: "relance" });
  });
  it("rien sans verbe de contact, sans créateur, ou quand on a contacté le créateur lui-même", () => {
    expect(aPrevenir({ text: "Préparer la facture de Léa" }, roster)).toBeNull();
    expect(aPrevenir({ text: "Contacter Nova" }, roster)).toBeNull();
    expect(aPrevenir({ text: "Contacter Léa pour son brief", creators: ["Léa Martin"] }, roster)).toBeNull();
  });
});

describe("messagePrevenir", () => {
  it("en français et en anglais, 140 caractères au plus", () => {
    const p = { createur: "Léa Martin", cible: "Nova", verbe: "contacte" as const };
    expect(messagePrevenir(p)).toBe("Léa, j'ai contacté Nova. Je te tiens au courant dès qu'ils répondent.");
    expect(messagePrevenir(p, "en")).toBe("Léa, I reached out to Nova. I'll keep you posted as soon as they reply.");
    expect(messagePrevenir({ ...p, cible: null })).toBe("Léa, c'est fait. Je te tiens au courant.");
    expect(messagePrevenir({ ...p, cible: "x".repeat(200) }).length).toBeLessThanOrEqual(140);
  });
});

describe("refusMessage", () => {
  it("refuse vide, trop long et montant", () => {
    expect(refusMessage("Léa, c'est fait.")).toBeNull();
    expect(refusMessage(" ")).not.toBeNull();
    expect(refusMessage("x".repeat(141))).not.toBeNull();
    expect(refusMessage("Nova propose 1 500 €")).not.toBeNull();
  });
});
