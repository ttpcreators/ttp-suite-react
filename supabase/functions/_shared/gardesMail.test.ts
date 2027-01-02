import { describe, expect, it } from "vitest";
import { datesEvoquees, montantConnu, montantsDuTexte, refusDatePlanning, refusMontant, pieceManquante, refusNouveauFil, refusPieceJointe, texteBoucle } from "./gardesMail.ts";

const AUJ = new Date("2026-12-01T00:00:00Z");

describe("la pièce jointe annoncée", () => {
  it("refuse « ci-joint » sans pièce jointe", () => {
    expect(refusPieceJointe("Bonjour Zoé,\nVous trouverez ci-joint le media kit.", 0)).toContain("aucune n'est jointe");
    expect(refusPieceJointe("Je vous joins le devis.", 0)).toContain("Brouillon non créé");
  });
  it("laisse passer avec une pièce, un lien, ou sans annonce", () => {
    expect(refusPieceJointe("Ci-joint le media kit.", 1)).toBeNull();
    expect(refusPieceJointe("Ci-joint le lien : https://ttpcreators.pro/mediakit/zoe", 0)).toBeNull();
    expect(refusPieceJointe("Merci pour votre retour.", 0)).toBeNull();
  });
  it("la pièce de l'autre n'est pas la nôtre", () => {
    for (const t of [
      "Merci pour le brief en pièce jointe, je reviens vers vous.", "J'ai bien reçu le contrat ci-joint.", "Pouvez-vous me renvoyer le contrat signé en pièce jointe ?",
      "Merci de nous retourner le bon de commande en pièce jointe.", "Renvoyez-moi le contrat signé en PJ.", "Thanks for the attached brief!", "Ci-joint son media kit : ttpcreators.pro/mediakit/zoe",
    ]) expect(refusPieceJointe(t, 0), t).toBeNull();
    for (const t of [
      "Merci pour votre retour, vous trouverez ci-joint le contrat.", "Merci pour votre retour et vous trouverez ci-joint le contrat.", "Bien reçu, ci-joint le devis.", "Merci pour le brief en pièce jointe. Je vous joins le devis.",
      "Pouvez-vous me dire si le devis ci-joint vous convient ?", "Merci de me confirmer que le contrat ci-joint vous va.", "Could you sign the attached contract?", "Je me permets de vous envoyer le devis en pièce jointe.",
    ]) expect(refusPieceJointe(t, 0), t).not.toBeNull();
  });
  // Essayé le 2 janvier 2027 : « envoie tous les mails » faisait partir un mail sans le media kit annoncé.
  it("juste avant l'envoi : sur nos mots, pas sur le mail auquel on répond", () => {
    expect(pieceManquante("Bonjour Zoé,\nJe vous joins le media kit.", 0)).toBe(true);
    expect(pieceManquante("Bonjour Zoé,\nJe vous joins le media kit.", 1)).toBe(false);
    expect(pieceManquante("Merci, bien reçu.\n\nLe lun. 4 janv. 2027 à 10:12, Zoé <zoe@nova.test> a écrit :\n> Ci-joint le brief.", 0)).toBe(false);
  });
});

describe("les montants", () => {
  it("lit les montants en euros", () => {
    expect(montantsDuTexte("Le reel est à 1 200 € HT, la story à 300 euros, le pack à 1,5 k€.")).toEqual([1200, 300, 1500]);
    expect(montantsDuTexte("Elle a 120 000 abonnés.")).toEqual([]);
  });
  it("reconnaît le HT et le TTC", () => {
    expect(montantConnu(1440, [1200])).toBe(true);
    expect(montantConnu(1000, [1200])).toBe(true);
    expect(montantConnu(900, [1200])).toBe(false);
  });
  it("refuse un montant venu de nulle part, sauf vérifié", () => {
    expect(refusMontant("Nous proposons 950 € pour le reel.", [1200, 300], false)).toContain("950 €");
    expect(refusMontant("Nous proposons 950 € pour le reel.", [1200], true)).toBeNull();
    expect(refusMontant("Le reel reste à 1 200 €.", [1200], false)).toBeNull();
  });
});

describe("les dates face au Planning", () => {
  const plan = [{ date: "2026-12-12", title: "Publication Zoé Test × Marque Exemple" }];
  it("range les dates par sujet", () => {
    expect(datesEvoquees("La publication est prévue le 14 décembre.", AUJ)).toEqual([{ quoi: "publication", jour: "2026-12-14" }]);
    expect(datesEvoquees("On se parle le 14 décembre.", AUJ)).toEqual([]);
  });
  it("refuse une date qui contredit le Planning", () => {
    expect(refusDatePlanning("La publication est prévue le 14 décembre.", plan, AUJ)).toContain("le Planning dit le 12/12/2026");
    expect(refusDatePlanning("Publication confirmée le 12/12.", plan, AUJ)).toBeNull();
  });
  it("ne refuse rien sans événement du même type au Planning", () => {
    expect(refusDatePlanning("Le tournage aura lieu le 20 décembre.", plan, AUJ)).toBeNull();
    expect(refusDatePlanning("La publication est prévue le 14 décembre.", [], AUJ)).toBeNull();
  });
});

describe("le bon fil", () => {
  const maintenant = Date.parse("2026-12-01T12:00:00Z");
  const echanges = [{ thread_id: "abc123", created_at: "2026-11-25T10:00:00Z", subject: "Collab de décembre" }];
  it("demande de répondre dans le fil en cours", () => {
    expect(refusNouveauFil({ fil: "", nouveauFil: false, echanges, maintenant })).toContain('fil: "abc123"');
  });
  it("laisse passer une réponse, un nouveau sujet assumé ou un vieil échange", () => {
    expect(refusNouveauFil({ fil: "abc123", nouveauFil: false, echanges, maintenant })).toBeNull();
    expect(refusNouveauFil({ fil: "", nouveauFil: true, echanges, maintenant })).toBeNull();
    expect(refusNouveauFil({ fil: "", nouveauFil: false, echanges: [{ thread_id: "x", created_at: "2026-09-01T10:00:00Z" }], maintenant })).toBeNull();
  });
});

describe("les boucles", () => {
  it("dit de ne plus réessayer", () => {
    expect(texteBoucle("envoyer_brouillon")).toContain("Ne réessaie plus");
  });
});
