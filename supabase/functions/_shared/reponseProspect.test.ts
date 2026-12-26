import { describe, expect, it } from "vitest";
import { classerReponse, LIEN_RDV, motsDuProspect, noteReponse, reponseSequence, tacheReponse } from "./reponseProspect.ts";

describe("classerReponse", () => {
  it("reconnaît un intérêt", () => {
    expect(classerReponse("Re: Collaboration", "Bonjour, avec plaisir ! Pouvez-vous m'envoyer vos tarifs ?")).toBe("interesse");
    expect(classerReponse("Re: Collaboration", "Hi, sounds great, can you send over the media kit?")).toBe("interesse");
    expect(classerReponse("Re: Partenariat", "Merci, je transmets en interne et je reviens vers vous.")).toBe("interesse");
    expect(classerReponse("Re: Partenariat", "On peut caler une visio jeudi ?")).toBe("interesse");
  });
  it("reconnaît un refus, même avec le mot « intéressé »", () => {
    expect(classerReponse("Re: Collaboration", "Bonjour, nous ne sommes pas intéressés, bonne journée.")).toBe("refus");
    expect(classerReponse("Re: Collaboration", "Non merci.")).toBe("refus");
    for (const x of ["Ils ne préfèrent pas donner suite à votre proposition.", "Nous regrettons de ne pas pouvoir répondre à votre demande.", "Nous sommes au regret de décliner.", "En toute transparence, elle n'est pas notre profil type."]) {
      expect(classerReponse("Re: Collab", x), x).toBe("refus");
    }
    expect(classerReponse("Re: Collab", "Je regrette de ne pas avoir répondu plus tôt, quels sont vos tarifs ?")).toBe("interesse");
    expect(classerReponse("Re: Collab", "Merci de ne plus nous contacter.")).toBe("refus");
    expect(classerReponse("Re: Collab", "Thanks but we're not interested at this time.")).toBe("refus");
    expect(classerReponse("Re: Collab", "Nous ne travaillons pas avec des agences.")).toBe("refus");
  });
  it("reconnaît un « plus tard »", () => {
    expect(classerReponse("Re: Collab", "Pas pour le moment, nos budgets sont bouclés pour cette année.")).toBe("plus_tard");
    expect(classerReponse("Re: Collab", "Revenez vers nous début 2027 svp.")).toBe("plus_tard");
    expect(classerReponse("Re: Collab", "Not right now, maybe next quarter.")).toBe("plus_tard");
  });
  it("cas réels du 25/11", () => {
    expect(classerReponse("Re: Comme convenu, des nouvelles pour 2027", "Bonjour, Et merci. Aucun budget confirmé pour le moment. Rediscutons de cela d'ici 3 semaines. À bientôt.")).toBe("plus_tard");
    expect(classerReponse("Re: Tes partenariats", "Merci beaucoup pour ton message et pour tes jolis mots sur son univers. Elle est déjà accompagnée par notre agence pour l'ensemble de ses partenariats.")).toBe("refus");
  });
  it("cas réels du 25/11, après-midi", () => {
    expect(classerReponse("Re: Tes collabs", "Merci beaucoup pour ton message et pour tes mots, c'est adorable ! J'ai déjà confié cette partie à quelqu'un qui m'accompagne sur la gestion de mes collaborations")).toBe("refus");
    expect(classerReponse("Re: Pierre, triathlète", "Bonjour, Merci pour votre message ! Nous n'avons, à date, pas de besoins sur ces sujets. Nous gardons en tête votre proposition au cas où la situation évoluerait.")).toBe("plus_tard");
  });
  it("une réponse pas claire n'est pas une « Visio »", () => {
    const t = tacheReponse("a_lire", { marque: "Marque Fictive", email: "a@b.fr", objet: "Re: x", extrait: "J'ajoute Agathe dans la boucle", jour: "2026-11-25" });
    expect(t.text).toBe("Réponse à lire : Marque Fictive");
  });
  it("laisse le reste à lire", () => {
    expect(classerReponse("Re: Collaboration intéressante ?", "Bonjour Marc,")).toBe("a_lire");
    expect(classerReponse("Re: Collab", "")).toBe("a_lire");
  });
  it("26/12 : un « ne nous intéresse pas » n'est jamais un intérêt", () => {
    for (const t of [
      "Bonjour, merci mais cette proposition ne nous intéresse pas.",
      "Bonjour, cela ne m&#39;intéresse pas, bonne continuation.",
      "Nous ne souhaitons pas collaborer pour cette saison avec vos créateurs, malgré vos tarifs.",
      "Nous ne donnerons pas suite à votre proposition commerciale.",
    ]) expect(classerReponse("Re: Collab", t), t).toBe("refus");
  });
  it("26/12 : un non suivi d'une ouverture se lit, il ne se classe pas", () => {
    expect(classerReponse("Re: Collab", "Ce format ne nous intéresse pas, mais un TikTok pourquoi pas : quels sont vos tarifs ?")).toBe("a_lire");
  });
  it("26/12 : notre mail cité derrière la réponse ne compte pas", () => {
    const cite = "Le mar. 22 déc. 2026 à 10:12, Agence Exemple <contact@agence.test> a écrit : Bonjour, voici nos tarifs et le media kit, on peut faire un appel ?";
    expect(classerReponse("Re: Collab", `Bonjour, je n&#39;ai pas la main sur ce sujet. ${cite}`)).toBe("a_lire");
    expect(classerReponse("Re: Collab", cite)).toBe("a_lire");
    expect(classerReponse("Re: Collab", "Bien noté. On Tue, Dec 22, 2026 at 10:12 AM Agence <a@b.test> wrote: we would love to share our rates")).toBe("a_lire");
    expect(classerReponse("Re: Collab", "Bien noté. Le mar. 22 déc. 2026 à 10:12, Agence Exemple <contact@ag")).toBe("a_lire");
    expect(classerReponse("Re: Collab", `Avec plaisir, vos tarifs ? ${cite}`)).toBe("interesse");
  });
  it("motsDuProspect : décode, coupe la citation, garde une date proposée", () => {
    expect(motsDuProspect("J&#39;aime l&#x27;id&eacute;e &amp; le ton")).toBe("J'aime l'id&eacute;e & le ton");
    expect(motsDuProspect("Oui !\n> ancien message")).toBe("Oui !");
    expect(motsDuProspect("On se parle le mardi 22 décembre à 10h30 ?")).toBe("On se parle le mardi 22 décembre à 10h30 ?");
    expect(motsDuProspect("Ok pour moi\nDe : Agence\nEnvoyé : mardi")).toBe("Ok pour moi");
    expect(motsDuProspect("Je vous redis pour le brief. Le mar. 22 déc. 2026 à 10:12, A <a@b.test> a écrit : x")).toBe("Je vous redis pour le brief.");
  });
  it("lit un objet réécrit par la marque", () => {
    expect(classerReponse("Demande de tarifs", "Bonjour,")).toBe("interesse");
  });
});

