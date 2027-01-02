import { describe, expect, it } from "vitest";
import { cleMailFiche, construireFiche, ficheTarifsHtml, lignesFiche, mailFiche, titreFiche } from "./ficheTarifs";
import type { Grille } from "./prixGrille";

// Données fictives (dépôt public) : aucun vrai créateur, aucune vraie marque, aucun vrai prix.
// Des prix ronds écrits à la main, et un plancher reconnaissable entre tous (1 777 €).
const g: Grille = {
  abonnes: 86_000,
  base: 2000,
  engagement: { er: null, source: null, posts: 0, raison: null, position: null, coef: 1 },
  vues: { ratio: null, coef: 1 },
  dealMediane: null,
  releveParDeals: false,
  reelExact: 2000,
  prix: { reel: 2000, post: 1200, carrousel: 1500, stories: 1000, ugc: 300, plancher: 1777 },
  surDevis: false,
  aVerifier: ["Engagement non mesuré"],
};

describe("ce que la fiche peut montrer", () => {
  it("liste les cinq formats au prix de la grille", () => {
    expect(lignesFiche(g).formats.map((f) => [f.id, f.prix])).toEqual([
      ["reel", 2000],
      ["post", 1200],
      ["carrousel", 1500],
      ["stories", 1000],
      ["ugc", 300],
    ]);
  });

  it("dit que les stories se vendent par trois", () => {
    const stories = lignesFiche(g).formats.find((f) => f.id === "stories");
    expect(`${stories?.libelle} ${stories?.detail}`).toMatch(/3 stories/);
  });

  it("ne propose jamais le prix plancher", () => {
    const { formats, packs } = lignesFiche(g);
    expect(JSON.stringify([formats, packs])).not.toMatch(/1777|lancher/);
  });

  // Règle des packs : 2 contenus −15 %, 3 à 5 −20 %, 6 et plus −25 % (3 stories = 1 contenu).
  it("donne chaque pack avec son prix, le prix à l'unité et la remise", () => {
    const packs = Object.fromEntries(lignesFiche(g).packs.map((p) => [p.nom, [p.unitaire, p.prix, p.remise]]));
    expect(packs["Visibilité"]).toEqual([3000, 2550, 15]); // 1 reel + 3 stories
    expect(packs["Double visibilité"]).toEqual([6000, 4800, 20]); // 2 reels + 6 stories
    expect(packs["Lancement"]).toEqual([4500, 3600, 20]); // 1 reel + 1 carrousel + 3 stories
    expect(packs["Ambassadeur 3 mois"]).toEqual([9000, 6750, 25]); // 3 reels + 9 stories
  });

  it("ne confond pas le pack « Carrousel » avec le format du même nom", () => {
    const { formats, packs } = lignesFiche(g);
    const ids = [...formats, ...packs].map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("le nom du fichier", () => {
  it("s'appelle « Tarifs » suivi du nom du créateur", () => {
    expect(titreFiche("Zoé Martin")).toBe("Tarifs Zoé Martin");
  });

  it("ajoute la marque quand elle est donnée", () => {
    expect(titreFiche("Zoé Martin", "Maison Lune")).toBe("Tarifs Zoé Martin - Maison Lune");
  });

  it("prend le titre écrit à la main, sans ce qu'un nom de fichier refuse", () => {
    expect(titreFiche("Zoé Martin", "Maison Lune", " Prix: Zoé / 2027? ")).toBe("Prix Zoé 2027");
  });

  it("revient au nom d'office si le titre est vide", () => {
    expect(titreFiche("Zoé Martin", "", "   ")).toBe("Tarifs Zoé Martin");
  });

  it("ne garde pas un « .pdf » tapé à la main", () => {
    expect(titreFiche("Zoé Martin", "", "Tarifs Zoé.PDF")).toBe("Tarifs Zoé");
  });
});

describe("la fiche d'un créateur", () => {
  const base = { nom: "Zoé Martin", handle: "@zoe.martin", abonnes: 86_000, g, franchise: true, date: "27 décembre 2026" };

  it("garde tout quand rien n'est choisi", () => {
    const f = construireFiche(base);
    expect([f.formats.length, f.packs.length]).toEqual([5, 5]);
  });

  it("ne garde que les lignes cochées, dans l'ordre de la grille", () => {
    const f = construireFiche({ ...base, garder: ["pack:visibilite", "stories", "reel"] });
    expect(f.formats.map((x) => x.id)).toEqual(["reel", "stories"]);
    expect(f.packs.map((x) => x.id)).toEqual(["pack:visibilite"]);
  });

  it("écrit le compte avec un seul @", () => {
    expect(construireFiche(base).compte).toBe("@zoe.martin");
    expect(construireFiche({ ...base, handle: " zoe.martin " }).compte).toBe("@zoe.martin");
    expect(construireFiche({ ...base, handle: null }).compte).toBe("");
  });

  it("lit le compte dans un lien Instagram, et n'écrit rien s'il n'en reconnaît pas", () => {
    expect(construireFiche({ ...base, handle: "https://www.instagram.com/Zoe.Martin/" }).compte).toBe("@zoe.martin");
    expect(construireFiche({ ...base, handle: "Zoé sur Insta" }).compte).toBe("");
  });

  it("écrit les abonnés en abrégé, ou rien s'ils sont inconnus", () => {
    expect(construireFiche(base).abonnes).toBe("86K");
    expect(construireFiche({ ...base, abonnes: null }).abonnes).toBe("");
  });

  it("porte le nom du fichier et la marque à qui elle est destinée", () => {
    const f = construireFiche({ ...base, marque: "  Maison Lune " });
    expect([f.marque, f.titre]).toEqual(["Maison Lune", "Tarifs Zoé Martin - Maison Lune"]);
  });

  it("rappelle que la TVA ne s'applique pas quand l'agence est en franchise", () => {
    expect(construireFiche(base).conditions.join(" ")).toContain("TVA non applicable, art. 293 B du CGI");
    expect(construireFiche({ ...base, franchise: false }).conditions.join(" ")).not.toContain("293 B");
  });

  it("date les tarifs et renvoie au devis pour le prix définitif", () => {
    const texte = construireFiche(base).conditions.join(" ");
    expect(texte).toContain("27 décembre 2026");
    expect(texte).toMatch(/devis/);
  });

  it("dit que le lien suivi et le code promo sont inclus, jamais en supplément", () => {
    const { conditions } = construireFiche(base);
    expect(conditions.find((c) => c.startsWith("En supplément"))).not.toMatch(/lien|code/);
    expect(conditions).toContain("Inclus dans le prix : lien suivi et code promo au nom du créateur.");
  });

  it("ne reprend ni le plancher ni les points à vérifier", () => {
    expect(JSON.stringify(construireFiche(base))).not.toMatch(/1777|lancher|Engagement non mesuré/);
  });
});

describe("le document envoyé à la marque", () => {
  const base = { nom: "Zoé Martin", handle: "zoe.martin", abonnes: 86_000, g, franchise: true, date: "27 décembre 2026" };
  const fiche = construireFiche({ ...base, marque: "Maison Lune" });
  const html = ficheTarifsHtml(fiche);

  it("porte le nom du fichier dans son titre", () => {
    expect(html).toContain("<title>Tarifs Zoé Martin - Maison Lune</title>");
  });

  it("montre le créateur, son compte et ses abonnés", () => {
    expect(html).toContain("Zoé Martin");
    expect(html).toContain("@zoe.martin");
    expect(html).toMatch(/86K abonnés/);
  });

  it("écrit chaque prix en euros", () => {
    for (const prix of [/2\s000\s€/, /1\s200\s€/, /1\s500\s€/, /1\s000\s€/, /300\s€/, /2\s550\s€/, /6\s750\s€/]) expect(html).toMatch(prix);
  });

  it("sépare les milliers par une vraie espace, bien visible une fois imprimée", () => {
    expect(html).toContain(">2 000 €<");
    expect(html).toContain("au lieu de 3 000 €");
    expect(html).not.toMatch(/[\u202f\u00a0]/);
  });

  it("dit ce qu'un pack fait gagner", () => {
    expect(html).toMatch(/au lieu de 3\s000\s€/);
    expect(html).toContain("−15 %");
  });

  it("dit à quelle marque elle est destinée, seulement s'il y en a une", () => {
    expect(html).toMatch(/Préparé pour[^<]*<b>Maison Lune<\/b>/);
    expect(ficheTarifsHtml(construireFiche(base))).not.toContain("Préparé pour");
  });

  it("n'a pas de bloc de packs quand aucun n'est gardé", () => {
    const sansPack = ficheTarifsHtml(construireFiche({ ...base, garder: ["reel", "stories"] }));
    expect(sansPack).not.toContain("Packs");
    expect(sansPack).toMatch(/2\s000\s€/);
  });

  it("montre la photo donnée, sinon les initiales", () => {
    expect(ficheTarifsHtml(fiche, "data:image/jpeg;base64,AAAA")).toContain('src="data:image/jpeg;base64,AAAA"');
    expect(html).toMatch(/class="tf-ini"[^>]*>ZM</);
  });

  it("échappe ce qui est écrit à la main", () => {
    const piege = ficheTarifsHtml(construireFiche({ ...base, nom: "Zoé <b>Martin", marque: '<img src=x onerror="alert(1)">' }));
    expect(piege).not.toContain("<img src=x");
    expect(piege).not.toContain("Zoé <b>Martin");
  });

  it("ne montre ni le plancher ni les points à vérifier", () => {
    expect(html).not.toMatch(/1\s?777|lancher|Engagement non mesuré/);
  });

  it("rappelle les conditions et l'adresse de l'agence", () => {
    expect(html).toContain("TVA non applicable, art. 293 B du CGI");
    expect(html).toContain("partnerships@ttpcreators.pro");
  });
});

describe("le mail qui accompagne la fiche", () => {
  const fiche = construireFiche({ nom: "Zoé Martin", handle: "zoe.martin", abonnes: 86_000, g, franchise: true, date: "27 décembre 2026", marque: "Maison Lune" });
  const { subject, body } = mailFiche(fiche);

  it("annonce les tarifs du créateur dans l'objet", () => {
    expect(subject).toBe("Tarifs de Zoé Martin · TTP Creators");
  });

  it("renvoie à la pièce jointe et propose un devis", () => {
    expect(body).toMatch(/^Bonjour,\n/);
    expect(body).toContain("pièce jointe");
    expect(body).toMatch(/devis/);
  });

  it("n'écrit aucun prix dans le texte : ils restent dans le PDF", () => {
    expect(`${subject} ${body}`).not.toMatch(/€|\d{3}/);
  });
});

describe("le brouillon du mail", () => {
  it("est le même pour le même créateur et la même marque, quelle que soit la casse", () => {
    expect(cleMailFiche("roster:k1", "Maison Lune")).toBe(cleMailFiche("roster:k1", " maison lune "));
  });

  it("n'est pas repris pour une autre marque ni pour un autre créateur", () => {
    const cle = cleMailFiche("roster:k1", "Maison Lune");
    expect(cleMailFiche("roster:k1", "Atelier Nord")).not.toBe(cle);
    expect(cleMailFiche("roster:k1", "")).not.toBe(cle);
    expect(cleMailFiche("roster:k2", "Maison Lune")).not.toBe(cle);
  });
});
