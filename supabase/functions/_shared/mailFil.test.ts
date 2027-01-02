import { describe, expect, it } from "vitest";
import { mailAMontrer, mailLisible, objetTransfere, partsDuBudget, sansCitation } from "./mailFil.ts";

describe("mailFil", () => {
  it("retire la citation française et anglaise", () => {
    expect(sansCitation("Bien reçu la facture, merci !\n\nLe mar. 4 nov. 2026 à 10:02, Marc <m@x.fr> a écrit :\n> Voici la facture")).toBe("Bien reçu la facture, merci !\n[citation des messages précédents retirée]");
    expect(sansCitation("Thanks\nOn Tue, Nov 4, 2026 at 10:02 AM Marc <m@x.fr> wrote:\n> hi")).toContain("Thanks");
    expect(sansCitation("Ok\nDe : Marc\nEnvoyé : mardi\nObjet : x\nTexte ancien")).toBe("Ok\n[citation des messages précédents retirée]");
    expect(sansCitation("Bonjour\n> cité\nSuite")).toBe("Bonjour\nSuite");
  });

  it("garde un message qui commence par une citation", () => {
    expect(sansCitation("Le texte normal")).toBe("Le texte normal");
  });

  it("un mail transféré reste lisible : c'est lui le sujet (cas du 1er janvier 2027)", () => {
    const gmail = "Hello Marc, tu en penses quoi ?\n\n---------- Forwarded message ---------\nDe : Ines <ines@vardon.test>\nDate: mer. 30 déc. 2026 à 18:02\nSubject: Collab\nTo: <zoe@exemple.test>\n\nBonjour Zoé,\nNous cherchons des créateurs pour janvier.\n\nLe lun. 28 déc. 2026 à 10:00, Zoé <zoe@exemple.test> a écrit :\n> Bonjour";
    const r = sansCitation(gmail);
    expect(r).toMatch(/^Hello Marc, tu en penses quoi \?\n\n\[mail transféré[^\]]*\]\nDe : Ines/);
    expect(r).toContain("Nous cherchons des créateurs pour janvier.");
    // iPhone et Mac : l'en-tête change, et tout est cité avec « > ».
    const apple = sansCitation("Dis moi\n\nDébut du message transféré :\n\n> De: Ines <ines@vardon.test>\n> Objet: Collab\n> \n> Bonjour Zoé,\n> Le budget est de 800 €.");
    expect(apple).toContain("Le budget est de 800 €.");
    expect(apple).not.toMatch(/^>/m);
    expect(sansCitation("Begin forwarded message:\n\n> From: Ines\n> Hello")).toContain("From: Ines\nHello");
    // Outlook : comme une réponse, seul l'objet « TR : » le dit.
    const outlook = "Ton avis ?\n\nDe : Ines <ines@vardon.test>\nEnvoyé : mercredi 30 décembre 2026 18:02\nÀ : Zoé\nObjet : Collab\n\nBonjour Zoé, on vous propose une collab.";
    expect(sansCitation(outlook, { transfere: objetTransfere("TR : Collab") })).toContain("on vous propose une collab");
    expect(sansCitation(outlook)).toBe("Ton avis ?\n[citation des messages précédents retirée]");
  });

  it("le premier message du fil garde ce qu'il cite, les suivants non", () => {
    const m = "Je vous mets Marc en copie pour la suite.\n\nLe mar. 29 déc. 2026 à 09:00, Ines <ines@vardon.test> a écrit :\n> On aimerait 2 Reels en février.";
    expect(sansCitation(m, { premier: true })).toMatch(/\[échange d'avant[^\]]*\]\nLe mar\. 29 déc[\s\S]*On aimerait 2 Reels en février/);
    expect(sansCitation(m)).not.toContain("2 Reels");
    expect(sansCitation("Merci !\n> Vous confirmez ?\n> Julie", { premier: true })).toContain("Vous confirmez ?\nJulie");
    expect(sansCitation("Un mail tout simple", { premier: true })).toBe("Un mail tout simple");
  });

  it("l'objet d'un transfert", () => {
    for (const o of ["Fwd: DEMANDE", "TR : Collab", "Tr: x", "FW: x", "WG: x"]) expect(objetTransfere(o), o).toBe(true);
    for (const o of ["Re: Collab", "Re: Fwd: Collab", "Transfert de fonds", "Fwdnova", "Trésorerie : point", "Collab TR : x"]) expect(objetTransfere(o), o).toBe(false);
  });

  it("le mail à montrer à Marc : le dernier reçu, ou celui qu'il demande", () => {
    expect(mailAMontrer([false, true, false, true])).toBe(2);
    expect(mailAMontrer([true, true])).toBe(1);
    expect(mailAMontrer([false, true, false], 1)).toBe(0);
    expect(mailAMontrer([false], 9)).toBe(0);
    expect(mailAMontrer([])).toBe(-1);
  });

  it("le mail se lit bien sur un téléphone", () => {
    expect(mailLisible("Bonjour\n[image: logo.png]\n\n\n\nLe brief <https://www.nova.test/brief/janvier/2027/tres-long-chemin-avec-un-suivi?utm=1>\nhttps://nova.test/kit\nines@nova.test<mailto:ines@nova.test>"))
      .toBe("Bonjour\n\nLe brief (lien nova.test)\nhttps://nova.test/kit\nines@nova.test");
  });

  it("le dernier message est servi en entier, aucun ancien n'est sauté", () => {
    const parts = partsDuBudget([20_000, 20_000, 20_000, 20_000, 20_000, 20_000, 300], 40_000, 8_000, 400);
    expect(parts[6]).toBe(300);
    expect(parts[5]).toBe(8_000);
    expect(parts.every((p) => p >= 300)).toBe(true);
    expect(parts.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(40_000);
  });

  it("un fil court passe en entier", () => {
    expect(partsDuBudget([1_000, 2_000])).toEqual([1_000, 2_000]);
  });
});
