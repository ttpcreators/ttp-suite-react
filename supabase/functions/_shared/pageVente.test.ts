import { describe, expect, it } from "vitest";
import { ADRESSE_PAGE, aRepublier, alerteOuverture, avertissements, blocCreateur, cleOuverture, etatPage, ficheDepuisPage, lienPage, lireEnvoi, lireFiche, lireLien, lirePage, media, modifier, nouvellePage, pagePublique, problemes, rafraichir, resumeSuivi, tarif, type PageVente } from "./pageVente.ts";

// Marque, créateurs, chiffres et prix inventés.
const IMG = "https://exemple.supabase.co/storage/v1/object/public/pages-vente/a/b.jpg";
const MP4 = "https://exemple.supabase.co/storage/v1/object/public/pages-vente/a/b.mp4";
const ID1 = "00000000-0000-4000-8000-000000000001";
const ID2 = "00000000-0000-4000-8000-000000000002";
const J0 = "2026-12-28";
const IG = { ok: `${J0}T06:00:00Z`, followers: 98_000, vues: { mediane: 150_000, reels: 12, proches: 11, le: J0 }, history: [{ d: "2026-10-01", f: 80_000 }] };
const ligne = (id: string, name: string) => ({
  id, name, handle: "exemple", niche: "Boxe", photo_url: IMG, ig: IG, commission: "20 %",
  mediakit: { platforms: [{ key: "tiktok", followers: "12 000" }, { key: "instagram", followers: "48,3K", er: "5,8", avgViews: "31000" }], audience: { age: [{ label: "18-24", pct: "20" }, { label: "25-34", pct: "46" }], pays: [{ name: "France", pct: "84" }] } },
});
const page = (): PageVente => nouvellePage({
  marque: "Halto", jour: "2026-12-28", bareme: { paidPct: 25, exclRestrictedPct: 10, rightsPct: 20 },
  createurs: [
    { ligne: ligne(ID1, "THÉO VARENNE"), prix: { trois: 12_150, un: 4600 }, pleins: { trois: 16_200, un: 5400 }, reel: 4000 },
    { ligne: ligne(ID2, "nour valette"), prix: { trois: 2100, un: 790 }, pleins: { trois: 2790, un: 930 }, reel: 690 },
  ],
});

describe("nouvelle page", () => {
  it("est prête à relire : chiffres prouvés, deux formules, mois à venir, 21 jours", () => {
    const p = page();
    expect(p.createurs.map((c) => c.nom)).toEqual(["Théo Varenne", "Nour Valette"]);
    expect(p.createurs[0].chiffres).toHaveLength(3);
    expect(p.createurs[0].chiffres.every((c) => c.source === "relevé Instagram" && c.date === J0)).toBe(true);
    // Le media kit dit 48,3K abonnés et 31 000 vues, sans date : rien n'en sort.
    expect(JSON.stringify(p.createurs)).not.toMatch(/48|31.000|5,8/);
    expect(p.formules.map((f) => f.mois)).toEqual([["Janvier", "Février", "Mars"], ["Janvier"]]);
    expect(p.validite).toBe("2027-01-18");
    expect(problemes(p, "2026-12-28")).toEqual([]);
  });
  it("reprend le dossier de vente du créateur, son prix à lui d'abord", () => {
    const fiche = { accroche: "Il filme ses fins de séance.", prix: { trois: 5000 }, idee: { fin: "La minute", gras: "entre deux rounds", temps: [{ titre: "La cloche sonne", texte: "Il s'assoit.", secondes: 15, image: IMG }] } };
    const p = nouvellePage({ marque: "Halto", jour: "2026-12-28", createurs: [{ ligne: ligne(ID1, "Théo"), fiche, prix: { trois: 4200, un: 1650 } }] });
    expect(p.ouverture).toMatchObject({ fin: "La minute", gras: "entre deux rounds" });
    expect(p.createurs[0]).toMatchObject({ accroche: "Il filme ses fins de séance.", prix: { trois: 5000, un: 1650 } });
    expect(p.titres.createurs).toEqual({ fin: "Devant", gras: "la caméra" });
  });
  it("ne cite jamais les abonnés d'un créateur dont c'est la règle, et relit ses chiffres sur demande", () => {
    const l = { ligne: ligne(ID1, "Théo"), fiche: { sansAbonnes: true }, reel: 4000 };
    const p = nouvellePage({ marque: "Halto", jour: J0, createurs: [{ ...l, prix: { un: 1650 } }] });
    expect(JSON.stringify(p.createurs[0].chiffres)).not.toMatch(/98.000/);
    expect(rafraichir(p, [{ ...l, ligne: { ...l.ligne, ig: {} } }], J0).createurs[0].chiffres).toEqual([]);
  });
  it("« Garder pour ses prochaines pages » : l'idée ne va qu'au créateur en tête", () => {
    const p = page();
    p.idee.temps = [{ titre: "La cloche", texte: "", secondes: 15, image: "", video: MP4 }];
    expect(ficheDepuisPage(p, 0, {}).idee.temps).toHaveLength(1);
    expect(ficheDepuisPage(p, 1, { idee: { temps: [{ titre: "La sienne" }] } }).idee.temps[0].titre).toBe("La sienne");
  });
});

