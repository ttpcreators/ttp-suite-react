import { describe, expect, it } from "vitest";
import { annonceTache, detailsTache, tacheDeSuivi } from "./annonceTache.ts";

const T = { id: "4d770000-1111-4222-8333-444455556666", titre: "Nova : envoyer les stats de Léa", quand: "02/01", pourMarc: true, source: "Mail de Julie (Nova), 27 déc.", pourquoi: "Julie les attend." };

describe("une tâche née d'un message", () => {
  it("range les détails, le repère à la fin", () => {
    expect(detailsTache({ pourquoi: "Julie les attend.", source: "Mail de Julie", repere: "fil 1a2b" })).toBe("Pourquoi : Julie les attend.\nSource : Mail de Julie\n\nRepère : fil 1a2b");
    expect(detailsTache({ details: "libre\nsur deux lignes" })).toBe("libre\nsur deux lignes");
    expect(detailsTache({})).toBe("");
  });
  it("donne l'annonce prête, avec deux boutons qui tiennent dans 64 octets", () => {
    const a = annonceTache(T)!;
    expect(a).toContain("**Nova : envoyer les stats de Léa** · 02/01");
    for (const m of a.matchAll(/^Bouton : .+ = (.+)$/gm)) expect(Buffer.byteLength(m[1])).toBeLessThanOrEqual(64);
    expect(a).not.toMatch(/= annule/);
  });
  it("se tait sans source, pour un suivi ou pour quelqu'un d'autre", () => {
    expect(annonceTache({ ...T, source: "" })).toBeNull();
    expect(annonceTache({ ...T, pourMarc: false })).toContain("rien à annoncer");
    expect(tacheDeSuivi("Nova : relancer si pas de réponse")).toBe(true);
    expect(tacheDeSuivi(T.titre)).toBe(false);
  });
});
