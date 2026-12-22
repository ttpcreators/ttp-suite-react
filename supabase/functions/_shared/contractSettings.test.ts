import { describe, expect, it } from "vitest";
import { agenceDe, lireReglages, modifierReglages, remplir, type ContractSettings } from "./contractSettings.ts";
import { articlesModeles } from "./contractCatalog.ts";
import { buildRepresentation, rcDefaultConfig, RC_REGLAGES_KEY } from "./representation.ts";
import { apArticles, apDefaultConfig, apTxtKey } from "./apporteur.ts";
import { brandContractDoc, SCENARIO_DEFAULT } from "../../../src/lib/brandContract";

const vide = (): ContractSettings => lireReglages(null);
const ok = (r: ReturnType<typeof modifierReglages>) => {
  if ("erreur" in r) throw new Error(r.erreur);
  return r.reglages;
};

describe("Réglages communs des contrats", () => {
  it("lit n'importe quoi sans erreur et garde la fiche", () => {
    expect(lireReglages("pas du json")).toEqual(vide());
    const s = lireReglages({ agence: { siret: " 123 ", inconnu: "x" }, textes: { marque: { paiement: "À 45 jours.", "bad id!": "x" } } });
    expect(s.agence).toEqual({ siret: "123" });
    expect(s.textes.marque).toEqual({ paiement: "À 45 jours." });
  });

  it("modifie un texte pour tous les contrats, le note et revient en arrière", () => {
    const s1 = ok(modifierReglages(vide(), { op: "texte", type: "marque", id: "paiement", texte: "Paiement à {montant} sous 45 jours." }, "Alfred", 1));
    expect(s1.textes.marque?.paiement).toBe("Paiement à {montant} sous 45 jours.");
    expect(s1.historique[0]).toMatchObject({ par: "Alfred", quoi: "marque:paiement", avant: "", apres: "Paiement à {montant} sous 45 jours." });
    const s2 = ok(modifierReglages(s1, { op: "revenir", changement: s1.historique[0].id }, "Marc", 2));
    expect(s2.textes.marque).toBeUndefined();
    expect(s2.historique).toHaveLength(2);
    expect(modifierReglages(s2, { op: "texte", type: "marque", id: "paiement", texte: null }, "Marc")).toEqual({ erreur: "Rien ne change : c'est déjà ce texte." });
  });

  it("ajoute puis retire un article à tous les contrats d'un type", () => {
    const s1 = ok(modifierReglages(vide(), { op: "ajouter", type: "repr", id: "a1", titre: "Réseaux", texte: "Le Talent tient l'Agence informée." }, "Marc"));
    expect(articlesModeles("repr", s1).at(-1)).toMatchObject({ id: "+a1", titre: "Réseaux", ajoute: true });
    const s2 = ok(modifierReglages(s1, { op: "retirer", type: "repr", id: "a1" }, "Marc"));
    expect(s2.ajouts.repr).toBeUndefined();
  });

  it("remplit les variables connues et laisse les autres", () => {
    expect(remplir("{marque} paie {montant} à {inconnu}", { marque: "Nova", montant: "400 €" })).toBe("Nova paie 400 € à {inconnu}");
  });

  it("la fiche passe dans le contrat Marque : nom, ville, texte modèle et ajustement du contrat", () => {
    let s = ok(modifierReglages(vide(), { op: "agence", champ: "villeTribunal", valeur: "Genève" }, "Marc"));
    s = ok(modifierReglages(s, { op: "texte", type: "marque", id: "objet", texte: "Campagne {marque} pour {createur}." }, "Marc"));
    const f = { ...SCENARIO_DEFAULT, ctType: "marque" as const, brand: "Nova", value: "400 €", commission: "20", duration: "3 mois", deliverables: "1 Reel", extra: [] };
    const html = brandContractDoc(f, "léa martin", { reglages: s }).html;
    expect(html).toContain("Campagne Nova pour Léa Martin.");
    expect(html).toContain("tribunaux de Genève");
    const propre = brandContractDoc({ ...f, textes: { objet: "Texte de ce contrat seulement." } }, "léa", { reglages: s }).html;
    expect(propre).toContain("Texte de ce contrat seulement.");
    expect(brandContractDoc(f, "léa").html).toContain("tribunaux de Lyon");
  });

  it("représentation : fiche micro-entreprise, copie gardée dans le contrat, ancien contrat inchangé", () => {
    const s = ok(modifierReglages(vide(), { op: "agence", champ: "entrepreneur", valeur: "Prénom Nom" }, "Marc"));
    const cfg = { ...rcDefaultConfig("exclusif"), talentNom: "Léa" };
    const neuf = buildRepresentation(cfg, s);
    expect(neuf.articles[0].body).toContain("Prénom Nom, entrepreneur individuel (EI)");
    expect(neuf.signatures).toContain("Prénom Nom EI");
    const garde = buildRepresentation({ ...cfg, [RC_REGLAGES_KEY]: JSON.stringify(s) });
    expect(garde.articles[0].body).toBe(neuf.articles[0].body);
    expect(buildRepresentation(cfg).articles[0].body).toContain("TTP AGENCY");
    expect(agenceDe(s).nomCommercial).toBe("TTP Creators");
  });

  it("apporteur : modèle de l'agence, puis ajustement du contrat qui passe devant", () => {
    const s = ok(modifierReglages(vide(), { op: "texte", type: "apporteur", id: "objet", texte: "Objet pour {apporteurNom}." }, "Marc"));
    const c = { ...apDefaultConfig(), apporteurNom: "Studio Nord" };
    const a = apArticles(c, s).find((x) => x.id === "objet");
    expect(a).toMatchObject({ body: "Objet pour Studio Nord.", modele: true, adjusted: false });
    expect(apArticles({ ...c, [apTxtKey("objet")]: "À la main." }, s).find((x) => x.id === "objet")).toMatchObject({ body: "À la main.", adjusted: true });
  });

  it("chaque type de contrat a un catalogue d'articles", () => {
    for (const t of ["marque", "ugc", "repr", "apporteur"] as const) expect(articlesModeles(t, null).length).toBeGreaterThan(5);
    expect(articlesModeles("marque", null).find((a) => a.id === "litiges")?.origine).toContain("{ville_tribunal}");
  });
});