describe("ce qui sort vers la marque", () => {
  it("rien d'interne : ni id de créateur, ni note, ni champ inconnu", () => {
    const p = { ...page(), note: "plancher 1200", commission: 20, planchers: { a: 1 } } as unknown;
    const brut = JSON.stringify(pagePublique(lirePage(p)));
    for (const x of [ID1, ID2, "plancher", "commission", "1200", "note", "pleins"]) expect(brut).not.toContain(x);
  });
  it("le prix d'une formule supprimée ne sort pas", () => {
    const p = page();
    p.formules = p.formules.filter((f) => f.id !== "trois");
    expect(Object.keys(pagePublique(p).tarifs.c1)).toEqual(["un"]);
  });
  it("les images viennent du stockage de l'agence, jamais d'ailleurs", () => {
    expect(media(IMG)).toBe(IMG);
    for (const x of ["https://pub.exemple.com/a.jpg", "javascript:alert(1)", "https://exemple.supabase.co/storage/v1/object/public/documents/contrat.pdf", `${IMG}/../../x`, "https://exemple.supabase.co.pirate.com/storage/v1/object/public/avatars/a.jpg"]) expect(media(x)).toBe("");
  });
  it("aucun tiret long", () => {
    expect(lirePage({ ouverture: { phrase: "Une idée — la vôtre" } }).ouverture.phrase).toBe("Une idée, la vôtre");
  });
});

