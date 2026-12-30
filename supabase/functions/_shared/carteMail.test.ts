import { describe, expect, it } from "vitest";
import { carteMail, createurDuTitre, enAnglais, piecesJointes, titreCarte, versionDe, engagements, lireEntete, lireNote, nomsDestinataires, repere, sansRisque } from "./carteMail.ts";
import { propositionBrouillon } from "./verrouAgent.ts";
import { cleDeContexte, memeCle } from "./memeMail.ts";

const brouillon = (texte: string, extra: Record<string, unknown> = {}) => ({
  from: "Talent <talent@agence.fr>", to: "Julie Martin <julie@marque-exemple.fr>", cc: "", bcc: "", subject: "Re: Reel de Noël",
  texte, pieces: [], claude: true, ...extra,
});
const NOTE = "Réponse à Julie (Nova) pour Léa | Julie veut Léa pour un Reel avant Noël. | Je réponds : on demande budget, droits et exclusivité. | « On peut monter à 600 € ? »";

describe("la carte d'un mail (14 décembre 2026)", () => {
  it("lit l'en-tête écrit par le serveur, avec la note d'Alfred", () => {
    const p = propositionBrouillon(brouillon("Bonjour Julie") as never, "talent", "r-84", NOTE);
    if ("erreur" in p) throw new Error(p.erreur);
    const e = lireEntete(p.contexte);
    expect(e).toMatchObject({ de: "Talent <talent@agence.fr>", objet: "Re: Reel de Noël", a: "Julie Martin <julie@marque-exemple.fr>", prospection: false });
    expect(e?.note).toBe(NOTE);
    expect(lireEntete("Pourquoi : relance")).toBeNull();
  });

  it("la signature est dite sur la carte, et la note d'Alfred reste lue", () => {
    const p = propositionBrouillon(brouillon("Bonjour Julie", { corps: ['text/html\nBonjour<div class="ttp-signature">Alex</div>'] }) as never, "talent", "r-84", NOTE, "aucun (raison)");
    if ("erreur" in p) throw new Error(p.erreur);
    expect(lireEntete(p.contexte)).toMatchObject({ cci: "aucun (raison)", signature: "ajoutée", note: NOTE });
    expect(carteMail(p)).toContain("Signature : ajoutée");
    // Une carte déposée avant : rien n'est affirmé.
    const avant = propositionBrouillon(brouillon("Bonjour Julie") as never, "talent", "r-84", NOTE);
    if ("erreur" in avant) throw new Error(avant.erreur);
    expect(lireEntete(avant.contexte)?.signature).toBe("");
    expect(carteMail(avant)).not.toContain("Signature");
  });

  it("découpe la note : titre, deux lignes, citation", () => {
    expect(lireNote(NOTE)).toEqual({
      titre: "Réponse à Julie (Nova) pour Léa",
      lignes: ["Julie veut Léa pour un Reel avant Noël.", "Je réponds : on demande budget, droits et exclusivité."],
      citation: "On peut monter à 600 € ?",
      extras: [],
      suite: null,
    });
    // Une note libre s'affiche telle quelle, sans titre.
    expect(lireNote("Relance la facture de novembre")).toEqual({ titre: null, lignes: ["Relance la facture de novembre"], citation: null, extras: [], suite: null });
  });

  it("« Qui : » s'affiche juste sous le titre, échappé (27 décembre 2026)", () => {
    const note = NOTE.replace(" | Julie veut", " | Qui : Julie Martin, cheffe de projet <Nova>, premier contact | Julie veut");
    const p = propositionBrouillon(brouillon("Bonjour Julie") as never, "talent", "r-84", note);
    if ("erreur" in p) throw new Error(p.erreur);
    const l = String(carteMail({ contexte: p.contexte, contenu: p.contenu })).split("\n\n");
    expect(l[1]).toBe("👤 Julie Martin, cheffe de projet &lt;Nova&gt;, premier contact");
    expect(l[2]).toContain("Julie veut Léa");
  });

  it("les noms des destinataires", () => {
    expect(nomsDestinataires("Julie Martin <julie@x.fr>, b@y.fr")).toBe("Julie Martin, b@y.fr");
    expect(nomsDestinataires("a@x.fr, b@x.fr, c@x.fr, d@x.fr")).toBe("a@x.fr, b@x.fr et 2 autres");
  });

  it("repère ce qui engage l'agence", () => {
    expect(engagements("Bonjour, pour ce Reel ce serait 800 € HT.")).toEqual(["un prix (800 € HT)"]);
    expect(engagements("On tourne jeudi 18 décembre, en exclusivité 3 mois, avec droits d'usage 6 mois.")).toEqual(["une date (jeudi 18 décembre)", "une exclusivité", "des droits"]);
    expect(engagements("Je vous envoie le contrat à signer.")).toEqual(["un contrat"]);
    expect(engagements("Bonjour,\n\nVoici le devis.\n\nPièces jointes : devis-nova.pdf")).toEqual(["une pièce jointe (devis-nova.pdf)"]);
  });

  it("une relance de facture reste sans risque : le montant et l'échéance sont déjà dus", () => {
    expect(sansRisque("Bonjour Julie,\n\nPetit rappel : la facture 2026-301 de 1 200 € HT arrivait à échéance le 10 décembre. Pourriez-vous me confirmer le virement ?\n\nBelle journée")).toBe(true);
    expect(sansRisque("Bonjour,\n\nMerci pour votre retour, je reviens vers vous très vite.")).toBe(true);
  });

  it("le fil cité sous le mail ne compte pas", () => {
    expect(sansRisque("Merci Julie, c'est noté.\n\nLe jeu. 12 déc. 2026, Julie a écrit :\n> Budget 800 € jeudi 18 décembre")).toBe(true);
  });

  it("repère « À lire » ou « Sans risque »", () => {
    expect(repere("Ce serait 800 € HT.")).toEqual({ aLire: true, texte: "À lire : un prix (800 € HT)" });
    expect(repere("Merci !").aLire).toBe(false);
  });

  it("la carte : titre, deux lignes, citation, repère, destinataire réel, mail replié, sans id ni boîte", () => {
    const p = propositionBrouillon(brouillon("Bonjour Julie,\n\nAvec plaisir. Pouvez-vous me donner le budget prévu ?") as never, "talent", "r-84a9", NOTE);
    if ("erreur" in p) throw new Error(p.erreur);
    const html = carteMail(p) as string;
    expect(html.startsWith("<b>Réponse à Julie (Nova) pour Léa</b>\n\nJulie veut Léa pour un Reel avant Noël.\nJe réponds : on demande budget, droits et exclusivité.\n\n<blockquote>« On peut monter à 600 € ? »</blockquote>")).toBe(true);
    expect(html).toContain("À : Julie Martin · Objet : Re: Reel de Noël");
    expect(html).toContain("<blockquote expandable>De : Talent &lt;talent@agence.fr&gt;\nÀ : Julie Martin &lt;julie@marque-exemple.fr&gt;\nCci : aucun\nObjet : Re: Reel de Noël\n\nBonjour Julie,");
    // Le Cci se lit sans déplier la carte, même quand il n'y en a pas (15 décembre 2026).
    expect(html).toContain("Objet : Re: Reel de Noël\nCci : aucun\n");
    expect(html).toContain("<i>Sans risque : ni prix, ni date, ni droits</i>");
    expect(html).not.toContain("r-84a9");
    expect(html).not.toContain("boîte");
  });

  it("sans note structurée : « Réponse à » ou « Mail à » le destinataire, et le repère À lire", () => {
    const p = propositionBrouillon(brouillon("Ce serait 900 € HT.", { subject: "Collab" }) as never, "partnerships", "r-1", "Proposition de prix");
    if ("erreur" in p) throw new Error(p.erreur);
    const html = carteMail(p) as string;
    expect(html.startsWith("<b>Mail à Julie Martin</b>\n\nProposition de prix")).toBe(true);
    expect(html).toContain("⚠️ <b>À lire : un prix (900 € HT)</b>");
  });

  it("prospection : le préfixe en tête du titre ; tout est échappé", () => {
    const p = propositionBrouillon(brouillon("Bonjour") as never, "partnerships", "r-2", "Prospection · Nouveau contact à <b>Nova</b> | Premier mail.");
    if ("erreur" in p) throw new Error(p.erreur);
    expect((carteMail(p) as string).startsWith("<b>Prospection · Nouveau contact à &lt;b&gt;Nova&lt;/b&gt;</b>")).toBe(true);
  });
});

