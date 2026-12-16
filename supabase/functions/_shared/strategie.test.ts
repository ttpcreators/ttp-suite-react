import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEAL_MINIMUM_HT, REGLES_SECOURS, type StrategiePrivee, alerteDealMinimum, reglesOffre, remplir, strategieTexte } from "./strategie.ts";
import { rcDefaultConfig } from "./representation.ts";

describe("alerteDealMinimum", () => {
  it("signale un deal sous 500 € HT, pas au-dessus", () => {
    expect(alerteDealMinimum(300)).toMatch(/sous le deal minimum de 500 € HT/);
    expect(alerteDealMinimum(DEAL_MINIMUM_HT)).toBeNull();
    expect(alerteDealMinimum(0)).toBeNull();
    expect(alerteDealMinimum(Number.NaN)).toBeNull();
  });
});

// Texte fictif : le vrai vit dans agent.strategie, jamais dans le dépôt.
const FICTIVE: StrategiePrivee = {
  version: "2026-11-20",
  regles: "Règles du {{version}} : minimum {{deal_minimum}} €, commission {{commission}} %.",
  texte:
    "Le {{jour}}. Ouverts : {{temps_forts}}. Prochain : {{prochain_temps_fort}}. Dates de {{annee}} : {{calendrier}}. Cibles : {{cibles}}. " +
    "Semaine : {{mails}}, {{linkedin}}, {{dm_instagram}}, {{whatsapp}}, {{approches}}, {{objectif_semaine}}. {{regles}} Dossier : ZZZ-Marque.",
};

describe("strategieTexte", () => {
  const t = strategieTexte(FICTIVE, "2026-11-20");
  it("remplit tous les repères, règles comprises", () => {
    expect(t).toContain("Le 2026-11-20.");
    expect(t).toContain(reglesOffre(FICTIVE));
    expect(t).toContain("minimum 500 €, commission 25 %");
    expect(t).toContain("2026-12 8 000 €");
    expect(t).not.toMatch(/\{\{|\}\}|undefined|NaN/);
  });
  it("temps forts : fenêtre ouverte, prochain, et dates de l'année", () => {
    expect(t).toMatch(/Ouverts : Résolutions de janvier, 1er janvier/);
    expect(t).toMatch(/Prochain : Saint-Valentin, 14 février/);
    expect(t).toMatch(/Dates de 2027 : .*Noël/);
    expect(strategieTexte(FICTIVE, "2026-12-16")).toMatch(/aucune fenêtre ouverte\. Prochain : Saint-Valentin/);
  });
  it("un repère inconnu est une erreur, pas un trou", () => {
    expect(() => strategieTexte({ ...FICTIVE, texte: "{{inconnu}}" }, "2026-11-20")).toThrow(/inconnu/);
    expect(() => remplir("{{toString}}", {})).toThrow(/toString/);
  });
  it("sans la table, le secours garde le minimum et prévient", () => {
    expect(REGLES_SECOURS).toMatch(/500 € HT/);
    expect(REGLES_SECOURS).toMatch(/le dire à Marc/);
  });
});

describe("dépôt public", () => {
  it("le code ne contient plus le texte de la stratégie", () => {
    const code = readFileSync(new URL("./strategie.ts", import.meta.url), "utf8");
    expect(code).not.toMatch(/Contacts chauds|## Le roster|## Les risques|À traiter maintenant/);
  });
});

describe("contrats : 25 % pour les nouveaux non exclusifs", () => {
  it("taux uniforme par défaut", () => {
    expect(rcDefaultConfig("nonexclusif").commUniforme).toBe("25");
  });
});
