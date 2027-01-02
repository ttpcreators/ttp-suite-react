import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error module .mjs sans types
import { depuisQuand, ecrirePannes, etatEcoute, lireDeparts, lirePannes, MISE_A_JOUR, noterArret, noterDepart, tourDesPannes } from "../pannes.mjs";
// @ts-expect-error module .mjs sans types
import { etatsWhatsApp, messagesFor } from "../telegram.mjs";
// @ts-expect-error module .mjs sans types
import { etatLecture } from "../whatsapp.mjs";

const PANNE = { nom: "L'envoi WhatsApp", geste: "Refais le QR code." };
const a = (j: string, h: string) => ({ maintenant: new Date(`${j}T${h}:00+01:00`) });

describe("les pannes, dites tant qu'elles durent (1er janvier 2027)", () => {
  it("dite quand elle arrive, une fois par jour à partir de 9 h, puis quand c'est réparé", () => {
    let t = tourDesPannes({}, { wa: PANNE }, a("2026-12-30", "15:00"));
    expect(t.message).toBe("TECHNIQUE : une chose ne marche pas.\n• **L'envoi WhatsApp**, depuis aujourd'hui. Refais le QR code.");
    t = tourDesPannes(t.pannes, { wa: PANNE }, a("2026-12-30", "16:00"));
    expect(t.message).toBeNull();
    t = tourDesPannes(t.pannes, { wa: PANNE }, a("2026-12-31", "08:00"));
    expect(t.message).toBeNull();
    t = tourDesPannes(t.pannes, { wa: PANNE }, a("2026-12-31", "09:00"));
    expect(t.message).toContain("depuis hier");
    t = tourDesPannes(t.pannes, { wa: PANNE }, a("2027-01-01", "09:00"));
    expect(t.message).toContain("depuis 2 jours");
    t = tourDesPannes(t.pannes, { wa: null }, a("2027-01-01", "11:00"));
    expect(t).toEqual({ pannes: {}, message: "**Réparé** : L'envoi WhatsApp." });
  });
  it("se tait la nuit, sans oublier au matin", () => {
    const nuit = tourDesPannes({}, { wa: PANNE }, a("2026-12-30", "22:30"));
    expect(nuit.message).toBeNull();
    expect(tourDesPannes(nuit.pannes, { wa: PANNE }, a("2026-12-31", "09:00")).message).toContain("depuis hier");
  });
  it("un seul message pour plusieurs pannes, et une panne non vérifiée ne bouge pas", () => {
    const t = tourDesPannes({}, { wa: PANNE, "outil:x": { nom: "Le radar", geste: "Dis-le à Claude." } }, a("2027-01-01", "09:00"));
    expect(t.message?.split("\n")).toHaveLength(3);
    expect(tourDesPannes(t.pannes, {}, a("2027-01-01", "10:00"))).toEqual({ pannes: t.pannes, message: null });
  });
  it("ne redit pas ce que l'alerte immédiate vient de dire", () => {
    const t = tourDesPannes({}, { wa: PANNE }, { ...a("2027-01-01", "11:00"), dejaDites: ["wa"] });
    expect(t.message).toBeNull();
    expect(tourDesPannes(t.pannes, { wa: PANNE }, a("2027-01-02", "09:00")).message).toContain("depuis hier");
    expect(tourDesPannes(t.pannes, { wa: null }, { ...a("2027-01-01", "12:00"), dejaDites: ["wa"] }).message).toBeNull();
  });
  it("le fichier : relu tel quel, abîmé il repart de zéro", () => {
    const dir = mkdtempSync(join(tmpdir(), "alfred-pannes-"));
    mkdirSync(join(dir, "etat"));
    expect(lirePannes(dir)).toEqual({});
    ecrirePannes(dir, { wa: { ...PANNE, depuis: "2026-12-30T10:00:00Z", dit: null } });
    expect(lirePannes(dir).wa.nom).toBe(PANNE.nom);
    writeFileSync(join(dir, "etat/pannes.json"), "{");
    expect(lirePannes(dir)).toEqual({});
    rmSync(dir, { recursive: true, force: true });
    expect(depuisQuand("2026-12-31T23:30:00Z", new Date("2027-01-01T08:00:00Z"))).toBe("depuis aujourd'hui"); // 0 h 30 à Paris
  });
  it("WhatsApp : l'envoi et la lecture tombent séparément, un état pas clair ne dit rien", () => {
    expect(Object.keys(etatsWhatsApp({ pont: "deconnecte", lecture: { etat: "ok" } }))).toEqual(["whatsapp-envoi", "whatsapp-lecture"]);
    expect(etatsWhatsApp({ pont: "connecte" })).toEqual({ "whatsapp-envoi": null });
    expect(etatsWhatsApp({ pont: "inconnu", lecture: { etat: "inconnue" } })).toEqual({});
    expect(etatsWhatsApp({ lecture: { etat: "refusee" } })["whatsapp-lecture"].geste).toContain("Accès complet au disque");
    const midi = new Date("2027-01-01T12:00:00Z");
    expect(etatLecture(new Date("2026-12-30T21:21:00Z"), midi)).toEqual({ etat: "muette", depuis: "2026-12-30T21:21:00.000Z" });
    expect(etatLecture(new Date("2027-01-01T08:00:00Z"), midi)).toEqual({ etat: "ok" });
    expect(etatLecture(null, midi)).toEqual({ etat: "inconnue" });
  });
  it("le message passe le nettoyage de Telegram sans rien perdre", () => {
    const { message } = tourDesPannes({}, { wa: etatsWhatsApp({ pont: "deconnecte" })["whatsapp-envoi"] }, a("2027-01-01", "09:00"));
    const texte = messagesFor("technique.txt", message).map((m: { text: string }) => m.text).join("\n");
    expect(texte).toContain("TECHNIQUE");
    expect(texte).toContain("installer");
  });
});

