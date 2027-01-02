import { describe, expect, it } from "vitest";
// @ts-expect-error : module JavaScript d'Alfred, sans types.
import { sansRemplissage, separerNotes, ticsIA, tonAReprendre } from "../texte.mjs";
// @ts-expect-error : module JavaScript d'Alfred, sans types.
import { messagesFor } from "../telegram.mjs";
import { problemeTexteDestinataire } from "../../../supabase/functions/_shared/texteDestinataire.ts";

const PROPRE = "Hello Léa !\n\nNova aimerait un Reel pour la rentrée, 600 € HT.\nNB : le tournage peut se faire chez toi.\nTu me dis ?";
const SALE = "Voici le message pour Léa :\nHello [prénom] !\nNova aimerait un Reel.\nÀ VÉRIFIER : le prix exact\nNote pour Marc : elle a refusé l'UGC en octobre";

describe("Alfred : le texte à envoyer ne contient que le message", () => {
  it("garde un message propre tel quel, même avec un « NB » adressé au destinataire", () => {
    expect(separerNotes(PROPRE)).toEqual({ texte: PROPRE, notes: [], trous: [] });
    expect(problemeTexteDestinataire(PROPRE)).toBeNull();
  });

  it("sort l'introduction, les « À VÉRIFIER » et les notes pour Marc, et repère les trous", () => {
    const r = separerNotes(SALE);
    expect(r.texte).toBe("Hello [prénom] !\nNova aimerait un Reel.");
    expect(r.notes).toEqual(["Voici le message pour Léa :", "À VÉRIFIER : le prix exact", "Note pour Marc : elle a refusé l'UGC en octobre"]);
    expect(r.trous).toEqual(["[prénom]"]);
  });

  it("le connecteur refuse le même brouillon, avec la raison", () => {
    expect(problemeTexteDestinataire(SALE)).toMatch(/notes pour Marc.*trous à compléter \(\[prénom\]\)/);
    expect(problemeTexteDestinataire("Bonjour Lorna,\n\nMerci pour votre retour.")).toBeNull();
  });

  it("sur Telegram, seul le message est dans le bloc à copier ; les notes passent dessous", () => {
    const [m] = messagesFor("02-copier.txt", "Pour Léa sur WhatsApp\n" + SALE);
    const copie = m.boutons?.[0]?.find((b: { copy_text?: { text: string } }) => b.copy_text)?.copy_text.text;
    expect(copie).toBe("Hello [prénom] !\nNova aimerait un Reel.");
    const [wa] = messagesFor("02-whatsapp.txt", "Pour Léa sur WhatsApp\n" + SALE);
    const bloc = wa.text.split(/<\/?pre>/)[1];
    expect(bloc).toContain("Nova aimerait un Reel");
    expect(bloc).not.toContain("Note pour Marc");
    expect(wa.plain).toContain("À compléter avant d'envoyer : [prénom]");
    expect(wa.plain).toContain("Note pour Marc : elle a refusé l'UGC en octobre");
  });
});

describe("Alfred : le bouton « J'ai envoyé »", () => {
  it("suit chaque texte WhatsApp ou à copier, avec le nom de la personne", async () => {
    // @ts-expect-error : module JavaScript d'Alfred, sans types.
    const { messageEnvoye } = await import("../telegram.mjs");
    const [wa] = messagesFor("02-whatsapp.txt", "Pour Léa sur WhatsApp · 33612345678\nHello Léa !");
    const envoye = wa.boutons.flat().find((b: { text: string }) => b.text === "J'ai envoyé");
    expect(envoye.callback_data).toBe("envoye:Léa");
    expect(messageEnvoye(envoye.callback_data)).toBe("J'ai envoyé le message à Léa (bouton « J'ai envoyé »)");
    const [copie] = messagesFor("03-copier.txt", "Message LinkedIn pour Paul\nBonjour Paul,");
    expect(copie.boutons.flat().find((b: { text: string }) => b.text === "J'ai envoyé").callback_data).toBe("envoye:Paul");
  });
});

describe("sansRemplissage : les messages à Marc vont à l'essentiel", () => {
  it("retire les lignes vides de sens en tête et en fin", () => {
    expect(sansRemplissage("Bien reçu !\nOui, payée le 28/11.\nN'hésite pas si besoin.")).toBe("Oui, payée le 28/11.");
    expect(sansRemplissage("Compris.\n\nNon, pas encore.\n\nBonne journée !")).toBe("Non, pas encore.");
  });
  it("garde un message fait d'une seule ligne, et les vraies questions", () => {
    expect(sansRemplissage("Bien reçu !")).toBe("Bien reçu !");
    expect(sansRemplissage("Oui.\nDis-moi si tu veux que je relance Julie.")).toBe("Oui.\nDis-moi si tu veux que je relance Julie.");
    expect(sansRemplissage("Parfait le brief de Nova est arrivé.")).toBe("Parfait le brief de Nova est arrivé.");
  });
});


