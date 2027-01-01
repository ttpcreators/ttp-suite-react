import { describe, expect, it } from "vitest";
import { ADRESSE_PAGE, aRepublier, alerte, avertissements, blocCreateur, cleOuverture, etatPage, ficheDepuisPage, lienPage, lireEnvoi, lireFiche, lireLien, lirePage, media, modifier, montant, nouvellePage, pagePublique, problemes, resumeSuivi, type PageVente } from "./pageVente.ts";

// Marque, créateurs, chiffres et prix inventés.
const IMG = "https://exemple.supabase.co/storage/v1/object/public/pages-vente/a/b.jpg";
const MP4 = "https://exemple.supabase.co/storage/v1/object/public/pages-vente/a/b.mp4";
const ID1 = "00000000-0000-4000-8000-000000000001";
const ID2 = "00000000-0000-4000-8000-000000000002";
const ligne = (id: string, name: string) => ({
  id, name, handle: "exemple", niche: "Boxe", photo_url: IMG, commission: "20 %",
  mediakit: { platforms: [{ key: "tiktok", followers: "12 000" }, { key: "instagram", followers: "48,3K", er: "5,8", avgViews: "31000" }], audience: { age: [{ label: "18-24", pct: "20" }, { label: "25-34", pct: "46" }], pays: [{ name: "France", pct: "84" }] } },
});
const page = (): PageVente => nouvellePage({
  marque: "Halto", jour: "2026-12-28", bareme: { paidPct: 25, exclRestrictedPct: 10, rightsPct: 20 },
  createurs: [
    { ligne: ligne(ID1, "THÉO VARENNE"), prix: { trois: 4200, deux: 3000, un: 1650 } },
    { ligne: ligne(ID2, "nour valette"), prix: { trois: 3600, deux: 2550, un: 1400 } },
  ],
});

