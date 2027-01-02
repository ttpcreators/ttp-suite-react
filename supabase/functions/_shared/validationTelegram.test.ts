import { describe, expect, it } from "vitest";
import { DONNEE_TOUT, DONNEE_TOUT_ICI, DONNEE_ANNULER_LOT, DONNEE_RELIRE, donneeTout, lotDe, libelleTout, messageDecide, messageLot, consigneRapide, donneeModifier, lireConsignes, questionModifier, alerteHtml, demandeId, donneeBouton, lireClic, memeSecret, messageProposition, propositionAvecMail, texteResultat, texteTout, donneeNePasRepondre, demandeNePasRepondre, PHRASE_LECON, texteDemandeModifier, donneePasClair, demandePasClair, clavierPlus, clavierApres, demandeDemain, demandePrevenir } from "./validationTelegram.ts";
import { contextePasParti } from "./envoisValides.ts";
import { contextePerime } from "./cciLecture.ts";
import { ligneOuvrir } from "./lienApp.ts";
import { alerteOuverture } from "./pageVente.ts";
import { texteTelegramRdv } from "./rdv.ts";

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
    expect(texteResultat({ ok: true, statut: "valide" })).toBe("Il part dans 20 secondes.");
    expect(texteResultat({ ok: true, statut: "valide" }, { quoi: "prospection" })).toBe("Validé. Il part aux heures de bureau.");
    expect(texteResultat({ ok: true, statut: "valide" }, { quoi: "action" })).toBe("C'est fait dans 20 secondes.");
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
    expect(m.boutons.slice(0, 2).flat().map((b) => b.text)).toEqual(["Confirmer l'envoi", "Modifier", "Refuser"]);
    // Une seule icône, en tête du titre (2 janvier 2027) : « pas surchargé en emojis » tient toujours.
    expect(m.text.match(/\p{Extended_Pictographic}/gu)).toEqual(["✉"]);
  });
});

describe("Tout envoyer (refait le 1er janvier 2027)", () => {
  const clic = (data: string, from = "42") => ({ callback_query: { id: "c1", data, from: { id: from }, message: { message_id: 7, chat: { id: "-1001" } } } });
  const a = { id: ID, type: "brouillon_mail", cible: "Nova", contenu: "Bonjour" };
  it("seulement par Marc dans le groupe, avec sa portée", () => {
    const quand = Date.parse("2027-01-01T17:00:30.400Z");
    const lu = lireClic(clic(donneeTout(quand)), cfg);
    // Arrondi à la seconde du dessus : le mail de la carte elle même en fait toujours partie.
    expect(lu).toMatchObject({ ok: true, valider: true, tout: { ou: "groupe", jusqua: Date.parse("2027-01-01T17:00:31Z") } });
    expect(lireClic(clic(DONNEE_TOUT_ICI), cfg)).toMatchObject({ ok: true, tout: { ou: "ici" } });
    expect(lireClic(clic(DONNEE_ANNULER_LOT), cfg)).toMatchObject({ ok: true, valider: false, annulerLot: true });
    expect(lireClic(clic(DONNEE_RELIRE), cfg)).toMatchObject({ ok: true, valider: false, relire: true });
    for (const d of [donneeTout(quand), DONNEE_TOUT, DONNEE_TOUT_ICI, DONNEE_ANNULER_LOT]) expect(lireClic(clic(d, "99"), cfg)).toMatchObject({ ok: false, raison: "inconnu" });
  });
  it("une carte d'avant le 1er janvier 2027 garde sa promesse : sans risque seulement", () => {
    expect(lireClic(clic(DONNEE_TOUT), cfg)).toMatchObject({ ok: true, tout: { ou: "anciens" } });
  });
  it("le bouton dit combien de mails partent, et combien engagent", () => {
    const prix = "Bonjour, ce serait 800 € HT.";
    expect(libelleTout(lotDe(["Bonjour", "Merci"]))).toBe("Tout envoyer (2)");
    expect(libelleTout(lotDe(["Bonjour", prix]))).toBe("Tout envoyer (2, dont 1 avec un prix)");
    expect(libelleTout(lotDe([prix, "Nous acceptons l'exclusivité de 3 mois."]))).toMatch(/^Tout envoyer \(2, dont 2 qui engagent\)$/);
    expect(messageProposition(a, lotDe(["Bonjour"], 1)).boutons).toHaveLength(3);
    const m = messageProposition({ ...a, contenu: prix }, lotDe(["Bonjour", prix], 1_798_000_000_000));
    expect(m.boutons[3]).toEqual([{ text: "Tout envoyer (2, dont 1 avec un prix)", callback_data: donneeTout(1_798_000_000_000), style: "primary" }]);
    expect(Buffer.byteLength(m.boutons[3][0].callback_data)).toBeLessThanOrEqual(64);
    expect(messageProposition({ ...a, type: "alerte" }, lotDe(["x", "y", "z"], 1)).boutons).toHaveLength(2);
  });
  it("la bulle", () => {
    expect(texteTout(26)).toBe("26 mails partent dans 20 secondes.");
    expect(texteTout(1, 1)).toBe("1 mail part dans 20 secondes. 1 à revoir dans la page Agents.");
    expect(texteTout(0, 0)).toBe("Plus aucun mail à confirmer.");
  });
});

