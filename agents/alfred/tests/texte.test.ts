import { describe, expect, it } from "vitest";
// @ts-expect-error : module JavaScript d'Alfred, sans types.
import { sansRemplissage, separerNotes } from "../texte.mjs";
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
    const bloc = wa.text.split("```")[1];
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