describe("la carte, deuxième série (14 décembre 2026)", () => {
  const NOTE2 = "Réponse à Julie (Nova) pour Léa | Julie veut Léa pour un Reel. | Je propose : 900 € HT. | En jeu : 900 € HT, Julie attend depuis 2 jours | Prix conseillé : 700 à 900 € | Historique : 3e échange, dernier deal 800 € en octobre | Humeur : pressée | Ensuite : j'attends sa réponse jusqu'à jeudi";
  const carte = (note: string, texte = "Bonjour Julie, ce serait 900 € HT.", extra: Record<string, unknown> = {}) => {
    const p = propositionBrouillon(brouillon(texte, extra) as never, "talent", "r-9", note);
    if ("erreur" in p) throw new Error(p.erreur);
    return p;
  };
  it("ce qui est en jeu, le prix conseillé, l'historique et l'humeur, en petit ; la suite après validation seulement", () => {
    const p = carte(NOTE2);
    const avant = carteMail(p) as string;
    expect(avant).toContain("<i>En jeu : 900 € HT, Julie attend depuis 2 jours</i>\n<i>Prix conseillé : 700 à 900 €</i>\n<i>Historique : 3e échange, dernier deal 800 € en octobre</i>");
    expect(avant).not.toContain("Humeur");
    expect(avant).not.toContain("Ensuite");
    expect(carteMail(p, 3000, { apres: true })).toContain("<b>Ensuite :</b> j'attends sa réponse jusqu'à jeudi");
  });
  it("le créateur du titre, la langue, les pièces jointes", () => {
    expect(createurDuTitre("Réponse à Julie (Nova) pour Léa")).toBe("Léa");
    expect(createurDuTitre("Relance à Julie (Nova)")).toBeNull();
    expect(enAnglais("Hi Julie, thank you for your message. We would love to work with you, please send the brief. Best regards")).toBe(true);
    expect(enAnglais("Bonjour Julie, merci pour votre message, nous serions ravis.")).toBe(false);
    expect(piecesJointes("Bonjour\n\nPièces jointes : kit.pdf, tarifs.pdf")).toBe("kit.pdf, tarifs.pdf");
    const html = carteMail(carte("Réponse à Julie | Je réponds. | Merci.", "Hi Julie, thank you for your message. We would love to work with you, please send the brief. Best regards", { pieces: [{ nom: "kit.pdf" }] })) as string;
    expect(html).toContain("Réponse en anglais\n📎 kit.pdf");
  });
  it("deux versions du même mail restent côte à côte, avec leur lettre dans le titre", () => {
    const a = carte("Réponse à Julie (Nova) | Version A : courte | Je réponds oui.");
    const b = carte("Réponse à Julie (Nova) | Version B : détaillée | Je réponds oui avec les conditions.");
    expect(versionDe("x | Version B : détaillée")).toBe("B");
    expect(memeCle(cleDeContexte(a.contexte), cleDeContexte(b.contexte))).toBe(false);
    expect(memeCle(cleDeContexte(a.contexte), cleDeContexte(carte("Réponse à Julie (Nova) | Version A | Autre texte.").contexte))).toBe(true);
    expect((carteMail(b) as string).startsWith("<b>Version B · Réponse à Julie (Nova)</b>")).toBe(true);
    expect(titreCarte(b.contexte)).toBe("Réponse à Julie (Nova)");
  });
});

describe("le piège sur la carte (15 décembre 2026)", () => {
  it("passe en tête des segments en plus, avec ⚠️", () => {
    const p = propositionBrouillon(brouillon("Bonjour Julie, merci pour votre retour.") as never, "talent", "r-7", "Réponse à Julie (Nova) | Nova envoie son contrat. | Je réponds : on recadre les droits. | En jeu : 1 200 € HT | Piège : droits illimités demandés");
    if ("erreur" in p) throw new Error(p.erreur);
    expect(carteMail(p)).toContain("<i>⚠️ Piège : droits illimités demandés</i>\n<i>En jeu : 1 200 € HT</i>");
  });
});
