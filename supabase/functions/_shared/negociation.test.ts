import { describe, expect, it } from "vitest";
import { fusionProfil, statsNegociations, texteNegociations, texteProfil } from "./negociation.ts";

const rows = [
  { id: "n1", marque: "Nova", secteur: "Beauté", issue: "gagnee", prix_demande: 2000, prix_obtenu: 1700, objections: "budget serré", deblocage: "une story en plus", cree_le: "2026-11-20" },
  { id: "n2", marque: "Glow", secteur: "beauté", issue: "gagnee", prix_demande: "1000", prix_obtenu: 900 },
  { id: "n3", marque: "Fitaya", secteur: "sport", issue: "perdue", prix_demande: 1500 },
  { id: "n4", marque: "Run", secteur: "", issue: "en_cours" },
];

describe("statsNegociations", () => {
  it("par secteur, sans majuscules : gagnées, perdues, prix obtenu / demandé", () => {
    const st = statsNegociations(rows);
    const b = st.find((x) => x.cle === "beauté")!;
    expect(b.n).toBe(2);
    expect(b.gagnees).toBe(2);
    expect(Math.round((b.ratio ?? 0) * 100)).toBe(88);
    expect(st.find((x) => x.cle === "sport")?.perdues).toBe(1);
    expect(st.find((x) => x.cle === "sans secteur")?.n).toBe(1);
  });
});

describe("texteNegociations", () => {
  it("les chiffres puis les dernières, avec objections et déblocage", () => {
    const t = texteNegociations(rows, "# Négos");
    expect(t).toContain("beauté : 2 négo(s), 2 gagnée(s), 0 perdue(s) (100 % gagnées), prix obtenu = 88 % du prix demandé en moyenne");
    expect(t).toContain("demandé 2 000 €, obtenu 1 700 €");
    expect(t).toContain("ce qui a débloqué : une story en plus");
    expect(texteNegociations([], "# Négos")).toContain("Aucune négociation notée.");
  });
});

describe("profils", () => {
  it("seuls les champs donnés changent ; une note s'ajoute en tête, datée", () => {
    const f = fusionProfil({ notes: "01/11/2026 : préfère les appels" }, { style: "direct", note: "a demandé des chiffres", leviers: "" }, "01/12/2026");
    expect(f).toEqual({ style: "direct", notes: "01/12/2026 : a demandé des chiffres\n01/11/2026 : préfère les appels" });
    expect(fusionProfil(null, {}, "x")).toEqual({});
  });
  it("texteProfil", () => {
    expect(texteProfil({ email: "julie@nova.fr", personne: "Julie", marque: "Nova", style: "direct", freins: "les droits" })).toBe("- Julie (Nova) · julie@nova.fr\n  style : direct\n  le bloque : les droits");
  });
});
