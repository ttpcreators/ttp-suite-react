import { describe, expect, it } from "vitest";
import { buildIgStatsDoc, fmtInt, fmtPct, hasPrivateStats, igStatsHtml } from "./igStatsExport";
import type { IgCreator } from "./instagram";
import type { FeedPost } from "./igFeed";

// Données fictives (dépôt public) : aucun vrai créateur ni vrai chiffre.
const NOW = new Date("2026-12-01T10:00:00Z");
const post = (id: string, day: number, views?: number, extra: Partial<FeedPost> = {}): FeedPost => ({
  id,
  url: `https://www.instagram.com/p/${id}/`,
  at: `2026-11-${String(day).padStart(2, "0")}T12:00:00Z`,
  likes: 100,
  comments: 10,
  views,
  ...extra,
});

const connecte: IgCreator = {
  username: "zzz_test",
  followers: 12345,
  ok: "2026-11-30T03:00:00Z",
  link: { username: "zzz_test", at: "2026-11-01T00:00:00Z", expires: "2027-01-01T00:00:00Z" },
  insights: {
    at: "2026-11-30T03:00:00Z",
    reach: 40000,
    views: 90000,
    interactions: 4500,
    engaged: null,
    reelViews: 8000,
    age: [{ label: "18-24", pct: 40 }, { label: "25-34", pct: 35.5 }, { label: "35-44", pct: 0 }],
    gender: [{ label: "F", pct: 70 }, { label: "M", pct: 30 }],
    city: [{ label: "Villetest, Région Test", pct: 12 }],
    country: [],
  },
  feed: [post("a", 2, 1000), post("b", 10, 5000, { thumb: "ig/zzz/b.jpg", reach: 3000 }), post("c", 20, 3000), post("d", 25, 2000), post("e", 28, 0)],
};

describe("statistiques privées", () => {
  it("rien sans compte connecté ou sans chiffres", () => {
    expect(hasPrivateStats(null)).toBe(false);
    expect(hasPrivateStats({ followers: 10 })).toBe(false);
    expect(hasPrivateStats({ insights: { at: "x", reach: null, views: null, interactions: null, engaged: null } })).toBe(false);
    expect(hasPrivateStats({ insights: { at: "x", reach: null, views: null, interactions: null, engaged: null, gender: [{ label: "F", pct: 60 }] } })).toBe(true);
    expect(hasPrivateStats(connecte)).toBe(true);
    expect(buildIgStatsDoc({ name: "Zzz Test", ig: { followers: 10 }, now: NOW })).toBeNull();
  });
});

describe("document de preuve", () => {
  const doc = buildIgStatsDoc({ name: "Zzz Test", ig: connecte, now: NOW, countryName: (c) => c })!;

  it("chiffres clés : jamais inventés", () => {
    const v = Object.fromEntries(doc.kpis.map((k) => [k.label, k.value]));
    expect(v["Abonnés"]).toBe("12 345");
    expect(v["Couverture 28 j"]).toBe("40 000");
    expect(v["Engagement 28 j"]).toBe("5 %");
    expect(v["Vues moyennes par reel"]).toBe("8 000");
    // Absents chez Meta : pas de case inventée.
    expect(v["Comptes engagés 28 j"]).toBeUndefined();
    expect(v["Couverture moyenne par reel"]).toBeUndefined();
  });

  it("un chiffre principal absent s'affiche « — »", () => {
    const d = buildIgStatsDoc({ name: "Zzz", ig: { ...connecte, insights: { ...connecte.insights!, reach: null } }, now: NOW })!;
    expect(d.kpis.find((k) => k.label === "Couverture 28 j")?.value).toBe("—");
  });

  it("audience : tranches vides écartées, section vide retirée, barres à l'échelle", () => {
    expect(doc.audience.map((a) => a.title)).toEqual(["Âge", "Genre", "Villes"]);
    const age = doc.audience[0].rows;
    expect(age.map((r) => r.label)).toEqual(["18-24 ans", "25-34 ans"]);
    expect(age[0].width).toBe(100);
    expect(age[1].width).toBe(88.8);
    expect(doc.audience[1].rows.map((r) => r.label)).toEqual(["Femmes", "Hommes"]);
    expect(doc.audience[2].rows[0].label).toBe("Villetest");
  });

  it("meilleurs posts classés par vues, chiffres absents en « — »", () => {
    expect(doc.posts.map((p) => p.id)).toEqual(["b", "c", "d", "a"]);
    const b = Object.fromEntries(doc.posts[0].metrics.map((m) => [m.label, m.value]));
    expect(b).toMatchObject({ Vues: "5 000", Couverture: "3 000", "J'aime": "100", Commentaires: "10", Enregistrements: "—", Partages: "—" });
    expect(doc.posts[0].thumb).toBe("ig/zzz/b.jpg");
    expect(doc.posts[1].thumb).toBeNull();
  });

  it("période, extraction, @ et nom de fichier", () => {
    expect(doc.username).toBe("zzz_test");
    expect(doc.extractedAt).toBe("30 novembre 2026");
    expect(doc.period).toBe("28 jours jusqu'au 30 novembre 2026");
    expect(doc.postsPeriod).toMatch(/^5 derniers posts, du 2 nov\.? 2026 au 28 nov\.? 2026$/);
    expect(doc.fileTitle).toBe("Statistiques Instagram - Zzz Test - 2026-11-30");
  });

  it("HTML : en-tête, mention Meta, pas d'argent, image seulement si chargée", () => {
    const html = igStatsHtml(doc, (p) => (p.id === "b" ? "data:image/png;base64,AAAA" : null));
    expect(html).toContain("<title>Statistiques Instagram - Zzz Test - 2026-11-30</title>");
    expect(html).toContain("@zzz_test");
    expect(html).toContain("Données Instagram obtenues via l'API officielle de Meta avec l'accord du créateur, extraites le 30 novembre 2026.");
    expect(html.match(/<img src="data:image/g)?.length).toBe(1);
    expect(html).not.toMatch(/€|EUR\b/);
    expect(html).not.toContain("<script");
  });

  it("échappe le texte venu de la base", () => {
    const d = buildIgStatsDoc({ name: "<b>Zzz</b>", ig: connecte, now: NOW })!;
    expect(igStatsHtml(d)).not.toContain("<b>Zzz</b>");
  });
});

describe("mise en forme", () => {
  it("entiers et pourcentages", () => {
    expect(fmtInt(1234567)).toBe("1 234 567");
    expect(fmtInt(null)).toBe("—");
    expect(fmtInt(undefined)).toBe("—");
    expect(fmtPct(35.55)).toBe("35,6 %");
  });
});
