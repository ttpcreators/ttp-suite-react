import { describe, expect, it } from "vitest";
import { CHAMPS_INTERNE, alerteTache, nomsEcrits, phraseAVoir, phraseInterne, tacheAgenceLue, verdictModification } from "./tacheDiscrete.ts";

// Données fictives uniquement (noms et marques inventés).
const ROSTER = ["Zoé Fictive", "Lina Exemple", "Nora Inventée"];
const tc = (s: string) => s;

describe("alerteTache : ce qu'une tâche visible dirait de trop", () => {
  it("adresse hors agence, montant, commission, autre créateur : dit sans recopier la valeur", () => {
    const a = alerteTache({ text: "Relancer la marque avec Lina Exemple", descr: "Écrire à contact@marque.test, 800 € et 20 % de com", creators: ["Zoé Fictive"] }, ROSTER, tc);
    expect(a?.trouve).toEqual(["autre_createur", "email", "montant", "commission"]);
    expect(a?.dit).toBe("un autre créateur (Lina Exemple), une adresse mail, un montant, un taux de commission");
    expect(a?.dit).not.toMatch(/800|contact@|marque\.test/);
  });
  it("adresse de l'agence, ses propres noms, rien de sensible : null", () => {
    expect(alerteTache({ text: "Envoyer à talent@ttpcreators.pro", creators: ["Zoé Fictive"] }, ROSTER)).toBeNull();
    expect(alerteTache({ text: "Tournage avec Zoé Fictive et Lina Exemple", creators: ["Zoé Fictive", "Lina Exemple"] }, ROSTER)).toBeNull();
    expect(alerteTache({ text: "Tourner 3 stories", creators: ["Zoé Fictive"] }, ROSTER)).toBeNull();
  });
  it("sans créateur, personne ne la lit : null", () => {
    expect(alerteTache({ text: "Facturer 900 €", creators: [] }, ROSTER)).toBeNull();
  });
  it("champs d'un outil (valeurs quelconques) : relus comme du texte", () => {
    expect(alerteTache({ text: 12, descr: null, creator: "Zoé Fictive", progress: "Prix 300 euros" }, ROSTER)?.trouve).toEqual(["montant"]);
    expect(nomsEcrits({ creator: " Zoé Fictive ", creators: ["Zoé Fictive", "Lina Exemple"] })).toEqual(["Zoé Fictive", "Lina Exemple"]);
  });
});

describe("tacheAgenceLue : même règle que todos_read", () => {
  it("visible, ou demandée au créateur, avec un créateur", () => {
    expect(tacheAgenceLue({ source: "agency", visible_createur: true, creators: ["Zoé Fictive"] })).toBe(true);
    expect(tacheAgenceLue({ source: "agency", pour_createur: true, creator: "Zoé Fictive" })).toBe(true);
    expect(tacheAgenceLue({ source: "agency", visible_createur: false, creators: ["Zoé Fictive"] })).toBe(false);
    expect(tacheAgenceLue({ source: "agency", visible_createur: true, creators: [] })).toBe(false);
  });
});

describe("verdictModification (modifier_element)", () => {
  const avant = { source: "agency", visible_createur: false, pour_createur: false, text: "Relancer la marque", descr: "Budget 900 €", creators: ["Zoé Fictive"] };
  it("rendue visible avec un passage de trop : repassée en interne", () => {
    const v = verdictModification(avant, { visible_createur: true }, ROSTER);
    expect(v.interne).toBe(true);
    expect(v.alerte?.trouve).toEqual(["montant"]);
  });
  it("demandée au créateur (pour_createur seul) : même chose", () => {
    expect(verdictModification(avant, { pour_createur: true }, ROSTER).interne).toBe(true);
  });
  it("texte ajouté à une tâche déjà visible : repassée en interne", () => {
    const visible = { ...avant, visible_createur: true, descr: "Tourner la vidéo" };
    expect(verdictModification(visible, { descr: "Écrire à contact@marque.test" }, ROSTER).interne).toBe(true);
    expect(verdictModification(visible, { descr: "Tourner deux vidéos" }, ROSTER)).toEqual({ interne: false, alerte: null });
  });
  it("modification sans rapport (échéance, statut) d'une tâche visible : laissée visible, avec l'alerte", () => {
    const v = verdictModification({ ...avant, visible_createur: true }, { due: "2026-12-01", done: true }, ROSTER);
    expect(v.interne).toBe(false);
    expect(v.alerte?.trouve).toEqual(["montant"]);
  });
  it("tâche interne ou écrite par le créateur : rien", () => {
    expect(verdictModification(avant, { descr: "900 €" }, ROSTER)).toEqual({ interne: false, alerte: null });
    expect(verdictModification({ ...avant, source: "creator" }, { descr: "900 €" }, ROSTER)).toEqual({ interne: false, alerte: null });
  });
  it("les deux cases à false pour passer en interne", () => {
    expect(CHAMPS_INTERNE).toEqual({ visible_createur: false, pour_createur: false });
  });
});

describe("phrases du connecteur", () => {
  const alerte = alerteTache({ text: "Prix 900 €", descr: "contact@marque.test", creators: ["Zoé Fictive"] }, ROSTER, tc)!;
  it("pourquoi interne et comment la rendre visible, sans la valeur", () => {
    const p = phraseInterne(alerte, ["Zoé Fictive"], tc, "abc123");
    expect(p).toContain("une adresse mail, un montant");
    expect(p).toContain("Zoé Fictive ne doit pas lire");
    expect(p).toContain("modifier_element, table todos, id abc123");
    expect(p).toContain("visible_createur true");
    expect(p).not.toMatch(/900|contact@/);
    expect(/[—–]/.test(p)).toBe(false);
  });
  it("plusieurs créateurs ; avertissement d'une tâche laissée visible", () => {
    expect(phraseInterne(alerte, ["Zoé Fictive", "Lina Exemple", "Nora Inventée"], tc)).toContain("que 3 créateurs ne doivent pas lire");
    expect(phraseAVoir(alerte, ["Zoé Fictive", "Lina Exemple"], tc)).toContain("visible par Zoé Fictive et Lina Exemple");
  });
});
