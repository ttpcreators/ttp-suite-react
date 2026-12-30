import { describe, expect, it } from "vitest";
import { createursEnCopie, refusCopies } from "./cciGarde.ts";

const annuaire = [
  { nom: "Zoé Exemple", adresses: ["zoe@perso.test", "", null, "zoe@agence.test"] },
  { nom: "Hugo Modèle", adresses: ["hugo@perso.test", "hugo@agence.test"] },
];
const base = { enCopie: [{ nom: "Hugo Modèle", adresse: "hugo@agence.test" }], nommes: [] as string[], cites: [] as string[], citesObjet: [] as string[], reponse: false, envoi: false };

describe("les créateurs en copie", () => {
  it("reconnus par toutes leurs adresses, alias compris, sans tenir compte de la casse", () => {
    expect(createursEnCopie(["Hugo <HUGO@agence.test>", "associe@exemple.test"], annuaire)).toEqual([{ nom: "Hugo Modèle", adresse: "hugo@agence.test" }]);
    expect(createursEnCopie(["zoe@perso.test", "zoe@perso.test"], annuaire)).toHaveLength(1);
    expect(createursEnCopie([], annuaire)).toEqual([]);
    expect(createursEnCopie([""], annuaire)).toEqual([]);
  });
});

describe("un créateur ne voit pas les mails d'un autre", () => {
  it("refus : le mail nomme ou cite quelqu'un d'autre, à la préparation comme à l'envoi", () => {
    expect(refusCopies({ ...base, nommes: ["Zoé Exemple"] })).toContain("concerne Zoé Exemple");
    expect(refusCopies({ ...base, cites: ["Zoé Exemple"], envoi: true })).toMatch(/^Rien n'est envoyé : Hugo Modèle/);
  });
  it("accord : nommé dans l'appel, ou cité dans le mail, même avec d'autres", () => {
    expect(refusCopies({ ...base, nommes: ["HUGO MODELE"] })).toBeNull();
    expect(refusCopies({ ...base, cites: ["Zoé Exemple", "Hugo Modèle"] })).toBeNull();
  });
  it("personne d'identifié : refus à la préparation, pas à l'envoi", () => {
    expect(refusCopies(base)).toContain("`concerne`");
    expect(refusCopies({ ...base, envoi: true })).toBeNull();
  });
  it("une réponse dont l'objet nomme un autre créateur", () => {
    const r = { ...base, nommes: ["Hugo Modèle"], cites: ["Zoé Exemple"], citesObjet: ["Zoé Exemple"] };
    expect(refusCopies({ ...r, reponse: true })).toContain("nouveau mail");
    expect(refusCopies(r)).toBeNull();
    expect(refusCopies({ ...r, reponse: true, citesObjet: ["Zoé Exemple", "Hugo Modèle"] })).toBeNull();
  });
  it("sans créateur en copie : rien à redire", () => {
    expect(refusCopies({ ...base, enCopie: [], nommes: ["Zoé Exemple"] })).toBeNull();
  });
});