describe("nouvelle page", () => {
  it("est prête à relire : créateurs du media kit, trois formules, mois à venir, 21 jours", () => {
    const p = page();
    expect(p.createurs.map((c) => c.nom)).toEqual(["Théo Varenne", "Nour Valette"]);
    expect(p.createurs[0].vues.replace(/\s/g, " ")).toBe("31 000");
    expect(p.createurs[0].chiffres.map((c) => c.nom)).toEqual(["Abonnés Instagram", "Engagement", "Abonnés TikTok", "25-34 ans", "Public en France"]);
    expect(p.formules.map((f) => f.mois)).toEqual([["Janvier", "Février", "Mars"], ["Début janvier", "Fin janvier"], ["Janvier"]]);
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
    for (const x of [ID1, ID2, "plancher", "commission", "1200", "note"]) expect(brut).not.toContain(x);
  });
  it("le prix d'une formule supprimée ne sort pas", () => {
    const p = page();
    p.formules = p.formules.filter((f) => f.id !== "deux");
    expect(Object.keys(pagePublique(p).createurs[0].prix)).toEqual(["trois", "un"]);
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
    p.createurs[1].prix.deux = 0;
    p.validite = "2026-12-01";
    p.createurs[0].accroche = "Notre commission est comprise.";
    const t = problemes(p, "2026-12-28").join(" | ");
    expect(t).toContain("Prix manquant pour Nour Valette : Deux vidéos");
    expect(t).toContain("date de fin est passée");
    expect(t).toContain("« commission » est un mot interne");
  });
  it("une page neuve est courte ; un texte trop long est signalé, sans bloquer", () => {
    const p = page(), long = () => avertissements(p, { minimum: 0 }).filter((x) => x.startsWith("Trop long"));
    expect(long()).toEqual([]);
    p.formules[0].phrase = "a".repeat(81);
    expect(long()).toEqual([`Trop long pour convaincre : la phrase de « ${p.formules[0].nom} » (81 signes, vise 80)`]);
  });
  it("signale un prix sous le plancher sans bloquer", () => {
    const a = avertissements(page(), { minimum: 500, planchers: { [ID1]: { un: 1700 } } }).join(" ").replace(/\s/g, " ");
    expect(a).toContain("Théo Varenne, Une vidéo : 1 650 € est sous le plancher (1 700 €)");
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

describe("montants", () => {
  const p = pagePublique(page());
  it("options en pourcentage de la formule, sauf celles déjà comprises", () => {
    expect(montant(p, "c1", "un", ["pub"])).toEqual({ base: 1650, options: [{ nom: "Diffusion en publicité", montant: 413 }], total: 2063 });
    expect(montant(p, "c1", "trois", ["dro"])?.total).toBe(4200);
    expect(montant(p, "c2", "deux", ["exc", "inconnue"])?.total).toBe(2805);
  });
  it("rien pour un créateur ou une formule qui n'existe pas", () => {
    expect(montant(p, "c9", "un")).toBeNull();
    expect(montant(p, "c1", "cinq")).toBeNull();
  });
});

describe("modifier champ par champ", () => {
  const m = (chemin: string, valeur: unknown) => modifier(page(), [{ chemin, valeur }], lirePage);
  it("par nom, par rang, à la fin, et en retirant", () => {
    const r = modifier(page(), [
      { chemin: "createurs.nour.accroche", valeur: "Elle explique ce qu'elle boit." },
      { chemin: "createurs.1.prix.un", valeur: 1800 },
      { chemin: "formules.deux vid.phrase", valeur: "Deux d'un coup." },
      { chemin: "conditions.+", valeur: "Produits offerts." },
      { chemin: "idee.temps.+", valeur: { titre: "La cloche sonne", secondes: 15, image: IMG } },
      { chemin: "options.exc", valeur: null },
    ], lirePage);
    if ("erreur" in r) throw new Error(r.erreur);
    expect(r.contenu.createurs[1].accroche).toBe("Elle explique ce qu'elle boit.");
    expect(r.contenu.createurs[0].prix.un).toBe(1800);
    expect(r.contenu.formules[1].phrase).toBe("Deux d'un coup.");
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
  const p = "a".repeat(64), envoi = "11111111-1111-4111-8111-111111111111";
  it("le piège à robots, un lien illisible, un nom vide", () => {
    expect(lireEnvoi({ p, type: "ouverture", site: "http://spam" })).toEqual({ robot: true });
    expect(lireEnvoi({ p: "abc", type: "ouverture" })).toEqual({ erreur: "lien" });
    expect(lireEnvoi({ p, type: "choix", envoi, nom: "  " })).toEqual({ erreur: "nom" });
    expect(lireEnvoi(null)).toEqual({ erreur: "lien" });
    // Lien venu d'un mail : le code du contact suit, jamais autre chose qu'un code.
    expect(lireEnvoi({ p, type: "ouverture", c: "3fa9c1d27b60" })).toMatchObject({ e: { type: "ouverture", suivi: "3fa9c1d27b60" } });
    expect(lireEnvoi({ p, type: "retrait", c: "<script>" })).toMatchObject({ e: { type: "retrait" } });
    expect(lireEnvoi({ p, type: "ouverture", c: "x" })).not.toHaveProperty("e.suivi");
  });
  it("un choix et une question", () => {
    expect(lireEnvoi({ p, type: "choix", envoi, createur: "c1", formule: "un", options: ["pub"], total: 2063, nom: "Camille" })).toMatchObject({ e: { type: "choix", total: 2063, nom: "Camille" } });
    expect(lireEnvoi({ p, type: "question", envoi, message: "C'est possible\nen mars ?" })).toMatchObject({ e: { message: "C'est possible\nen mars ?" } });
  });
  it("deux ouvertures dans la même demi-heure ont la même clé", () => {
    const t = Date.UTC(2026, 11, 28, 10, 0);
    expect(cleOuverture(t)).toBe(cleOuverture(t + 29 * 60_000));
    expect(cleOuverture(t)).not.toBe(cleOuverture(t + 30 * 60_000));
  });
  it("l'alerte ne répète jamais le texte du visiteur", () => {
    expect(alerte("choix", "Halto", { createur: "Théo Varenne", formule: "Une vidéo", total: 2063 }).replace(/\s/g, " ")).toBe("Halto a choisi « Une vidéo » avec Théo Varenne : 2 063 € HT. Le devis est à préparer, rien n'est signé.");
    expect(alerte("ouverture", "Halto", { fois: 3 })).toContain("3 fois en tout");
  });
});

it("résumé du suivi : le dernier choix gagne", () => {
  const r = resumeSuivi([
    { type: "choix", created_at: "2026-12-28T10:00:00Z", formule: "Une vidéo" }, { type: "ouverture", created_at: "2026-12-28T09:00:00Z" },
    { type: "choix", created_at: "2026-12-28T11:00:00Z", formule: "Trois mois" }, { type: "ouverture", created_at: "2026-12-29T09:00:00Z" },
  ]);
  expect(r).toMatchObject({ ouvertures: 2, derniere: "2026-12-29T09:00:00Z", choix: { formule: "Trois mois" } });
});
