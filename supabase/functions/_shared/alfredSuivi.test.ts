import { describe, expect, it } from "vitest";
import { droitsTexte, estPublicite, etatDroit, lienPubsMeta, lireDroits, noterInstagram, noterPosts, postLigne, postsQuiCartonnent, quiCartonnent, type DroitUsage } from "./alfredSuivi.ts";

const droit = (o: Partial<DroitUsage>): DroitUsage => ({ id: "d1", marque: "Marque A", createur: "Créateur Test", type: "publicite", debut: "2026-08-01", fin: "2026-11-01", ...o });

describe("pubs Meta d'un droit publicité", () => {
  it("construit le lien de la bibliothèque publicitaire Meta, nom de marque encodé", () => {
    expect(lienPubsMeta("Marque Alpha")).toBe(
      "https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=FR&q=Marque%20Alpha&search_type=keyword_unordered&media_type=all",
    );
    expect(lienPubsMeta(" L'Atelier & Fils ")).toContain("&q=L'Atelier%20%26%20Fils&");
    expect(lienPubsMeta("Crème Été")).toContain("&q=Cr%C3%A8me%20%C3%89t%C3%A9&");
  });

  it("reconnaît un droit de type publicité dans le texte libre", () => {
    for (const t of ["publicite", "Publicité Meta", "organique + pub", "pubs TikTok", "Meta Ads", "paid", "whitelisting", "Spark Ads", "contenu sponsorisé"]) expect(estPublicite(t)).toBe(true);
    for (const t of ["organique", "repost", "publication organique", "", null, undefined]) expect(estPublicite(t)).toBe(false);
  });

  it("ajoute le lien aux lignes publicité du registre seulement", () => {
    const t = droitsTexte([droit({ id: "p" }), droit({ id: "o", marque: "Autre", type: "organique" })], "2026-11-09");
    expect(t.split("\n").find((l) => l.includes("id p"))).toContain("pubs Meta : https://www.facebook.com/ads/library/?");
    expect(t.split("\n").find((l) => l.includes("id o"))).not.toContain("facebook.com");
  });
});

describe("droits d'utilisation", () => {
  it("dit si un droit est expiré, finit bientôt ou court encore", () => {
    expect(etatDroit({ fin: "2026-11-01" }, "2026-11-09")).toEqual({ etat: "expire", jours: -8 });
    expect(etatDroit({ fin: "2026-11-20" }, "2026-11-09")).toEqual({ etat: "bientot", jours: 11 });
    expect(etatDroit({ fin: "2027-02-01" }, "2026-11-09").etat).toBe("en_cours");
    expect(etatDroit({ fin: "" }, "2026-11-09").etat).toBe("sans_date");
    expect(etatDroit({ fin: "2026-11-01", clos: true }, "2026-11-09").etat).toBe("clos");
  });

  it("lit le blob sans planter et classe les expirés en tête", () => {
    expect(lireDroits(null)).toEqual([]);
    expect(lireDroits([{ id: 3 }, "x", droit({})])).toHaveLength(1);
    const t = droitsTexte([droit({ id: "a", fin: "2027-05-01" }), droit({ id: "b", fin: "2026-11-01" }), droit({ id: "c", marque: "Autre", fin: "2026-11-15" })], "2026-11-09");
    const lignes = t.split("\n");
    expect(lignes[0]).toContain("1 expiré(s) · 1 qui finissent");
    expect(lignes[1]).toContain("EXPIRÉ depuis 8 j");
    expect(lignes[2]).toContain("finit dans 6 j");
    expect(droitsTexte([droit({}), droit({ id: "z", marque: "Autre" })], "2026-11-09", "autre").split("\n")).toHaveLength(2);
    expect(droitsTexte([], "2026-11-09")).toContain("Aucun droit noté");
  });
});

