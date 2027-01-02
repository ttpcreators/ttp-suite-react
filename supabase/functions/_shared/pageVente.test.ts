import { describe, expect, it } from "vitest";
import { ADRESSE_PAGE, aRepublier, alerteOuverture, avertissements, blocCreateur, cleOuverture, depuisUnites, etatPage, ficheDepuisPage, lienPage, lireEnvoi, lireFiche, lireLien, lirePage, media, modifier, nouvellePage, pagePublique, pagesASuivre, problemes, rafraichir, resumeSuivi, tarif, unitesChangees, type IdeeCreateur, type PageVente } from "./pageVente.ts";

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

const idee = (titre: string): IdeeCreateur => ({ titre, resume: "Il s'assoit entre deux rounds et raconte sa journée.", format: "Reel", debut: "La cloche sonne.", deroule: [1, 2, 3].map((i) => ({ moment: `Moment ${i}`, texte: "Il parle." })), produit: "La gourde est dans sa main.", stories: "", pourquoi: "Son public aime ses fins de séance." });
/** La même page, une fois les idées écrites : elle peut partir. */
const prete = (): PageVente => { const p = page(); for (const c of p.createurs) { c.idees = [idee("La minute"), idee("Le vestiaire")]; Object.assign(c.prix, { deux: c.prix.un * 2, lancement: c.prix.un }); c.unites = { reel: 4000, carrousel: 3000, post: 2400, lots: 1400, ugc: 400 }; } p.ensemble.points = [{ titre: "Deux publics", texte: "Il entraîne, elle raconte." }, { titre: "Deux tons", texte: "Lui calme, elle drôle." }]; return p; };

describe("les idées", () => {
  it("deux idées complètes par créateur, et pourquoi ensemble, sinon rien ne part", () => {
    expect(problemes(prete(), J0)).toEqual([]);
    const essai = (f: (p: PageVente) => void) => { const p = prete(); f(p); return problemes(p, J0).join(" | "); };
    expect(problemes(page(), J0).join(" | ")).toContain("Théo Varenne n'a aucune idée complète");
    expect(essai((p) => { p.createurs[0].idees.pop(); })).toContain("une seule idée complète");
    expect(essai((p) => { p.createurs[1].idees[0].produit = ""; })).toContain("Nour Valette a une seule idée complète");
    expect(essai((p) => { p.ensemble.points.pop(); })).toContain("Pourquoi ensemble");
  });
  it("une page écrite avant garde son idée, à compléter", () => {
    const vieux = page() as unknown as { createurs: Record<string, unknown>[] };
    delete vieux.createurs[0].idees;
    vieux.createurs[0].idee = { titre: "La minute", debut: "La cloche sonne.", scene: "Il s'assoit.", pourquoi: "C'est lui." };
    expect(lirePage(vieux).createurs[0].idees).toMatchObject([{ titre: "La minute", resume: "Il s'assoit.", debut: "La cloche sonne.", deroule: [] }]);
  });
  it("s'ajoutent et se changent une par une", () => {
    const r = modifier(prete(), [{ chemin: "createurs.1.idees.+", valeur: idee("Le retour") }, { chemin: "createurs.1.idees.2.deroule.1.texte", valeur: "Il rit." }], lirePage);
    if ("erreur" in r) throw new Error(r.erreur);
    expect(r.contenu.createurs[0].idees.map((i) => i.titre)).toEqual(["La minute", "Le vestiaire", "Le retour"]);
    expect(r.contenu.createurs[0].idees[1].deroule[0].texte).toBe("Il rit.");
  });
});

