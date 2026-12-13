import { describe, expect, it } from "vitest";
import {
  CHAMPS_VIDES, champsManquants, dealsAPrevenir, issueDe, lignesRelais, noteRelais, porteurDe, porteurDeNom, relaisAPrevenir, relaisDe,
  resultatDeStage, texteDeal, texteRelais,
} from "./dealsEquipe.ts";

const NOW = Date.parse("2026-12-13T12:00:00Z");

describe("qui suit la marque (idée 14)", () => {
  it("ce qui est noté, sinon Gianni si passée à Marc, sinon Marc", () => {
    expect(porteurDe("p1", { p1: "gianni" }, {})).toBe("gianni");
    expect(porteurDe("p1", { p1: "marc" }, { p1: { at: "x" } })).toBe("marc");
    expect(porteurDe("p2", { p1: "gianni" }, { p2: { at: "x", note: "" } })).toBe("gianni");
    expect(porteurDe("p3", {}, {})).toBe("marc");
    expect(porteurDe("p3", { p3: "alfred" }, null)).toBe("marc");
  });

  it("le porteur d'un compte vient de son prénom", () => {
    expect(porteurDeNom("Gianni")).toBe("gianni");
    expect(porteurDeNom("marc")).toBe("marc");
    expect(porteurDeNom("Marcel")).toBeNull();
    expect(porteurDeNom("")).toBeNull();
    expect(porteurDeNom(null)).toBeNull();
  });
});

describe("passage à Marc (idée 12)", () => {
  const champs = { budget: "3 000 € HT", decideur: " Camille, directrice marketing ", besoin: "lancement en mars", prochaine: "appel jeudi" };

  it("les 4 champs sont obligatoires", () => {
    expect(champsManquants(CHAMPS_VIDES)).toEqual(["Budget annoncé", "Contact décideur", "Besoin de la marque", "Prochaine étape"]);
    expect(champsManquants({ ...champs, besoin: "   " })).toEqual(["Besoin de la marque"]);
    expect(champsManquants(champs)).toEqual([]);
  });

  it("le relais garde les champs, qui, quand, et une note d'une ligne pour Alfred", () => {
    const r = relaisDe(champs, "2026-12-13T10:00:00Z", { nom: "Gianni", uid: "u-gianni" });
    expect(r).toEqual({
      at: "2026-12-13T10:00:00Z",
      note: "Budget : 3 000 € HT · Décideur : Camille, directrice marketing · Besoin : lancement en mars · Ensuite : appel jeudi",
      budget: "3 000 € HT", decideur: "Camille, directrice marketing", besoin: "lancement en mars", prochaine: "appel jeudi",
      par: "Gianni", parUid: "u-gianni",
    });
    expect(relaisDe(champs, "t")).not.toHaveProperty("par");
    expect(relaisDe(champs, "t", {}, " Marque A ").brand).toBe("Marque A");
  });

  it("lignes à montrer : les champs, ou la note d'un ancien relais", () => {
    expect(lignesRelais(relaisDe(champs, "t")).map((l) => l.label)).toEqual(["Budget annoncé", "Contact décideur", "Besoin de la marque", "Prochaine étape"]);
    expect(lignesRelais({ at: "t", note: "Rappeler lundi" })).toEqual([{ label: "Note", value: "Rappeler lundi" }]);
    expect(lignesRelais({ at: "t", note: "" })).toEqual([]);
    expect(noteRelais({ budget: "2 000 €" })).toBe("Budget : 2 000 €");
  });
});

