import { describe, it, expect } from "vitest";
import { keyboardProps, keyboardForType } from "./inputKeyboard";

describe("keyboardProps", () => {
  it("téléphone : pavé tel et numéro proposé", () => {
    expect(keyboardProps("tel")).toEqual({ type: "tel", inputMode: "tel", autoComplete: "tel" });
  });
  it("e-mail : clavier e-mail, ni majuscule ni correction", () => {
    expect(keyboardProps("email")).toEqual({ type: "email", inputMode: "email", autoCapitalize: "none", autoCorrect: "off", spellCheck: false });
  });
  it("SIREN, SIRET : chiffres seuls, sans pattern ni changement de type", () => {
    const p = keyboardProps("numeric");
    expect(p.inputMode).toBe("numeric");
    expect(p.type).toBeUndefined();
    expect(p).not.toHaveProperty("pattern");
  });
  it("pourcentage, montant : chiffres et virgule", () => {
    expect(keyboardProps("decimal")).toEqual({ inputMode: "decimal" });
  });
  it("@ Instagram ou TikTok : ni majuscule ni correction, type texte", () => {
    const p = keyboardProps("handle");
    expect(p.type).toBeUndefined();
    expect(p).toMatchObject({ autoCapitalize: "none", autoCorrect: "off", spellCheck: false });
  });
  it("lien : clavier lien mais type texte (pas de refus sans https://)", () => {
    const p = keyboardProps("url");
    expect(p.inputMode).toBe("url");
    expect(p.type).toBeUndefined();
    expect(p.autoCapitalize).toBe("none");
  });
  it("rien de précisé → aucun attribut", () => {
    expect(keyboardProps()).toEqual({});
    expect(keyboardProps(null)).toEqual({});
  });
});

describe("keyboardForType", () => {
  it("déduit le clavier des types e-mail et tel", () => {
    expect(keyboardForType("email")).toBe("email");
    expect(keyboardForType("tel")).toBe("tel");
  });
  it("les autres types ne changent rien", () => {
    expect(keyboardForType("text")).toBeUndefined();
    expect(keyboardForType("number")).toBeUndefined();
    expect(keyboardForType(undefined)).toBeUndefined();
  });
});