describe("la campagne sur mesure", () => {
  const u = { reel: 5400, carrousel: 4050, post: 3250, lots: 1900, ugc: 400 };
  it("n'est proposée que si tous les créateurs ont leurs prix à l'unité", () => {
    const p = prete();
    p.createurs[0].unites = u;
    p.createurs[1].unites = { ...u, post: 0 };
    expect(pagePublique(p).createurs.map((c) => c.unites)).toEqual([null, null]);
    expect(problemes(p, J0).join()).toContain("Les prix à l'unité de Nour Valette manquent");
    p.createurs[1].unites = u;
    expect(pagePublique(p).createurs.map((c) => c.unites)).toEqual([u, u]);
  });
  it("une formule dont le texte a changé ne dit plus ce qu'elle contient", () => {
    const p = prete();
    expect(pagePublique(p).formules.map((f) => f.q)).toEqual([{ reel: 3, carrousel: 0, post: 0, lots: 3 }, { reel: 2, carrousel: 0, post: 0, lots: 2 }, { reel: 1, carrousel: 1, post: 0, lots: 1 }, { reel: 1, carrousel: 0, post: 0, lots: 1 }]);
    p.formules[0].contenu = "4 Reels et 9 stories.";
    expect(pagePublique(p).formules[0].q).toBeNull();
  });
  it("relire les chiffres ajoute les prix qui manquent, sans toucher à ceux écrits", () => {
    const r = rafraichir(page(), [{ ligne: ligne(ID1, "Théo"), prix: { un: 1, deux: 8650 }, pleins: { deux: 10_800 }, unites: u }], J0).createurs[0];
    expect(r).toMatchObject({ prix: { trois: 12_150, un: 4600, deux: 8650 }, unites: u });
  });
});

describe("après une négociation", () => {
  const u = { reel: 3100, carrousel: 2350, post: 1850, lots: 1100, ugc: 400 };
  it("un prix à l'unité entraîne toutes ses formules, aux remises de toujours", () => {
    const c = depuisUnites({ ...page().createurs[0], unites: u });
    expect(c.prix).toMatchObject({ un: 3550, deux: 6700, lancement: 5250, trois: 9450 });
    expect(c.pleins).toMatchObject({ un: 4200, trois: 12_600 });
  });
  it("le geste commercial baisse chaque prix, et Marc est prévenu", () => {
    const p = { ...prete(), geste: 10 };
    const t = pagePublique(p).tarifs, avant = pagePublique(prete()).tarifs;
    expect(t.c1.trois).toMatchObject({ total: 10_950, plein: 16_200 });
    expect(t["c1+c2"].un.total).toBeLessThan(avant["c1+c2"].un.total);
    expect(avertissements(p, { minimum: 0 }).join()).toContain("Geste commercial de 10 %");
  });
  it("ses atouts sortent, ses limites jamais", () => {
    const p = prete();
    Object.assign(p.createurs[0], { atouts: ["Il tourne vite"], choisir: "vous voulez du vrai sport", limites: "peu de public féminin" });
    const brut = JSON.stringify(pagePublique(p));
    expect(brut).toContain("Il tourne vite");
    expect(brut).not.toContain("peu de public");
    expect(ficheDepuisPage(p, 0, {})).toMatchObject({ atouts: ["Il tourne vite"], limites: "peu de public féminin" });
  });
});

describe("l'UGC", () => {
  const u = { reel: 540, carrousel: 410, post: 320, lots: 190 };
  const met = (ugc: unknown) => { const p = prete(); p.createurs[0].unites = { ...u, ugc } as never; return lirePage(JSON.parse(JSON.stringify(p))); };
  it("sort avec son prix ; 0 : il n'en fait pas ; jamais rempli : pas montré", () => {
    for (const [ugc, lu, sorti] of [[400, 400, 400], [0, 0, 0], [undefined, null, 0]] as const) {
      const p = met(ugc);
      expect(p.createurs[0].unites?.ugc).toBe(lu);
      expect(pagePublique(p).createurs[0].unites?.ugc).toBe(sorti);
      expect(problemes(p, J0)).toEqual([]);
    }
  });
  it("se remplit depuis la grille, sans toucher à un refus ni aux autres prix", () => {
    const l = { ligne: ligne(ID1, "THÉO VARENNE"), unites: { reel: 1, carrousel: 1, post: 1, lots: 1, ugc: 400 } };
    expect(rafraichir(met(undefined), [l], J0).createurs[0].unites).toEqual({ ...u, ugc: 400 });
    expect(rafraichir(met(0), [l], J0).createurs[0].unites?.ugc).toBe(0);
  });
  it("son prix ne change pas les formules", () => {
    expect(unitesChangees({ ...u, ugc: 400 }, { ...u, ugc: null })).toBe(false);
    expect(unitesChangees({ ...u, ugc: 400 }, { ...u, reel: 1, ugc: 400 })).toBe(true);
  });
});

