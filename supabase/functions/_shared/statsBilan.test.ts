import { describe, expect, it } from "vitest";
import { appliquerReleve, clePost, compactBilan, indicateurs, kpiDe, pctBilan, vuesDe, type ReleveStats, type StatLigne } from "./statsBilan.ts";
import { casClient } from "./croissance.ts";
import { fmtCompact, fmtPct, totalsOf } from "../../../src/lib/engagement";
import { campaignCosts } from "../../../src/lib/pricing";

const releve = (o: Partial<ReleveStats> = {}): ReleveStats => ({
  post: "https://www.instagram.com/reel/ABC123/", date: "2026-12-05", releve: "48h", type: "",
  vues: 20000, couverture: 10000, likes: 600, commentaires: 40, partages: 30, enregistrements: 30, clics: 25, ...o,
});
const cible = { marque: "Nova", createur: "Zoé Test" };
const stats = (b: Record<string, unknown>) => ((b.calc as { stats: StatLigne[] }).stats);

describe("clePost", () => {
  it("reconnaît le même post sous plusieurs liens", () => {
    expect(clePost("https://www.instagram.com/reel/ABC123/?igsh=x")).toBe("instagram:ABC123");
    expect(clePost("instagram.com/p/ABC123")).toBe("instagram:ABC123");
    expect(clePost("https://www.tiktok.com/@zoe/video/987")).toBe("tiktok:987");
    expect(clePost("https://youtu.be/XyZ")).toBe("youtube:XyZ");
    expect(clePost("https://www.youtube.com/shorts/XyZ")).toBe("youtube:XyZ");
    expect(clePost("Reel du 3 déc.")).toBe(clePost("reel du 3 DEC."));
  });
});

describe("mêmes calculs que l'app", () => {
  it("format compact et pourcentage identiques à src/lib", () => {
    for (const n of [0, 7, 999, 1000, 12345, 999960, 1234567, 2.5e9]) expect(compactBilan(n)).toBe(fmtCompact(n));
    for (const n of [0.04, 4.25, 6, 12.345]) expect(pctBilan(n)).toBe(fmtPct(n));
  });

  it("couverture, engagement et coûts comme le bouton Enregistrer", () => {
    const s: StatLigne[] = [
      { id: "a", kind: "Reel", reach: 10000, likes: 600, comments: 40, saves: 30, shares: 30, views: 20000 },
      { id: "b", kind: "Story", reach: 5000, likes: 0, comments: 0, saves: 0, shares: 50, views: 6000, clicks: 80 },
    ];
    const k = indicateurs(s, [{ l: "Ventes attribuées", v: "12" }, { l: "Coût par interaction", v: "ancien" }], "1 500 €");
    const t = totalsOf(s);
    const c = campaignCosts(1500, t, s);
    expect(k).toEqual([
      { l: "Reach", v: fmtCompact(t.reach) },
      { l: "Engagement", v: fmtPct(t.erReach) },
      { l: "Clics", v: "80" },
      { l: "Ventes attribuées", v: "12" },
      { l: "Coût pour 1000 vues (CPM)", v: `${c.cpm!.toFixed(2).replace(".", ",")} €` },
      { l: "Coût pour 1000 de couverture cumulée", v: `${c.cpmReach!.toFixed(2).replace(".", ",")} €` },
      { l: "Coût par interaction", v: `${c.cpe!.toFixed(2).replace(".", ",")} €` },
    ]);
  });

  it("pas de taux ni de coût par couverture si un post n'a pas sa couverture ; budget illisible : pas de coût", () => {
    const s: StatLigne[] = [
      { id: "a", kind: "Reel", reach: 10000, likes: 600, comments: 0, saves: 0, shares: 0, views: 0 },
      { id: "b", kind: "Reel", reach: 0, likes: 100, comments: 0, saves: 0, shares: 0, views: 0 },
    ];
    const k = indicateurs(s, [{ l: "Engagement", v: "5 %" }], "800 € x 2");
    expect(k).toEqual([{ l: "Reach", v: "10K" }, { l: "Engagement", v: "5 %" }]);
  });
});