describe("plusieurs mails dans un seul message (1er janvier 2027)", () => {
  const maintenant = Date.parse("2027-01-04T10:00:00Z");
  const mail = (i: number, o: Record<string, unknown> = {}) => ({ id: `${String(i).padStart(8, "0")}-6bb4-4c8c-9a10-bc2b4bd16af4`, type: "brouillon_mail", cible: `À : m${i}@exemple.fr`, contenu: "Bonjour", contexte: null, statut: "a_valider", ...o });
  it("à confirmer : une ligne chacun, ce qui engage se voit, deux boutons", () => {
    const m = messageLot([mail(1), mail(2, { contenu: "Ce serait 800 € HT." })], { maintenant });
    expect(m.text).toContain("✉️ <b>2 MAILS À CONFIRMER</b>");
    expect(m.text).toMatch(/• m2@exemple\.fr · ⚠️ un prix/);
    expect(m.boutons.flat().map((b) => b.text)).toEqual(["Tout envoyer (2, dont 1 avec un prix)", "Les relire une par une"]);
    expect(m.fini).toBe(false);
  });
  it("après le toucher : ils partent, et on peut encore annuler", () => {
    const m = messageLot([mail(1, { statut: "valide" }), mail(2, { statut: "valide" })], { maintenant });
    expect(m.text).toMatch(/^⏳ <b>2 MAILS PARTENT<\/b>/);
    expect(m.boutons.flat().map((b) => b.text)).toEqual(["Annuler"]);
  });
  it("partis : une seule ligne, le détail replié, plus de bouton", () => {
    const m = messageLot(Array.from({ length: 26 }, (_, i) => mail(i, { statut: "envoye" })), { maintenant });
    expect(m.text.split("\n")[0]).toBe("✅ <b>26 MAILS ENVOYÉS</b>");
    expect(m.text).toContain("<blockquote expandable>");
    expect(m.boutons).toEqual([]);
    expect(m.fini).toBe(true);
  });
  it("ce qui n'est pas parti est nommé, avec la raison, et Alfred s'en occupe", () => {
    const m = messageLot([mail(1, { statut: "envoye" }), mail(2, { statut: "ecarte", contexte: contextePasParti(null, "une place est restée vide dans le mail") })], { maintenant });
    expect(m.text).toContain("✅ <b>1 MAIL ENVOYÉ</b>");
    expect(m.text).toContain("⚠️ 1 pas parti : m2@exemple.fr (une place est restée vide dans le mail). Alfred s'en occupe.");
  });
  it("la prospection validée part à part, aux heures de bureau", () => {
    const m = messageLot([mail(1, { statut: "valide" }), mail(2, { statut: "valide", contexte: "Prospection · relance" })], { maintenant });
    expect(m.text).toContain("⏳ <b>1 MAIL PART</b> (1 de prospection part aux heures de bureau)");
  });
  it("remis à plus tard : dit, mais ni compté ni envoyé avec les autres", () => {
    const cote = mail(3, { statut: "reporte", reporte_jusqu: new Date(maintenant + 3_600_000).toISOString() });
    const m = messageLot([mail(1), mail(2), cote], { maintenant });
    expect(m.text).toContain("<b>2 MAILS À CONFIRMER</b> (1 remis à plus tard)");
    expect(m.text).not.toContain("m3@exemple.fr");
    expect(m.boutons.flat().map((b) => b.text)).toEqual(["Tout envoyer (2)", "Les relire une par une"]);
    // Son heure est venue : il compte de nouveau.
    expect(messageLot([mail(1), mail(2), { ...cote, reporte_jusqu: new Date(maintenant - 1000).toISOString() }], { maintenant }).text).toContain("<b>3 MAILS À CONFIRMER</b>");
  });
  it("cent mails aux longs titres : toujours sous la limite, balises fermées", () => {
    const rows = Array.from({ length: 100 }, (_, i) => mail(i, { cible: `À : ${"très long nom ".repeat(10)}${i} <&>` }));
    for (const statut of ["a_valider", "valide", "envoye"]) {
      const m = messageLot(rows.map((r) => ({ ...r, statut })), { maintenant });
      expect(m.text.length).toBeLessThanOrEqual(4000);
      expect((m.text.match(/<blockquote/g) ?? []).length).toBe((m.text.match(/<\/blockquote>/g) ?? []).length);
      expect(m.text).toMatch(/et \d+ autres/);
    }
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
  it("une icône, le titre en capitales, le montant en gras, tout échappé", () => {
    expect(alerteHtml("💶 Facture payée : F-2026-012 · Nova <SAS> · 1 500 € HT")).toBe("💶 <b>FACTURE PAYÉE</b>\nF-2026-012 · Nova &lt;SAS&gt; · <b>1 500 € HT</b>");
    expect(alerteHtml("🔴 Alfred ne répond plus depuis 21 h 30 : l'iMac est peut-être éteint.")).toBe("🔴 <b>ALFRED NE RÉPOND PLUS DEPUIS 21 h 30</b>\nL'iMac est peut-être éteint.");
    expect(alerteHtml("⚠️ Mail revenu en erreur : julie@nova.fr")).toBe("⚠️ <b>MAIL REVENU EN ERREUR</b>\njulie@nova.fr");
    expect(alerteHtml("Rien à mettre en titre")).toBe("Rien à mettre en titre");
  });
  it("une seule icône, même quand le texte en porte plusieurs, ou celle de son sujet quand il n'en a pas", () => {
    expect(alerteHtml("💶🎉 Facture payée : Nova ✅ · 480,00 €")).toBe("💶 <b>FACTURE PAYÉE</b>\nNova · <b>480,00 €</b>");
    expect(alerteHtml("Gianni est d'accord : Nova. Il manque ton oui.")).toBe("👍 <b>GIANNI EST D'ACCORD</b>\nNova. Il manque ton oui.");
    expect(alerteHtml(texteTelegramRdv("2027-01-06", "14:00", 30))).toMatch(/^📅 <b>VISIO RÉSERVÉE<\/b>\n/);
  });
  it("les alertes écrites sans deux-points ont aussi leur titre", () => {
    expect(alerteHtml("🐞 Bug dans l'app (page Agenda, espace créateur), détail dans Diagnostic.")).toBe("🐞 <b>BUG DANS L'APP</b>\nPage Agenda, espace créateur. Détail dans Diagnostic.");
    expect(alerteHtml("🐞 Bug dans l'app, détail dans Diagnostic.")).toBe("🐞 <b>BUG DANS L'APP</b>\nDétail dans Diagnostic.");
  });
  it("une page de vente ouverte : la marque en titre, et le lien de l'app se touche", () => {
    const lien = ligneOuvrir("/?open=view&view=pagesvente&item=1");
    const ouvrir = `<a href="https://app.ttpcreators.pro/?open=view&amp;view=pagesvente&amp;item=1">Ouvrir dans l'app</a>`;
    expect(alerteHtml(`${alerteOuverture("Halto", 1)}\n${lien}`)).toBe(`👀 <b>HALTO VIENT D'OUVRIR SA PAGE DE VENTE</b>\n${ouvrir}`);
    expect(alerteHtml(`${alerteOuverture("Halto", 3)}\n${lien}`)).toBe(`👀 <b>HALTO A ROUVERT SA PAGE DE VENTE</b>\n3 fois en tout. C'est un bon moment pour lui écrire, sans dire que tu l'as vu.\n${ouvrir}`);
    // Une autre adresse que celle de l'app ne devient jamais un lien posé par nous.
    expect(alerteHtml("Nova : vu. Ouvrir dans l'app : https://autre.exemple/x")).not.toContain("<a ");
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
    const m = messageDecide({ ...a, statut: "ecarte" }, { nePasRepondre: true });
    expect(m?.text).toMatch(/^🚫 <b>PAS DE RÉPONSE<\/b> · Nova/);
    expect(m?.boutons).toEqual([]);
    expect(messageDecide({ ...a, statut: "ecarte" })?.text).toMatch(/^❌ <b>REFUSÉ<\/b>/);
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

describe("le message du groupe suit l'état, par n'importe quel chemin (1er janvier 2027)", () => {
  const maintenant = Date.parse("2027-01-04T10:00:00Z");
  const a = { id: ID, type: "brouillon_mail", cible: "Nova", contexte: "Relance", contenu: "Bonjour <équipe>" };
  const tete = (o: Record<string, unknown>, p = {}) => messageDecide({ ...a, ...o }, { maintenant, ...p })?.text.split("\n")[0];
  it("une ligne : en cours, programmé, envoyé, refusé, modifié, retiré", () => {
    expect(tete({ statut: "valide" })).toBe("⏳ <b>ENVOI EN COURS</b> · Nova");
    expect(tete({ statut: "valide", reporte_jusqu: "2027-01-05T08:00:00Z" })).toBe("🕘 <b>PART DEMAIN À 9 h</b> · Nova");
    expect(tete({ statut: "envoye" })).toBe("✅ <b>ENVOYÉ</b> · Nova");
    expect(tete({ statut: "ecarte" })).toBe("❌ <b>REFUSÉ</b> · Nova");
    expect(tete({ statut: "ecarte" }, { modifie: true })).toBe("✏️ <b>MODIFIÉ</b> · Nova");
    expect(messageDecide({ ...a, statut: "ecarte" }, { retire: "déjà fait" })?.text).toMatch(/^➖ <b>RETIRÉ<\/b> · Nova\nDéjà fait\./);
  });
  it("annuler tant que ce n'est pas parti, puis plus de bouton", () => {
    expect(messageDecide({ ...a, statut: "valide" }, { maintenant })?.boutons.flat().map((b) => b.text)).toEqual(["Annuler l'envoi"]);
    expect(messageDecide({ ...a, statut: "envoye" }, { maintenant })?.boutons).toEqual([]);
  });
  it("une action : en cours, puis faite, ou pas faite avec la raison", () => {
    const x = { ...a, type: "alerte", contexte: null };
    expect(messageDecide({ ...x, statut: "valide" })?.text).toMatch(/^⏳ <b>EN COURS<\/b>/);
    expect(messageDecide({ ...x, statut: "valide" })?.boutons.flat().map((b) => b.text)).toEqual(["Annuler"]);
    expect(messageDecide({ ...x, statut: "envoye" })?.text).toMatch(/^✅ <b>FAIT<\/b>/);
    expect(messageDecide({ ...x, statut: "ecarte", contexte: contextePasParti(null, "Gmail ne répond pas") })?.text).toMatch(/^⚠️ <b>PAS FAIT<\/b> · Nova\nGmail ne répond pas\. Alfred s'en occupe\./);
  });
  it("un mail de prospection ne dit jamais « envoyé » : il part aux heures de bureau", () => {
    for (const statut of ["valide", "envoye"]) expect(messageDecide({ ...a, contexte: "Prospection · relance", statut })?.text).toContain("Il part aux heures de bureau.");
  });
  it("un brouillon changé après la carte : rien n'est parti, Alfred renvoie la carte", () => {
    const t = messageDecide({ ...a, statut: "ecarte", contexte: contextePerime("Relance", "change") })?.text ?? "";
    expect(t).toMatch(/^⌛ <b>PÉRIMÉE<\/b> · Nova\nLe brouillon a changé\. Alfred te renvoie la carte à jour\./);
  });
  it("rien tant que la proposition attend, ni pour un état vide", () => {
    for (const statut of ["a_valider", "", "reporte"]) expect(messageDecide({ ...a, statut })).toBeNull();
  });
  it("le texte reste échappé et sous la limite de Telegram, balises fermées", () => {
    const m = messageDecide({ ...a, type: "alerte", contenu: "<&>".repeat(3000), statut: "valide" })?.text ?? "";
    expect(m).not.toContain("<&>");
    expect(m.length).toBeLessThanOrEqual(4000);
    expect(m.endsWith("</blockquote>")).toBe(true);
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
    // Un vendredi, le bouton dit le vrai jour (1er janvier 2027).
    expect(clavierPlus(ID, "lundi").flat().map((b) => b.text)).toEqual(expect.arrayContaining(["Je reviens lundi", "Envoyer lundi 9 h"]));
    expect(consigneRapide("d", "lundi")?.consigne).toContain("je reviens vers vous lundi");
    expect(clavierApres(ID, "Léa").flat().map((b) => b.text)).toEqual(["Annuler l'envoi"]);
    expect(clavierApres(ID, "Léa", { parti: true }).flat().map((b) => b.text)).toEqual(["Prévenir Léa"]);
    expect(clavierApres(ID, null, { parti: true })).toEqual([]);
  });
  it("la carte : Plus… et Voir le fil (lien Spark seulement)", () => {
    const a = { id: ID, type: "brouillon_mail", cible: "Nova", contenu: "Bonjour", lien_spark: "https://sparkmailapp.com/dpl/bl?token=abc" };
    const m = messageProposition(a);
    expect(m.boutons[2].map((b) => b.text)).toEqual(["Ne pas répondre", "Plus…"]);
    expect(m.boutons[3]).toEqual([{ text: "Voir le fil", url: a.lien_spark }]);
    expect(messageProposition({ ...a, lien_spark: "javascript:alert(1)" }).boutons).toHaveLength(3);
  });
  it("une réponse : « Lire son mail » déplie le mail reçu dans la carte, dans la limite de Telegram", () => {
    const entete = "brouillon r-1 · boîte talent · De : Talent · Objet : Re: Collab · À : Julie <julie@nova.test> · Cci : aucun";
    const a = { id: ID, type: "brouillon_mail", cible: "Nova", contexte: entete, contenu: "Bonjour Julie", lien_spark: "https://sparkmailapp.com/dpl/bl?token=abc" };
    expect(messageProposition(a).boutons[3]).toEqual([{ text: "Lire son mail", callback_data: `e:${ID}` }, { text: "Voir le fil", url: a.lien_spark }]);
    expect(messageProposition({ ...a, contexte: entete.replace("Re: Collab", "Une idée pour Nova") }).boutons[3]).toHaveLength(1);
    const clic = { callback_query: { id: "q", data: `e:${ID}`, from: { id: 7 }, message: { message_id: 3, chat: { id: -1 } } } };
    expect(lireClic(clic, { marcId: "7", groupeId: "-1" })).toMatchObject({ ok: true, valider: false, lireMail: true, action: ID });
    const recu = { de: "Julie Martin <julie@nova.test>", ts: Date.parse("2026-12-30T20:29:00Z"), texte: "Bonjour, quel est le prix pour <3 Reels> & une story ?", pieces: ["brief.pdf"] };
    const m = propositionAvecMail(a, null, recu, Date.parse("2027-01-01T18:00:00Z"));
    expect(m.text).toContain("<b>SON MAIL</b> · Julie Martin, nova.test, mercredi 30 décembre à 21 h 29\n<i>📎 brief.pdf</i>\n<blockquote expandable>Bonjour, quel est le prix pour &lt;3 Reels&gt; &amp; une story ?</blockquote>");
    expect(m.boutons.flat().map((b) => b.text)).toEqual(["Confirmer l'envoi", "Modifier", "Refuser", "Ne pas répondre", "Plus…", "Voir le fil"]);
    for (const [contenu, texte] of [["Bonjour Julie", "Bonjour & merci <b> ".repeat(600)], ["Une phrase du brouillon. ".repeat(150), "x y ".repeat(2000)]]) {
      const long = propositionAvecMail({ ...a, contenu }, null, { ...recu, texte });
      expect(long.text.length).toBeLessThanOrEqual(4000);
      expect(long.text).toMatch(/\[la suite avec « Voir le fil »\]<\/blockquote>$/);
      expect((long.text.match(/<blockquote/g) ?? []).length).toBe((long.text.match(/<\/blockquote>/g) ?? []).length);
    }
  });
  it("les demandes à Alfred : demain 9 h et prévenir", () => {
    expect(demandeDemain({ id: ID, cible: "Nova" }).texte).toContain("Ne l'envoie pas maintenant");
    expect(demandePrevenir({ id: ID, cible: "Nova" }, "Léa").texte).toContain("prevenir_createur");
  });
});