describe("ticsIA : un texte au nom de Marc ne doit pas faire IA (humanizer, adapté au français)", () => {
  it("laisse passer un message comme Marc l'écrit", () => {
    for (const t of [
      "Hello Léa, ton reel Nova c'est jeudi 18 h. Tu as eu leur retour sur la preview ?",
      "Nova a payé ! Je te vire tes 640 € cette semaine :)",
      "Bonjour Claire,\nOn en parle 15 min cette semaine ? 🙂",
      "Aucun souci ^^ On cale un call ?",
    ]) expect(ticsIA(t), t).toBeNull();
  });

  it("repère les formules de chatbot, même avec une apostrophe courbe", () => {
    expect(ticsIA("Hello Léa, n'hésite pas à revenir vers moi !")).toMatch(/revenir vers moi/);
    expect(ticsIA("Hello Léa, n’hésite pas à revenir vers moi !")).toMatch(/revenir vers moi/);
    expect(ticsIA("Je reste à ta disposition.")).toMatch(/disposition/);
    expect(ticsIA("Dans l'attente de votre retour, belle journée")).toMatch(/attente/);
    expect(ticsIA("Une marque parfaitement alignée avec tes valeurs")).toMatch(/align/);
    expect(ticsIA("Ce serait une belle opportunité")).toMatch(/opportunit/);
    expect(ticsIA("J'espère que ce message te trouve bien")).toMatch(/trouve/);
  });

  it("repère la franchise et la compréhension récitées, relevées dans ses vrais mails (1er janvier 2027)", () => {
    for (const t of ["Je préfère être franc avec vous.", "Pour être tout à fait transparent, le budget est court.", "En toute transparence, c'est non.", "Merci d'avoir pris le temps de me répondre.", "Je comprends tout à fait votre position."]) expect(ticsIA(t), t).not.toBeNull();
    for (const t of ["Je préfère jeudi.", "Un prix transparent : 600 € HT, tout compris.", "Je comprends, on décale au 12."]) expect(ticsIA(t), t).toBeNull();
  });

  it("repère la mise en forme de chatbot et les séries d'emojis", () => {
    expect(ticsIA("Hello **Léa**")).toMatch(/gras/);
    expect(ticsIA("Le programme :\n- jeudi le reel\n- vendredi la story")).toMatch(/puces/);
    expect(ticsIA("Top ✨🚀🙌")).toMatch(/3 emojis/);
    expect(ticsIA("Top merci 🙏😊")).toBeNull();
    expect(ticsIA("Merci ! :) C'est calé ;) <3 ^^ :D")).toBeNull();
  });

  it("ne prend pas un mot pour une formule (« en sommeil » n'est pas « en somme »)", () => {
    expect(ticsIA("Le compte est en sommeil depuis juin")).toBeNull();
  });

  it("tonAReprendre donne la raison en clair, le ton familier d'abord", () => {
    expect(tonAReprendre("Hello ma belle")).toMatch(/^ton trop familier/);
    expect(tonAReprendre("Je reste à ta disposition")).toMatch(/^ça fait IA/);
    expect(tonAReprendre("Hello Léa, c'est calé pour jeudi.")).toBeNull();
    expect(tonAReprendre("Hello Inès, notre agence cherche une créatrice running.")).toMatch(/talent manager/);
    expect(tonAReprendre("Hello Inès, l'agence Kora cherche une créatrice running.")).toBeNull();
  });
});

// @ts-expect-error : module JavaScript d'Alfred, sans types.
import { sansCuisine } from "../texte.mjs";

describe("sansCuisine : pas d'id ni d'adresse rangée dans les messages à Marc", () => {
  it("retire les ids de fil, de tâche, de proposition et de brouillon", () => {
    expect(sansCuisine("Brouillon r-8404055848570400987, à confirmer. Tâche 74bb3613 cochée ; relance prévue (tâche 2e19e69b).")).toBe("Brouillon, à confirmer. Tâche cochée ; relance prévue.");
    expect(sansCuisine("Le report attend sa validation (proposition 7ad6eaca-b398-4271-a498-7bf84993ac72).")).toBe("Le report attend sa validation.");
    expect(sansCuisine("Mail à Nova (fil 1a1c0123eb25e602) prêt.")).toBe("Mail à Nova prêt.");
  });

  it("retire l'adresse rangée entre parenthèses, garde le reste", () => {
    expect(sansCuisine("Julie (cheffe de projet chez Nova, julie@nova.example) a répondu.")).toBe("Julie (cheffe de projet chez Nova) a répondu.");
  });

  it("ne touche ni aux boutons, ni aux liens, ni aux mots en hexadécimal", () => {
    const intacts = ["Bouton : Oui = oui 7ad6eaca", "Ouvrir : https://app.example/?id=544e7b12-06cb-4657-9de9-c4834235f7f1", "La tâche deadbeef reste."];
    for (const t of intacts) expect(sansCuisine(t)).toBe(t);
  });
});