describe("les collabs passées", () => {
  const faite = { marque: "Salle Exemple", quoi: "Une séance filmée du vestiaire au ring.", resultat: "85 000 vues", source: "statistiques de son compte", date: "2026-12-10", avis: "On recommence quand il veut.", auteur: "Léo, gérant", image: IMG, video: MP4, lien: "https://www.instagram.com/reel/abc/" };
  const avec = (x: object): PageVente => { const r = modifier(prete(), [{ chemin: "createurs.1.collabs.+", valeur: { ...faite, ...x } }], lirePage); if ("erreur" in r) throw new Error(r.erreur); return r.contenu; };
  it("sortent sur la page et se gardent pour les prochaines", () => {
    const p = avec({});
    expect(problemes(p, J0)).toEqual([]);
    expect(pagePublique(p).createurs[0].collabs).toEqual([faite]);
    expect(pagePublique(p).createurs[1].collabs).toEqual([]);
    expect(ficheDepuisPage(p, 0, {}).collabs).toEqual([faite]);
  });
  it("un résultat sans preuve ou un avis sans nom bloque la mise en ligne", () => {
    expect(problemes(avec({ source: "" }), J0).join(" | ")).toContain("n'a pas sa source ou sa date");
    expect(problemes(avec({ date: "" }), J0).join(" | ")).toContain("n'a pas sa source ou sa date");
    expect(problemes(avec({ auteur: "" }), J0).join(" | ")).toContain("n'a pas de nom");
  });
  it("un lien, une image ou une date qui ne va pas est refusé", () => {
    for (const x of [{ lien: "https://ailleurs.exemple/x" }, { image: "https://ailleurs.exemple/a.jpg" }, { date: "hier" }]) expect(() => avec(x)).toThrow("refusé");
  });
});

