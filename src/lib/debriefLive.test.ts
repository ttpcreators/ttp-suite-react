import { describe, expect, it } from "vitest";
import { buildQueue, figuresOf, isUgc, mergeStats, missingOf, refreshKpis } from "./debriefLive";
import { emptyStat } from "./engagement";

const stat = (id: string, o: Partial<ReturnType<typeof emptyStat>> = {}) => ({ ...emptyStat(id, "Reel"), ...o });

describe("mergeStats", () => {
  it("met à jour un post déjà dans le bilan avec le plus grand chiffre", () => {
    const out = mergeStats([stat("ig-1", { likes: 80, reach: 4000 })], [stat("ig-1", { likes: 102, comments: 7 })], new Map());
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ likes: 102, comments: 7, reach: 4000 });
  });
  it("reconnaît par le lien un post noté par Alfred", () => {
    const stored = [{ ...stat("a-x", { views: 9000 }), url: "https://www.instagram.com/reel/ABC/" }];
    const out = mergeStats(stored, [stat("ig-9", { likes: 50 })], new Map([["ig-9", "https://instagram.com/reel/ABC"]]));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ views: 9000, likes: 50 });
  });
  it("ajoute un post nouveau et garde une ligne saisie à la main", () => {
    const out = mergeStats([stat("manuel", { likes: 3 })], [stat("tt-2", { views: 1200 })], new Map([["tt-2", "https://www.tiktok.com/@x/video/2"]]));
    expect(out.map((s) => s.id)).toEqual(["manuel", "tt-2"]);
    expect(out[1].url).toContain("tiktok");
  });
});

describe("figuresOf et refreshKpis", () => {
  it("additionne et ne donne un taux que si chaque contenu a sa couverture", () => {
    const f = figuresOf([stat("a", { likes: 100, comments: 10, reach: 2000 }), stat("b", { likes: 50 })]);
    expect(f.interactions).toBe(160);
    expect(f.er).toBeNull();
    expect(f.perPost.map((p) => p.value)).toEqual([110, 50]);
    expect(figuresOf([stat("a", { likes: 100, reach: 2000 })]).er).toBe(5);
  });
  it("recalcule couverture, engagement et coûts, garde les ventes saisies", () => {
    const k = refreshKpis([{ l: "Ventes attribuées", v: "32" }, { l: "Coût par interaction", v: "9,99 €" }], [stat("a", { likes: 100, reach: 2000, views: 4000 })], "400 €");
    expect(k).toEqual([
      { l: "Reach", v: "2K" },
      { l: "Engagement", v: "5 %" },
      { l: "Ventes attribuées", v: "32" },
      { l: "Coût pour 1000 vues (CPM)", v: "100,00 €" },
      { l: "Coût pour 1000 personnes touchées", v: "200,00 €" },
      { l: "Coût par interaction", v: "4,00 €" },
    ]);
  });
  it("ne touche à rien sans contenu", () => {
    const k = [{ l: "Reach", v: "12K" }];
    expect(refreshKpis(k, [], "400 €")).toBe(k);
  });
});

describe("missingOf", () => {
  it("dit qu'il manque le lien du post, sauf pour de l'UGC", () => {
    expect(missingOf({ stats: [], budget: "400 €" }).map((m) => m.key)).toEqual(["posts"]);
    expect(isUgc("6 contenus UGC")).toBe(true);
    expect(missingOf({ stats: [], budget: "1 500 €", deliverables: "6 contenus UGC" })).toEqual([]);
  });
  it("explique les vues absentes d'un post Instagram, et dit quoi demander", () => {
    const m = missingOf({ stats: [stat("ig-1", { likes: 102 })], budget: "gifting", creator: "Justine", igWithoutViews: 1 });
    expect(m.map((x) => x.key)).toEqual(["views", "budget"]);
    expect(m[0].hint).toBe("Instagram ne donne pas les vues : demande les captures à 7 jours à Justine");
  });
});

describe("buildQueue", () => {
  const pair = (b: string | null, c: string | null) => `${(b ?? "").toLowerCase()}|${(c ?? "").toLowerCase()}`;
  it("ne montre pas deux fois la même campagne", () => {
    const q = buildQueue(
      [{ id: "c1", brand: "Teovia", creator: "Léna" }],
      [
        { id: "b1", brand: "Teovia", creator: "Léna", collab_id: "c1" },
        { id: "b2", brand: "Prepmonplat", creator: "Léna", collab_id: null },
        { id: "b3", brand: "Prepmonplat", creator: "Léna", collab_id: null },
      ],
      pair,
    );
    expect(q.map((i) => i.key)).toEqual(["c1", "brief-b2"]);
    expect(q[0].brief?.id).toBe("b1");
  });
});
