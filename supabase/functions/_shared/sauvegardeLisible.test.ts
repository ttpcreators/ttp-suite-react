import { describe, expect, it } from "vitest";
import { etapeCollab, feuillesLisibles, ligneEtatSemaine, nomFichierSemaine } from "./sauvegardeLisible.ts";

const donnees = {
  createurs: [
    { id: "c2", name: "Zoé Test", handle: "@zoe", status: "actif", exclu: true, lang: "fr", created_at: "2026-11-02T10:00:00Z" },
    { id: "c1", name: "Alex Test", status: "pause", exclu: false, lang: "en" },
  ],
  collabs: [
    { id: "k1", brand: "Marque A", creator: "Zoé Test", cachet: "1 500 €", step: 4, status: "active", created_at: "2026-10-01T09:00:00Z" },
    { id: "k2", brand: "Marque B", creator: "Alex Test", cachet: "produits offerts + 300 € ou 400 €", step: 11, status: "gagnee", created_at: "2026-12-01T09:00:00Z" },
  ],
  factures: [
    { id: "f1", ref: "F-2026-001", party: "Marque A", amount: "1 800,00 €", date: "2026-10-15", status: "payee", paid_at: "2026-11-01T12:00:00Z", collab_id: "k1", created_at: "2026-10-15T08:00:00Z" },
  ],
};

describe("fichier Excel de la semaine", () => {
  const [createurs, collabs, factures] = feuillesLisibles(donnees);

  it("trois onglets en français", () => {
    expect([createurs.nom, collabs.nom, factures.nom]).toEqual(["Créateurs", "Collabs", "Factures"]);
    expect(createurs.colonnes.map((c) => c.titre)).toContain("Exclusivité");
    expect(factures.colonnes.find((c) => c.titre === "Montant")?.type).toBe("euros");
  });

  it("créateurs rangés par nom, statut et exclusivité en clair", () => {
    expect(createurs.lignes.map((l) => l[0])).toEqual(["Alex Test", "Zoé Test"]);
    expect(createurs.lignes[1][2]).toBe("Actif");
    expect(createurs.lignes[1][7]).toBe("Oui");
    expect(createurs.lignes[0][7]).toBe("");
    expect(createurs.lignes[0][16]).toBe("EN");
  });

  it("collabs : la plus récente d'abord, étape nommée, cachet lu en euros quand il est clair", () => {
    expect(collabs.lignes.map((l) => l[0])).toEqual(["Marque B", "Marque A"]);
    expect(collabs.lignes[1][4]).toBe(1500);
    expect(collabs.lignes[0][4]).toBe("produits offerts + 300 € ou 400 €");
    expect(collabs.lignes[1][5]).toBe("4/11 · Tournage");
    expect(collabs.lignes[0][6]).toBe("Gagnée");
  });

  it("factures : montant en nombre, statut en clair, marque de la collab liée", () => {
    expect(factures.lignes[0]).toEqual(["F-2026-001", "Marque A", "", 1800, "2026-10-15", "Payée", "2026-11-01T12:00:00Z", "Marque A"]);
  });

  it("ne modifie pas les listes reçues", () => {
    expect(donnees.createurs[0].name).toBe("Zoé Test");
  });
});

describe("petits outils de la sauvegarde de la semaine", () => {
  it("étape d'une collab", () => {
    expect(etapeCollab(1)).toBe("1/11 · Signature");
    expect(etapeCollab(11)).toBe("11/11 · Bilan");
    expect(etapeCollab(12)).toBe("12");
    expect(etapeCollab(null)).toBe("");
  });

  it("nom du fichier daté", () => {
    expect(nomFichierSemaine("2026-12-14")).toBe("ttp-lisible-2026-12-14.xlsx");
  });

  it("ligne de Paramètres", () => {
    const jour = () => "14 déc.";
    expect(ligneEtatSemaine(null, jour)).toEqual({ texte: "Premier fichier lundi prochain.", echec: false });
    expect(ligneEtatSemaine({ at: "2026-12-14T05:30:00Z", ok: true, drive: "ok", lignes: { createurs: 3, collabs: 5, factures: 2 } }, jour).texte).toBe("Dernier fichier : 14 déc. · 3 créateurs, 5 collabs, 2 factures");
    expect(ligneEtatSemaine({ at: "2026-12-14T05:30:00Z", ok: false, drive: "google_non_connecte" }, jour)).toEqual({ texte: "Lundi 14 déc. : fichier pas rangé dans Drive (Google n'est pas connecté).", echec: true });
  });
});