describe("les posts qui cartonnent", () => {
  const now = new Date("2026-11-09T10:00:00Z");
  const post = (jour: string, views: number | null, likes = 100) => ({ id: jour, at: `2026-${jour}T18:00:00Z`, views, likes, comments: 10, url: `https://ex.test/${jour}` });

  it("compare chaque post à la médiane des autres", () => {
    const notes = noterPosts([post("11-01", 1000), post("11-02", 1200), post("11-03", 800), post("11-07", 5000)]);
    expect(notes[3].mesure).toBe("vues");
    expect(notes[3].habituel).toBe(1000);
    expect(notes[3].ratio).toBe(5);
  });

  it("garde les posts récents à deux fois l'habituel ou plus", () => {
    const posts = [post("10-01", 30000), post("11-01", 1000), post("11-02", 1200), post("11-03", 800), post("11-07", 2600)];
    const top = postsQuiCartonnent(posts, now);
    expect(top.map((p) => p.id)).toEqual(["11-07"]);
    // Le gros post d'octobre est trop ancien.
    expect(postsQuiCartonnent(posts, now, 7).some((p) => p.id === "10-01")).toBe(false);
    expect(postLigne(top[0]).replace(/\s/g, " ")).toContain("2 600 vues (habituel 1 100, ×2,4)");
  });

  it("des « j'aime » cachés ne valent pas zéro : pas de faux carton à côté d'eux", () => {
    const caches = ["11-01", "11-02", "11-03", "11-04"].map((d) => ({ ...post(d, null, 0), likes: null, comments: 3 }));
    const notes = noterPosts([...caches, post("11-07", null, 1500)]);
    expect(notes[4]).toMatchObject({ habituel: 0, ratio: 0 });
    expect(postsQuiCartonnent([...caches, post("11-07", null, 1500)], now)).toEqual([]);
    expect(notes[0].score).toBe(0);
  });

  it("passe aux interactions sans vues, et ne juge pas sur trop peu de posts", () => {
    const sansVues = [post("11-01", null, 100), post("11-02", null, 120), post("11-03", null, 90), post("11-08", null, 400)];
    expect(postsQuiCartonnent(sansVues, now)[0]).toMatchObject({ mesure: "interactions", id: "11-08" });
    expect(postsQuiCartonnent(sansVues.slice(0, 3), now)).toEqual([]);
  });
});

describe("les posts Instagram avec leurs vues publiques", () => {
  const post = (id: string, jour: string, likes: number, type = "VIDEO") => ({ id, at: `2026-12-${jour}T10:00:00Z`, type, likes, comments: 0, url: `https://www.instagram.com/p/${id}/` });
  const reels = [["a", 30_000], ["b", 1_000], ["c", 1_100], ["d", 900], ["e", 1_000], ["f", 1_000], ["pub", 90_000, 1]].map(([i, v, m]) => ({ i, d: "2026-12-01T10:00Z", v, ...(m ? { m } : {}) }));
  it("un Reel se compare à ses vues sur trois mois, hors marque ; une photo, aux photos", () => {
    const ig = { reels, feed: [post("a", "30", 50), post("b", "29", 60), post("p1", "28", 900, "IMAGE"), post("p2", "27", 100, "IMAGE"), post("p3", "26", 100, "IMAGE"), post("p4", "25", 100, "IMAGE")] };
    const notes = noterInstagram(ig);
    expect(notes.map((n) => [n.id, n.mesure, n.ratio])).toEqual([["a", "vues", 30], ["b", "vues", 1], ["p1", "interactions", 9], ["p2", "interactions", 1], ["p3", "interactions", 1], ["p4", "interactions", 1]]);
    // Aux « j'aime », le Reel à trente fois ses vues passait inaperçu.
    expect(quiCartonnent(notes, new Date("2026-12-31T00:00:00Z")).map((n) => n.id)).toEqual(["a", "p1"]);
    expect(postsQuiCartonnent(ig.feed, new Date("2026-12-31T00:00:00Z")).map((n) => n.id)).toEqual(["p1"]);
  });
  it("sans relevé de vues, comme avant", () => {
    const feed = [post("a", "30", 900), post("b", "29", 100), post("c", "28", 100), post("d", "27", 100)];
    expect(noterInstagram({ feed }).map((n) => n.ratio)).toEqual(noterPosts(feed).map((n) => n.ratio));
    expect(noterInstagram(null)).toEqual([]);
  });
});