describe("appliquerReleve", () => {
  it("sans bilan : en crée un en tête de liste, en saisie détaillée", () => {
    const vieux = { brand: "Autre", creator: "X", kpis: [], highlights: [] };
    const r = appliquerReleve([vieux], { ...cible, collabId: "c1" }, releve());
    if (!r.ok || r.garde48h) throw new Error("attendu ok");
    expect(r.cree).toBe(true);
    expect(r.liste).toHaveLength(2);
    expect(r.liste[1]).toBe(vieux);
    expect(r.bilan).toMatchObject({ brand: "Nova", creator: "Zoé Test", period: "déc. 2026", budget: "—", collabId: "c1", tone: "cyan" });
    expect(stats(r.bilan)).toEqual([{ id: "post:instagram:ABC123", kind: "Reel", reach: 10000, likes: 600, comments: 40, saves: 30, shares: 30, views: 20000, clicks: 25, url: "https://www.instagram.com/reel/ABC123/", releve: "48h", date: "2026-12-05", source: "alfred" }]);
    expect(kpiDe(r.bilan, "Reach")).toBe("10K");
    expect(kpiDe(r.bilan, "Engagement")).toBe("7 %");
  });

  it("le relevé à 7 jours remplace celui à 48 h du même post, et garde les chiffres absents", () => {
    const a = appliquerReleve([], cible, releve());
    if (!a.ok) throw new Error();
    const b = appliquerReleve(a.liste, { marque: "NOVA", createur: "zoe test" }, releve({ post: "instagram.com/reel/ABC123", releve: "7j", date: "2026-12-12", vues: 31000, clics: null }));
    if (!b.ok || b.garde48h) throw new Error();
    expect(b.cree).toBe(false);
    expect(b.remplace).toBe(true);
    expect(b.liste).toHaveLength(1);
    expect(stats(b.bilan)).toHaveLength(1);
    expect(stats(b.bilan)[0]).toMatchObject({ views: 31000, clicks: 25, releve: "7j", date: "2026-12-12" });
    // Un relevé à 48 h arrivé après ne remplace pas celui à 7 jours.
    const c = appliquerReleve(b.liste, cible, releve({ vues: 1 }));
    expect(c.ok && c.garde48h).toBe(true);
    if (c.ok) expect(c.liste).toBe(b.liste);
  });

  it("un deuxième post s'ajoute ; le bilan de la collab est choisi d'abord", () => {
    const liste = [
      { brand: "Nova", creator: "Zoé Test", kpis: [], highlights: [], period: "récent" },
      { brand: "Nova", creator: "Zoé Test", kpis: [], highlights: [], period: "collab", collabId: "c9", budget: "1 000 €", calc: { mode: "detail", stats: [], followers: "", postsCount: "", basis: "reach", shots: [{ path: "p", name: "n" }] } },
    ];
    const r = appliquerReleve(liste, { ...cible, collabId: "c9" }, releve({ post: "https://www.tiktok.com/@zoe/video/55", couverture: null }));
    if (!r.ok || r.garde48h) throw new Error();
    expect(r.bilan.period).toBe("collab");
    expect(stats(r.bilan)[0].kind).toBe("TikTok");
    expect((r.bilan.calc as { shots: unknown[] }).shots).toHaveLength(1);
    expect(kpiDe(r.bilan, "Coût pour 1000 vues (CPM)")).toBe("50,00 €");
    expect(r.liste[0]).toBe(liste[0]);
  });

  it("refuse d'ajouter un post à une saisie globale déjà remplie", () => {
    const liste = [{ brand: "Nova", creator: "Zoé Test", kpis: [], highlights: [], calc: { mode: "global", stats: [{ id: "g", kind: "Reel", reach: 9000, likes: 1, comments: 0, saves: 0, shares: 0, views: 0 }] } }];
    const r = appliquerReleve(liste, cible, releve());
    expect(r.ok).toBe(false);
    // Saisie globale vide : passe en détaillée.
    const vide = [{ ...liste[0], calc: { mode: "global", stats: [{ id: "g", kind: "Reel", reach: 0, likes: 0, comments: 0, saves: 0, shares: 0, views: 0 }] } }];
    const ok = appliquerReleve(vide, cible, releve());
    expect(ok.ok && !ok.garde48h && stats(ok.bilan).length).toBe(1);
  });

  it("sans post ni créateur : refus", () => {
    expect(appliquerReleve([], cible, releve({ post: " " })).ok).toBe(false);
    expect(appliquerReleve([], { marque: "Nova", createur: "" }, releve()).ok).toBe(false);
  });
});

describe("cas clients", () => {
  it("lit couverture, engagement et vues dans les indicateurs du bilan", () => {
    const r = appliquerReleve([], cible, releve());
    if (!r.ok) throw new Error();
    expect(vuesDe(r.bilan)).toBe("20K");
    expect(casClient(r.bilan)).toBe("- Nova × Zoé Test (déc. 2026) : 10K de couverture, 7 % d'engagement, 20K vues");
  });
});
