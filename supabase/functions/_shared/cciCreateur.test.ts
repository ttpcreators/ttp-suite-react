import { describe, expect, it } from "vitest";
import { boiteAttendue, cciAvecCreateurs, sujetReserve } from "./cciCreateur.ts";

const zoe = { name: "Zoé Test", email: "zoe.createur@exemple.fr" };
const base = { createurs: [zoe], cci: [] as string[], a: ["julie@nova.fr"], objet: "Collab Zoé × Nova", texte: "Bonjour Julie, voici la vidéo finale de Zoé.", boite: "partnerships" };

describe("sujetReserve", () => {
  it("argent, négociation, refus", () => {
    expect(sujetReserve("Proposition tarifaire", "Le cachet serait de 1 500 € HT")).toBe("argent");
    expect(sujetReserve("Re: Collab", "On peut revoir le budget ?")).toBe("argent");
    expect(sujetReserve("Contrat", "Voici le contrat à signer")).toBe("argent");
    expect(sujetReserve("Re: Collab", "Les droits d'usage sur 6 mois")).toBe("argent");
    expect(sujetReserve("Re: Collab", "Malheureusement nous ne pourrons pas")).toBe("refus");
    expect(sujetReserve("Collab Zoé × Nova", "Voici la vidéo finale, la date de publication est jeudi.")).toBeNull();
    expect(sujetReserve("Brief", "Le prixe")).toBeNull();
  });
});

describe("cciAvecCreateurs", () => {
  it("le créateur concerné passe en Cci, avec une note", () => {
    const r = cciAvecCreateurs(base);
    expect(r.cci).toEqual(["zoe.createur@exemple.fr"]);
    expect(r.note).toContain("ajouté automatiquement : Zoé Test");
  });
  it("jamais sur un mail d'argent ou un refus", () => {
    const r = cciAvecCreateurs({ ...base, texte: "Notre budget est de 800 €." });
    expect(r.cci).toEqual([]);
    expect(r.note).toContain("pas mis en copie : le mail parle d'argent");
  });
  it("un Cci mis à la main reste, même sur un mail d'argent", () => {
    const r = cciAvecCreateurs({ ...base, cci: ["zoe.createur@exemple.fr"], texte: "Devis ci-joint" });
    expect(r.cci).toEqual(["zoe.createur@exemple.fr"]);
    expect(r.note).toBe("");
  });
  it("pas de doublon, pas depuis sa boîte ni son alias, sans_createur respecté", () => {
    expect(cciAvecCreateurs({ ...base, cc: ["Zoé <ZOE.createur@exemple.fr>"] }).cci).toEqual([]);
    expect(cciAvecCreateurs({ ...base, boite: "zoe.createur@exemple.fr" }).cci).toEqual([]);
    expect(cciAvecCreateurs({ ...base, alias: "zoetest@ttpcreators.pro" }).cci).toEqual([]);
    const s = cciAvecCreateurs({ ...base, sansCreateur: true });
    expect(s.cci).toEqual([]);
    expect(s.note).toContain("sans_createur");
  });
  it("sans adresse sur la fiche : dit, rien d'ajouté ; aucun créateur : rien", () => {
    expect(cciAvecCreateurs({ ...base, createurs: [{ name: "Sans Mail" }] }).note).toContain("sans adresse");
    expect(cciAvecCreateurs({ ...base, createurs: [] })).toEqual({ cci: [], ajoutes: [], note: "" });
  });
  it("adresse pro si pas d'adresse perso", () => {
    expect(cciAvecCreateurs({ ...base, createurs: [{ name: "Léo Test", email_pro: "leo.pro@exemple.fr" }] }).cci).toEqual(["leo.pro@exemple.fr"]);
  });
});

describe("un mail qui présente le roster ou plusieurs créateurs", () => {
  it("personne en copie automatique", () => {
    const r = cciAvecCreateurs({ ...base, texte: "Suite à votre échange avec Zoé, je vous présente notre roster." });
    expect(r.cci).toEqual([]);
    expect(r.note).toContain("plusieurs créateurs ou le roster");
    expect(cciAvecCreateurs({ ...base, texte: "Voici nos talents sport et lifestyle." }).cci).toEqual([]);
    expect(cciAvecCreateurs({ ...base, texte: "Zoé ou Léo pourraient vous plaire.", cites: ["Léo Test"] }).cci).toEqual([]);
  });
  it("un Cci mis à la main reste ; un mail sur un seul créateur garde sa copie", () => {
    expect(cciAvecCreateurs({ ...base, cci: ["zoe.createur@exemple.fr"], texte: "Notre roster complet." }).cci).toEqual(["zoe.createur@exemple.fr"]);
    expect(cciAvecCreateurs({ ...base, texte: "Je vous propose Zoé pour votre lancement.", cites: ["Zoé Test"] }).cci).toEqual(["zoe.createur@exemple.fr"]);
  });
});

describe("boiteAttendue", () => {
  it("roster : partnerships ; un créateur : talent ; fil ou boîte de créateur : pas d'avis", () => {
    expect(boiteAttendue({ boite: "talent", fil: false, roster: true, createurs: 1 })).toBe("partnerships");
    expect(boiteAttendue({ boite: "partnerships", fil: false, roster: false, createurs: 1 })).toBe("talent");
    expect(boiteAttendue({ boite: "partnerships", fil: false, roster: false, createurs: 0 })).toBeNull();
    expect(boiteAttendue({ boite: "partnerships", fil: true, roster: false, createurs: 1 })).toBeNull();
    expect(boiteAttendue({ boite: "zoe.createur@exemple.fr", fil: false, roster: true, createurs: 1 })).toBeNull();
  });
});
