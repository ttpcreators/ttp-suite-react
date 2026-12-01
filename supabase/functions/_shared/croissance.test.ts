import { describe, expect, it } from "vitest";
import { casClient, marquesAutour, previsionMois, textePrevision } from "./croissance.ts";

describe("casClient", () => {
  it("un bilan chiffré devient une preuve, sans le prix", () => {
    const t = casClient({ brand: "Nova", creator: "Zoé Test", period: "oct. 2026", budget: "1 500 €", reach: "180 000", engagement: "4,2 %", revenue: "6 000 €", roi: "4x", highlights: ["Code promo très utilisé", "Story relayée"] });
    expect(t).toBe("- Nova × Zoé Test (oct. 2026) : 180 000 de couverture, 4,2 % d'engagement, 6 000 € de ventes (4x le budget). Code promo très utilisé ; Story relayée");
    expect(t).not.toContain("1 500");
    expect(casClient({ brand: "Nova", creator: "Zoé", reach: "—" })).toBeNull();
  });
});

describe("marquesAutour", () => {
  it("les @ cités, hors créateurs et marques suivies, classés par nombre de créateurs", () => {
    const posts = [
      { createur: "Zoé", caption: "Ma routine avec @glowskin et @lea.exemple", date: "2026-11-20" },
      { createur: "Léo", caption: "Merci @GlowSkin ! #ad code ZOE10", date: "2026-11-25" },
      { createur: "Léo", caption: "Séance chez @nova_fit", date: "2026-11-22" },
    ];
    const r = marquesAutour(posts, ["Léa Exemple", "lea.exemple", "Nova Fit"]);
    expect(r.map((p) => p.handle)).toEqual(["glowskin"]);
    expect(r[0]).toMatchObject({ createurs: ["Zoé", "Léo"], fois: 2, sponsorise: true, dernier: "2026-11-25" });
  });
});

describe("previsionMois", () => {
  it("pondère chaque source et compare à l'objectif", () => {
    const p = previsionMois({
      payees: [{ amount: "2 000 € HT" }], enAttente: [{ amount: "1 000" }], collabsAFacturer: [{ cachet: "1 500 €" }],
      prospects: [{ brand: "Nova", stage: "Contact", value: "2 000" }, { brand: "Glow", stage: "Signé", value: "1 000" }],
    });
    expect(p.encaisse).toBe(2000);
    expect(p.factures).toBe(700);
    expect(p.aFacturer).toBe(600);
    expect(p.pipeline).toBe(300 + 800);
    expect(textePrevision(p, 10000, "2026-12")).toContain("**Total probable : 4 400 €** sur 10 000 € d'objectif (44 %), écart 5 600 €");
  });
});