describe("fin du deal et cloche (idée 13)", () => {
  it("étape fermée, quelle que soit l'écriture", () => {
    expect(resultatDeStage("Signé")).toBe("signe");
    expect(resultatDeStage("Signée")).toBe("signe");
    expect(resultatDeStage(" perdue ")).toBe("perdu");
    expect(resultatDeStage("Négociation")).toBeNull();
    expect(resultatDeStage(null)).toBeNull();
  });

  const st = {
    prospectSuivi: { a: "gianni", b: "marc" },
    prospectRelais: { c: { at: "2026-12-10T09:00:00Z", note: "" } },
    prospectPerte: { a: "Prix" },
    prospectIssue: {
      a: issueDe("perdu", "Marque A", "2026-12-12T09:00:00Z", { nom: "Marc", uid: "u-marc" }, "budget passé sur TikTok"),
      b: issueDe("signe", "Marque B", "2026-12-12T10:00:00Z", { nom: "Gianni", uid: "u-gianni" }),
      c: issueDe("signe", "Marque C", "2026-12-13T08:00:00Z", { nom: "Marc", uid: "u-marc" }),
      vieux: issueDe("signe", "Marque D", "2026-11-30T08:00:00Z", { nom: "Marc", uid: "u-marc" }),
    },
  };

  it("Gianni voit ses marques fermées par Marc, avec la raison, les plus récentes d'abord", () => {
    const d = dealsAPrevenir(st, { uid: "u-gianni", porteur: "gianni" }, NOW);
    expect(d.map((x) => x.id)).toEqual(["c", "a"]);
    expect(texteDeal(d[1])).toEqual({ title: "Deal perdu : Marque A", description: "Raison : Prix · budget passé sur TikTok · noté par Marc" });
    expect(texteDeal(d[0])).toEqual({ title: "Deal signé : Marque C", description: "Signé par Marc" });
  });

  it("Marc voit les siennes fermées par Gianni, jamais sa propre action", () => {
    expect(dealsAPrevenir(st, { uid: "u-marc", porteur: "marc" }, NOW).map((x) => x.id)).toEqual(["b"]);
    expect(dealsAPrevenir(st, { uid: "u-gianni", porteur: "marc" }, NOW).map((x) => x.id)).toEqual([]);
  });

  it("rien pour un compte sans porteur, ni pour une fin de plus de 7 jours", () => {
    expect(dealsAPrevenir(st, { uid: "u-autre", porteur: null }, NOW)).toEqual([]);
    expect(dealsAPrevenir(st, { uid: "u-autre", porteur: "marc" }, NOW).map((x) => x.id)).not.toContain("vieux");
    expect(dealsAPrevenir({}, { uid: "u-gianni", porteur: "gianni" }, NOW)).toEqual([]);
  });

  it("perte sans raison notée : dit clairement", () => {
    const d = dealsAPrevenir({ prospectSuivi: { z: "gianni" }, prospectIssue: { z: issueDe("perdu", "Marque Z", "2026-12-13T09:00:00Z") } }, { uid: "u-gianni", porteur: "gianni" }, NOW);
    expect(texteDeal(d[0]).description).toBe("Raison pas notée");
  });
});

describe("cloche de Marc : marques passées à closer", () => {
  const champs = { budget: "3 000 € HT", decideur: "Camille", besoin: "lancement", prochaine: "appel jeudi" };
  const st = {
    prospectRelais: {
      p1: relaisDe(champs, "2026-12-13T09:00:00Z", { nom: "Gianni", uid: "u-gianni" }, "Marque A"),
      p2: { at: "2026-12-12T09:00:00Z", note: "Rappeler lundi", brand: "Marque B" },
      p3: relaisDe(champs, "2026-12-13T10:00:00Z", { nom: "Marc", uid: "u-marc" }, "Marque C"),
      vieux: { at: "2026-11-20T09:00:00Z", note: "", brand: "Marque D" },
      ancien: { at: "2026-12-13T09:30:00Z", note: "relais d'avant le 13/12, sans nom de marque" },
    },
  };

  it("Marc voit les marques que Gianni lui a passées, pas les siennes, ni les vieilles ou sans nom", () => {
    const r = relaisAPrevenir(st, { uid: "u-marc", porteur: "marc" }, NOW);
    expect(r.map((x) => x.id)).toEqual(["p1", "p2"]);
    expect(texteRelais(r[0])).toEqual({ title: "À closer : Marque A", description: "Passée par Gianni · Budget : 3 000 € HT · Décideur : Camille · Besoin : lancement · Ensuite : appel jeudi" });
    expect(texteRelais(r[1]).description).toBe("Rappeler lundi");
  });

  it("rien pour Gianni ni pour un compte inconnu", () => {
    expect(relaisAPrevenir(st, { uid: "u-gianni", porteur: "gianni" }, NOW)).toEqual([]);
    expect(relaisAPrevenir(st, { uid: "x", porteur: null }, NOW)).toEqual([]);
  });
});
