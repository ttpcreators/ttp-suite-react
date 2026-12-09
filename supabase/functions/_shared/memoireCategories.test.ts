import { describe, expect, it } from "vitest";
import { MEM_CATS, categorieMemoire, categorieRefusee, infoAffichee, repliAncien } from "./memoireCategories.ts";
import { memoireTriee } from "./dossierCreateur.ts";

describe("memoireCategories", () => {
  it("refus et envie sont des catégories, l'inconnu devient projet", () => {
    expect(MEM_CATS).toContain("refus");
    expect(MEM_CATS).toContain("envie");
    expect(categorieMemoire("refus")).toBe("refus");
    expect(categorieMemoire("n'importe quoi")).toBe("projet");
  });
  it("reconnaît le refus de la contrainte check (SQL pas encore lancé)", () => {
    expect(categorieRefusee({ code: "23514", message: "x" })).toBe(true);
    expect(categorieRefusee({ message: 'new row for relation "memoire_createurs" violates check constraint "memoire_createurs_categorie_check"' })).toBe(true);
    expect(categorieRefusee({ code: "42501", message: "permission denied" })).toBe(false);
    expect(categorieRefusee(null)).toBe(false);
  });
  it("repli : ancienne catégorie et préfixe, sans le doubler", () => {
    expect(repliAncien("refus", "alcool (WhatsApp, 9 déc.)")).toEqual({ categorie: "preference_tournage", info: "REFUS : alcool (WhatsApp, 9 déc.)" });
    expect(repliAncien("envie", "ENVIE : bosser avec une marque de running")).toEqual({ categorie: "objectif", info: "ENVIE : bosser avec une marque de running" });
    expect(repliAncien("projet", "x")).toBeNull();
  });
  it("affichage : préfixe ajouté aux lignes refus et envie seulement", () => {
    expect(infoAffichee("refus", "alcool")).toBe("REFUS : alcool");
    expect(infoAffichee("envie", "running")).toBe("ENVIE : running");
    expect(infoAffichee("projet", "chaîne YouTube")).toBe("chaîne YouTube");
  });
  it("tri du dossier : refus (catégorie ou préfixe), préférence, envie, puis le reste", () => {
    const t = memoireTriee([
      { info: "x" },
      { categorie: "envie", info: "running" },
      { info: "PRÉFÉRENCE : week end" },
      { categorie: "refus", info: "alcool" },
      { info: "REFUS : UGC" },
    ]).map((m) => m.info);
    expect(t).toEqual(["alcool", "REFUS : UGC", "PRÉFÉRENCE : week end", "running", "x"]);
  });
});
