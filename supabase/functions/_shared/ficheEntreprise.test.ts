import { describe, expect, it } from "vitest";
import { alertesEntreprise, requeteEntreprise, texteEntreprise } from "./ficheEntreprise.ts";

const AUJ = "2026-11-29";
const nova = {
  siren: "123456789", nom_complet: "NOVA SPORT", nature_juridique: "5710", etat_administratif: "A", date_creation: "2019-03-01",
  activite_principale: "47.64Z", categorie_entreprise: "PME", tva: ["FR12123456789"],
  siege: { siret: "12345678900012", adresse: "10 RUE DU STADE 75011 PARIS" },
  finances: { "2024": { ca: 1200000, resultat_net: 80000 }, "2025": { ca: 1500000, resultat_net: 95000 } },
  dirigeants: [{ type_dirigeant: "personne physique", nom: "Martin", prenoms: "JULIE ANNE", qualite: "Président", date_de_naissance: "1985-04" }],
};

describe("requeteEntreprise", () => {
  it("SIRET ramené au SIREN, SIREN tel quel, nom trop court refusé", () => {
    expect(requeteEntreprise("123 456 789 00012")).toEqual({ q: "123456789" });
    expect(requeteEntreprise("123456789")).toEqual({ q: "123456789" });
    expect(requeteEntreprise("Nova Sport")).toEqual({ q: "Nova Sport" });
    expect(requeteEntreprise("ab")).toHaveProperty("erreur");
  });
});

describe("texteEntreprise", () => {
  it("prête pour un contrat ou une facture, sans date de naissance", () => {
    const t = texteEntreprise(nova, AUJ);
    expect(t).toContain("**NOVA SPORT** · SAS · active");
    expect(t).toContain("SIREN 123456789 · SIRET du siège 12345678900012 · TVA FR12123456789");
    expect(t).toContain("Siège : 10 RUE DU STADE 75011 PARIS");
    expect(t).toContain("Comptes 2025 : chiffre d'affaires 1 500 000 €, résultat 95 000 €");
    expect(t).toContain("Dirigeants : Julie MARTIN (président)");
    expect(t).not.toContain("1985");
    expect(t).not.toContain("VIGILANCE");
  });
});

describe("alertesEntreprise", () => {
  it("fermée, toute jeune, ou en perte", () => {
    expect(alertesEntreprise({ ...nova, etat_administratif: "C", date_fermeture: "2026-06-30" }, AUJ)[0]).toContain("FERMÉE le 30/06/2026");
    expect(alertesEntreprise({ ...nova, date_creation: "2026-05-01" }, AUJ)[0]).toContain("moins d'un an");
    expect(alertesEntreprise({ ...nova, finances: { "2025": { ca: 10000, resultat_net: -4000 } } }, AUJ)[0]).toContain("résultat net négatif en 2025 (-4 000 €)");
    expect(alertesEntreprise(nova, AUJ)).toEqual([]);
  });
});