describe("mise en ligne", () => {
  it("bloque un prix manquant, une date passée et un mot interne", () => {
    const p = page();
    p.createurs[1].prix.trois = 0;
    p.validite = "2026-12-01";
    p.createurs[0].accroche = "Notre commission est comprise.";
    const t = problemes(p, "2026-12-28").join(" | ");
    expect(t).toContain("Prix manquant pour Nour Valette : Trois mois");
    expect(t).toContain("date de fin est passée");
    expect(t).toContain("« commission » est un mot interne");
  });
  it("bloque un chiffre sans source, sans date, trop vieux, ou caché dans une phrase", () => {
    const essai = (f: (p: PageVente) => void) => { const p = page(); f(p); return problemes(p, J0).join(" | "); };
    expect(essai((p) => { p.createurs[0].chiffres[0].source = ""; })).toContain("il manque sa source");
    expect(essai((p) => { p.createurs[0].chiffres[0].date = ""; })).toContain("il manque sa date");
    expect(essai((p) => { p.createurs[0].chiffres[0].date = "2026-12-10"; })).toContain("trop ancien");
    expect(essai((p) => { p.createurs[0].chiffres[0].date = "2027-03-01"; })).toContain("dans le futur");
    for (const t of ["Plus de 245 000 abonnés", "1,2 M de vues", "68 % de femmes", "200k followers", "3 millions de vues"]) expect(essai((p) => { p.createurs[0].accroche = t; })).toContain("écrit dans un texte");
    for (const t of ["Il filme 3 matins par semaine.", "À 21 h, on sonne.", "Une recette en 30 secondes."]) expect(essai((p) => { p.createurs[0].idee.scene = t; })).toBe("");
  });
  it("une page neuve est courte ; un texte trop long est signalé, sans bloquer", () => {
    const p = page(), long = () => avertissements(p, { minimum: 0 }).filter((x) => x.startsWith("Trop long"));
    expect(long()).toEqual([]);
    p.formules[0].phrase = "a".repeat(81);
    expect(long()).toEqual([`Trop long pour convaincre : la phrase de « ${p.formules[0].nom} » (81 signes, vise 80)`]);
  });
  it("signale un prix sous le plancher sans bloquer", () => {
    const a = avertissements(page(), { minimum: 500, planchers: { [ID1]: { un: 4700 } } }).join(" ").replace(/\s/g, " ");
    expect(a).toContain("Théo Varenne, Une vidéo : 4 600 € est sous le plancher (4 700 €)");
  });
  it("le lien : brouillon, en ligne jusqu'au dernier jour compris, expiré, coupé", () => {
    const publie = page();
    const l = { publie, publie_le: "2026-12-28T10:00:00Z", coupe_le: null };
    expect(etatPage({ publie: null }, "2026-12-28")).toBe("brouillon");
    expect(etatPage(l, "2027-01-18")).toBe("en_ligne");
    expect(etatPage(l, "2027-01-19")).toBe("expiree");
    expect(etatPage({ ...l, coupe_le: "2026-12-29T10:00:00Z" }, "2026-12-30")).toBe("coupee");
    const j = "3fa9c1d27b60" + "e".repeat(52);
    expect(lienPage(j, "Côte & Mer !")).toBe(`${ADRESSE_PAGE}?cote-mer-3fa9c1d27b60`);
    expect(lienPage(j, "東京")).toBe(`${ADRESSE_PAGE}?3fa9c1d27b60`);
    for (const marque of ["Côte & Mer !", "東京", "Une marque au nom vraiment très très long"]) expect(lireLien(lienPage(j, marque).split("?")[1])).toEqual({ debut: "3fa9c1d27b60" });
    expect(lireLien(j)).toEqual({ jeton: j }); // les liens d'avant marchent toujours
    for (const non of ["", "cote-mer", "3fa9c1d27b6", "cote-mer-3fa9c1d27b6%", "cote_mer-3fa9c1d27b60", null]) expect(lireLien(non)).toBeNull();
  });
  it("« à republier » : seulement si la marque verrait une différence", () => {
    const publie = page();
    expect(aRepublier({ publie, brouillon: { ...page(), note: "à rappeler" } })).toBe(false);
    expect(aRepublier({ publie, brouillon: { ...page(), source: "Autre" } })).toBe(true);
  });
});

describe("prix à plusieurs", () => {
  it("les montants validés le 1er janvier, pour chaque choix de créateurs", () => {
    expect(pagePublique(page()).tarifs).toEqual({
      c1: { trois: { total: 12_150, plein: 16_200, bonus: false }, un: { total: 4600, plein: 5400, bonus: false } },
      c2: { trois: { total: 2100, plein: 2790, bonus: false }, un: { total: 790, plein: 930, bonus: false } },
      "c1+c2": { trois: { total: 14_250, plein: 18_990, bonus: true }, un: { total: 5050, plein: 6330, bonus: false } },
    });
  });
  it("un prix changé à la main compte aussi à deux, et ne coûte jamais plus cher ensemble que séparément", () => {
    const p = page();
    p.createurs[0].prix.un = 6000;
    const t = pagePublique(p).tarifs;
    expect(t.c1.un).toEqual({ total: 6000, plein: 6000, bonus: false }); // plus cher que la grille : aucune fausse économie
    expect(t["c1+c2"].un.total).toBeGreaterThan(6000);
    for (let n = 200; n < 9000; n += 137) { p.createurs[0].prix.un = n; const x = pagePublique(p).tarifs["c1+c2"].un; expect(x.total).toBeLessThanOrEqual(n + 790); expect(x.plein).toBeGreaterThanOrEqual(x.total); }
  });
  it("une formule ajoutée à la main s'additionne, sans remise inventée ; un prix absent ne donne rien", () => {
    const p = page();
    p.formules.push({ ...p.formules[0], id: "f9", nom: "Un an" });
    p.createurs[0].prix.f9 = 1000;
    expect(pagePublique(p).tarifs["c1+c2"].f9).toBeUndefined();
    p.createurs[1].prix.f9 = 500;
    expect(pagePublique(p).tarifs["c1+c2"].f9).toEqual({ total: 1500, plein: 1500, bonus: false });
    expect(tarif([], "un")).toBeNull();
  });
});

