import { describe, expect, it } from "vitest";
import { controleExclusivites, marqueDuDomaine, marquesDuMail } from "./excluMail.ts";
import type { Exclusivite } from "./exclusivites.ts";

const ex = (o: Partial<Exclusivite>): Exclusivite => ({
  id: "e1", creator: "Zoé Exemple", brand: "Marque Alpha", scope: "vêtements de sport", competitors: ["Marque Bravo", "Lumio"],
  start: "2026-12-01", end: "2027-03-01", points: [], source: "manuel", createdAt: 0, ...o,
});
const AGENCE = "agence-exemple.fr";
const jour = "2026-12-23";
const controle = (a: string[], fiches: Parameters<typeof marquesDuMail>[1], liste = [ex({})], createurs = ["ZOÉ EXEMPLE"]) =>
  controleExclusivites({ createurs, marques: marquesDuMail(a, fiches, AGENCE), liste, jour });

describe("la marque d'un mail", () => {
  it("se lit dans le domaine, jamais dans une messagerie grand public", () => {
    expect(marqueDuDomaine("contact@marque-bravo.fr")).toBe("marque bravo");
    expect(marqueDuDomaine("rp@news.lumio.co.uk")).toBe("lumio");
    expect(marqueDuDomaine("quelquun@gmail.com")).toBe("");
  });
  it("prend la fiche contact et le domaine, pas l'agence", () => {
    const m = marquesDuMail(["Jo <Jo@presse-exemple.fr>", `moi@${AGENCE}`], [{ email: "jo@presse-exemple.fr", brand: "Marque Bravo", tag: "Marque" }], AGENCE);
    expect(m.map((x) => [x.nom, x.source])).toEqual([["Marque Bravo", "fiche"], ["presse exemple", "domaine"]]);
  });
});

describe("un créateur sous exclusivité n'est pas proposé à un concurrent", () => {
  it("bloque par la fiche contact, même écrite chez une agence de presse", () => {
    const r = controle(["jo@presse-exemple.fr"], [{ email: "jo@presse-exemple.fr", brand: "Marque Bravo" }]);
    expect(r.refus).toContain("exclusivité en cours");
    expect(r.refus).toContain("Marque Alpha");
  });
  it("bloque par le domaine quand la marque n'a pas de fiche", () => {
    expect(controle(["contact@lumio.fr"], []).refus).toContain("lumio");
  });
  it("laisse passer les autres marques, un autre créateur, la marque de l'exclusivité et une exclusivité finie", () => {
    expect(controle(["contact@autre-marque.fr"], [])).toEqual({ refus: null, remarque: "" });
    expect(controle(["contact@lumio.fr"], [], [ex({})], ["Autre Personne"]).refus).toBeNull();
    expect(controle(["contact@marque-alpha.fr"], []).refus).toBeNull();
    expect(controle(["contact@lumio.fr"], [], [ex({ end: "2026-12-22" })]).refus).toBeNull();
  });
  it("prévient sans bloquer quand l'exclusivité n'est pas confirmée ou n'a pas de concurrents", () => {
    const fiche = [{ email: "contact@lumio.fr", brand: "Lumio" }];
    const attente = controle(["contact@lumio.fr"], fiche, [ex({ pending: true })]);
    expect(attente.refus).toBeNull();
    expect(attente.remarque).toContain("à vérifier");
    const sans = controle(["contact@lumio.fr"], fiche, [ex({ competitors: [] })]);
    expect(sans.refus).toBeNull();
    expect(sans.remarque).toContain("sans liste de concurrents");
  });
});
