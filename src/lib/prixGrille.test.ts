import lectureApp from "./prixGrilleDb.ts?raw";
import lectureClaude from "../../supabase/functions/ttp-mcp/grille.ts?raw";
import { describe, it, expect } from "vitest";
import {
  arrondi, prixBaseReel, detailTranches, engagementLisse, coefEngagement, coefVues, mediane, estUnReelSeul,
  entreeRoster, grillePrix, prixPacks, reelsSignes, nomCle, texteGrille, composer, lignesFacture, texteDevis, lignesKit, remiseVolume, unites, SANS_OPTIONS, PACKS, PRIX_MIN, UGC_MIN, UGC_MAX, type PostIg,
} from "./prixGrille";
import { lireCachet } from "../../supabase/functions/_shared/cachet.ts";

const NOW = Date.parse("2026-12-11T12:00:00Z");
const jours = (n: number) => new Date(NOW - n * 86_400_000).toISOString();
/** n posts de plus de 7 jours, `likes` chacun. */
const posts = (n: number, likes: number | null, commentaires = 0, depuis = 10): PostIg[] =>
  Array.from({ length: n }, (_, i) => ({ at: jours(depuis + i), likes, comments: commentaires }));

describe("prixBaseReel", () => {
  it("calcule tranche par tranche", () => {
    expect(prixBaseReel(10_000)).toBe(400);
    expect(prixBaseReel(50_000)).toBe(400 + 880);
    expect(prixBaseReel(150_000)).toBe(400 + 880 + 1600);
    expect(prixBaseReel(500_000)).toBe(400 + 880 + 1600 + 4200);
    expect(prixBaseReel(1_000_000)).toBe(400 + 880 + 1600 + 4200 + 5000);
  });
  it("donne les prix vérifiés sur deux comptes fictifs", () => {
    expect(prixBaseReel(25_000)).toBe(730);
    expect(prixBaseReel(250_000)).toBe(4080);
  });
  it("applique le prix minimum", () => {
    expect(prixBaseReel(1)).toBe(PRIX_MIN);
    expect(prixBaseReel(2_000)).toBe(PRIX_MIN);
  });
  it("refuse les abonnés inconnus", () => {
    for (const v of [0, -5, null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) expect(prixBaseReel(v as number)).toBeNull();
  });
  it("monte toujours et sans saut aux changements de tranche", () => {
    let avant = 0;
    for (let f = 1000; f <= 2_000_000; f += 997) {
      const p = prixBaseReel(f) as number;
      expect(p).toBeGreaterThanOrEqual(avant);
      avant = p;
    }
    for (const s of [10_000, 50_000, 150_000, 500_000]) {
      expect(Math.abs((prixBaseReel(s + 1) as number) - (prixBaseReel(s) as number))).toBeLessThan(0.05);
    }
  });
  it("le détail des tranches retombe sur le total", () => {
    const d = detailTranches(250_000);
    expect(d.map((x) => x.eur)).toEqual([40, 22, 16, 12]);
    expect(d.reduce((s, x) => s + x.montant, 0)).toBeCloseTo(prixBaseReel(250_000) as number, 6);
  });
});

describe("arrondi", () => {
  it("arrondit à 10 € sous 1 000 €, à 50 € au-dessus", () => {
    expect(arrondi(689)).toBe(690);
    expect(arrondi(4014.5)).toBe(4000);
    expect(arrondi(1024)).toBe(1000);
    expect(arrondi(0)).toBe(0);
    expect(arrondi(Number.NaN)).toBe(0);
  });
});

describe("engagementLisse", () => {
  it("retire le meilleur et le pire post (viral)", () => {
    const p = [...posts(10, 100), { at: jours(30), likes: 50_000 }, { at: jours(31), likes: 1 }];
    expect(engagementLisse(p, 10_000, NOW)).toEqual({ er: 1, posts: 12, raison: null });
  });
  it("compte les commentaires", () => {
    expect(engagementLisse(posts(8, 90, 10), 10_000, NOW).er).toBe(1);
  });
  it("ignore les posts de moins de 7 jours", () => {
    const p = [...posts(6, 100), ...posts(5, 100_000, 0, 1)];
    expect(engagementLisse(p, 10_000, NOW).er).toBe(1);
  });
  it("ne garde que les 12 posts les plus récents", () => {
    const p = [...posts(12, 100), ...posts(20, 100_000, 0, 200)];
    expect(engagementLisse(p, 10_000, NOW).er).toBe(1);
  });
  it("refuse sous 6 posts mesurables et dit pourquoi", () => {
    expect(engagementLisse(posts(12, null), 10_000, NOW)).toMatchObject({ er: null, raison: "likes masqués" });
    expect(engagementLisse(posts(12, 100, 0, 1).map((x) => ({ ...x, at: jours(2) })), 10_000, NOW)).toMatchObject({ er: null, raison: "posts trop récents" });
    expect(engagementLisse([], 10_000, NOW)).toMatchObject({ er: null, raison: "aucun post relu" });
    expect(engagementLisse(null, 10_000, NOW)).toMatchObject({ er: null, raison: "aucun post relu" });
    expect(engagementLisse(posts(12, 100), 0, NOW)).toMatchObject({ er: null, raison: "abonnés inconnus" });
  });
  it("ignore les dates illisibles", () => {
    const p = [...posts(6, 100), { at: "pas une date", likes: 90_000 }, { at: null, likes: 90_000 }];
    expect(engagementLisse(p, 10_000, NOW).er).toBe(1);
  });
});

describe("coefEngagement", () => {
  it("compare aux comptes de même taille", () => {
    expect(coefEngagement(0.5, 20_000)).toEqual({ coef: 0.85, position: "faible" });
    expect(coefEngagement(2, 20_000)).toEqual({ coef: 1, position: "moyen" });
    expect(coefEngagement(6, 20_000)).toEqual({ coef: 1.15, position: "fort" });
    expect(coefEngagement(2.5, 250_000)).toEqual({ coef: 1, position: "moyen" });
    expect(coefEngagement(3, 250_000)).toEqual({ coef: 1.15, position: "fort" });
  });
  it("reste neutre sans engagement", () => {
    expect(coefEngagement(null, 20_000)).toEqual({ coef: 1, position: null });
    expect(coefEngagement(Number.NaN, 20_000)).toEqual({ coef: 1, position: null });
  });
});

describe("coefVues", () => {
  it("compare aux vues attendues (28 % des abonnés)", () => {
    expect(coefVues(13_000, 11_000).coef).toBe(1.15);
    expect(coefVues(3_000, 11_000).coef).toBe(1);
    expect(coefVues(1_000, 11_000).coef).toBe(0.85);
  });
  it("reste neutre sans vues", () => {
    expect(coefVues(null, 11_000)).toEqual({ coef: 1, ratio: null });
    expect(coefVues(0, 11_000)).toEqual({ coef: 1, ratio: null });
  });
});

describe("mediane et reels signés", () => {
  it("médiane", () => {
    expect(mediane([350, 550])).toBe(450);
    expect(mediane([500, 400, 500])).toBe(500);
    expect(mediane([])).toBeNull();
    expect(mediane([0, Number.NaN])).toBeNull();
  });
  it("reconnaît un reel seul", () => {
    for (const s of ["1 reel", "1 réels", "1 Réels", "1 Reel Instagram", " 1 reel. "]) expect(estUnReelSeul(s)).toBe(true);
    for (const s of ["2 réels", "1 Reel + whitelisting 30 jours", "1 vidéo", "", null]) expect(estUnReelSeul(s)).toBe(false);
  });
});

describe("reelsSignes", () => {
  it("garde les reels seuls des 12 derniers mois, en euros", () => {
    const c = (creator: string, deliverables: string, cachet: string, at: string, status = "active") => ({ creator, deliverables, cachet, created_at: at, status });
    const m = reelsSignes([
      c("ZZZ-CAMILLE TEST", "1 reel", "550 €", jours(30)),
      c("Zzz-Camille Test", "1 réels", "350€", jours(60), "gagnee"),
      c("Zzz-Camille Test", "1 reel", "gifting", jours(60)),
      c("Zzz-Camille Test", "1 reel", "300 € + affiliation", jours(60)),
      c("Zzz-Camille Test", "1 reel", "800 $ HT", jours(60)),
      c("Zzz-Camille Test", "1 reel", "900 €", jours(400)),
      c("Zzz-Camille Test", "1 reel", "900 €", jours(10), "perdue"),
      c("Zzz-Camille Test", "2 réels", "900 €", jours(10)),
      c("", "1 reel", "900 €", jours(10)),
    ], NOW, lireCachet);
    expect(m.get(nomCle("ZZZ-Camille Tést"))).toEqual([550, 350]);
    expect(m.size).toBe(1);
  });
});

describe("grillePrix", () => {
  it("compte fictif de 25 000 abonnés : prix de base, deals plus bas sans effet", () => {
    const g = grillePrix({ abonnes: 25_000, posts: [], deals: [500, 400, 500], maintenant: NOW })!;
    expect(g.prix).toEqual({ reel: 730, post: 440, carrousel: 550, stories: 260, ugc: 400, plancher: 550 });
    expect(g.releveParDeals).toBe(false);
    expect(g.aVerifier.length).toBe(1);
  });
  it("compte fictif relevé par la médiane de ses deals", () => {
    const g = grillePrix({ abonnes: 11_000, posts: posts(12, null), deals: [350, 550], maintenant: NOW })!;
    expect(g.releveParDeals).toBe(true);
    expect(g.prix.reel).toBe(450);
    expect(g.engagement.raison).toBe("likes masqués");
  });
  it("applique les deux ajustements, au plus ±30 %", () => {
    const haut = grillePrix({ abonnes: 20_000, erMoyen: 9, vues: 20_000, maintenant: NOW })!;
    expect(haut.reelExact).toBeCloseTo((prixBaseReel(20_000) as number) * 1.15 * 1.15, 6);
    const bas = grillePrix({ abonnes: 20_000, erMoyen: 0.1, vues: 100, maintenant: NOW })!;
    expect(bas.reelExact).toBeCloseTo((prixBaseReel(20_000) as number) * 0.85 * 0.85, 6);
    expect(haut.aVerifier).toEqual([]);
  });
  it("scouting : engagement moyen comparé tel quel", () => {
    const g = grillePrix({ abonnes: 30_000, erMoyen: 2, maintenant: NOW })!;
    expect(g.engagement).toMatchObject({ source: "moyen", coef: 1 });
  });
  it("sans abonnés : pas de prix", () => {
    expect(grillePrix({ abonnes: null, maintenant: NOW })).toBeNull();
    expect(grillePrix({ abonnes: 0, maintenant: NOW })).toBeNull();
  });
  it("au-delà de 2 millions : sur devis", () => {
    const g = grillePrix({ abonnes: 3_000_000, erMoyen: 1, maintenant: NOW })!;
    expect(g.surDevis).toBe(true);
    expect(g.aVerifier.some((x) => x.includes("sur devis"))).toBe(true);
  });
  it("garde toujours l'ordre des formats et les bornes de l'UGC", () => {
    for (let f = 1000; f <= 2_000_000; f = Math.round(f * 1.07)) {
      for (const er of [null, 0.1, 2, 20]) {
        const g = grillePrix({ abonnes: f, erMoyen: er, maintenant: NOW })!;
        const p = g.prix;
        expect(p.reel).toBeGreaterThan(0);
        expect(p.plancher).toBeLessThanOrEqual(p.reel);
        expect(p.carrousel).toBeLessThanOrEqual(p.reel);
        expect(p.post).toBeLessThanOrEqual(p.carrousel);
        expect(p.stories).toBeLessThan(p.reel);
        expect(p.ugc).toBeGreaterThanOrEqual(UGC_MIN);
        expect(p.ugc).toBeLessThanOrEqual(UGC_MAX);
      }
    }
  });
});

describe("prixPacks", () => {
  it("chaque pack coûte moins cher que l'unité, à la bonne remise", () => {
    for (let f = 1000; f <= 2_000_000; f = Math.round(f * 1.09)) {
      const g = grillePrix({ abonnes: f, erMoyen: 2, maintenant: NOW })!;
      for (const p of prixPacks(g)) {
        expect(p.prix).toBeLessThan(p.unitaire);
        expect(p.economie).toBe(p.unitaire - p.prix);
        expect(p.prix).toBeGreaterThan(0);
        // Jamais sous le plancher de ses contenus.
        const plancher = (p.contenu.reel ?? 0) * g.prix.reel * 0.75 + ((p.contenu.stories ?? 0) / 3) * g.prix.stories * 0.75 + (p.contenu.carrousel ?? 0) * g.prix.carrousel * 0.75;
        expect(p.prix).toBeGreaterThanOrEqual(Math.floor(plancher * 0.97));
      }
    }
  });
  it("compte fictif : 1 reel + 3 stories", () => {
    const g = grillePrix({ abonnes: 25_000, posts: [], maintenant: NOW })!;
    const v = prixPacks(g).find((p) => p.id === "visibilite")!;
    expect(v.unitaire).toBe(730 + 260);
    expect(v.prix).toBe(840);
  });
  it("texte copié : formats, packs, à valider par Marc", () => {
    const g = grillePrix({ abonnes: 25_000, posts: [], maintenant: NOW })!;
    const t = texteGrille("ZZZ-Camille Test", g, prixPacks(g), (n) => `${n} €`);
    expect(t.includes("à valider par Marc")).toBe(true);
    expect(t.includes("• Reel : 730 €")).toBe(true);
    expect(t.includes("Visibilité (1 reel + 3 stories) : 840 € au lieu de 990 €, −15 %")).toBe(true);
    expect(t.includes("À vérifier :")).toBe(true);
  });
  it("les packs attendus existent", () => {
    expect(PACKS.map((p) => p.resume)).toContain("1 reel + 3 stories");
    expect(PACKS.map((p) => p.resume)).toContain("2 reels + 6 stories");
  });
});

describe("composer (devis sur mesure)", () => {
  const TAUX = { rightsPct: 25, paidPct: 30, exclRestrictedPct: 10, exclWidePct: 20, rushPct: 20, rushDays: 7, linkPct: 10 };
  const g = grillePrix({ abonnes: 25_000, posts: [], maintenant: NOW })!; // reel 730, post 440, carrousel 550, stories 260, ugc 400

  it("remise de volume selon les contenus publiés", () => {
    expect(remiseVolume(1)).toBe(0);
    expect(remiseVolume(2)).toBe(15);
    expect(remiseVolume(3)).toBe(20);
    expect(remiseVolume(5.9)).toBe(20);
    expect(remiseVolume(6)).toBe(25);
    expect(unites({ reel: 2, post: 1, stories: 6 })).toBe(5);
    expect(unites({ stories: 4 })).toBeCloseTo(1.333, 3);
  });
  it("2 reels + 1 post + 6 stories", () => {
    const d = composer(g, { reel: 2, post: 1, stories: 6 });
    expect(d.sousTotal).toBe(730 * 2 + 440 + 520);
    expect(d.remisePct).toBe(20);
    expect(d.total).toBe(1950);
    expect(d.total).toBeLessThan(d.sousTotal);
    expect(lignesFacture(d).reduce((s, l) => s + l.unit, 0)).toBe(d.total);
  });
  it("stories hors lot de 3 : au tiers du lot, arrondi", () => {
    expect(composer(g, { stories: 4 }).sousTotal).toBe(350);
    expect(composer(g, { stories: 1 }).sousTotal).toBe(90);
  });
  it("un seul contenu : pas de remise", () => {
    const d = composer(g, { reel: 1 });
    expect(d).toMatchObject({ sousTotal: 730, remise: 0, total: 730, plancher: 550 });
  });
  it("l'UGC n'est ni compté ni remisé", () => {
    const d = composer(g, { reel: 1, ugc: 2 });
    expect(d).toMatchObject({ remisePct: 0, ugc: 800, total: 1530 });
    expect(composer(g, { ugc: 3 }).total).toBe(1200);
  });
  it("la publicité se paie aussi sur l'UGC, les autres options non", () => {
    const pub = { ...SANS_OPTIONS, paidMois: 3 };
    const d = composer(g, { ugc: 3 }, pub, TAUX);
    expect(d.majorations).toEqual([{ libelle: "Paid media 3 mois", pct: 90, montant: 1080 }]);
    expect(d).toMatchObject({ total: 2280, plancher: 2280 });
    expect(lignesFacture(d).reduce((s, l) => s + l.unit, 0)).toBe(2280);
    const m = composer(g, { reel: 1, ugc: 1 }, { ...pub, paidMois: 1, droitsTranches: 1 }, TAUX);
    expect(m.majorations.map((x) => x.montant)).toEqual([Math.round(730 * 0.25), Math.round(1130 * 0.3)]);
    expect(composer(g, { ugc: 2 }, { ...SANS_OPTIONS, droitsTranches: 1, exclusivite: "large", exclusiviteMois: 2, lienCode: true }, TAUX).majorations).toEqual([]);
  });
  it("publicité : le premier mois offert, puis le pourcentage par mois ; tout se change pour un seul devis", () => {
    const B = { ...TAUX, paidPct: 20, paidFree: 1 }, ugc = (paidMois: number, plus = {}) => composer(g, { ugc: 3 }, { ...SANS_OPTIONS, paidMois, ...plus }, B);
    expect([0, 1, 2, 3].map((n) => ugc(n).total)).toEqual([1200, 1200, 1440, 1680]);
    expect(lignesFacture(ugc(1))[1]).toEqual({ label: "Paid media 1 mois, offert", unit: 0 });
    expect(lignesFacture(ugc(3))[1]).toEqual({ label: "Paid media 3 mois, dont 1 offert +40 %", unit: 480 });
    expect(ugc(3, { propre: { paidPct: 30, paidFree: 0 } }).total).toBe(2280);
    const d = composer(g, { reel: 2 }, { ...SANS_OPTIONS, remisePct: 30 }, B);
    expect([d.remisePct, d.total, d.plancher]).toEqual([30, 1000, 1000]);
    expect(composer(g, { reel: 2 }, { ...SANS_OPTIONS, remisePct: 0 }, B).total).toBe(1460);
  });
  it("options du barème sur le prix remisé", () => {
    const d = composer(g, { reel: 1, stories: 3 }, { ...SANS_OPTIONS, paidMois: 1, exclusivite: "restreinte", exclusiviteMois: 2, urgence: true, lienCode: true, droitsTranches: 1 }, TAUX);
    const base = d.sousTotal - d.remise;
    expect(d.majorations.map((m) => m.pct)).toEqual([25, 20, 20, 10, 30]);
    expect(d.total).toBe(base + d.majorations.reduce((s, m) => s + m.montant, 0));
    expect(lignesFacture(d).reduce((s, l) => s + l.unit, 0)).toBe(d.total);
    expect(d.plancher).toBeLessThanOrEqual(d.total);
    expect(composer(g, { reel: 1 }, { ...SANS_OPTIONS, paidMois: 2 }).majorations).toEqual([]);
  });
  it("rien de choisi : devis vide", () => {
    expect(composer(g, {})).toMatchObject({ lignes: [], total: 0, plancher: 0 });
    expect(composer(g, { reel: -2, post: Number.NaN, stories: 2.7 })).toMatchObject({ lignes: [{ format: "stories", qty: 2 }] });
  });
  it("le devis ne passe jamais sous le plancher et reste moins cher que l'unité", () => {
    for (let f = 1000; f <= 2_000_000; f = Math.round(f * 1.21)) {
      const gg = grillePrix({ abonnes: f, erMoyen: 2, maintenant: NOW })!;
      for (const c of [{ reel: 1, stories: 3 }, { reel: 2, post: 1, stories: 6 }, { carrousel: 3, stories: 9, reel: 3 }, { post: 2 }, { stories: 5 }]) {
        const d = composer(gg, c);
        expect(d.total).toBeLessThanOrEqual(d.sousTotal);
        expect(d.total).toBeGreaterThanOrEqual(d.plancher);
        if (d.remisePct) expect(d.total).toBeLessThan(d.sousTotal);
      }
    }
  });
  it("texte du devis et lignes du kit", () => {
    const t = texteDevis("ZZZ-Camille Test", composer(g, { reel: 2, post: 1, stories: 6 }), (n) => `${n} €`);
    expect(t.includes("Total : 1950 €")).toBe(true);
    expect(t.includes("à valider par Marc")).toBe(true);
    expect(lignesKit(g)).toEqual([
      { label: "Réel Instagram", price: "730" },
      { label: "Post Instagram", price: "440" },
      { label: "Carrousel Instagram", price: "550" },
      { label: "Story Instagram", price: "260", detail: "Lot de 3 stories", detailEn: "Set of 3 stories" },
      { label: "Contenu UGC", price: "400" },
    ]);
  });
});

// Gianni, 1er janvier 2027 : corriger un media kit ou relever les vraies vues ne doit jamais bouger un prix.
describe("le simulateur ne dépend ni du media kit, ni des vues relevées", () => {
  it("aucune des deux lectures ne passe ces chiffres à la grille", () => {
    for (const code of [lectureApp, lectureClaude]) expect(code).not.toMatch(/ig\??\.vues|avgViews|platforms|impressions30j/);
    expect(lectureApp).toMatch(/link \? num\((?:ig\.)?insights\??\.reelViews/);
    expect(lectureClaude).toContain("entreeRoster(ig, deals, maintenant)");
    // Seules les vues d'un compte connecté comptent, jamais celles saisies à la main ou relevées sur une capture.
    const ig = { followers: 20_000, vues: 90_000, avgViews: 90_000, insights: { reelViews: 90_000 } };
    expect(entreeRoster(ig, [], NOW)).toMatchObject({ abonnes: 20_000, vues: null, posts: null, deals: [] });
    expect(entreeRoster({ ...ig, link: { username: "zzz" } }, [300], NOW)).toMatchObject({ vues: 90_000, deals: [300] });
  });
});
