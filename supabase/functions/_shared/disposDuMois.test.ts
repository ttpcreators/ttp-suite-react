import { describe, expect, it } from "vitest";
import { DEFAULT_TARIF_GRID } from "./tarif.ts";
import { priceTarif, EMPTY_DEAL } from "../../../src/lib/pricingTTP";
import { entreeRoster, grillePrix, prixPacks } from "./prixGrille.ts";
import {
  bornesMois, disposDuMois, disposTexte, indispoTexte, indisposDe, mediane, moisCourant, moisDecale, moisLabel, nombre, prixContenu, reseauxDe,
  hasardSlug, slugDispos, statutDispo, tacheDispos, titreDispos, type DisposCreatorRow,
} from "./disposDuMois.ts";
import { readExclusivites } from "./exclusivites.ts";

const NOW = new Date("2026-11-22T10:00:00Z");
const vids = (views: number[]) => views.map((v, i) => ({ at: `2026-11-${String(20 - i).padStart(2, "0")}T10:00:00Z`, views: v }));

// Données fictives (aucun vrai créateur).
const ZOE: DisposCreatorRow = {
  id: "c-zoe", name: "ZOÉ TESTEUSE", status: "actif", niche: "Sport", photo_url: "https://exemple.test/zoe.jpg", instagram: "@zoe.test", sort_order: 1,
  ig: { username: "zoe.test", followers: 22900, er: 5.33, feed: [{ at: "2026-11-20", product: "REELS", likes: 90 }] },
  kit: [{ key: "instagram", followers: "22900", er: "5,66%", avgViews: "210000" }],
};
const TOM: DisposCreatorRow = {
  id: "c-tom", name: "Tom Fictif", status: "live", niche: "Fitness", tiktok: "@tom.fictif", sort_order: 2,
  tt: { username: "tom.fictif", followers: 122544, er: 3.81, avgViews: 689, recent: vids([347, 595, 337, 516, 551, 604, 623, 2138, 574, 519, 370, 1092]) },
};
const SORTI: DisposCreatorRow = { id: "c-x", name: "Ancien Créateur", status: "inactif", sort_order: 3, ig: { followers: 99000 } };
const PAUSE: DisposCreatorRow = { id: "c-p", name: "En Pause", status: "pause", sort_order: 4, ig: { followers: 5000 } };
const EXCLUS = [
  { id: "e1", creator: "Zoé Testeuse", brand: "MarqueSecrète", scope: "nutrition sportive", competitors: ["Concurrent A"], start: "2026-10-01", end: "2026-12-31", points: [], source: "manuel", createdAt: 1 },
  { id: "e2", creator: "Zoé Testeuse", brand: "AutreMarque", scope: "même catégorie de produits", competitors: [], start: "2026-12-10", end: "2027-02-05", points: [], source: "contrat", createdAt: 2 },
  { id: "e3", creator: "Zoé Testeuse", brand: "Finie", scope: "boissons", competitors: [], start: "2026-01-01", end: "2026-11-30", points: [], source: "manuel", createdAt: 3 },
  { id: "e4", creator: "Tom Fictif", brand: "Parfums X", scope: "parfum", competitors: [], start: "2026-11-11", end: "2027-02-11", points: [], source: "mail", pending: true, createdAt: 4 },
];

