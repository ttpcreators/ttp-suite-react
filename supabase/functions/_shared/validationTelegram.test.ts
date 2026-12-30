import { describe, expect, it } from "vitest";
import { DONNEE_TOUT, donneeModifier, lireConsignes, questionModifier, alerteHtml, demandeId, donneeBouton, lireClic, memeSecret, messageApres, messageProposition, texteResultat, texteTout, donneeNePasRepondre, demandeNePasRepondre, PHRASE_LECON, texteDemandeModifier, messageMaj, donneePasClair, demandePasClair, clavierPlus, clavierApres, demandeDemain, demandePrevenir } from "./validationTelegram.ts";

const ID = "0a263cc9-6bb4-4c8c-9a10-bc2b4bd16af4";
const cfg = { marcId: "42", groupeId: "-1001" };
const clic = (o: { from?: number; chat?: number; data?: string } = {}) => ({
  callback_query: { id: "cb1", data: o.data ?? donneeBouton(true, ID), from: { id: o.from ?? 42 }, message: { message_id: 7, chat: { id: o.chat ?? -1001 } } },
});

describe("memeSecret", () => {
  it("égal, différent, vide", () => {
    expect(memeSecret("abc123", "abc123")).toBe(true);
    expect(memeSecret("abc124", "abc123")).toBe(false);
    expect(memeSecret("abc", "abc123")).toBe(false);
    expect(memeSecret("", "")).toBe(false);
    expect(memeSecret(null, "x")).toBe(false);
  });
});

describe("lireClic", () => {
  it("Confirmer ou Refuser par Marc dans le groupe", () => {
    expect(lireClic(clic(), cfg)).toEqual({ ok: true, valider: true, action: ID, callbackId: "cb1", chatId: -1001, messageId: 7 });
    expect(lireClic(clic({ data: donneeBouton(false, ID) }), cfg)).toMatchObject({ ok: true, valider: false });
  });
  it("quelqu'un d'autre que Marc : refusé, même dans le groupe", () => {
    expect(lireClic(clic({ from: 99 }), cfg)).toEqual({ ok: false, raison: "inconnu", callbackId: "cb1" });
  });
  it("un autre groupe ou une discussion privée : refusé", () => {
    expect(lireClic(clic({ chat: -2002 }), cfg)).toMatchObject({ ok: false, raison: "autre_groupe" });
    expect(lireClic(clic({ chat: 42 }), cfg)).toMatchObject({ ok: false, raison: "autre_groupe" });
  });
  it("données illisibles ou réglages absents : refusé", () => {
    expect(lireClic(clic({ data: "v:pas-un-id" }), cfg)).toMatchObject({ ok: false, raison: "donnee" });
    expect(lireClic(clic({ data: `z:${ID}` }), cfg)).toMatchObject({ ok: false, raison: "donnee" });
    expect(lireClic(clic(), { marcId: "", groupeId: "-1001" })).toMatchObject({ ok: false, raison: "inconnu" });
    expect(lireClic(clic(), { marcId: "42", groupeId: "" })).toMatchObject({ ok: false, raison: "autre_groupe" });
    expect(lireClic({}, cfg)).toEqual({ ok: false, raison: "pas_un_clic" });
  });
});

describe("demandeId", () => {
  it("/id de Marc seulement", () => {
    expect(demandeId({ message: { text: "/id", from: { id: 42 }, chat: { id: -1001 } } }, "42")).toBe(-1001);
    expect(demandeId({ message: { text: "/id@ttp_validation_bot", from: { id: 42 }, chat: { id: -1001 } } }, "42")).toBe(-1001);
    expect(demandeId({ message: { text: "/id", from: { id: 99 }, chat: { id: -1001 } } }, "42")).toBeNull();
    expect(demandeId({ message: { text: "bonjour", from: { id: 42 }, chat: { id: -1001 } } }, "42")).toBeNull();
  });
});

