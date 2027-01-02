import { describe, expect, it } from "vitest";
import { carteMail, createurDuTitre, enAnglais, piecesJointes, titreCarte, versionDe, engagements, lireEntete, lireNote, nomsDestinataires, noteAvecCompte, repere, sansRisque } from "./carteMail.ts";
import { habiller } from "./miseEnPageTelegram.ts";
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
    expect(l[0]).toBe("✉️ <b>RÉPONSE À JULIE</b>\nNova · pour Léa\n👤 Julie Martin, cheffe de projet &lt;Nova&gt;, premier contact");
    expect(l[1]).toContain("Julie veut Léa");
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

  it("la carte : titre en capitales, deux lignes, citation, repère, destinataire réel, mail replié, sans id ni boîte", () => {
    const p = propositionBrouillon(brouillon("Bonjour Julie,\n\nAvec plaisir. Pouvez-vous me donner le budget prévu ?") as never, "talent", "r-84a9", NOTE);
    if ("erreur" in p) throw new Error(p.erreur);
    const html = carteMail(p) as string;
    expect(html.startsWith("✉️ <b>RÉPONSE À JULIE</b>\nNova · pour Léa\n\nJulie veut Léa pour un Reel avant Noël.\n<b>Je réponds :</b> on demande budget, droits et exclusivité.\n<blockquote>« On peut monter à 600 € ? »</blockquote>\n\n")).toBe(true);
    expect(html).toContain("À : Julie Martin\nObjet : Re: Reel de Noël");
    expect(html).toContain("<blockquote expandable>De : Talent &lt;talent@agence.fr&gt;\nÀ : Julie Martin &lt;julie@marque-exemple.fr&gt;\nCci : aucun\nObjet : Re: Reel de Noël\n\nBonjour Julie,");
    // Le Cci se lit sans déplier la carte, même quand il n'y en a pas (15 décembre 2026).
    expect(html).toContain("Objet : Re: Reel de Noël\nCci : aucun\n<blockquote expandable>");
    expect(html).toContain("<i>Sans risque : ni prix, ni date, ni droits</i>");
    expect(html).not.toContain("r-84a9");
    expect(html).not.toContain("boîte");
  });

  it("sans note structurée : « Réponse à » ou « Mail à » le destinataire, et le repère À lire", () => {
    const p = propositionBrouillon(brouillon("Ce serait 900 € HT.", { subject: "Collab" }) as never, "partnerships", "r-1", "Proposition de prix");
    if ("erreur" in p) throw new Error(p.erreur);
    const html = carteMail(p) as string;
    expect(html.startsWith("✉️ <b>MAIL À JULIE MARTIN</b>\n\nProposition de prix")).toBe(true);
    expect(html).toContain("\n\n⚠️ <b>À LIRE</b> · un prix (900 € HT)\n\n");
  });

  it("un destinataire sans nom : son adresse garde son écriture dans le titre, et un long titre aussi", () => {
    const seule = propositionBrouillon(brouillon("Bonjour", { to: "contact@nova.test", subject: "Collab" }) as never, "partnerships", "r-3", "Premier mail");
    if ("erreur" in seule) throw new Error(seule.erreur);
    expect((carteMail(seule) as string).split("\n")[0]).toBe("✉️ <b>MAIL À contact@nova.test</b>");
    const long = propositionBrouillon(brouillon("Bonjour") as never, "partnerships", "r-4", "Relance de toute l'équipe de Nova après le rendez-vous de la semaine dernière | Rien reçu.");
    if ("erreur" in long) throw new Error(long.erreur);
    expect((carteMail(long) as string).split("\n")[0]).toBe("✉️ <b>Relance de toute l'équipe de Nova après le rendez-vous de la semaine dernière</b>");
  });

  it("tient toujours dans un message de Telegram : un mail très long se raccourcit, jamais sa note ni son destinataire", () => {
    const longue = ["Réponse à Julie (Nova)", "Qui : Julie Martin, cheffe de projet", "a ".repeat(110), "b ".repeat(110), `« ${"c ".repeat(90)}»`, `En jeu : ${"d ".repeat(50)}`, `Prix conseillé : ${"e ".repeat(50)}`].join(" | ");
    const p = propositionBrouillon(brouillon("Bonjour Julie. ".repeat(400)) as never, "talent", "r-85", longue);
    if ("erreur" in p) throw new Error(p.erreur);
    const lus = (carteMail(p) as string).replace(/<[^>]+>/g, "").replace(/&(?:lt|gt|amp);/g, "x");
    expect(lus.length).toBeLessThanOrEqual(4096);
    expect(lus.length).toBeGreaterThan(3900);
    // Un mail moins long que la place permise se raccourcit aussi, quand la note est au maximum.
    for (const n of [2300, 2500, 2700]) {
      const q = propositionBrouillon(brouillon("Bonjour Julie, 800 € ".repeat(200).slice(0, n)) as never, "talent", "r-86", longue);
      if ("erreur" in q) throw new Error(q.erreur);
      expect((carteMail(q) as string).replace(/<[^>]+>/g, "").replace(/&(?:lt|gt|amp);/g, "x").length, String(n)).toBeLessThanOrEqual(4096);
    }
    for (const garde of ["RÉPONSE À JULIE", "Julie Martin, cheffe de projet", "À : Julie Martin", "(suite dans la page Agents)"]) expect(lus).toContain(garde);
  });

  it("prospection : dite sous le titre ; tout est échappé", () => {
    const p = propositionBrouillon(brouillon("Bonjour") as never, "partnerships", "r-2", "Prospection · Nouveau contact à <b>Nova</b> | Premier mail.");
    if ("erreur" in p) throw new Error(p.erreur);
    expect((carteMail(p) as string).startsWith("✉️ <b>NOUVEAU CONTACT À &lt;B&gt;NOVA&lt;/B&gt;</b>\nProspection\n\n")).toBe(true);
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
    expect(html).toContain("Cci : aucun\nEn anglais\n📎 kit.pdf");
  });
  it("deux versions du même mail restent côte à côte, avec leur lettre dans le titre", () => {
    const a = carte("Réponse à Julie (Nova) | Version A : courte | Je réponds oui.");
    const b = carte("Réponse à Julie (Nova) | Version B : détaillée | Je réponds oui avec les conditions.");
    expect(versionDe("x | Version B : détaillée")).toBe("B");
    expect(memeCle(cleDeContexte(a.contexte), cleDeContexte(b.contexte))).toBe(false);
    expect(memeCle(cleDeContexte(a.contexte), cleDeContexte(carte("Réponse à Julie (Nova) | Version A | Autre texte.").contexte))).toBe(true);
    expect((carteMail(b) as string).startsWith("✉️ <b>VERSION B · RÉPONSE À JULIE</b>\nNova\n\n")).toBe(true);
    expect(titreCarte(b.contexte)).toBe("Réponse à Julie (Nova)");
  });
});

