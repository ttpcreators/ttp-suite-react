import { describe, expect, it } from "vitest";
import { aPublier, datePublication, lireAvecPublication, manqueDate, publicationAttendue, verifierDatePublication } from "./publication.ts";

const c = (step: number, publication_le: string | null = "2027-01-12", status = "active") => ({ step, status, publication_le });

describe("date de publication d'une collab", () => {
  it("lue pour une collab suivie, jamais pour une collab perdue ou archivée", () => {
    expect(datePublication(c(1))).toBe("2027-01-12");
    expect(datePublication(c(1, "2027-01-12", "gagnee"))).toBe("2027-01-12");
    expect(datePublication(c(1, "2027-01-12", "perdue"))).toBe("");
    expect(datePublication(c(1, "2027-01-12", "archivee"))).toBe("");
    expect(datePublication(c(1, null))).toBe("");
    expect(datePublication({ step: 1, status: "active" })).toBe("");
  });

  it("attendue jusqu'à la validation, plus rien une fois publié", () => {
    expect([1, 4, 5, 6, 11].map((n) => publicationAttendue(c(n)))).toEqual(["2027-01-12", "2027-01-12", "2027-01-12", "", ""]);
  });

  it("à publier seulement quand la marque a validé", () => {
    expect([4, 5, 6].map((n) => aPublier(c(n)))).toEqual(["", "2027-01-12", ""]);
  });

  it("sa date manque : dit tant que rien n'est publié, jamais pour une collab perdue", () => {
    expect([1, 5, 6].map((n) => !!manqueDate(c(n, null)))).toEqual([true, true, false]);
    expect(manqueDate(c(2))).toBe("");
    expect(manqueDate(c(2, null, "perdue"))).toBe("");
  });

  it("colonne pas encore créée : relit sans elle ; autre erreur : la rend telle quelle", async () => {
    const vues: string[] = [];
    const sans = await lireAvecPublication("id,step", (cols) => {
      vues.push(cols);
      return Promise.resolve(cols.includes("publication_le")
        ? { data: null, error: { code: "42703", message: "column collabs.publication_le does not exist" } }
        : { data: [{ id: "c1" }], error: null });
    });
    expect(vues).toEqual(["id,step,publication_le", "id,step"]);
    expect(sans).toEqual({ data: [{ id: "c1" }], error: null, avecDate: false });

    const panne = { data: null, error: { message: "délai dépassé" } };
    let n = 0;
    expect(await lireAvecPublication("id", () => (n++, Promise.resolve(panne)))).toEqual({ ...panne, avecDate: false });
    expect(n).toBe(1);
  });
});

describe("date reçue du connecteur", () => {
  it("les deux écritures, et vide pour effacer", () => {
    expect(verifierDatePublication("2027-01-12")).toEqual({ valeur: "2027-01-12" });
    expect(verifierDatePublication(" 5/1/2027 ")).toEqual({ valeur: "2027-01-05" });
    expect(verifierDatePublication("")).toEqual({ valeur: null });
    expect(verifierDatePublication(null)).toEqual({ valeur: null });
  });
  it("floue, avec une heure ou inexistante : refusée", () => {
    for (const x of ["fin janvier", "2027-02-30", "31/02/2027", "2027-01-12T18:00", "12/01", 20270112]) expect(verifierDatePublication(x)).toHaveProperty("erreur");
  });
});