describe("textes", () => {
  it("résultats de la base", () => {
    expect(texteResultat({ ok: true, statut: "valide" })).toContain("Validé");
    expect(texteResultat({ ok: true, statut: "ecarte" })).toContain("Refusé");
    expect(texteResultat({ ok: false, raison: "perimee" })).toContain("7 jours");
    expect(texteResultat({ ok: false, raison: "deja", statut: "valide" })).toBe("Déjà validée.");
    expect(texteResultat(null)).toContain("Erreur");
  });
  it("le message du groupe : échappé, avec ses boutons", () => {
    const m = messageProposition({ id: ID, type: "brouillon_mail", cible: "Nova <Ilona>", contexte: "De : partnerships@", contenu: "À : ilona@exemple.fr\nObjet : Contrat\n\nBonjour & merci" });
    expect(m.text).toContain("Nova &lt;Ilona&gt;");
    expect(m.text).toContain("Bonjour &amp; merci");
    expect(m.boutons.slice(0, 2).map((l) => l.map((b) => b.callback_data))).toEqual([[`v:${ID}`], [`m:${ID}`, `r:${ID}`]]);
    // Vert pour confirmer, rouge pour refuser (27 décembre 2026).
    expect([m.boutons[0][0].style, m.boutons[1][0].style, m.boutons[1][1].style]).toEqual(["success", undefined, "danger"]);
    expect(Buffer.byteLength(m.boutons[0][0].callback_data)).toBeLessThanOrEqual(64);
    expect(messageApres("X", { ok: true, statut: "valide" })).toMatch(/^✅ <b>Validé<\/b>/);
    expect(messageApres("X", { ok: true, statut: "ecarte" })).toMatch(/^❌ <b>Refusé<\/b>/);
    expect(m.boutons.slice(0, 2).flat().map((b) => b.text)).toEqual(["Confirmer l'envoi", "Modifier", "Refuser"]);
    expect(m.text).not.toMatch(/[✉⚙✅❌]|\u{FE0F}/u);
    expect(messageApres("X", { ok: false })).toBeNull();
  });
});

describe("Tout envoyer", () => {
  const clic = (data: string, from = "42") => ({ callback_query: { id: "c1", data, from: { id: from }, message: { message_id: 7, chat: { id: "-1001" } } } });
  it("seulement par Marc dans le groupe", () => {
    expect(lireClic(clic(DONNEE_TOUT), cfg)).toMatchObject({ ok: true, tout: true, valider: true });
    expect(lireClic(clic(DONNEE_TOUT, "99"), cfg)).toMatchObject({ ok: false, raison: "inconnu" });
  });
  it("le bouton n'apparaît qu'à partir de deux mails à confirmer", () => {
    const a = { id: ID, type: "brouillon_mail", cible: "Nova", contenu: "Bonjour" };
    expect(messageProposition(a, 1).boutons).toHaveLength(3);
    expect(messageProposition(a, 3).boutons[3]).toEqual([{ text: "Tout envoyer (3 sans risque)", callback_data: DONNEE_TOUT, style: "primary" }]);
    // Un mail « À lire » (un prix) n'a jamais Tout envoyer sous lui (14 décembre 2026).
    expect(messageProposition({ ...a, contenu: "Bonjour, ce serait 800 € HT." }, 3).boutons).toHaveLength(3);
    expect(messageProposition({ ...a, type: "alerte" }, 3).boutons).toHaveLength(2);
  });
  it("la bulle", () => {
    expect(texteTout(3, 0)).toBe("3 mails validés, Alfred les envoie dans la minute.");
    expect(texteTout(1, 1)).toBe("1 mail validé, Alfred l'envoie dans la minute. 1 à revoir dans la page Agents.");
    expect(texteTout(0, 0)).toBe("Plus aucun mail à confirmer.");
  });
});

describe("Modifier", () => {
  const rep = (texte: string, cite: string, from = "42", bot = true) => ({ message: { text: texte, message_id: 9, from: { id: from }, chat: { id: "-1001" }, reply_to_message: { text: cite, from: { is_bot: bot } } } });
  it("bouton Modifier sous un mail seulement", () => {
    const a = { id: ID, type: "brouillon_mail", cible: "Nova", contenu: "Bonjour" };
    expect(messageProposition(a).boutons.slice(0, 2).flat().map((b) => b.text)).toEqual(["Confirmer l'envoi", "Modifier", "Refuser"]);
    expect(lireClic({ callback_query: { id: "c", data: donneeModifier(ID), from: { id: "42" }, message: { message_id: 7, chat: { id: "-1001" } } } }, cfg)).toMatchObject({ ok: true, modifier: true, valider: false, action: ID });
    expect(messageProposition({ ...a, type: "alerte" }).boutons.flat().map((b) => b.text)).toEqual(["Confirmer", "Refuser"]);
  });
  it("la réponse de Marc à la question du bot", () => {
    const q = questionModifier(ID, "Nova");
    expect(q.endsWith(`Réf. ${ID.slice(0, 8)}`)).toBe(true);
    expect(lireConsignes(rep("plus court", q), cfg)).toEqual({ ref: ID.slice(0, 8), consignes: "plus court", chatId: -1001, messageId: 9 });
    expect(lireConsignes(rep("plus court", q, "99"), cfg)).toBeNull();
    expect(lireConsignes(rep("plus court", q, "42", false), cfg)).toBeNull();
    expect(lireConsignes(rep("plus court", "un autre message"), cfg)).toBeNull();
  });
});

