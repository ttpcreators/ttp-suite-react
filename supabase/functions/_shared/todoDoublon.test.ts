import { describe, expect, it } from "vitest";
import { gesteDe, motsCles, tacheEnDouble, texteDejaLa } from "./todoDoublon.ts";

const ouvertes = [
  { id: "t1", text: "Relancer Nova pour le contrat de Léa", creator: "Léa", due: "2026-11-20" },
  { id: "t2", text: "Envoyer les stats Yade", creators: ["Inès"] },
  { id: "t3", text: "Répondre à Lorna (Seoni) : tarifs", creator: null },
];

describe("To-do : pas de tâche en double", () => {
  it("garde les mots qui portent le sens, sans accents", () => {
    expect(motsCles("Répondre à Lorna (Seoni) : tarifs")).toEqual(["repondre", "lorna", "seoni", "tarifs"]);
  });

  it("trouve la même tâche écrite autrement, pour le même créateur", () => {
    expect(tacheEnDouble("Relance contrat Nova Léa", ["Léa"], ouvertes)?.id).toBe("t1");
    expect(tacheEnDouble("Envoyer stats Yade", ["inès"], ouvertes)?.id).toBe("t2");
    expect(tacheEnDouble("Répondre à Lorna pour les tarifs Seoni", [], ouvertes)?.id).toBe("t3");
  });

  it("laisse passer une autre action, ou la même action pour un autre créateur", () => {
    expect(tacheEnDouble("Facturer Nova pour Léa", ["Léa"], ouvertes)).toBeNull();
    expect(tacheEnDouble("Envoyer les stats Yade", ["Léa"], ouvertes)).toBeNull();
    expect(tacheEnDouble("", [], ouvertes)).toBeNull();
  });

  // Cas relevés le 26 décembre 2026 (noms changés) : refusés à tort, puis recréés avec « forcer ».
  const roster = ["Léna Morel", "Zoé Fictive", "Inès Duval"];
  const o = (text: string, creator: string | null = null) => [{ id: "o", text, creator }];

  it("la même action pour une autre marque n'est pas un doublon", () => {
    expect(tacheEnDouble("Gianni : contacter Kora pour Léna, Saint-Valentin", ["Léna Morel"], o("Gianni : contacter Solvi pour Léna, Saint-Valentin", "Léna Morel"), roster)).toBeNull();
    expect(tacheEnDouble("Décaler la relance Kora au 12 janvier", [], o("Décaler la relance Solvi au 12 janvier"), roster)).toBeNull();
    expect(tacheEnDouble("Relancer Kora si pas de vraie réponse le 5 janvier", [], o("Relancer Solvi si pas de vraie réponse le 5 janvier"), roster)).toBeNull();
    expect(tacheEnDouble("Recrutement : relancer Zoé le 7 janvier", [], o("Recrutement : relancer Inès le 7 janvier"), roster)).toBeNull();
  });

  it("un autre geste pour la même personne n'est pas un doublon", () => {
    expect(tacheEnDouble("Répondre à Lorna (Seoni)", [], o("Visio avec Lorna (Seoni)"))).toBeNull();
    expect(tacheEnDouble("Relancer Kora", [], o("Réponse à lire : Kora"))).toBeNull();
    expect(tacheEnDouble("Facturer Kora", [], o("Relancer Kora"))).toBeNull();
    expect(tacheEnDouble("Envoyer la facture F-2026-013", [], o("Envoyer la facture F-2026-012"))).toBeNull();
  });

  it("reconnaît toujours un vrai doublon", () => {
    expect(tacheEnDouble("Envoyer la facture F-2026-012 à Kora", [], o("Facturer Kora (F-2026-012)"))?.id).toBe("o");
    expect(tacheEnDouble("Appeler Lorna (Seoni) jeudi", [], o("Visio Lorna Seoni le 8"))?.id).toBe("o");
    expect(tacheEnDouble("Gianni : contacter Kora", ["Léna Morel"], o("Relancer Kora pour Léna", "Léna Morel"), roster)?.id).toBe("o");
    expect(tacheEnDouble("Relancer Léna", ["Léna Morel"], o("Relancer Léna", "Léna Morel"), roster)?.id).toBe("o");
  });

  it("lit le geste d'un titre", () => {
    expect(gesteDe("Réponse à lire : Kora")).toBe("lire");
    expect(gesteDe("Préparer la facture Kora")).toBe("facturer");
    expect(gesteDe("Contrat Kora")).toBeNull();
  });

  it("dit que rien n'est créé, avec l'id et l'échéance à changer", () => {
    const t = texteDejaLa({ id: "t1", text: "Relancer Nova", due: "2026-12-30" }, "2027-01-05");
    expect(t).toMatch(/^Déjà dans la to-do, rien à créer/);
    expect(t).toContain("id t1, échéance 2026-12-30");
    expect(t).toContain("échéance 2027-01-05");
    expect(texteDejaLa({ id: "t1", text: "Relancer Nova", due: "—" })).not.toContain("échéance");
  });
});
