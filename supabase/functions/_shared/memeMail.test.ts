import { describe, expect, it } from "vitest";
import { adressesNormales, cleDeContexte, cleMail, memeCle, objetNormal, propositionsDuMemeMail, refusMailValide } from "./memeMail.ts";

const entete = (id: string, boite: string, objet: string, a: string, prefixe = "") =>
  `${prefixe}brouillon ${id} · boîte ${boite} · De : ${boite}@agence.test · Objet : ${objet} · À : ${a}`;

describe("le même mail", () => {
  it("objet sans Re, Fwd ni TR, en minuscules", () => {
    expect(objetNormal("Re: RE : Fwd: Collab  de Noël")).toBe("collab de noël");
    expect(objetNormal("TR: Devis")).toBe("devis");
  });

  it("destinataires triés, sans doublon ni nom affiché", () => {
    expect(adressesNormales("Zoé <zoe@marque.test>, ana@marque.test, ZOE@marque.test")).toBe("ana@marque.test,zoe@marque.test");
    expect(cleMail("talent", "x", "personne")).toBeNull();
  });

  it("lit la clé dans l'en-tête écrit par le serveur, même après « Prospection · »", () => {
    const k = cleDeContexte(entete("r-1", "partnerships", "Re: Le script", "b@m.test, a@m.test", "Prospection · "));
    expect(k).toEqual({ boite: "partnerships", objet: "le script", a: "a@m.test,b@m.test" });
    expect(cleDeContexte("une alerte quelconque")).toBeNull();
  });

  it("même boîte, mêmes destinataires, même objet seulement", () => {
    const k = cleMail("talent", "Le script", "a@m.test");
    expect(memeCle(k, cleMail("TALENT", "RE: le script", "A@m.test"))).toBe(true);
    expect(memeCle(k, cleMail("partnerships", "Le script", "a@m.test"))).toBe(false);
    expect(memeCle(k, cleMail("talent", "Autre sujet", "a@m.test"))).toBe(false);
    expect(memeCle(k, cleMail("talent", "Le script", "a@m.test, b@m.test"))).toBe(false);
  });

  it("trois passages pour la même réponse : les deux anciennes sont remplacées", () => {
    const k = cleMail("partnerships", "Re: Le script", "lison@marque.test");
    const r = propositionsDuMemeMail(k, [
      { id: "p1", statut: "a_valider", contexte: entete("r-1", "partnerships", "Re: Le script", "lison@marque.test") },
      { id: "p2", statut: "reporte", contexte: entete("r-2", "partnerships", "Le script", "lison@marque.test") },
      { id: "p3", statut: "a_valider", contexte: entete("r-3", "partnerships", "Autre mail", "lison@marque.test") },
      { id: "p4", statut: "a_valider", contexte: entete("r-4", "partnerships", "Le script", "lison@marque.test") },
    ], "p4");
    expect(r).toEqual({ remplacees: ["p1", "p2"], validee: null });
  });

  it("un mail déjà validé par Marc est signalé, pas remplacé", () => {
    const k = cleMail("talent", "Contrat", "camille@marque.test");
    const r = propositionsDuMemeMail(k, [{ id: "v1", statut: "valide", contexte: entete("r-9", "talent", "Contrat", "camille@marque.test") }]);
    expect(r).toEqual({ remplacees: [], validee: "v1" });
    expect(refusMailValide("v1", "r-9", "talent")).toContain("envoyer_brouillon");
  });
});