describe("alerteHtml", () => {
  it("sans emoji, le titre en gras, tout échappé", () => {
    expect(alerteHtml("💶 Facture payée : F-2026-012 · Nova <SAS> · 1 500 € HT")).toBe("<b>Facture payée</b>\nF-2026-012 · Nova &lt;SAS&gt; · 1 500 € HT");
    expect(alerteHtml("🔴 Alfred ne répond plus depuis 21 h 30 : l'iMac est peut-être éteint.")).toBe("<b>Alfred ne répond plus depuis 21 h 30</b>\nL'iMac est peut-être éteint.");
    expect(alerteHtml("⚠️ Mail revenu en erreur : julie@nova.fr")).toBe("<b>Mail revenu en erreur</b>\njulie@nova.fr");
    expect(alerteHtml("Rien à mettre en titre")).toBe("Rien à mettre en titre");
  });
});

describe("Ne pas répondre (histoire 5, 5 décembre 2026)", () => {
  const a = { id: ID, type: "brouillon_mail", cible: "Nova", contenu: "Bonjour" };
  it("sur la troisième ligne, avec Plus…, sous un mail seulement", () => {
    expect(messageProposition(a).boutons[2]).toEqual([{ text: "Ne pas répondre", callback_data: `n:${ID}` }, { text: "Plus…", callback_data: `o:${ID}` }]);
    expect(donneeNePasRepondre(ID)).toBe(`n:${ID}`);
    expect(Buffer.byteLength(donneeNePasRepondre(ID))).toBeLessThanOrEqual(64);
    expect(messageProposition({ ...a, type: "alerte" }).boutons.flat().some((b) => b.text === "Ne pas répondre")).toBe(false);
  });
  it("le clic : seulement Marc, dans le groupe, et rien n'est validé", () => {
    const clicN = (from = "42") => ({ callback_query: { id: "c", data: donneeNePasRepondre(ID), from: { id: from }, message: { message_id: 7, chat: { id: "-1001" } } } });
    expect(lireClic(clicN(), cfg)).toMatchObject({ ok: true, nePasRepondre: true, valider: false, action: ID });
    expect(lireClic(clicN("99"), cfg)).toMatchObject({ ok: false, raison: "inconnu" });
    expect(lireClic({ callback_query: { id: "c", data: "n:pas-un-id", from: { id: "42" }, message: { message_id: 7, chat: { id: "-1001" } } } }, cfg)).toMatchObject({ ok: false, raison: "donnee" });
  });
  it("le message devient « Pas de réponse », sans boutons", () => {
    expect(messageApres("X", { ok: true, statut: "ecarte" }, { nePasRepondre: true })).toMatch(/^🚫 <b>Pas de réponse<\/b>\n\nX$/);
    expect(messageApres("X", { ok: true, statut: "ecarte" })).toMatch(/^❌ <b>Refusé<\/b>/);
  });
  it("la demande pour Alfred : le mail compte comme traité, ne plus le remonter", () => {
    const d = demandeNePasRepondre({ id: ID, cible: "Nova", contexte: "Brouillon r-123 · boîte partnerships", contenu: "Bonjour" });
    expect(d.texte).toContain("Ne réponds pas au mail Nova");
    expect(d.texte).toContain("boîte zéro");
    expect(d.texte).toContain("ne le repropose plus");
    expect(d.contexte).toContain(ID);
    expect(d.contexte).toContain("Brouillon r-123 · boîte partnerships");
  });
});

