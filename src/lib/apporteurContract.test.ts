import { describe, expect, it } from "vitest";
import { apArticles, apDefaultConfig, apParties, apTxtKey, apVisibleFields, apporteurHTML, apporteurText, commissionSummary } from "./apporteurContract";
import { buildRows, rowName } from "./contractRegistry";

const base = { ...apDefaultConfig(), apporteurNom: "Studio Test", agenceEntrepreneur: "Prénom Nom", agenceSiret: "000 000 000 00000", agenceAdresse: "1 rue Exemple, 69000 Lyon" };
const text = (c: Record<string, string>) => apArticles(c).map((a) => `${a.title}\n${a.body}`).join("\n");

describe("contrat d'apporteur d'affaires", () => {
  it("contient toutes les clauses demandées", () => {
    const titles = apArticles(base).map((a) => a.title);
    for (const t of ["Objet", "Commission", "Fait générateur et paiement", "Durée", "Non-exclusivité", "Confidentialité", "Indépendance de l'Apporteur", "Résiliation"]) expect(titles).toContain(t);
    const all = text(base);
    expect(all).toMatch(/aucun lien de subordination/);
    expect(all).toMatch(/n'est ni mandataire ni agent commercial/);
    expect(all).toMatch(/encaissement effectif/);
  });

  it("présente l'agence en micro-entreprise sans TVA", () => {
    const { agence } = apParties(base);
    expect(agence).toMatch(/micro-entreprise/);
    expect(agence).toMatch(/TVA non applicable, art\. 293 B du CGI/);
    expect(agence).toMatch(/entrepreneur individuel \(EI\)/);
  });

  it("commission en pourcentage ou en montant fixe", () => {
    expect(commissionSummary({ ...base, commTaux: "12,5" })).toBe("12,5 % de la rémunération de l'agence");
    expect(commissionSummary({ ...base, commType: "fixe", commFixe: "300" })).toBe("300 € par contrat signé");
    expect(text({ ...base, commType: "fixe", commFixe: "300", commFixeUnite: "client" })).toMatch(/forfaitaire de 300 € par Client/);
    // Champs du pourcentage cachés en montant fixe
    const keys = apVisibleFields({ ...base, commType: "fixe" }, "Commission").map((f) => f.key);
    expect(keys).toContain("commFixe");
    expect(keys).not.toContain("commTaux");
  });

  it("adapte la TVA et la facture au statut de l'apporteur", () => {
    expect(text(base)).toMatch(/« TVA non applicable, art\. 293 B du CGI »/);
    expect(text({ ...base, apporteurTva: "assujetti" })).toMatch(/toutes taxes comprises/);
    expect(text({ ...base, apporteurTva: "assujetti", commTvaMode: "ht" })).toMatch(/la TVA au taux en vigueur s'y ajoute/);
    const part = text({ ...base, apporteurStatut: "particulier" });
    expect(part).toMatch(/relevé de commission/);
    expect(part).not.toMatch(/L441-10/);
  });

  it("garde un article ajusté à la main, et revient au modèle quand on l'efface", () => {
    const adj = apArticles({ ...base, [apTxtKey("objet")]: "Texte libre de l'objet." });
    expect(adj[0]).toMatchObject({ id: "objet", body: "Texte libre de l'objet.", adjusted: true });
    expect(apArticles({ ...base, [apTxtKey("objet")]: "  " })[0].adjusted).toBe(false);
  });

  it("ajoute les conditions particulières en dernier article", () => {
    const arts = apArticles({ ...base, conditionsParticulieres: "Par exception, 15 %." });
    expect(arts[arts.length - 1].title).toBe("Conditions particulières");
  });

  it("rend un PDF propre, échappé, avec des repères à compléter", () => {
    const html = apporteurHTML({ ...base, apporteurNom: "<b>X</b>" });
    expect(html).toContain("&lt;b&gt;X&lt;/b&gt;");
    expect(html).not.toContain("<b>X</b>");
    expect(html).toContain("Contrat d&#39;apporteur d&#39;affaires".replace(/&#39;/g, "'"));
    expect(apporteurHTML(apDefaultConfig())).toContain("[à compléter]");
    expect(apporteurText(base)).toMatch(/^CONTRAT D'APPORTEUR D'AFFAIRES/);
    expect(apporteurText(base, null, "TTP-AA-2027-004")).toContain("Réf. TTP-AA-2027-004");
    expect(html).toContain("Projet · ");
    expect(apporteurHTML(base, null, "TTP-AA-2027-004")).toContain("Réf. TTP-AA-2027-004 · ");
  });

  it("apparaît dans la liste des contrats, sans fiche créateur", () => {
    const rows = buildRows([{ id: "a1", ctType: "apporteur", ctName: "Studio Test", html: "<p/>", ref: "TTP-AA-2026-101", ts: 1 }], null);
    expect(rows[0]).toMatchObject({ type: "apporteur", creator: null, creatorLabel: "Studio Test" });
    expect(rowName(rows[0])).toBe("TTP Creators × Studio Test");
  });
});
