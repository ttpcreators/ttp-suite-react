import { describe, expect, it } from "vitest";
import { tauxParAngle, texteTaux } from "./tauxReponse.ts";

const e = (contact_email: string, direction: string, created_at: string) => ({ contact_email, direction, created_at });

describe("tauxParAngle", () => {
  it("parti = envoyé dans les 3 jours ; réponse = reçu dans les 21 jours ; un premier mail par adresse", () => {
    const brouillons = [
      { at: "2026-11-01T09:00:00Z", angle: "idee_video", a: ["a@nova.fr"] },
      { at: "2026-11-01T09:00:00Z", angle: "idee_video", a: ["b@glow.fr"] },
      { at: "2026-11-02T09:00:00Z", angle: "chiffre", a: ["c@run.fr"] },
      { at: "2026-11-03T09:00:00Z", angle: "chiffre", a: ["a@nova.fr"] },
      { at: "2026-11-04T09:00:00Z", angle: "concurrent", a: ["d@jamais.fr"] },
    ];
    const echanges = [
      e("a@nova.fr", "out", "2026-11-01T10:00:00Z"), e("a@nova.fr", "in", "2026-11-05T10:00:00Z"),
      e("b@glow.fr", "out", "2026-11-02T10:00:00Z"),
      e("c@run.fr", "out", "2026-11-02T10:00:00Z"), e("c@run.fr", "in", "2026-12-20T10:00:00Z"),
    ];
    expect(tauxParAngle(brouillons, echanges)).toEqual([
      { angle: "idee_video", partis: 2, reponses: 1 },
      { angle: "chiffre", partis: 1, reponses: 0 },
    ]);
  });
  it("texte : pourcentage et prudence sous 5 mails", () => {
    const t = texteTaux([{ angle: "idee_video", partis: 2, reponses: 1 }], 90);
    expect(t).toContain("une idée de vidéo concrète : 1 réponse(s) sur 2 (50 %) · trop peu pour conclure");
    expect(texteTaux([], 90)).toContain("donne `angle`");
  });
});