describe("nouvelle page", () => {
  it("est prête à relire : chiffres prouvés, quatre formules, mois à venir, 21 jours", () => {
    const p = page();
    expect(p.createurs.map((c) => c.nom)).toEqual(["Théo Varenne", "Nour Valette"]);
    expect(p.createurs[0].chiffres).toHaveLength(4);
    expect(p.createurs[0].chiffres.every((c) => c.source === "relevé Instagram" && c.date === J0)).toBe(true);
    // Le media kit dit 48,3K abonnés et 31 000 vues, sans date : rien n'en sort.
    expect(JSON.stringify(p.createurs)).not.toMatch(/48|31.000|5,8/);
    expect(p.formules.map((f) => f.mois)).toEqual([["Janvier", "Février", "Mars"], ["Janvier", "Février"], ["Janvier"], ["Janvier"]]);
    expect(p.validite).toBe("2027-01-18");
    expect(problemes(prete(), "2026-12-28")).toEqual([]);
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
  it("bloque une page qui présente TTP comme une agence, pas celle de la marque (1er janvier 2027)", () => {
    const essai = (accroche: string) => { const p = page(); p.createurs[0].accroche = accroche; return problemes(p, J0).join(" | "); };
    expect(essai("Notre agence suit Nour depuis un an.")).toContain("« Notre agence » présente TTP comme une agence");
    expect(essai("Votre agence reçoit les chiffres en même temps que vous.")).not.toContain("présente TTP");
    expect(problemes(page(), J0).join(" | ")).not.toContain("présente TTP");
  });
  it("bloque un chiffre sans source, sans date, trop vieux, ou caché dans une phrase", () => {
    const essai = (f: (p: PageVente) => void) => { const p = prete(); f(p); return problemes(p, J0).join(" | "); };
    expect(essai((p) => { p.createurs[0].chiffres[0].source = ""; })).toContain("il manque sa source");
    expect(essai((p) => { p.createurs[0].chiffres[0].date = ""; })).toContain("il manque sa date");
    expect(essai((p) => { p.createurs[0].chiffres[0].date = "2026-12-10"; })).toContain("trop ancien");
    expect(essai((p) => { p.createurs[0].chiffres[0].date = "2027-03-01"; })).toContain("dans le futur");
    for (const t of ["Plus de 245 000 abonnés", "1,2 M de vues", "68 % de femmes", "200k followers", "3 millions de vues"]) expect(essai((p) => { p.createurs[0].accroche = t; })).toContain("écrit dans un texte");
    for (const t of ["Il filme 3 matins par semaine.", "À 21 h, on sonne.", "Une recette en 30 secondes."]) expect(essai((p) => { p.createurs[0].idees[0].deroule[0].texte = t; })).toBe("");
  });
  it("une page neuve est courte ; un texte trop long est signalé, sans bloquer", () => {
    const p = page(), long = () => avertissements(p, { minimum: 0 }).filter((x) => x.startsWith("Trop long"));
    expect(long()).toEqual([]);
    p.formules[0].phrase = "a".repeat(91);
    expect(long()).toEqual([`Trop long pour convaincre : la phrase de « ${p.formules[0].nom} » (91 signes, vise 90)`]);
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

describe("les pages à suivre, pour le point du matin", () => {
  const J = "2027-01-04";
  const publiee = (validite: string) => ({ ...prete(), validite });
  const enLigne = (marque: string, validite: string, derniere?: string) => ({ marque, publie: publiee(validite), publie_le: "2026-12-30T10:00:00Z", coupe_le: null, brouillon: publiee(validite), derniere });
  const texte = (...a: Parameters<typeof pagesASuivre>) => pagesASuivre(...a).join("\n").replace(/\s/g, " ");
  it("une marque intéressée sans page, par son deal ou par son nom ; rien à dire : rien", () => {
    const deals = [{ id: "n1", brand: "Nova", creator: "Léa" }, { id: "n2", brand: "Halto" }, { id: "n3", brand: "Kora" }, { id: "n4", brand: "" }];
    const pages = [{ ...enLigne("HALTO", "2027-02-01"), prospect_id: null }, { ...enLigne("Kora Paris", "2027-02-01"), prospect_id: "n3" }];
    expect(pagesASuivre(pages, deals, J)).toEqual(["- Marques intéressées sans page : Nova (Léa). À préparer, sauf si le devis est déjà parti."]);
    expect(pagesASuivre(pages, deals.slice(1), J)).toEqual([]);
  });
  it("un brouillon prêt attend Marc, un brouillon à finir attend Alfred", () => {
    const fini = { marque: "Solvi", publie: null, brouillon: { ...prete(), validite: "2027-01-25" } };
    expect(problemes(lirePage(fini.brouillon), J0)).toEqual([]);
    const t = texte([{ marque: "Solvi", publie: null, brouillon: fini.brouillon }, { marque: "Orli", publie: null, brouillon: page() }], [], J0);
    expect(t).toContain("Pages prêtes, il manque le oui de Marc : Solvi.");
    expect(t).toMatch(/Pages à finir : Orli \(\d+ points\)\./);
  });
  it("ouverte depuis trois jours sans suite, ou qui expire dans la semaine ; jamais une page coupée", () => {
    const t = texte([enLigne("Vardon", "2027-02-01", "2027-01-01T20:00:00Z"), enLigne("Brio", "2027-02-01", "2027-01-02T08:00:00Z"), enLigne("Lumio", "2027-01-11"), { ...enLigne("Velta", "2027-01-06", "2026-12-31T08:00:00Z"), coupe_le: "2027-01-02T08:00:00Z" }], [], J);
    expect(t).toContain("Ouvertes sans suite depuis trois jours ou plus : Vardon (le 1 janvier 2027).");
    expect(t).toContain("Expirent dans la semaine : Lumio (le 11 janvier 2027).");
    expect(t).not.toMatch(/Brio|Velta/);
  });
});
