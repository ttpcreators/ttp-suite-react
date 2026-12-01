import { describe, expect, it } from "vitest";
import { alerteHtml, demandeId, donneeBouton, lireClic, memeSecret, messageApres, messageProposition, texteResultat } from "./validationTelegram.ts";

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
    expect(lireClic(clic({ data: `x:${ID}` }), cfg)).toMatchObject({ ok: false, raison: "donnee" });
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
  it("le message du groupe : échappé, avec les deux boutons", () => {
    const m = messageProposition({ id: ID, type: "brouillon_mail", cible: "Nova <Ilona>", contexte: "De : partnerships@", contenu: "À : ilona@exemple.fr\nObjet : Contrat\n\nBonjour & merci" });
    expect(m.text).toContain("Nova &lt;Ilona&gt;");
    expect(m.text).toContain("Bonjour &amp; merci");
    expect(m.boutons[0].map((b) => b.callback_data)).toEqual([`v:${ID}`, `r:${ID}`]);
    expect(Buffer.byteLength(m.boutons[0][0].callback_data)).toBeLessThanOrEqual(64);
    expect(messageApres("X", { ok: true, statut: "valide" })).toMatch(/^✅ <b>Validé<\/b>/);
    expect(messageApres("X", { ok: true, statut: "ecarte" })).toMatch(/^❌ <b>Refusé<\/b>/);
    expect(m.boutons[0].map((b) => b.text)).toEqual(["Confirmer", "Refuser"]);
    expect(m.text).not.toMatch(/[✉️⚙️✅❌]/u);
    expect(messageApres("X", { ok: false })).toBeNull();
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