describe("modifier champ par champ", () => {
  const m = (chemin: string, valeur: unknown) => modifier(page(), [{ chemin, valeur }], lirePage);
  it("par nom, par rang, à la fin, et en retirant", () => {
    const r = modifier(page(), [
      { chemin: "createurs.nour.accroche", valeur: "Elle explique ce qu'elle boit." },
      { chemin: "createurs.1.prix.un", valeur: 1800 },
      { chemin: "formules.trois m.phrase", valeur: "Trois d'un coup." },
      { chemin: "conditions.+", valeur: "Produits offerts." },
      { chemin: "idee.temps.+", valeur: { titre: "La cloche sonne", secondes: 15, image: IMG } },
      { chemin: "options.exc", valeur: null },
    ], lirePage);
    if ("erreur" in r) throw new Error(r.erreur);
    expect(r.contenu.createurs[1].accroche).toBe("Elle explique ce qu'elle boit.");
    expect(r.contenu.createurs[0].prix.un).toBe(1800);
    expect(r.contenu.formules[0].phrase).toBe("Trois d'un coup.");
    expect(r.contenu.conditions).toHaveLength(5);
    expect(r.contenu.idee.temps[0].image).toBe(IMG);
    expect(r.contenu.options.map((o) => o.id)).toEqual(["pub", "dro"]);
  });
  it("dit non à un champ inconnu, une image d'ailleurs, un nom absent, un chemin piégé", () => {
    for (const [c, v] of [["createurs.nour.commission", "20 %"], ["ouverture.image", "https://ailleurs.com/a.jpg"], ["createurs.paul.nom", "Paul"], ["__proto__.x", 1], ["", 1]] as const) expect(m(c, v)).toHaveProperty("erreur");
  });
  it("une valeur déjà en place n'est pas une erreur, et rien n'est touché ailleurs", () => {
    expect(m("marque", "Halto")).toEqual({ contenu: page() });
  });
  it("marche aussi sur le dossier d'un créateur", () => {
    const r = modifier(lireFiche({}), [{ chemin: "photo", valeur: IMG }, { chemin: "ouverture.video", valeur: MP4 }], lireFiche);
    expect(r).toMatchObject({ contenu: { photo: IMG, ouverture: { video: MP4 } } });
  });
});

describe("ce que la page envoie", () => {
  const p = "a".repeat(64), c = "3fa9c1d27b60";
  it("seulement la visite d'un lien venu d'un mail, et son refus", () => {
    expect(lireEnvoi({ p, type: "ouverture", c })).toEqual({ e: { type: "ouverture", suivi: c }, jeton: p });
    expect(lireEnvoi({ p, type: "retrait", c })).toMatchObject({ e: { type: "retrait" } });
    for (const non of [null, { p: "abc", type: "ouverture", c }, { p, type: "ouverture" }, { p, type: "retrait", c: "<script>" }, { p, type: "choix", c }, { p, type: "question", c, message: "x" }]) expect(lireEnvoi(non)).toHaveProperty("erreur");
  });
  it("deux ouvertures dans la même demi-heure ont la même clé", () => {
    const t = Date.UTC(2026, 11, 28, 10, 0);
    expect(cleOuverture(t)).toBe(cleOuverture(t + 29 * 60_000));
    expect(cleOuverture(t)).not.toBe(cleOuverture(t + 30 * 60_000));
    expect(alerteOuverture("Halto", 3)).toContain("3 fois en tout");
  });
});

it("résumé du suivi", () => {
  expect(resumeSuivi([{ type: "ouverture", created_at: "2026-12-28T09:00:00Z" }, { type: "ouverture", created_at: "2026-12-29T09:00:00Z" }])).toEqual({ ouvertures: 2, derniere: "2026-12-29T09:00:00Z" });
});
