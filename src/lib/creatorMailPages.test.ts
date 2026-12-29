import { describe, expect, it } from "vitest";
import { motsCherches, pagesDemandees } from "../../supabase/functions/creator-mail/logic.ts";
import { garderLaSuite, reunir } from "./creatorMailPages";

const e = (id: string, ts: number) => ({ id, ts });
const ids = (l: { id: string }[]) => l.map((x) => x.id);

describe("boîte du créateur : la suite", () => {
  it("réunit les pages sans doublon, du plus récent au plus ancien, la première liste gagne", () => {
    const r = reunir([{ id: "b", ts: 5, de: "page 1" }], [{ id: "a", ts: 9, de: "page 2" }, { id: "b", ts: 1, de: "page 2" }], null);
    expect(r).toEqual([{ id: "a", ts: 9, de: "page 2" }, { id: "b", ts: 5, de: "page 1" }]);
  });

  it("garde l'échange que de nouveaux mails ont poussé hors de la première page", () => {
    const avant = Array.from({ length: 40 }, (_, i) => e(`t${i + 1}`, 1000 - i));
    const suite = [e("t41", 900), e("t42", 899)];
    const neuve = [e("neuf", 2000), ...avant.slice(0, 39)];
    expect(ids(garderLaSuite(avant, neuve, suite))).toEqual(["t40", "t41", "t42"]);
  });

  it("oublie un échange récent supprimé, et ne montre pas deux fois celui qui remonte", () => {
    const avant = Array.from({ length: 40 }, (_, i) => e(`t${i + 1}`, 1000 - i));
    // t3 supprimé ; t41, qui était dans la suite, vient de recevoir une réponse.
    const neuve = [e("t41", 3000), ...avant.filter((x) => x.id !== "t3")];
    expect(ids(garderLaSuite(avant, neuve, [e("t41", 900), e("t42", 899)]))).toEqual(["t42"]);
  });

  it("première page courte : dans le doute, rien ne disparaît", () => {
    expect(ids(garderLaSuite([e("a", 9), e("b", 8)], [e("a", 9)], [e("c", 1)]))).toEqual(["b", "c"]);
  });
});

describe("creator-mail : texte cherché", () => {
  it("garde les mots simples, avec leurs accents", () => {
    expect(motsCherches("  Orizon  Été 2026 ")).toBe("orizon été 2026");
    expect(motsCherches("L'Oréal")).toBe("\"l'oréal\"");
    expect(motsCherches("julie@orizon.com")).toBe("\"julie@orizon.com\"");
  });

  it("ne laisse passer aucun opérateur de recherche", () => {
    expect(motsCherches("from:autre@marque.com")).toBe("\"from:autre@marque.com\"");
    expect(motsCherches("contrat OR in:anywhere")).toBe("contrat or \"in:anywhere\"");
    expect(motsCherches("} OR {to:autre@x.com")).toBe("or \"to:autre@x.com\"");
    expect(motsCherches("-contrat +orizon \"a b\" (c|d)")).toBe("contrat orizon a b cd");
  });

  it("rien à chercher : vide, jamais la liste entière", () => {
    for (const x of ["", "   ", "!!! ?", "\"\"", null, undefined]) expect(motsCherches(x)).toBe("");
  });

  it("reste court : 8 mots, 100 caractères", () => {
    expect(motsCherches("a b c d e f g h i j").split(" ")).toHaveLength(8);
    expect(motsCherches("x".repeat(500))).toHaveLength(100);
  });
});

describe("creator-mail : page demandée", () => {
  it("rend les jetons de Gmail, et seulement eux", () => {
    expect(pagesDemandees({ adresses: "0123abc_-", libelle: "9.~" })).toEqual({ adresses: "0123abc_-", libelle: "9.~" });
    expect(pagesDemandees({ adresses: "a&q=in:anywhere", autre: "123" })).toBeNull();
  });

  it("rien de demandé : la première page", () => {
    for (const x of [undefined, null, "123", {}, { adresses: "" }]) expect(pagesDemandees(x)).toBeNull();
  });
});