describe("l'écoute qui redémarre en boucle (30 décembre 2026)", () => {
  const dans = (fn: (dir: string) => void) => {
    const dir = mkdtempSync(join(tmpdir(), "alfred-ecoute-"));
    mkdirSync(join(dir, "etat"));
    try { fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
  };
  it("chaque départ garde la raison de l'arrêt, la première écrite gagne", () => dans((dir) => {
    expect(noterDepart(dir)).toContain("inconnue");
    noterArret(dir, MISE_A_JOUR);
    noterArret(dir, "arrêtée par le Mac");
    expect(noterDepart(dir)).toBe(MISE_A_JOUR);
    expect(noterDepart(dir)).toContain("inconnue");
    expect(lireDeparts(dir)).toHaveLength(3);
    writeFileSync(join(dir, "etat/ecoute-departs.json"), "{abîmé");
    expect(lireDeparts(dir)).toEqual([]);
    for (let i = 0; i < 60; i++) noterDepart(dir);
    expect(lireDeparts(dir)).toHaveLength(50);
  }));
  it("trois départs en trois heures : une panne ; des mises à jour ou des départs espacés : rien", () => {
    const le = new Date("2027-01-01T12:00:00Z");
    const d = (min: number, raison = "erreur : disque") => ({ at: new Date(le.getTime() - min * 60_000).toISOString(), raison });
    const p = etatEcoute([d(170), d(60), d(5)], le);
    expect(p?.geste).toContain("3 fois en 3 heures, dernière raison : erreur : disque");
    expect(tourDesPannes({}, { ecoute: p }, { maintenant: le }).message).toContain("• **Mon écoute Telegram**, depuis aujourd'hui. Elle redémarre en boucle");
    expect(etatEcoute([d(50, MISE_A_JOUR), d(40, MISE_A_JOUR), d(30, MISE_A_JOUR), d(5)], le)).toBeNull();
    expect(etatEcoute([d(600), d(300), d(5)], le)).toBeNull();
  });
});