describe("dispos du mois : outils", () => {
  it("mois en cours à Paris, décalage, libellés, bornes", () => {
    expect(moisCourant(new Date("2026-11-30T23:30:00Z"))).toBe("2026-12");
    expect(moisCourant(NOW)).toBe("2026-11");
    expect(moisDecale("2026-12", 1)).toBe("2027-01");
    expect(moisDecale("2026-01", -1)).toBe("2025-12");
    expect(moisLabel("2026-12")).toBe("décembre 2026");
    expect(titreDispos("2026-12")).toBe("Dispos de décembre 2026");
    expect(bornesMois("2027-02")).toEqual({ first: "2027-02-01", last: "2027-02-28" });
    expect(slugDispos("2026-12", "A7k2")).toBe("dispos-2026-12-a7k2");
    expect(slugDispos("2026-12", "")).toMatch(/^dispos-2026-12-[0-9a-f]{12}$/);
    const h = hasardSlug();
    expect(h).toMatch(/^[0-9a-f]{12}$/);
    expect(hasardSlug()).not.toBe(h);
    expect(slugDispos("2026-12", h)).toBe(`dispos-2026-12-${h}`);
    expect(slugDispos("2026-12", h)).toMatch(/^[a-z0-9-]{3,60}$/);
  });
  it("nombres saisis et médiane", () => {
    expect([nombre("244 287"), nombre("5,84%"), nombre("12,5 K"), nombre("1,2M"), nombre("abc"), nombre(null)]).toEqual([244287, 5.84, 12500, 1200000, null, null]);
    expect(mediane([3, 1, 2, 10, 4])).toBe(3);
    expect(mediane([1, 2, 3, 4, 5, 6])).toBe(4); // (3 + 4) / 2 arrondi
    expect(mediane([1, 2, 3])).toBeNull(); // trop peu de contenus : pas de médiane
  });
  it("statuts : actif, live et vide comptent ; inactif (sorti) et pause non", () => {
    expect([statutDispo("actif"), statutDispo("LIVE"), statutDispo(null), statutDispo("inactif"), statutDispo("pause")]).toEqual([true, true, true, false, false]);
  });
});

describe("dispos du mois : réseaux et prix", () => {
  it("TikTok : médiane des 10 dernières vidéos, pas la moyenne", () => {
    const tt = reseauxDe(TOM).find((r) => r.key === "tiktok")!;
    expect(tt).toMatchObject({ handle: "tom.fictif", followers: 122544, views: 563, viewsKind: "mediane", er: 3.81, erBase: "vues", source: "releve" });
  });
  it("Instagram sans vues mesurées : vues du media kit ignorées (saisies à la main)", () => {
    const ig = reseauxDe(ZOE).find((r) => r.key === "instagram")!;
    expect(ig).toMatchObject({ followers: 22900, views: null, viewsKind: null, er: 5.33, erBase: "abonnes", source: "releve" });
  });
  it("réseau du media kit quand il n'y a pas de relevé ; rien quand aucun abonné connu", () => {
    const r = reseauxDe({ name: "X", tiktok: "@x.y", kit: [{ key: "tiktok", followers: "45800", er: "7,80%" }] });
    expect(r).toEqual([{ key: "tiktok", handle: "x.y", url: "https://www.tiktok.com/@x.y", followers: 45800, views: null, viewsKind: null, er: 7.8, erBase: "vues", source: "kit" }]);
    expect(reseauxDe({ name: "Vide", instagram: "@vide" })).toEqual([]);
  });
  it("TikTok : le prix d'un contenu est celui de la page Tarifs (coefficient 1, production simple, plancher)", () => {
    const g = DEFAULT_TARIF_GRID;
    for (const [views, key] of [[563, "tiktok.video"], [40000, "tiktok.video"], [9000, "tiktok.video"]] as const) {
      const ref = priceTarif({ ...EMPTY_DEAL, lines: [{ key, label: key, qty: 1, views }] }, g, g.floor);
      expect(prixContenu(views, g.cpm[key], g, g.floor)).toBe(ref.target);
    }
    expect(prixContenu(563, 18, g, 200)).toBe(200); // relevé au plancher
    expect(prixContenu(40000, 18, g, 200)).toBe(870);
  });
});

describe("dispos du mois : exclusivités", () => {
  const list = readExclusivites(EXCLUS);
  it("catégorie et dates seulement, jamais la marque ; catégorie vague remplacée ; finies et à confirmer absentes", () => {
    const x = indisposDe(list, "ZOÉ TESTEUSE", "2026-12");
    expect(x).toEqual([
      { label: "nutrition sportive", from: null, until: "2026-12-31" },
      { label: "une catégorie de produits (nous consulter)", from: "2026-12-10", until: "2027-02-05" },
    ]);
    expect(JSON.stringify(x)).not.toMatch(/MarqueSecrète|AutreMarque|Concurrent/);
    expect(indisposDe(list, "Tom Fictif", "2026-12")).toEqual([]);
    expect(indispoTexte(x[0], "2026-12")).toBe("nutrition sportive jusqu'au 31/12");
    expect(indispoTexte(x[1], "2026-12")).toBe("une catégorie de produits (nous consulter) à partir du 10/12 jusqu'au 05/02/2027");
  });
});

