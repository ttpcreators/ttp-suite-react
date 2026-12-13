import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { REGLES_ALFRED, regleAllumee, reglesPropres } from "./alfredRegles.ts";

const HEURES = { matin: 9, soir: 17, veille: [11, 13, 15], vigie: 6, contenu: 16, bilan_soir: 20 };

describe("reglesPropres", () => {
  it("garde seulement les clés connues coupées (false)", () => {
    expect(reglesPropres({ matin: false, soir: true, inconnue: false, veille: "non" })).toEqual({ matin: false });
    expect(reglesPropres(null)).toEqual({});
    expect(reglesPropres([false])).toEqual({});
  });
  it("une règle est allumée par défaut", () => {
    expect(regleAllumee(undefined, "matin")).toBe(true);
    expect(regleAllumee({ matin: false }, "matin")).toBe(false);
    expect(regleAllumee({ matin: false }, "soir")).toBe(true);
  });
});

describe("REGLES_ALFRED", () => {
  it("dit quand chaque passage a lieu, d'après les heures réglées", () => {
    const q = Object.fromEntries(REGLES_ALFRED.map((r) => [r.cle, r.quand(HEURES)]));
    expect(q.matin).toBe("Du lundi au vendredi à 9 h");
    expect(q.veille).toBe("Du lundi au vendredi à 11 h, 13 h, 15 h");
    expect(REGLES_ALFRED.find((r) => r.cle === "veille")?.quand({ ...HEURES, veille: [] })).toBe("Aucune heure réglée");
  });
  it("chaque clé est lue par alfred.sh (coupe <cle>), sans tiret long dans les textes", () => {
    const sh = readFileSync(new URL("../../../agents/alfred/alfred.sh", import.meta.url), "utf8");
    for (const r of REGLES_ALFRED) {
      expect(sh, r.cle).toContain(`coupe ${r.cle}`);
      expect(`${r.titre} ${r.quand(HEURES)}`).not.toMatch(/[—–]/);
    }
    expect(new Set(REGLES_ALFRED.map((r) => r.cle)).size).toBe(REGLES_ALFRED.length);
  });
});