describe("le @ d'un créateur du Scouting sur la carte (2 janvier 2027)", () => {
  const ZOE = "Zoé Test (@zoe.test)";
  it("juste après son nom, ou sur une ligne à lui, jamais deux fois", () => {
    expect(noteAvecCompte("Réponse à Zoé | Qui : Zoé Test, créatrice food à Lyon | Je propose un appel.", ZOE)).toBe("Réponse à Zoé | Qui : Zoé Test (@zoe.test), créatrice food à Lyon | Je propose un appel.");
    expect(noteAvecCompte("Réponse à Zoé | Qui : Zoé Test | Je propose un appel.", ZOE)).toBe("Réponse à Zoé | Qui : Zoé Test (@zoe.test) | Je propose un appel.");
    expect(noteAvecCompte("Réponse à Zoé | Je propose un appel.", ZOE)).toBe("Réponse à Zoé | Qui : Zoé Test (@zoe.test) | Je propose un appel.");
    // Le segment nomme son agent, ou personne : jamais le @ du créateur collé au nom d'un autre.
    expect(noteAvecCompte("Réponse à Paul | Qui : Paul Agent, agent de Zoé | Je propose un appel.", ZOE)).toBe("Réponse à Paul | Qui : Paul Agent, agent de Zoé · Zoé Test (@zoe.test) | Je propose un appel.");
    expect(noteAvecCompte("Réponse à Zoé | Qui : créatrice food à Lyon | Je propose.", ZOE)).toBe("Réponse à Zoé | Qui : créatrice food à Lyon · Zoé Test (@zoe.test) | Je propose.");
    const deja = "Réponse à Zoé | Qui : Zoé (@Zoe.test), food | Je propose un appel.";
    expect(noteAvecCompte(deja, ZOE)).toBe(deja);
    for (const sans of [null, "Zoé Test", "Zoé Test (https://youtube.com/zoe)"]) expect(noteAvecCompte("Réponse à Zoé | Je propose.", sans)).toBe("Réponse à Zoé | Je propose.");
  });
  it("une longue ligne « Qui » se coupe avant le @, jamais dedans : il reste entier, et le bon", () => {
    for (let n = 60; n < 200; n++) {
      const long = `Julie Martin, agente de Zoé chez Agence Lune, ${"elle suit trois créateurs beauté. ".repeat(6)}`.slice(0, n).trim();
      expect(lireNote(noteAvecCompte(`Réponse à Julie | Qui : ${long} | Elle propose un appel.`, ZOE)).qui, String(n)).toMatch(/ · Zoé Test \(@zoe\.test\)$/);
    }
  });
  it("« Prospection · » reste en tête, et une phrase seule garde toute sa place", () => {
    expect(noteAvecCompte("Prospection · premier message à Zoé", ZOE).startsWith("Prospection · ")).toBe(true);
    const phrase = `Zoé veut nous rejoindre : ${"je lui propose un appel, ".repeat(9)}fin`;
    expect(lireNote(noteAvecCompte(phrase, ZOE))).toMatchObject({ titre: null, qui: ZOE, lignes: [phrase] });
    expect(lireNote(noteAvecCompte("", ZOE))).toMatchObject({ titre: null, qui: ZOE, lignes: [] });
  });
  it("la carte du groupe l'affiche, et il s'ouvre d'un toucher", () => {
    const p = propositionBrouillon(brouillon("Bonjour Zoé, on s'appelle jeudi ?") as never, "talent", "r-9", noteAvecCompte("Réponse à Zoé | Je propose un appel.", "Zoé Test (@zoe.test, TikTok)"));
    if ("erreur" in p) throw new Error(p.erreur);
    const html = carteMail(p) as string;
    expect(html).toContain("👤 Zoé Test (@zoe.test, TikTok)");
    expect(habiller(html)).toContain('<a href="https://www.tiktok.com/@zoe.test">@zoe.test</a>');
  });
});

describe("le piège sur la carte (15 décembre 2026)", () => {
  it("passe en tête des segments en plus, avec ⚠️", () => {
    const p = propositionBrouillon(brouillon("Bonjour Julie, merci pour votre retour.") as never, "talent", "r-7", "Réponse à Julie (Nova) | Nova envoie son contrat. | Je réponds : on recadre les droits. | En jeu : 1 200 € HT | Piège : droits illimités demandés");
    if ("erreur" in p) throw new Error(p.erreur);
    expect(carteMail(p)).toContain("<i>⚠️ Piège : droits illimités demandés</i>\n<i>En jeu : 1 200 € HT</i>");
  });
});
