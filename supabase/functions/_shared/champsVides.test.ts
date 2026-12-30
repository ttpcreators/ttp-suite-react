import { describe, expect, it } from "vitest";
import { champOublie, infosDestinataire, prenomSur, refusChampVide, remplirChamps } from "./champsVides.ts";

const NOVA = { marque: "Nova" };

describe("remplirChamps : la salutation", () => {
  it("met le prénom quand il est sûr", () => {
    expect(remplirChamps("Bonjour [prénom],\n\nSuite", { prenom: "Julie", marque: "Nova" })).toBe("Bonjour Julie,\n\nSuite");
  });
  it.each([
    ["Bonjour [prénom],", "Bonjour la team Nova,"],
    ["Bonjour {{prenom}}, j'espère que vous allez bien !", "Bonjour la team Nova, j'espère que vous allez bien !"],
    ["Bonjour {first_name} !", "Bonjour la team Nova !"],
    ["Bonjour <prénom>,", "Bonjour la team Nova,"],
    ["Bonjour la team [marque],", "Bonjour la team Nova,"],
    ["Bonjour la team [nom de la marque],", "Bonjour la team Nova,"],
    ["Bonjour la team ,", "Bonjour la team Nova ,"],
    ["Bonjour undefined,", "Bonjour la team Nova,"],
    ["Bonjour ,", "Bonjour la team Nova,"],
    ["\nBonjour [Prénom],", "\nBonjour la team Nova,"],
  ])("sans prénom : %s", (avant, apres) => expect(remplirChamps(avant, NOVA)).toBe(apres));
  it("sans prénom ni marque (créateur) : la salutation seule", () => {
    expect(remplirChamps("Hello [prénom] !\n\nJ'ai adoré ta vidéo", {})).toBe("Hello !\n\nJ'ai adoré ta vidéo");
    expect(remplirChamps("Bonjour [prénom],", {})).toBe("Bonjour,");
    expect(remplirChamps("Bonjour ,", {})).toBe("Bonjour,");
  });
  it("ne touche pas une salutation correcte", () => {
    for (const s of ["Bonjour Julie,", "Bonjour,", "Hello !", "Bonjour la team Nova,", "Bonjour à toute l'équipe Nova,", "Bonjour Nulle Part,"]) expect(remplirChamps(s, { prenom: "Zoé", marque: "Autre" })).toBe(s);
  });
});

describe("remplirChamps : l'objet et le reste du texte", () => {
  it("remplit la marque et le créateur, enlève un prénom absent", () => {
    expect(remplirChamps("Saint-Valentin : [créateur] et [marque]", { ...NOVA, createur: "Zoé" })).toBe("Saint-Valentin : Zoé et Nova");
    expect(remplirChamps("Tes collabs, [prénom]", {})).toBe("Tes collabs");
    expect(remplirChamps("Bonjour,\n\nMerci [prénom] !", {})).toBe("Bonjour,\n\nMerci !");
  });
  it("n'invente rien : un lien ou une marque inconnue restent, donc le mail est refusé", () => {
    expect(remplirChamps("Son media kit : [lien]", NOVA)).toBe("Son media kit : [lien]");
    expect(refusChampVide("Idée", remplirChamps("Bonjour,\n\nChez [marque], on aime", {}), false)).toContain("[marque]");
  });
  it("un crochet qui n'est pas un champ n'est pas touché", () => {
    const t = "Bonjour,\n\nLa gamme [Nova] et {x: 1}";
    expect(remplirChamps(t, NOVA)).toBe(t);
  });
});

describe("prenomSur et infosDestinataire", () => {
  it("un prénom sûr : prénom et nom, adresse de la personne", () => {
    expect(prenomSur("Julie Martin", "julie.martin@nova.test")).toBe("Julie");
    expect(prenomSur("Julie Martin", "j.martin@nova.test")).toBe("Julie");
  });
  it.each([
    ["Julie Martin", "contact@nova.test"], ["Julie Martin", "presse@nova.test"], ["Service client", "sc@nova.test"],
    ["zoe_test", "zoe@exemple.test"], ["Julie", "julie@nova.test"], ["", "julie@nova.test"], ["Relations Presse", "rpnova@nova.test"],
  ])("pas sûr : %s, %s", (p, e) => expect(prenomSur(p, e)).toBe(""));
  it("jamais le nom de la marque pris pour un prénom", () => expect(prenomSur("Nova Paris", "nova@nova.test", "Nova")).toBe(""));
  it("la fiche donne la marque, jamais pour un créateur ni un nom de domaine", () => {
    const f = [{ email: "Hello@nova.test", person: "", brand: "Nova", tag: "Marque" }];
    expect(infosDestinataire(["hello@nova.test"], f)).toEqual({ marque: "Nova" });
    expect(infosDestinataire(["hello@nova.test"], [{ ...f[0], tag: "File d'envoi" }])).toEqual({});
    expect(infosDestinataire(["hello@nova.test"], [{ ...f[0], brand: "nova.com" }])).toEqual({});
    expect(infosDestinataire(["autre@nova.test"], f)).toEqual({});
  });
  it("deux destinataires : jamais un prénom seul", () => {
    const f = [{ email: "julie@nova.test", person: "Julie Martin", brand: "Nova", tag: "Marque" }];
    expect(infosDestinataire(["julie@nova.test", "paul@nova.test"], f)).toEqual({ marque: "Nova" });
  });
});

describe("champOublie : jamais un mail correct retenu", () => {
  it.each(["Bonjour la team Nova,\n\nIdée", "Bonjour,\n\nNote [image: signature] et [1]", "Hello !\n\nCoucou", "Bonjour Julie,\n\nTaille XXL, score nul", "Salut l'équipe,", "Bonjour,\n\n<https://exemple.test/kit/>"])("%s", (t) => expect(champOublie(t)).toBeNull());
  it.each(["Bonjour [prénom],", "Bonjour,\n\nSon kit : [lien]", "Bonjour la team ,", "Bonjour ,\n\nx", "Bonjour null,", "Bonjour,\n\nundefined abonnés"])("retenu : %s", (t) => expect(champOublie(t)).not.toBeNull());
  it("l'objet d'une réponse vient de l'autre : pas contrôlé", () => {
    expect(refusChampVide("Re: [Marque] demande", "Bonjour,", true)).toBeNull();
    expect(refusChampVide("[Marque] et Zoé", "Bonjour,", false)).toContain("l'objet");
  });
});
