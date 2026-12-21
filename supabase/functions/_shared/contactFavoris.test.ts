import { describe, expect, it } from "vitest";
import {
  FAVORI_TYPES, favorisParContact, grouperFavoris, listeNoms, noteFavori, prenomCompte, texteFavori, typeFavori, typeParDefaut,
  type Favori,
} from "./contactFavoris.ts";

const noms = new Map([["u-a", "Marc.M"], ["u-b", "Gianni.V"]]);

describe("types d'un favori", () => {
  it("garde la liste dans l'ordre voulu", () => {
    expect(FAVORI_TYPES[0]).toBe("Talent manager");
    expect(FAVORI_TYPES).toContain("Chef de projet");
  });
  it("rapproche une saisie libre", () => {
    expect(typeFavori("talent manager")).toBe("Talent manager");
    expect(typeFavori("TM")).toBe("Talent manager");
    expect(typeFavori("cheffe de projet")).toBe("Chef de projet");
    expect(typeFavori("media")).toBe("Média");
    expect(typeFavori("agence RP")).toBe("Agence");
    expect(typeFavori("brand")).toBe("Marque");
    expect(typeFavori("n'importe quoi")).toBeNull();
    expect(typeFavori("")).toBeNull();
  });
  it("propose un type d'après le poste puis la catégorie", () => {
    expect(typeParDefaut({ role: "Talent Manager", tag: "Agence" })).toBe("Talent manager");
    expect(typeParDefaut({ role: "Cheffe de projet influence", tag: "Agence" })).toBe("Chef de projet");
    expect(typeParDefaut({ role: "Project manager", tag: "Marque" })).toBe("Chef de projet");
    expect(typeParDefaut({ role: "Responsable marketing", tag: "Marque" })).toBe("Marque");
    expect(typeParDefaut({ role: "", tag: "Agence RP" })).toBe("Agence");
    expect(typeParDefaut({ role: "", tag: "Média" })).toBe("Média");
    expect(typeParDefaut({ role: "", tag: "Freelance" })).toBe("Autre");
  });
});

describe("noms et notes", () => {
  it("affiche le prénom seul", () => {
    expect(prenomCompte("Gianni.V")).toBe("Gianni");
    expect(prenomCompte("marc.test")).toBe("Marc");
    expect(prenomCompte("")).toBe("");
  });
  it("joint les prénoms", () => {
    expect(listeNoms(["Marc"])).toBe("Marc");
    expect(listeNoms(["Marc", "Gianni"])).toBe("Marc et Gianni");
    expect(listeNoms(["Marc", "Gianni", "Léa"])).toBe("Marc, Gianni et Léa");
    expect(listeNoms(["Marc", "Marc"])).toBe("Marc");
  });
  it("nettoie et coupe la note", () => {
    expect(noteFavori("  on s'entend   bien ")).toBe("on s'entend bien");
    expect(noteFavori("")).toBeNull();
    expect(noteFavori("x".repeat(400))).toHaveLength(280);
  });
});

describe("favoris regroupés", () => {
  const favoris: Favori[] = [
    { contact_id: "c1", user_id: "u-b", type: "Talent manager", note: "réactive", created_at: "2026-12-02" },
    { contact_id: "c1", user_id: "u-a", type: "Agence", note: null, created_at: "2026-12-05" },
    { contact_id: "c2", user_id: "u-a", type: "Marque", note: "paie vite", created_at: "2026-12-01" },
    { contact_id: "c3", user_id: "u-x", type: "bizarre", created_at: "2026-12-03" },
  ];
  const par = favorisParContact(favoris, noms, "u-a");

  it("un contact, plusieurs auteurs : le type du premier, les prénoms dans l'ordre", () => {
    const c1 = par.get("c1")!;
    expect(c1.type).toBe("Talent manager");
    expect(c1.qui).toEqual(["Gianni", "Marc"]);
    expect(c1.moi).toBe(true);
    expect(c1.remarques).toEqual([{ qui: "Gianni", note: "réactive" }]);
  });
  it("auteur inconnu et type inconnu : repli lisible", () => {
    const c3 = par.get("c3")!;
    expect(c3.type).toBe("Autre");
    expect(c3.qui).toEqual(["Un membre de l'agence"]);
    expect(c3.moi).toBe(false);
  });
  it("range par type, favoris des deux d'abord", () => {
    const contacts = [
      { id: "c2", brand: "ZZZ-Marque" },
      { id: "c1", brand: "ZZZ-Agence", person: "ZZZ Manager" },
      { id: "c3", brand: "ZZZ-Autre" },
      { id: "c4", brand: "ZZZ-Pas favori" },
    ];
    const g = grouperFavoris(contacts, par);
    expect(g.map((x) => x.type)).toEqual(["Talent manager", "Marque", "Autre"]);
    expect(g.flatMap((x) => x.items.map((i) => i.contact.id))).not.toContain("c4");
  });
  it("écrit la ligne courte", () => {
    expect(texteFavori(par.get("c1")!)).toBe("★ Gianni et Marc · « réactive » (Gianni)");
    expect(texteFavori(par.get("c2")!)).toBe("★ Marc · « paie vite »");
  });
});