describe("les consignes de Modifier deviennent des leçons (histoire 2)", () => {
  it("T201 : la demande refait le mail et se termine par la phrase sur la leçon", () => {
    expect(PHRASE_LECON).toBe("Si la consigne vaut au-delà de ce mail, propose la leçon (voir « Apprendre de ses corrections »).");
    const d = texteDemandeModifier({ id: ID, cible: "Nova", contenu: "Bonjour,\nJe me permets de revenir vers vous." }, "jamais de « je me permets »");
    expect(d.texte).toContain("Modifie le mail Nova selon les consignes de Marc, puis repropose-le dans le groupe (proposer_action, brouillon_mail) : « jamais de « je me permets » »");
    expect(d.texte.endsWith(PHRASE_LECON)).toBe(true);
    expect(d.contexte).toBe(`Bouton « Modifier » de TTP Validation, proposition ${ID} (écartée). Brouillon d'origine :\nBonjour,\nJe me permets de revenir vers vous.`);
  });

  it("T201 : sans cible ni brouillon, rien ne casse, et le brouillon est coupé à 4 000 caractères", () => {
    const d = texteDemandeModifier({ id: ID, cible: null, contenu: "x".repeat(5000) }, "mets jeudi au lieu de mardi");
    expect(d.texte).toContain("Modifie le mail  selon");
    expect(d.texte.endsWith(PHRASE_LECON)).toBe(true);
    expect(d.contexte.endsWith("x".repeat(4000))).toBe(true);
    expect(d.contexte).not.toContain("x".repeat(4001));
  });
});

describe("Histoire 3 : le message du groupe suit l'état, par n'importe quel chemin", () => {
  const a = { id: ID, type: "brouillon_mail", cible: "Nova", contexte: "Relance", contenu: "Bonjour <équipe>" };
  it("trois états, en tête, sur le texte d'origine reconstruit", () => {
    const base = messageProposition(a).text;
    expect(messageMaj({ ...a, statut: "valide" })).toBe(`✅ <b>Validé</b>\n\n${base}`);
    expect(messageMaj({ ...a, statut: "ecarte" })).toBe(`❌ <b>Refusé</b>\n\n${base}`);
    expect(messageMaj({ ...a, statut: "ecarte" }, { modifie: true })).toBe(`✏️ <b>Modifié</b>\n\n${base}`);
    expect(messageApres("X", { ok: true, statut: "ecarte" }, { modifie: true })).toBe("✏️ <b>Modifié</b>\n\nX");
  });
  it("un état d'après la validation (envoyé, fait) compte comme validé", () => {
    expect(messageMaj({ ...a, statut: "fait" })).toMatch(/^✅ <b>Validé<\/b>/);
  });
  it("rien tant que la proposition attend, ni pour un état inconnu ou vide", () => {
    expect(messageMaj({ ...a, statut: "a_valider" })).toBeNull();
    expect(messageMaj({ ...a, statut: "" })).toBeNull();
    // Remise à plus tard par Marc (lot 4) : elle attend encore, son message garde ses boutons.
    expect(messageMaj({ ...a, statut: "reporte" })).toBeNull();
  });
  it("le texte reste échappé et sous la limite de Telegram", () => {
    const m = messageMaj({ ...a, contenu: "x".repeat(9000), statut: "valide" }) ?? "";
    expect(m).not.toContain("<équipe>");
    expect(m.length).toBeLessThanOrEqual(4000);
  });
});

describe("Pas clair (14 décembre 2026)", () => {
  const clic = (data: string, from = "42") => ({ callback_query: { id: "c1", data, from: { id: from }, message: { message_id: 7, chat: { id: "-1001" } } } });
  it("le clic : seulement Marc, rien n'est validé", () => {
    expect(donneePasClair(ID)).toBe(`p:${ID}`);
    expect(lireClic(clic(`p:${ID}`), cfg)).toMatchObject({ ok: true, pasClair: true, valider: false, action: ID });
    expect(lireClic(clic(`p:${ID}`, "99"), cfg)).toMatchObject({ ok: false, raison: "inconnu" });
  });
  it("la demande à Alfred : deux lignes, le mail reste à confirmer, la leçon", () => {
    const d = demandePasClair({ id: ID, cible: "À : julie@nova.fr", contexte: "ctx", contenu: "Bonjour" });
    expect(d.texte).toContain("deux lignes");
    expect(d.texte).toContain("ne le repropose pas");
    expect(d.texte.length).toBeLessThanOrEqual(2000);
    expect(d.contexte.startsWith(`Bouton « Pas clair » de TTP Validation, proposition ${ID}`)).toBe(true);
  });
  it("la bulle de Tout envoyer dit ce qui reste à lire", () => {
    expect(texteTout(3, 0, 2)).toBe("3 mails validés, Alfred les envoie dans la minute. 2 à lire restent à confirmer un par un.");
    expect(texteTout(0, 0, 2)).toBe("Aucun mail sans risque. 2 à lire restent à confirmer un par un.");
  });
});

