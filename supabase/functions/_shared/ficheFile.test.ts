import { describe, expect, it } from "vitest";
import { fichesAManquer, marqueDuDomaine, nomsAffiches, texteFiches } from "./ficheFile.ts";
import { normaliserTag, tagConnu } from "./contactTags.ts";

// Données fictives : marques, personnes et domaines inventés.
const AGENCE = "agence-exemple.fr";

describe("marqueDuDomaine", () => {
  it("devine la marque du domaine de la société", () => {
    expect(marqueDuDomaine("contact@nova-paris.fr")).toBe("Nova Paris");
    expect(marqueDuDomaine("Lea@Mail.Lumio.com")).toBe("Lumio");
    expect(marqueDuDomaine("presse@brume_cosmetics.co.uk")).toBe("Brume Cosmetics");
    expect(marqueDuDomaine("a@k18exemple.com")).toBe("K18exemple");
  });
  it("ne devine rien pour une messagerie grand public", () => {
    expect(marqueDuDomaine("jeanne.test@gmail.com")).toBe("");
    expect(marqueDuDomaine("x@hotmail.fr")).toBe("");
    expect(marqueDuDomaine("pas une adresse")).toBe("");
  });
});

describe("nomsAffiches", () => {
  it("lit les noms affichés d'un champ À", () => {
    const n = nomsAffiches(`"Camille Exemple" <Camille@Nova-Paris.fr>, sans.nom@lumio.com, Paul Test <paul@test-marque.fr>`);
    expect(n.get("camille@nova-paris.fr")).toBe("Camille Exemple");
    expect(n.get("paul@test-marque.fr")).toBe("Paul Test");
    expect(n.has("sans.nom@lumio.com")).toBe(false);
  });
  it("ignore un nom affiché qui est une adresse", () => {
    expect(nomsAffiches("a@b-exemple.fr <a@b-exemple.fr>").size).toBe(0);
  });
});

describe("fichesAManquer", () => {
  it("crée une fiche minimale, étiquette File d'envoi, sans touche", () => {
    const f = fichesAManquer({ champs: ["Camille Exemple <camille@nova-paris.fr>"], existants: [], liste: [], agence: AGENCE });
    expect(f).toEqual([
      { brand: "Nova Paris", person: "Camille Exemple", email: "camille@nova-paris.fr", instagram: null, tag: "File d'envoi", tone: "cyan", touches: [] },
    ]);
  });

  it("compare les adresses exactement, sans tenir compte de la casse", () => {
    const f = fichesAManquer({ champs: ["CAMILLE@nova-paris.fr, paul@nova-paris.fr"], existants: [" Camille@Nova-Paris.FR "], liste: [], agence: AGENCE });
    expect(f.map((x) => x.email)).toEqual(["paul@nova-paris.fr"]);
  });

  it("une adresse qui en contient une autre n'est pas la même (pas de joker)", () => {
    const f = fichesAManquer({ champs: ["ami@nova-paris.fr"], existants: ["xami@nova-paris.fr", "ami@nova-paris.fr.example"], liste: [], agence: AGENCE });
    expect(f.map((x) => x.email)).toEqual(["ami@nova-paris.fr"]);
  });

  it("pas de doublon : une adresse présente dans plusieurs mails donne une seule fiche", () => {
    const f = fichesAManquer({ champs: ["a@lumio.com", "A@Lumio.com, b@lumio.com", "b@lumio.com"], existants: [], liste: [], agence: AGENCE });
    expect(f.map((x) => x.email)).toEqual(["a@lumio.com", "b@lumio.com"]);
  });

  it("jamais pour une adresse de l'agence, la boîte qui envoie ou un créateur du roster", () => {
    const f = fichesAManquer({
      champs: ["moi@agence-exemple.fr, Boite.Createur@gmail.com, roster.test@gmail.com, marque@lumio.com"],
      existants: [],
      liste: [],
      agence: AGENCE,
      exclues: ["boite.createur@gmail.com", "Roster.Test@gmail.com", null],
    });
    expect(f.map((x) => x.email)).toEqual(["marque@lumio.com"]);
  });

  it("respecte la liste « ne plus contacter » (adresse ou domaine)", () => {
    const f = fichesAManquer({
      champs: ["non@lumio.com, oui@lumio.com, x@refus-exemple.fr"],
      existants: [],
      liste: [{ email: "NON@lumio.com", domaine: null }, { email: null, domaine: "@refus-exemple.fr" }],
      agence: AGENCE,
    });
    expect(f.map((x) => x.email)).toEqual(["oui@lumio.com"]);
  });

  it("messagerie grand public : nom du scouting et compte, sinon nom affiché, sinon l'adresse", () => {
    const connus = new Map([["jeanne.test@gmail.com", { nom: "Jeanne Test", handle: "@Jeanne.Test" }], ["sans.nom@gmail.com", { nom: "", handle: "compte_fictif" }]]);
    const f = fichesAManquer({
      champs: ["Jeanne <jeanne.test@gmail.com>, sans.nom@gmail.com, Lou Exemple <lou@yahoo.fr>, inconnu@hotmail.fr"],
      existants: [],
      liste: [],
      agence: AGENCE,
      connus,
    });
    expect(f.map((x) => [x.brand, x.person, x.instagram])).toEqual([
      ["Jeanne Test", "Jeanne", "@jeanne.test"],
      ["@compte_fictif", null, "@compte_fictif"],
      ["Lou Exemple", "Lou Exemple", null],
      ["inconnu@hotmail.fr", null, null],
    ]);
  });

  it("domaine de société : la marque vient du domaine, même si le scouting connaît la personne", () => {
    const f = fichesAManquer({ champs: ["lea@lumio.com"], existants: [], liste: [], agence: AGENCE, connus: new Map([["lea@lumio.com", { nom: "Léa Fictive" }]]) });
    expect(f[0]).toMatchObject({ brand: "Lumio", person: "Léa Fictive" });
  });

  it("rien à créer quand tout le monde a déjà sa fiche", () => {
    expect(fichesAManquer({ champs: ["a@lumio.com"], existants: ["a@lumio.com"], liste: [], agence: AGENCE })).toEqual([]);
    expect(fichesAManquer({ champs: [""], existants: [], liste: [], agence: AGENCE })).toEqual([]);
  });
});

describe("étiquette et compte rendu", () => {
  it("« File d'envoi » est une étiquette connue, jamais rapprochée d'une autre", () => {
    expect(tagConnu("file d'envoi")).toBe("File d'envoi");
    expect(normaliserTag("File d'envoi")).toBe("File d'envoi");
  });
  it("compte rendu court", () => {
    expect(texteFiches([])).toBe("");
    const t = texteFiches(Array.from({ length: 7 }, (_, i) => ({ brand: `Marque ${i}`, email: `m${i}@lumio.com` })));
    expect(t).toContain("7 destinataire(s)");
    expect(t).toContain("…");
  });
});
