import { describe, expect, it } from "vitest";
import { RC_FIELDS, finIncoherente, joursEnLettres, rcDefaultConfig, representationText } from "./representationContract";

const base = Object.fromEntries(RC_FIELDS.map((f) => [f.key, f.default]));

describe("résiliation libre (article 10.1)", () => {
  it("remplace la fin au terme quand elle est activée", () => {
    const sans = representationText({ ...base, modeDuree: "determinee" });
    expect(sans).toContain("10.1 Le contrat prend fin de plein droit");
    expect(sans).not.toContain("Résiliation libre");

    const avec = representationText({ ...base, modeDuree: "determinee", resiliationLibre: "true", resiliationLibreJours: "1" });
    expect(avec).not.toContain("10.1 Le contrat prend fin de plein droit");
    expect(avec).toContain("moyennant un préavis de un (1) jour. La résiliation prend effet le lendemain de la notification.");
    expect(avec).toContain("conformément à l'article 10.3");
  });

  it("remplace aussi la résiliation amiable d'un contrat reconductible", () => {
    const avec = representationText({ ...base, modeDuree: "reconductible", resiliationLibre: "true", resiliationLibreJours: "7" });
    expect(avec).not.toContain("10.1 Après la période d'essai");
    expect(avec).toContain("préavis de sept (7) jours. La résiliation prend effet à l'expiration de ce préavis.");
  });
});

describe("joursEnLettres", () => {
  it("écrit le nombre en lettres", () => {
    expect(joursEnLettres(1)).toBe("un (1) jour");
    expect(joursEnLettres(15)).toBe("quinze (15) jours");
    expect(joursEnLettres(30)).toBe("30 jours");
    expect(joursEnLettres(0)).toBe("un (1) jour");
  });
});

describe("fin du contrat calculée (audit 2026-11-11)", () => {
  it("début + N mois moins un jour, jamais dans le mois d'après", async () => {
    const { addMonthsMinusDay } = await import("./representationContract");
    expect(addMonthsMinusDay("2026-03-15", 12)).toBe("2027-03-14");
    expect(addMonthsMinusDay("2026-08-31", 6)).toBe("2027-02-28");
    expect(addMonthsMinusDay("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonthsMinusDay("2026-11-30", 3)).toBe("2027-02-28");
    expect(addMonthsMinusDay("2028-01-30", 1)).toBe("2028-02-29");
    expect(addMonthsMinusDay("2026-01-01", 12)).toBe("2026-12-31");
    expect(addMonthsMinusDay("2026-03-01", 1)).toBe("2026-03-31");
  });
});

describe("conditions particulières dans le PDF", () => {
  it("encadré en fin de contrat, avant les signatures, avec la mention", async () => {
    const { representationHTML, rcDefaultConfig, CONDITIONS_MENTION } = await import("./representationContract");
    const html = representationHTML({ ...rcDefaultConfig("nonexclusif"), talentNom: "Camille", conditionsParticulieres: "Aucune commission sur <les cadeaux>." });
    const i = html.indexOf("Conditions particulières</h2>");
    expect(i).toBeGreaterThan(html.indexOf("Litiges et loi applicable"));
    expect(i).toBeLessThan(html.indexOf("class=\"ct-sign\""));
    expect(html).toContain("border:1px solid");
    expect(html).toContain("&lt;les cadeaux&gt;");
    expect(html).toContain(CONDITIONS_MENTION);
  });
});

describe("mention « Contrat test » : le PDF suit le réglage", () => {
  it("formule exclusive : la mention tant que le réglage est là ; sans le réglage, aucune", async () => {
    const { representationHTML, rcDefaultConfig } = await import("./representationContract");
    const cfg = { ...rcDefaultConfig("exclusif"), talentNom: "Nora Fictive" };
    expect(representationHTML(cfg)).toContain("Contrat test");
    expect(representationHTML({ ...cfg, contratTest: "false" })).not.toContain("Contrat test");
    expect(representationHTML({ ...cfg, contratTest: "false" })).toContain("Nora Fictive");
  });
});

describe("date de fin saisie (2 janvier 2027 : un contrat « du 3 août au 3 août »)", () => {
  const c = { ...rcDefaultConfig("exclusif"), modeDuree: "determinee", dureeMois: "5", dateDebut: "2026-08-03" };

  it("le jour du début ou avant : refusée, avec la bonne date", () => {
    expect(finIncoherente({ ...c, dateFin: "2026-08-03" })).toEqual({ bloque: true, texte: "Le contrat finirait le jour où il commence. Avec 5 mois, la fin est le 2 janvier 2027." });
    // L'ancien contrat rouvert pour trois mois de plus : la fin de l'ancien est restée.
    expect(finIncoherente({ ...c, dateDebut: "2027-01-03", dureeMois: "3", dateFin: "2026-08-03" })).toEqual({ bloque: true, texte: "Le contrat finirait avant de commencer. Avec 3 mois, la fin est le 2 avril 2027." });
    expect(finIncoherente({ ...c, dateDebut: "", dateSignature: "2026-08-03", dateFin: "2026-08-03" })?.bloque).toBe(true);
    expect(finIncoherente({ ...c, dureeMois: "", dateFin: "2026-08-01" })).toEqual({ bloque: true, texte: "Le contrat finirait avant de commencer." });
  });

  it("après le début mais pas à la durée écrite : un rappel, la date reste permise", () => {
    expect(finIncoherente({ ...c, dateFin: "2027-01-31" })).toEqual({ bloque: false, texte: "Avec 5 mois, la fin est le 2 janvier 2027, pas le 31 janvier 2027." });
  });

  it("rien à dire : vide, juste, sans début, durée tacite ou indéterminée", () => {
    const justes: Record<string, string>[] = [{ dateFin: "" }, { dateFin: "2027-01-02" }, { dateDebut: "", dateSignature: "", dateFin: "2027-01-02" }, { modeDuree: "reconductible", dateFin: "2026-08-03" }, { art6Souple: "true", dateFin: "2026-08-03" }, { dureeMois: "", dateFin: "2027-01-02" }];
    for (const bon of justes)
      expect(finIncoherente({ ...c, ...bon }), JSON.stringify(bon)).toBeNull();
  });

  it("le texte du contrat, lui, ne change pas : un contrat déjà signé se relit tel quel", () => {
    expect(representationText({ ...c, dateFin: "2026-08-03" })).toContain("du 3 août 2026 au 3 août 2026 inclus");
    expect(representationText({ ...c, dateFin: "" })).toContain("du 3 août 2026 au 2 janvier 2027 inclus");
  });
});
