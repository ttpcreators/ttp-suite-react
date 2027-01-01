import { describe, expect, it } from "vitest";
import { aRetenir, bilanParCreateur, nomCourt, texteParCreateur, vraieReponse, type Brut, type ContactBrut, type Recu } from "./mailsParCreateur.ts";

const le = new Date("2027-01-20T12:00:00Z");
const r = (extrait: string, objet = "Re: Léa et la lampe Nova"): Recu => ({ objet, extrait, de: "paul@nova.test", le: "2027-01-05T10:00:00Z" });
const c = (a: string, jour: string, recus: Recu[] | null = null, mails = 1): ContactBrut => ({ a, le: `${jour}T09:00:00Z`, mails, recus });
const n = (k: number, jour: string) => Array.from({ length: k }, (_, i) => c(`m${i}-${jour}@nova.test`, jour));
const OUI = "Bonjour Marc, le profil de Léa nous plaît beaucoup, pouvez-vous nous envoyer ses tarifs et son media kit ?";
const NON = "Bonjour Marc, malheureusement nous ne sommes pas intéressés pour le moment.";

describe("une vraie réponse", () => {
  it("écarte répondeurs, accusés de réception, enquêtes et cœurs", () => {
    for (const x of ["❤️ Paul Nova a réagi depuis Gmail Le lun. 28 déc.", "💚 Paul hat über Gmail reagiert", "Merci de nous avoir écrit ! Votre message est bien arrivé chez nous.", "Bonjour, un membre de l&#39;équipe vous répondra dans les plus brefs délais.", "Click here to respond to the survey! Merci !", "Toute l&#39;équipe est actuellement en congés du 23 décembre au 4 janvier", "Message bloqué Votre message à paul@nova.test a été bloqué.", "Hey there, we&#39;ve received your request and will be in touch."]) expect(vraieReponse(r(x)), x).toBe(false);
    expect(vraieReponse(r("Je reviens le 4.", "Réponse automatique : Léa et la lampe Nova"))).toBe(false);
  });
  it("garde les personnes, même pour un non", () => {
    for (const x of [OUI, NON, "Hello Marc, ça va super, c'est bien noté !"]) expect(vraieReponse(r(x)), x).toBe(true);
  });
});

describe("le bilan par créateur", () => {
  const brut: Brut = {
    depuis: "2026-10-22T00:00:00Z", sans_nom: 7,
    createurs: [
      { nom: "ZOÉ TEST", contacts: [], collabs: 0, discussions: 0 },
      { nom: "Hugo Modèle", contacts: [...n(38, "2027-01-02"), c("a@x.test", "2027-01-02", [r(NON)]), c("b@x.test", "2027-01-02", [r("❤️ Paul a réagi depuis Gmail")])], collabs: 1, discussions: 0 },
      { nom: "LÉA NORD", contacts: [...n(15, "2027-01-02"), ...["a", "b", "c"].map((x) => c(`${x}@y.test`, "2027-01-02", [r(OUI)], 2)), c("d@y.test", "2027-01-02", [r(OUI), r(NON)]), c("e@y.test", "2027-01-02", [r(NON)]), ...n(5, "2027-01-18")], collabs: 0, discussions: 2 },
      { nom: "Paul Neuf", contacts: n(25, "2027-01-15"), collabs: 0, discussions: 0 },
    ],
  };
  const b = bilanParCreateur(brut, le);
  const de = (nom: string) => b.lignes.find((l) => l.nom === nom)!;
  it("compte les marques, les réponses, et le taux sur les mails de 10 jours ou plus", () => {
    expect(de("LÉA NORD")).toMatchObject({ contactees: 25, mails: 28, reponses: 5, taux: 25, discussions: 2 });
    expect(de("Hugo Modèle")).toMatchObject({ contactees: 40, reponses: 1, taux: 3 });
    expect(de("Paul Neuf").taux).toBeNull();
    expect(b.lignes.map((l) => l.nom)).toEqual(["LÉA NORD", "Hugo Modèle", "Paul Neuf", "ZOÉ TEST"]);
  });
  it("dit ce qu'il faut retenir, et le texte d'Alfred", () => {
    expect(aRetenir(b)).toEqual(["Les marques répondent le plus pour Léa (25 %), le moins pour Hugo (3 %).", "Des réponses mais aucune collab : Léa (5 réponses).", "Aucun mail à leur nom sur la période : Zoé."]);
    const t = texteParCreateur(b, 90);
    expect(t).toContain("- Léa : 25 marque(s) contactée(s), 28 mail(s), 5 réponse(s) (25 %), 2 en négociation, 0 collab(s)");
    expect(t).toContain("Paul : 25 marque(s) contactée(s), 25 mail(s), 0 réponse(s) (trop tôt pour un taux)");
    expect(t).not.toContain("—");
  });
  it("rien à montrer : une phrase, jamais une erreur", () => {
    expect(texteParCreateur(bilanParCreateur({ depuis: "", sans_nom: 0, createurs: [] }, le), 90)).toContain("Aucun mail");
    expect(aRetenir(bilanParCreateur({ depuis: "", sans_nom: 0, createurs: [] }, le))).toEqual([]);
  });
  it("deux mêmes prénoms gardent leur nom", () => {
    expect(nomCourt("LÉA NORD", ["LÉA NORD", "Léa Sud"])).toBe("Léa Nord");
    expect(nomCourt("jean-paul test", ["jean-paul test"])).toBe("Jean-Paul");
  });
});