describe("dispos du mois : la sélection", () => {
  const r = disposDuMois({ creators: [SORTI, TOM, ZOE, PAUSE], pricingRates: { ttp: { rightsPct: 25 } }, exclusivites: EXCLUS, mois: "2026-12", now: NOW });
  it("créateurs actifs seulement, dans l'ordre du roster", () => {
    expect(r.selection.creators.map((c) => c.name)).toEqual(["Zoé Testeuse", "Tom Fictif"]);
    expect(r.usernames).toEqual(["zoe.test"]);
    expect(r.selection).toMatchObject({ v: 1, mois: "2026-12", moisLabel: "décembre 2026", genereLe: NOW.toISOString() });
    expect(r.selection.conditions).toContain("+25 % par tranche de 3 mois");
  });
  // Le 1er janvier 2027, la liste de janvier disait « prix sur demande » pour les douze créateurs : le calcul
  // attendait des vues que personne ne nous donne, alors que la grille part des abonnés.
  it("Instagram : les prix de la grille, les mêmes que la page Tarifs, sans vues mesurées", () => {
    const [zoe, tom] = r.selection.creators;
    const grille = grillePrix(entreeRoster(ZOE.ig, [], NOW.getTime()))!;
    expect(zoe.prix).toEqual({ reel: grille.prix.reel, story: grille.prix.stories, pack: prixPacks(grille).find((p) => p.id === "visibilite")!.prix });
    expect(zoe.prix).toEqual({ reel: 680, story: 240, pack: 780 });
    expect(tom.prix).toEqual({ tiktok: 200 });
    expect(zoe.indispos).toHaveLength(2);
    expect(r.selection.formats.map((f) => f.key)).toEqual(["reel", "story", "pack", "tiktok"]);
  });
  it("jamais sous un reel déjà signé ; collabs illisibles : dit à l'agence, pas publié", () => {
    const faire = (collabs: Parameters<typeof disposDuMois>[0]["collabs"]) => disposDuMois({ creators: [ZOE], pricingRates: {}, exclusivites: EXCLUS, collabs, mois: "2026-12", now: NOW });
    const signee = { creator: "Zoé Testeuse", deliverables: "1 reel", cachet: "900 €", created_at: "2026-09-01T10:00:00Z", status: "active" };
    expect(faire([signee]).selection.creators[0].prix.reel).toBe(900);
    const sans = faire(null);
    expect(sans.selection.creators[0].prix.reel).toBe(680);
    expect(sans.notes.join("\n")).toContain("Collabs illisibles");
    expect(JSON.stringify(sans.selection)).not.toContain("illisibles");
  });
  it("sans prix : abonnés seulement dans le media kit, ou plus de 2 millions (sur devis)", () => {
    const faire = (c: DisposCreatorRow) => disposDuMois({ creators: [c], pricingRates: {}, exclusivites: EXCLUS, collabs: [], mois: "2026-12", now: NOW });
    const kit = faire({ name: "Kit Seul", instagram: "@kit.seul", kit: [{ key: "instagram", followers: "45800" }] });
    expect(kit.selection.creators[0].prix).toEqual({});
    expect(kit.notes.join("\n")).toContain("Kit Seul : pas de prix (abonnés Instagram jamais relevés), affiché « prix sur demande ».");
    const geant = faire({ name: "Géant", ig: { username: "geant", followers: 2_500_000 } });
    expect(geant.selection.creators[0].prix).toEqual({});
    expect(geant.notes.join("\n")).toContain("sur devis");
  });
  it("plancher propre au créateur", () => {
    const r2 = disposDuMois({ creators: [TOM], pricingRates: { ttpFloors: { "c-tom": 350 } }, exclusivites: [], mois: "2026-12", now: NOW });
    expect(r2.selection.creators[0].prix).toEqual({ tiktok: 350 });
  });
  it("un prix à regarder avant l'envoi : dit à l'équipe, jamais changé ni publié", () => {
    const faire = (c: DisposCreatorRow, o: Partial<Parameters<typeof disposDuMois>[0]> = {}) => disposDuMois({ creators: [c], pricingRates: {}, exclusivites: EXCLUS, collabs: [], mois: "2026-12", now: NOW, ...o });
    const reel = (r0: ReturnType<typeof faire>) => r0.selection.creators[0].prix.reel;
    // Compte plus relevé depuis septembre (privé, renommé ou retiré).
    const vieux = faire({ ...ZOE, ig: { ...ZOE.ig, ok: "2026-09-04T05:00:00Z" } });
    expect([reel(vieux), vieux.notes.filter((n) => n.includes("relevé Instagram ancien"))]).toEqual([680, ["Prix calculé sur un relevé Instagram ancien (compte privé, renommé ou retiré) : Zoé Testeuse (04/09/2026). À vérifier avant l'envoi."]]);
    expect(faire({ ...ZOE, ig: { ...ZOE.ig, ok: "2026-11-20T05:00:00Z" } }).notes.join()).not.toContain("ancien");
    // Son plancher réglé dans Tarifs est plus haut que la grille.
    const plancher = faire(ZOE, { pricingRates: { ttpFloors: { "c-zoe": 1000 } } });
    expect([reel(plancher), plancher.notes.filter((n) => n.includes("plancher"))]).toEqual([680, ["Reel sous le plancher réglé dans Tarifs : Zoé Testeuse (680 € pour 1 000 €). À régler avant l'envoi."]]);
    // Un reel déjà signé fait le prix : « calculé sur les abonnés seuls » serait faux.
    const signee = { creator: "Zoé Testeuse", deliverables: "1 reel", cachet: "900 €", created_at: "2026-09-01T10:00:00Z", status: "active" };
    expect(faire(ZOE, { collabs: [signee] }).notes.join()).not.toContain("abonnés seuls");
    // TikTok chiffré, Instagram non : dit aussi.
    expect(faire({ ...TOM, ig: { username: "tom", followers: 2_500_000 } }).notes.join()).toContain("Instagram sans prix (plus de 2 millions d'abonnés, ou abonnés jamais relevés) : Tom Fictif.");
  });
  it("une fiche de démonstration n'est jamais montrée à une agence", () => {
    const demo = disposDuMois({ creators: [{ ...ZOE, id: "z", name: "ZZZ Démo", ig: { username: "zzz.demo", followers: 30000 } }, ZOE], pricingRates: {}, exclusivites: EXCLUS, mois: "2026-12", now: NOW });
    expect([demo.selection.creators.map((c) => c.name), demo.usernames]).toEqual([["Zoé Testeuse"], ["zoe.test"]]);
  });
  it("rien d'interne dans ce qui est publié ; les notes restent pour l'agence", () => {
    const pub = JSON.stringify(r.selection);
    expect(pub).not.toMatch(/MarqueSecrète|AutreMarque|Parfums X|Concurrent|c-zoe|210000/);
    expect(r.notes.join("\n")).toContain("Tom Fictif : exclusivité « parfum » (Parfums X) lue toute seule dans un contrat reçu par mail, jamais confirmée : à vérifier dans la page Exclusivités avant l'envoi");
    expect(r.notes.join("\n")).toContain("Prix Instagram calculé sur les abonnés seuls (likes masqués ou trop peu de posts) : Zoé Testeuse.");
    expect(r.notes.join("\n")).toContain("En Pause : en pause");
  });
  it("ligne « à confirmer » sans créateur reconnu : une note aussi, jamais publiée", () => {
    const sans = { id: "e5", creator: "", brand: "Velours", scope: "parfum", competitors: [], start: "2026-11-09", end: "2027-02-09", points: [], source: "mail", pending: true, createdAt: 5 };
    const vide = { id: "e6", creator: "", brand: "", scope: "", competitors: [], start: "2026-11-09", end: null, points: [], source: "mail", pending: true, createdAt: 6 };
    const finie = { ...sans, id: "e7", end: "2026-11-20" };
    const r2 = disposDuMois({ creators: [TOM], pricingRates: {}, exclusivites: [sans, vide, finie], mois: "2026-12", now: NOW });
    expect(r2.notes.filter((n) => n.startsWith("Créateur non reconnu"))).toEqual([
      "Créateur non reconnu : exclusivité « parfum » (Velours) lue toute seule dans un contrat reçu par mail, jamais confirmée : à vérifier dans la page Exclusivités avant l'envoi (confirmer ou écarter), pas affichée sur la page.",
      "Créateur non reconnu : exclusivité « sans catégorie » lue toute seule dans un contrat reçu par mail, jamais confirmée : à vérifier dans la page Exclusivités avant l'envoi (confirmer ou écarter), pas affichée sur la page.",
    ]);
    expect(JSON.stringify(r2.selection)).not.toMatch(/Velours|parfum/);
    expect(r2.selection.creators[0].indispos).toEqual([]);
  });
  it("ligne écrite au prénom seul : elle compte pour le créateur (indisponibilité, note), jamais « hors des dispos »", () => {
    const sure = { id: "p1", creator: "Tom", brand: "Orbe", scope: "snacks", competitors: [], start: "2026-11-01", end: "2027-01-31", points: [], source: "manuel", createdAt: 1 };
    const lue = { ...sure, id: "p2", scope: "boissons", pending: true, source: "mail" };
    const r3 = disposDuMois({ creators: [TOM], pricingRates: {}, exclusivites: [sure, lue], mois: "2026-12", now: NOW });
    expect(r3.selection.creators[0].indispos).toEqual([{ label: "snacks", from: null, until: "2027-01-31" }]);
    expect(r3.notes.filter((n) => /boissons/.test(n))).toEqual([
      "Tom Fictif : exclusivité « boissons » (Orbe) lue toute seule dans un contrat reçu par mail, jamais confirmée : à vérifier dans la page Exclusivités avant l'envoi (confirmer ou écarter), pas affichée sur la page.",
    ]);
  });
  it("tâche de la fonction du 1er du mois : lien et points à vérifier ; rien sans point", () => {
    const t = tacheDispos(r, "https://ttpcreators.pro/selection/?l=dispos-2026-12-a7k2");
    expect(t?.titre).toBe("Dispos de décembre 2026 : à relire");
    // Règle d'écriture de l'interface : un titre de ligne tient en 45 caractères, même en septembre.
    expect(tacheDispos({ ...r, selection: { ...r.selection, mois: "2026-09" } }, "x")?.titre.length).toBeLessThanOrEqual(45);
    expect(t?.details).toContain("Lien de la liste : https://ttpcreators.pro/selection/?l=dispos-2026-12-a7k2");
    expect(t?.details).toContain("- Tom Fictif : exclusivité « parfum » (Parfums X)");
    expect(tacheDispos({ ...r, notes: [] }, "x")).toBeNull();
  });
  it("texte pour Alfred : lien, une ligne par créateur, points à vérifier", () => {
    const t = disposTexte(r, "https://ttpcreators.pro/selection/?l=dispos-2026-12-a7k2");
    expect(t).toContain("# Dispos de décembre 2026 · 2 créateur(s)");
    expect(t).toContain("Lien à envoyer aux agences : https://ttpcreators.pro/selection/?l=dispos-2026-12-a7k2");
    expect(t).toContain("- Tom Fictif (Fitness) · TikTok @tom.fictif : 122,5 K abonnés, 563 vues médianes, engagement 3,81 % · Vidéo TikTok 200 € HT");
    expect(t).toContain("pas dispo pour : nutrition sportive jusqu'au 31/12");
    expect(t).toContain("À vérifier avant l'envoi (jamais publié) :");
  });
});
