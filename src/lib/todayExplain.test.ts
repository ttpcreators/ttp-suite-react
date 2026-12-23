import { describe, expect, it } from "vitest";
import { explainCollab, explainItem } from "./todayExplain";
import { formatEuro } from "./money";

describe("explications d'Aujourd'hui", () => {
  it("collab bloquée : sens + action de l'étape suivante, avec prénom et marque", () => {
    const e = explainCollab({ brand: "Seoni", creator: "ROMANE LEFORT", step: 1, stepLabel: "Signature", staleDays: 7 });
    expect(e.meaning).toContain("« Signature » depuis 7 jours");
    expect(e.action).toBe("Vérifie que Seoni et Romane ont signé le contrat. Envoie ensuite le brief à Romane et passe la collab à « Brief transmis ».");
  });
  it("une explication pour chaque type de ligne utile, rien pour une tâche", () => {
    expect(explainItem({ kind: "relance", lateDays: 12, invoice: { party: "Nike x Sarah" } })?.meaning).toBe("Nike n'a pas payé cette facture : l'échéance est dépassée de 12 jours.");
    expect(explainItem({ kind: "contrat", contract: { creator: "léna morel", end: "2026-11-01" } })?.action).toContain("avec Léna");
    expect(explainItem({ kind: "todo" })).toBe(null);
    for (const step of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
      expect(explainCollab({ brand: "B", creator: "C", step, stepLabel: "x", staleDays: 7 }).action).not.toMatch(/\{[cm]\}/);
    }
  });
});

describe("explication d'une déclaration URSSAF", () => {
  const d = { title: "URSSAF du 4e trimestre 2026", deadline: "2027-01-31", ca: 1000, amount: 258 };
  it("à venir : quoi déclarer, combien payer, avant quand", () => {
    const e = explainItem({ kind: "declaration", daysLeft: 5, declaration: d });
    expect(e?.meaning).toContain(formatEuro(1000));
    expect(e?.meaning).toContain(formatEuro(258));
    expect(e?.meaning).toContain("31 janv.");
    expect(e?.action).toContain("« C'est déclaré »");
  });
  it("en retard : la date est passée, les cotisations restent à mettre de côté", () => {
    const e = explainItem({ kind: "declaration", daysLeft: -3, declaration: d });
    expect(e?.meaning).toContain("est passée");
    expect(e?.action).toContain("Si c'est déjà fait");
    // Le bouton est sur la ligne même de l'Accueil, plus seulement dans la page Compta.
    expect(e?.action).toContain("« C'est déclaré » ci-dessous");
  });
});

describe("explication d'un point prévu avec un créateur", () => {
  it("le jour même : c'est prévu aujourd'hui, et noter l'échange fait disparaître la ligne", () => {
    const e = explainItem({ kind: "point", lateDays: 0, creatorName: "CRÉATRICE DÉMO" });
    expect(e?.meaning).toBe("Tu as prévu de faire le point avec Créatrice aujourd'hui : c'est noté dans son journal d'accompagnement.");
    expect(e?.action).toContain("note l'échange dans le journal de sa fiche");
  });
  it("en retard : la date est passée et aucun échange n'a été noté depuis", () => {
    const e = explainItem({ kind: "point", lateDays: 4, creatorName: "Créateur Démo" });
    expect(e?.meaning).toBe("Le point prévu avec Créateur date d'il y a 4 jours, et aucun échange n'a été noté depuis.");
    expect(e?.action).toContain("change sa date");
  });
});