describe("deuxième série des boutons (14 décembre 2026)", () => {
  const clic = (data: string) => ({ callback_query: { id: "c1", data, from: { id: "42" }, message: { message_id: 7, chat: { id: "-1001" } } } });
  it("chaque bouton se lit, et rien ne se valide par erreur", () => {
    expect(lireClic(clic(`o:${ID}`), cfg)).toMatchObject({ ok: true, plus: true, valider: false });
    expect(lireClic(clic(`k:${ID}`), cfg)).toMatchObject({ ok: true, retour: true, valider: false });
    expect(lireClic(clic(`d:${ID}`), cfg)).toMatchObject({ ok: true, demain: true, valider: false });
    expect(lireClic(clic(`x:${ID}`), cfg)).toMatchObject({ ok: true, annuler: true, valider: false });
    expect(lireClic(clic(`l:${ID}`), cfg)).toMatchObject({ ok: true, prevenir: true, valider: false });
    expect(lireClic(clic(`q:c:${ID}`), cfg)).toMatchObject({ ok: true, rapide: "c", valider: false, action: ID });
    expect(lireClic(clic(`q:z:${ID}`), cfg)).toMatchObject({ ok: false, raison: "donnee" });
  });
  it("toutes les données tiennent dans les 64 octets de Telegram", () => {
    for (const row of clavierPlus(ID)) for (const b of row) expect(Buffer.byteLength(b.callback_data)).toBeLessThanOrEqual(64);
    for (const row of clavierApres(ID, "Léa")) for (const b of row) expect(Buffer.byteLength(b.callback_data)).toBeLessThanOrEqual(64);
  });
  it("le clavier Plus… et le clavier après Confirmer", () => {
    expect(clavierPlus(ID).flat().map((b) => b.text)).toEqual(["Plus court", "Plus chaleureux", "Vouvoyer", "Tutoyer", "Je reviens demain", "Envoyez le brief", "Pas dispo, merci", "Envoyer demain 9 h", "Pas clair", "‹ Retour"]);
    expect(clavierApres(ID, "Léa").flat().map((b) => b.text)).toEqual(["Annuler l'envoi", "Prévenir Léa"]);
    expect(clavierApres(ID, null).flat()).toHaveLength(1);
  });
  it("la carte : Plus… et Voir le fil (lien Spark seulement)", () => {
    const a = { id: ID, type: "brouillon_mail", cible: "Nova", contenu: "Bonjour", lien_spark: "https://sparkmailapp.com/dpl/bl?token=abc" };
    const m = messageProposition(a);
    expect(m.boutons[2].map((b) => b.text)).toEqual(["Ne pas répondre", "Plus…"]);
    expect(m.boutons[3]).toEqual([{ text: "Voir le fil", url: a.lien_spark }]);
    expect(messageProposition({ ...a, lien_spark: "javascript:alert(1)" }).boutons).toHaveLength(3);
  });
  it("les demandes à Alfred : demain 9 h et prévenir", () => {
    expect(demandeDemain({ id: ID, cible: "Nova" }).texte).toContain("Ne l'envoie pas maintenant");
    expect(demandePrevenir({ id: ID, cible: "Nova" }, "Léa").texte).toContain("prevenir_createur");
    expect(messageApres("x", { ok: true, statut: "valide" }, { demain: true })).toBe("🕘 <b>Validé pour demain 9 h</b>\n\nx");
    expect(messageApres("x", { ok: true, statut: "ecarte" }, { annule: true })).toBe("↩️ <b>Envoi annulé</b>\n\nx");
  });
});
