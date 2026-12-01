import { describe, expect, it } from "vitest";
import { avisAFaire, estSponso, lireObjectifs, partSponso, trimestre } from "./creatorPlus";

describe("creatorPlus", () => {
  it("repère les posts sponsorisés", () => {
    expect(estSponso("Super routine #pub avec @marque")).toBe(true);
    expect(estSponso("Collaboration commerciale avec Nike")).toBe(true);
    expect(estSponso("-15% avec le code LEA15")).toBe(true);
    expect(estSponso("Ma séance du matin, on se motive")).toBe(false);
    const feed = ["#ad top", "rien", "rien", "code promo LEA", "rien"].map((caption, i) => ({ id: String(i), url: "", at: "", likes: 1, comments: 0, caption }));
    expect(partSponso(feed)).toEqual({ sponso: 2, total: 5, pct: 40 });
    expect(partSponso(feed.slice(0, 3))).toBeNull();
  });

  it("objectifs et avis du trimestre", () => {
    expect(lireObjectifs({ revenuMensuel: "2500.4", avis: { "2026-T4": { note: 4, at: "x" } } })).toEqual({ revenuMensuel: 2500, avis: { "2026-T4": { note: 4, at: "x" } } });
    expect(lireObjectifs(null)).toEqual({});
    expect(trimestre("2026-12-01")).toBe("2026-T4");
    expect(avisAFaire({}, "2026-10-05")).toBe(false); // début de trimestre
    expect(avisAFaire({}, "2026-12-01")).toBe(true);
    expect(avisAFaire({ avis: { "2026-T4": { note: 5, at: "x" } } }, "2026-12-01")).toBe(false);
  });
});