describe("tâches et notes", () => {
  const p = { marque: "Marque Fictive", email: "hello@marque-fictive.fr", objet: "Re: Collab", extrait: "…", jour: "2026-11-25" };
  it("refus : propose la liste, ne fait rien seul", () => {
    const t = tacheReponse("refus", p);
    expect(t.text).toBe("Refus : Marque Fictive");
    expect(t.descr).toMatch(/ne_plus_contacter/);
    expect(t.descr).toMatch(/Rien n'est fait tout seul/);
  });
  it("plus tard : tâche datée 45 jours après", () => {
    const t = tacheReponse("plus_tard", p);
    expect(t.text).toBe("Recontacter : Marque Fictive");
    expect(t.due).toBe("2027-01-09");
  });
  it("intéressé : tâche Visio avec le lien de rendez-vous", () => {
    const t = tacheReponse("interesse", { ...p, visio: { text: "Visio : Marque Fictive", descr: "Fiche" } });
    expect(t.text).toBe("Visio : Marque Fictive");
    expect(t.priority).toBe("haute");
    expect(tacheReponse("refus", p).priority).toBe("moyenne");
    expect(t.descr).toContain(LIEN_RDV);
    expect(t.descr).toContain("Fiche");
  });
  it("note et réponse de séquence", () => {
    expect(noteReponse("plus_tard", "Re: Collab")).toBe("Plus tard : Re: Collab");
    expect(reponseSequence("refus")).toBe("negative");
    expect(reponseSequence("interesse")).toBe("positive");
    expect(reponseSequence("a_lire")).toBe("a_repondu");
  });
  it("note et tâche coupées sans casser d'emoji", () => {
    // « Refus : » fait 8 caractères : l'emoji tombe pile sur la coupe à 140.
    expect(noteReponse("refus", `${"x".repeat(131)}😀`)).toBe(`Refus : ${"x".repeat(131)}`);
    const t = tacheReponse("refus", { marque: `${"M".repeat(79)}😀`, email: "a@b.fr", objet: "Re: non", extrait: "", jour: "2026-11-27" });
    expect(t.text).toBe(`Refus : ${"M".repeat(79)}`);
  });
});
